/**
 * GetAdminDashboardStats — STORY-046.
 *
 * Use case that computes the 6 stat tiles for the admin dashboard.
 *
 * SOLI D principles applied:
 * - Single Responsibility: only computes dashboard stats, nothing else.
 * - Open/Closed: the stat set is the contract; adding a stat means
 *   adding a field to AdminDashboardStats and a row to the executor.
 *   No existing field is touched.
 * - Liskov / Interface Segregation: depends on five narrow repository
 *   ports, each with the methods this use case actually needs.
 * - Dependency Inversion: depends on the port abstractions
 *   (UserRepository, etc.) — not on Prisma, the InMemory repos, or
 *   any framework.
 *
 * Stats:
 * - totalStudents: count of users with role === 'STUDENT'
 * - totalCourses: count of all courses (CourseRepository.count)
 * - activeEnrollments: count of enrollments with status === 'active'
 * - totalRevenuePhp: sum of paid order amounts in PHP (centavos / 100)
 * - certificatesIssued: count of non-revoked certificates
 * - pendingRefunds: count of orders with a pending refund request
 *
 * Performance: every stat is a database-side aggregate, so the
 * dashboard costs six fixed queries that run concurrently, not one
 * whole-table read plus three reads per user. The revenue figure is
 * summed in integer minor units in SQL and divided by 100 once at the
 * end, so no float accumulation happens in JavaScript.
 */

import { Result } from "@/domain/shared/Result";
import type { UserRepository } from "@/ports/repositories/UserRepository";
import type { CourseRepository } from "@/ports/repositories/CourseRepository";
import type { IOrderRepository as OrderRepository } from "@/ports/repositories/OrderRepository";
import type { IEnrollmentRepository } from "@/ports/repositories/IEnrollmentRepository";
import type { ICertificateRepository } from "@/ports/repositories/ICertificateRepository";

export interface AdminDashboardStats {
  totalStudents: number;
  totalCourses: number;
  activeEnrollments: number;
  totalRevenuePhp: number;
  certificatesIssued: number;
  pendingRefunds: number;
}

export type GetAdminDashboardStatsError = {
  kind: "db_error";
  message: string;
};

export class GetAdminDashboardStats {
  constructor(
    private readonly deps: {
      userRepo: UserRepository;
      courseRepo: CourseRepository;
      orderRepo: OrderRepository;
      enrollmentRepo: IEnrollmentRepository;
      certificateRepo: ICertificateRepository;
    },
  ) {}

  async execute(): Promise<Result<AdminDashboardStats, GetAdminDashboardStatsError>> {
    // Six fixed aggregate queries, run concurrently. The previous
    // implementation loaded every user and then made three more
    // queries per user, so the page cost 1 + 3N round trips.
    const [
      studentsResult,
      coursesResult,
      enrollmentsResult,
      revenueResult,
      certificatesResult,
      refundsResult,
    ] = await Promise.all([
      this.deps.userRepo.countByRole("STUDENT"),
      this.deps.courseRepo.count(),
      this.deps.enrollmentRepo.countByStatus("active"),
      this.deps.orderRepo.sumPaidTotalMinor(),
      this.deps.certificateRepo.countNotRevoked(),
      this.deps.orderRepo.countRefundRequests({ status: "pending" }),
    ]);

    // ── totalStudents ────────────────────────────────────────────
    if (!studentsResult.ok) {
      return Result.err({
        kind: "db_error",
        message: `userRepo.countByRole failed: ${studentsResult.error.kind}`,
      });
    }
    const totalStudents = studentsResult.value;

    // ── totalCourses ─────────────────────────────────────────────
    if (!coursesResult.ok) {
      return Result.err({
        kind: "db_error",
        message: `courseRepo.count failed: ${coursesResult.error.kind}`,
      });
    }
    const totalCourses = coursesResult.value;

    // ── activeEnrollments ────────────────────────────────────────
    const activeEnrollments = enrollmentsResult.ok ? enrollmentsResult.value : 0;

    // ── totalRevenuePhp ──────────────────────────────────────────
    // The repository sums integer minor units; divide once, here, so
    // no float accumulation happens in JavaScript.
    const totalRevenuePhp = revenueResult.ok ? revenueResult.value / 100 : 0;

    // ── certificatesIssued ───────────────────────────────────────
    const certificatesIssued = certificatesResult.ok ? certificatesResult.value : 0;

    // ── pendingRefunds ─────────────────────────────────────────────
    // A database-side count, so the figure is right above 100 pending
    // refunds (the list endpoint caps its own limit at 100).
    const pendingRefunds = refundsResult.ok ? refundsResult.value : 0;

    return Result.ok({
      totalStudents,
      totalCourses,
      activeEnrollments,
      totalRevenuePhp,
      certificatesIssued,
      pendingRefunds,
    });
  }
}
