/**
 * InMemoryEnrollmentRepository.countByStatus.test.ts: the aggregate
 * that backs the admin dashboard's "active enrollments" tile.
 *
 * The fake has to honour the same postcondition as
 * PrismaEnrollmentRepository.countByStatus(): only the rows whose
 * status is exactly the argument are counted.
 */

import { describe, it, expect } from "vitest";
import { InMemoryEnrollmentRepository } from "@/infra/repositories/InMemoryEnrollmentRepository";
import type { Enrollment } from "@/domain/entities/Enrollment";

function makeEnrollment(id: string, userId: string, courseId: string): Enrollment {
  return {
    id,
    userId,
    courseId,
    status: "active",
    source: "direct",
    couponCode: null,
    couponDiscount: null,
    createdAt: new Date(),
    completedLessonIds: [],
    lastLessonId: null,
    progressPercent: 0,
    markLessonComplete: () => undefined,
  };
}

describe("InMemoryEnrollmentRepository.countByStatus", () => {
  it("counts only the enrollments with the given status", async () => {
    const repo = new InMemoryEnrollmentRepository();
    await repo.create(makeEnrollment("e1", "u1", "c1"));
    await repo.create(makeEnrollment("e2", "u1", "c2"));
    await repo.create(makeEnrollment("e3", "u2", "c1"));

    const cancelled = makeEnrollment("e4", "u2", "c2");
    await repo.create(cancelled);
    await repo.update({ ...cancelled, status: "cancelled" });

    const active = await repo.countByStatus("active");
    const cancelledCount = await repo.countByStatus("cancelled");

    expect(active.ok).toBe(true);
    if (!active.ok) return;
    expect(active.value).toBe(3);
    expect(cancelledCount.ok).toBe(true);
    if (!cancelledCount.ok) return;
    expect(cancelledCount.value).toBe(1);
  });

  it("returns 0 when no enrollment holds the status", async () => {
    const repo = new InMemoryEnrollmentRepository();

    const result = await repo.countByStatus("active");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(0);
  });
});
