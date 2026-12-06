/**
 * Tests for ListCatalogCourses.
 *
 * STORY-014. Uses InMemoryCourseRepository + InMemoryModuleRepository +
 * InMemoryLessonRepository to test the use case in isolation.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { ListCatalogCourses } from "@/usecases/ListCatalogCourses";
import { InMemoryCourseRepository } from "@/infra/repositories/InMemoryCourseRepository";
import { InMemoryModuleRepository } from "@/infra/repositories/InMemoryModuleRepository";
import { InMemoryLessonRepository } from "@/infra/repositories/InMemoryLessonRepository";
import { createCourse } from "@/domain/entities/Course";
import { createModule } from "@/domain/entities/Module";
import { createLesson } from "@/domain/entities/Lesson";
import { Result } from "@/domain/shared/Result";
import type { Course } from "@/domain/entities/Course";
import type { Module } from "@/domain/entities/Module";
import type { Lesson } from "@/domain/entities/Lesson";

// ── Test data factories ───────────────────────────────────────────────────────
//
// All test data uses values that pass factory validation so .value is always
// defined. Unwrapping with `!` is safe here — if it fails, the test setup is
// wrong, not the factory.

function makeCourse(
  overrides: Partial<{
    id: string;
    slug: string;
    title: string;
    tagline: string;
    description: string;
    priceMinor: number;
    status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  }> = {},
): Course {
  // createCourse requires a non-empty curriculum (at least one section with at least one lesson)
  const result = createCourse({
    id: overrides.id ?? "test-course-id",
    slug: overrides.slug ?? "test-course",
    title: overrides.title ?? "Test Course",
    tagline: overrides.tagline ?? "",
    description: overrides.description ?? "A test course.",
    priceMinor: overrides.priceMinor ?? 0,
    curriculum: {
      sections: [
        {
          id: "seed-section-1",
          title: "Introduction",
          lessons: [
            { id: "seed-lesson-1", title: "Welcome", type: "TEXT", content: { body: "Welcome!" } },
          ],
        },
      ],
    },
    status: overrides.status ?? "PUBLISHED",
  });
  if (!result.ok) throw new Error(`Test setup error: createCourse failed: ${result.error.kind}`);
  return result.value;
}

function makeModule(
  overrides: Partial<{
    id: string;
    courseId: string;
    title: string;
    displayOrder: number;
  }> = {},
): Module {
  const result = createModule({
    id: overrides.id ?? "test-module-id",
    courseId: overrides.courseId ?? "test-course-id",
    title: overrides.title ?? "Test Module",
    displayOrder: overrides.displayOrder ?? 1,
  });
  if (!result.ok) throw new Error(`Test setup error: createModule failed: ${result.error.kind}`);
  return result.value;
}

function makeLesson(
  overrides: Partial<{
    id: string;
    moduleId: string;
    title: string;
    type: "VIDEO" | "TEXT" | "QUIZ";
    durationMinutes?: number;
    plannedMinutes?: number;
    displayOrder: number;
  }> = {},
): Lesson {
  const type = overrides.type ?? "VIDEO";
  const result = createLesson({
    id: overrides.id ?? "test-lesson-id",
    moduleId: overrides.moduleId ?? "test-module-id",
    title: overrides.title ?? "Test Lesson",
    type,
    content:
      type === "VIDEO"
        ? { durationMinutes: overrides.durationMinutes ?? 5 }
        : type === "TEXT"
          ? { body: "Sample body text." }
          : {
              questions: [{ id: "q1", prompt: "Q1?", options: ["A", "B"], correctOptionIndex: 0 }],
            },
    displayOrder: overrides.displayOrder ?? 1,
    plannedMinutes: overrides.plannedMinutes,
  });
  if (!result.ok) throw new Error(`Test setup error: createLesson failed: ${result.error.kind}`);
  return result.value;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("ListCatalogCourses", () => {
  let courseRepo: InMemoryCourseRepository;
  let moduleRepo: InMemoryModuleRepository;
  let lessonRepo: InMemoryLessonRepository;
  let useCase: ListCatalogCourses;

  beforeEach(() => {
    courseRepo = new InMemoryCourseRepository();
    moduleRepo = new InMemoryModuleRepository();
    lessonRepo = new InMemoryLessonRepository();
    useCase = new ListCatalogCourses({ courseRepo, moduleRepo, lessonRepo });
  });

  // ── Happy path ─────────────────────────────────────────────────────────────

  it("returns published courses enriched with module metadata", async () => {
    const course = makeCourse({
      id: "course-1",
      slug: "ppc-foundations",
      title: "PPC Foundations",
      priceMinor: 499900,
    });
    courseRepo.seed([course]);

    const mod = makeModule({ id: "mod-1", courseId: "course-1", title: "Getting Started" });
    await moduleRepo.create(mod);

    const videoLesson = makeLesson({
      id: "lesson-1",
      moduleId: "mod-1",
      title: "Welcome Video",
      type: "VIDEO",
      durationMinutes: 8,
      displayOrder: 1,
    });
    const textLesson = makeLesson({
      id: "lesson-2",
      moduleId: "mod-1",
      title: "Reading Material",
      type: "TEXT",
      plannedMinutes: 6,
      displayOrder: 2,
    });
    await lessonRepo.create(videoLesson);
    await lessonRepo.create(textLesson);

    const result = await useCase.execute();

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const { courses } = result.value;
    expect(courses).toHaveLength(1);
    expect(courses[0]!.course.id).toBe("course-1");
    expect(courses[0]!.moduleCount).toBe(1);
    expect(courses[0]!.lessonCount).toBe(2);
    expect(courses[0]!.estimatedMinutes).toBe(14); // video + text planned time
    expect(courses[0]!.modules).toHaveLength(1);
    expect(courses[0]!.modules[0]!.title).toBe("Getting Started");
    expect(courses[0]!.modules[0]!.lessonCount).toBe(2);
    expect(courses[0]!.modules[0]!.estimatedMinutes).toBe(14);
  });

  it("returns empty list when no published courses exist", async () => {
    const result = await useCase.execute();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.courses).toHaveLength(0);
  });

  it("excludes non-PUBLISHED courses", async () => {
    const draft = makeCourse({
      id: "draft-course",
      slug: "draft-slug",
      title: "Draft Course",
      status: "DRAFT",
    });
    courseRepo.seed([draft]);

    const result = await useCase.execute();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.courses).toHaveLength(0);
  });

  it("counts video duration across multiple modules", async () => {
    const course = makeCourse({ id: "multi-mod", slug: "multi-mod", title: "Multi Module" });
    courseRepo.seed([course]);

    const mod1 = makeModule({ id: "m1", courseId: "multi-mod", title: "Mod 1" });
    const mod2 = makeModule({ id: "m2", courseId: "multi-mod", title: "Mod 2" });
    await moduleRepo.create(mod1);
    await moduleRepo.create(mod2);

    for (const mod of [mod1, mod2]) {
      for (let i = 0; i < 3; i++) {
        const l = makeLesson({
          id: `${mod.id}-l${i + 1}`,
          moduleId: mod.id,
          title: `Lesson ${i + 1}`,
          type: "VIDEO",
          durationMinutes: 5,
          displayOrder: i + 1,
        });
        await lessonRepo.create(l);
      }
    }

    const result = await useCase.execute();
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.courses[0]!.lessonCount).toBe(6);
    expect(result.value.courses[0]!.estimatedMinutes).toBe(30);
  });

  // ── Error propagation ───────────────────────────────────────────────────────

  it("returns db_error when module repo fails", async () => {
    const course = makeCourse({ id: "err-course", slug: "err-slug", title: "Error Course" });
    courseRepo.seed([course]);

    const stubModuleRepo = Object.assign({}, moduleRepo, {
      findByCourseId: async () => Result.err({ kind: "db_error", message: "Connection lost" }),
    });

    const stubUseCase = new ListCatalogCourses({
      courseRepo,
      moduleRepo: stubModuleRepo as InMemoryModuleRepository,
      lessonRepo,
    });

    const result = await stubUseCase.execute();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("db_error");
    expect((result.error as { message: string }).message).toBe("Connection lost");
  });

  it("returns db_error when lesson repo fails", async () => {
    const course = makeCourse({
      id: "lesson-err",
      slug: "lesson-err",
      title: "Lesson Error Course",
    });
    courseRepo.seed([course]);

    const mod = makeModule({ id: "lesson-err-mod", courseId: "lesson-err", title: "Test Module" });
    await moduleRepo.create(mod);

    const stubLessonRepo = Object.assign({}, lessonRepo, {
      findSummariesByModuleIds: async () => Result.err({ kind: "db_error", message: "DB timeout" }),
    });

    const stubUseCase = new ListCatalogCourses({
      courseRepo,
      moduleRepo,
      lessonRepo: stubLessonRepo as InMemoryLessonRepository,
    });

    const result = await stubUseCase.execute();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("db_error");
    expect((result.error as { message: string }).message).toBe("DB timeout");
  });

  it("handles module with no lessons gracefully", async () => {
    const course = makeCourse({ id: "empty-mod", slug: "empty-mod", title: "Empty Module Course" });
    courseRepo.seed([course]);

    const mod = makeModule({ id: "empty-module", courseId: "empty-mod", title: "Empty Module" });
    await moduleRepo.create(mod);

    const result = await useCase.execute();
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.courses[0]!.lessonCount).toBe(0);
    expect(result.value.courses[0]!.estimatedMinutes).toBe(0);
    expect(result.value.courses[0]!.modules[0]!.lessonCount).toBe(0);
    expect(result.value.courses[0]!.modules[0]!.estimatedMinutes).toBe(0);
  });

  // ── Per-course degradation ─────────────────────────────────────────────
  //
  // A single unreadable row used to blank the entire catalog: the corrupt
  // Module row for ppc-foundations took /courses down in production while
  // the other two courses were fine. Enrichment must fail per course.

  it("drops only the course whose modules fail to load", async () => {
    const good = makeCourse({ id: "good-course", slug: "good-course", title: "Good Course" });
    const bad = makeCourse({ id: "bad-course", slug: "bad-course", title: "Bad Course" });
    courseRepo.seed([good, bad]);

    const mod = makeModule({ id: "good-mod", courseId: "good-course", title: "Good Module" });
    await moduleRepo.create(mod);

    const stubModuleRepo = Object.assign({}, moduleRepo, {
      findByCourseId: async (courseId: string) =>
        courseId === "bad-course"
          ? Result.err({ kind: "db_error", message: "corrupt module row" })
          : moduleRepo.findByCourseId(courseId),
    });

    const stubUseCase = new ListCatalogCourses({
      courseRepo,
      moduleRepo: stubModuleRepo as InMemoryModuleRepository,
      lessonRepo,
    });

    const result = await stubUseCase.execute();
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.courses.map((c) => c.course.id)).toEqual(["good-course"]);
    expect(result.value.skipped).toEqual(["bad-course"]);
  });

  it("drops only the course whose lessons fail to load", async () => {
    const good = makeCourse({ id: "lesson-good", slug: "lesson-good", title: "Good" });
    const bad = makeCourse({ id: "lesson-bad", slug: "lesson-bad", title: "Bad" });
    courseRepo.seed([good, bad]);

    await moduleRepo.create(
      makeModule({ id: "lesson-good-mod", courseId: "lesson-good", title: "Module A" }),
    );
    await moduleRepo.create(
      makeModule({ id: "lesson-bad-mod", courseId: "lesson-bad", title: "Module B" }),
    );

    const stubLessonRepo = Object.assign({}, lessonRepo, {
      findSummariesByModuleIds: async (moduleIds: readonly string[]) =>
        moduleIds.includes("lesson-bad-mod")
          ? Result.err({ kind: "db_error", message: "DB timeout" })
          : lessonRepo.findSummariesByModuleIds(moduleIds),
    });

    const stubUseCase = new ListCatalogCourses({
      courseRepo,
      moduleRepo,
      lessonRepo: stubLessonRepo as InMemoryLessonRepository,
    });

    const result = await stubUseCase.execute();
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.courses.map((c) => c.course.id)).toEqual(["lesson-good"]);
    expect(result.value.skipped).toEqual(["lesson-bad"]);
  });

  it("still returns db_error when every course fails to load", async () => {
    courseRepo.seed([
      makeCourse({ id: "all-bad-1", slug: "all-bad-1", title: "One" }),
      makeCourse({ id: "all-bad-2", slug: "all-bad-2", title: "Two" }),
    ]);

    const stubModuleRepo = Object.assign({}, moduleRepo, {
      findByCourseId: async () => Result.err({ kind: "db_error", message: "Connection lost" }),
    });

    const stubUseCase = new ListCatalogCourses({
      courseRepo,
      moduleRepo: stubModuleRepo as InMemoryModuleRepository,
      lessonRepo,
    });

    const result = await stubUseCase.execute();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("db_error");
    expect((result.error as { message: string }).message).toBe("Connection lost");
  });

  it("reads each course's lessons in one batched call", async () => {
    const course = makeCourse({ id: "batch-course", slug: "batch-course", title: "Batch" });
    courseRepo.seed([course]);
    await moduleRepo.create(
      makeModule({ id: "batch-mod-1", courseId: "batch-course", title: "Module A" }),
    );
    await moduleRepo.create(
      makeModule({ id: "batch-mod-2", courseId: "batch-course", title: "Module B" }),
    );

    const calls: string[][] = [];
    const spyRepo = Object.assign({}, lessonRepo, {
      findSummariesByModuleIds: async (ids: readonly string[]) => {
        calls.push([...ids]);
        return lessonRepo.findSummariesByModuleIds(ids);
      },
    });

    const spyUseCase = new ListCatalogCourses({
      courseRepo,
      moduleRepo,
      lessonRepo: spyRepo as InMemoryLessonRepository,
    });

    const result = await spyUseCase.execute();
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.sort()).toEqual(["batch-mod-1", "batch-mod-2"]);
  });

  it("does not report skipped courses when everything loads", async () => {
    courseRepo.seed([makeCourse({ id: "clean", slug: "clean", title: "Clean" })]);
    await moduleRepo.create(
      makeModule({ id: "clean-mod", courseId: "clean", title: "Clean Module" }),
    );

    const result = await useCase.execute();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.skipped).toBeUndefined();
  });
});
