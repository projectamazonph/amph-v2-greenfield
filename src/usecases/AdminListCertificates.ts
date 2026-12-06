/**
 * AdminListCertificates — admin list view of every issued certificate.
 *
 * STORY-092 (US-008). Mirrors ListRefundRequests (sort order) and
 * AdminListQuizzes (course hydration). Optional status filter narrows
 * to active or revoked. Batch-hydrates user + course via two Map<id,
 * X> built by deduping the foreign keys with a Set.
 *
 * The list is paginated in the database: the certificate table grows by
 * one row per issued certificate and never shrinks, so the admin page
 * asks the repository for one page at a time plus the total count, and
 * reads the status tab counts from counts rather than from full list
 * reads.
 */
import { Result } from "@/domain/shared/Result";
import type { Course } from "@/domain/entities/Course";
import type { Certificate, CertificateStatus } from "@/domain/entities/Certificate";
import type { User } from "@/domain/entities/User";
import type {
  ICertificateRepository,
  CertificateRepositoryError,
  CertificateStatusCounts,
} from "@/ports/repositories/ICertificateRepository";
import type { CourseRepository } from "@/ports/repositories/CourseRepository";
import type { UserRepository } from "@/ports/repositories/UserRepository";

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

export interface AdminListCertificatesInput {
  status?: CertificateStatus;
  /**
   * Case-insensitive substring over the student id, the course id, and
   * the verification hash.
   */
  search?: string;
  /** 1-based page number. */
  page?: number;
  /** Rows per page. */
  pageSize?: number;
}

export type AdminListCertificatesError =
  | CertificateRepositoryError
  | { kind: "user_error"; message: string }
  | { kind: "course_error"; message: string };

export type AdminListCertificatesResult = Result<
  {
    /** The certificates on the requested page. */
    certificates: readonly Certificate[];
    users: ReadonlyMap<string, User>;
    courses: ReadonlyMap<string, Course>;
    /** Certificates matching the filter across every page. */
    totalCount: number;
    /** The page that was served (clamped to the last page). */
    page: number;
    pageSize: number;
    /**
     * Counts per status for the admin tabs. Null when the count query
     * failed, so the tabs can drop the number rather than the page.
     */
    counts: CertificateStatusCounts | null;
  },
  AdminListCertificatesError
>;

export interface AdminListCertificatesDeps {
  certificateRepo: ICertificateRepository;
  userRepo: UserRepository;
  courseRepo: CourseRepository;
}

export class AdminListCertificates {
  constructor(private readonly deps: AdminListCertificatesDeps) {}

  async execute(input: AdminListCertificatesInput): Promise<AdminListCertificatesResult> {
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, input.pageSize ?? DEFAULT_PAGE_SIZE));
    let requestedPage = Math.max(1, input.page ?? 1);

    let listResult = await this.deps.certificateRepo.listPaged({
      status: input.status,
      search: input.search,
      page: requestedPage,
      pageSize,
    });
    if (!listResult.ok) {
      return Result.err(listResult.error);
    }

    // A page past the last one comes back empty. Serve the last page
    // instead, so a stale ?page=999 link still shows rows.
    const totalCount = listResult.value.totalCount;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    if (totalCount > 0 && requestedPage > totalPages) {
      requestedPage = totalPages;
      listResult = await this.deps.certificateRepo.listPaged({
        status: input.status,
        search: input.search,
        page: requestedPage,
        pageSize,
      });
      if (!listResult.ok) {
        return Result.err(listResult.error);
      }
    }

    const certificates = listResult.value.rows;
    const userIds = Array.from(new Set(certificates.map((c) => c.userId)));
    const courseIds = Array.from(new Set(certificates.map((c) => c.courseId)));

    const users = new Map<string, User>();
    for (const userId of userIds) {
      const r = await this.deps.userRepo.findById(userId);
      if (!r.ok) {
        return Result.err({ kind: "user_error", message: String(r.error.kind) });
      }
      if (r.value) users.set(userId, r.value);
    }

    const courses = new Map<string, Course>();
    for (const courseId of courseIds) {
      const r = await this.deps.courseRepo.findById(courseId);
      if (!r.ok) {
        return Result.err({ kind: "course_error", message: String(r.error.kind) });
      }
      if (r.value) courses.set(courseId, r.value);
    }

    // The tab counts are read from counts, not from extra full list
    // reads. A failing count query must not take the page down.
    const countsResult = await this.deps.certificateRepo.countByStatus();
    const counts = countsResult.ok ? countsResult.value : null;

    return Result.ok({
      certificates,
      users,
      courses,
      totalCount: listResult.value.totalCount,
      page: requestedPage,
      pageSize,
      counts,
    });
  }
}
