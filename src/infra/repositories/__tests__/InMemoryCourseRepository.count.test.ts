/**
 * InMemoryCourseRepository.count.test.ts: the aggregate that backs the
 * admin dashboard's "total courses" tile.
 *
 * The fake has to honour the same postcondition as
 * PrismaCourseRepository.count(): every course counts, whatever its
 * status.
 */

import { describe, it, expect } from "vitest";
import { InMemoryCourseRepository } from "@/infra/repositories/InMemoryCourseRepository";
import type { Course } from "@/domain/entities/Course";

function makeCourse(id: string, status: Course["status"] = "PUBLISHED"): Course {
  return {
    id,
    slug: id,
    title: `Course ${id}`,
    tagline: "",
    description: "",
    price: { amountInCentavos: 0, currency: "PHP" },
    curriculum: { sections: [] },
    coverImage: null,
    isFeatured: false,
    displayOrder: 0,
    status,
    courseTier: "STARTER",
    previewLessonCount: 0,
    createdAt: new Date(),
  } as unknown as Course;
}

describe("InMemoryCourseRepository.count", () => {
  it("counts every course whatever its status", async () => {
    const repo = new InMemoryCourseRepository();
    repo.seed([
      makeCourse("c1", "PUBLISHED"),
      makeCourse("c2", "DRAFT"),
      makeCourse("c3", "ARCHIVED"),
    ]);

    const result = await repo.count();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(3);
  });

  it("returns 0 when there is no course", async () => {
    const repo = new InMemoryCourseRepository();

    const result = await repo.count();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(0);
  });
});
