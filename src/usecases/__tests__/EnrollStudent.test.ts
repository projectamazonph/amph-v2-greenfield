import { describe, it, expect, vi, beforeEach } from "vitest";
import { Result } from "@/domain/shared/Result";
import { EnrollStudent } from "@/usecases/EnrollStudent";
import type { UserRepository } from "@/ports/repositories/UserRepository";
import type { CourseRepository } from "@/ports/repositories/CourseRepository";
import type { IEnrollmentRepository } from "@/ports/repositories/IEnrollmentRepository";
import type { IPrerequisiteRepository } from "@/ports/repositories/IPrerequisiteRepository";
import type { User } from "@/domain/entities/User";
import type { Course } from "@/domain/entities/Course";

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "user_01",
    email: "alice@example.com",
    firstName: "Alice",
    lastName: "V.",
    role: "STUDENT",
    subscriptionTier: "FREE",
    verificationStatus: "VERIFIED",
    enrolledCourseIds: [],
    createdAt: new Date(),
    ...overrides,
  } as User;
}

function makeCourse(overrides: Partial<Course> = {}): Course {
  return {
    id: "course_01",
    slug: "test-course",
    title: "Test Course",
    tagline: "A test course",
    description: "Description",
    price: { minor: 1000, currency: "PHP" } as Course["price"],
    curriculum: { sections: [] } as Course["curriculum"],
    coverImage: null,
    isFeatured: false,
    displayOrder: 0,
    status: "PUBLISHED",
    courseTier: "STARTER",
    previewLessonCount: 1,
    createdAt: new Date(),
    ...overrides,
  } as Course;
}

describe("EnrollStudent", () => {
  let mockUserRepo: UserRepository;
  let mockCourseRepo: CourseRepository;
  let mockEnrollmentRepo: IEnrollmentRepository;
  let mockPrerequisiteRepo: IPrerequisiteRepository;
  let useCase: EnrollStudent;
  let idCounter = 0;

  const USER_ID = "user_01";
  const COURSE_ID = "course_01";

  beforeEach(() => {
    mockUserRepo = {
      findById: vi.fn(),
      findByEmail: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      emailExists: vi.fn(),
      getPasswordHash: vi.fn(),
      updateTotalXp: vi.fn(),
      listAll: vi.fn(),
      countByRole: vi.fn(),
      list: vi.fn(),
      getTwoFactorSecret: vi.fn(),
      setTwoFactorSecret: vi.fn(),
      anonymizeAndDelete: vi.fn(),
      findByIds: vi.fn(),
      recordLoginAttempt: vi.fn(),
      markWelcomeCompleted: vi.fn(),
      resetWelcome: vi.fn(),
      recordDiagnostic: vi.fn(),
      getLatestDiagnostic: vi.fn(),
    };
    mockCourseRepo = {
      findById: vi.fn(),
      findBySlug: vi.fn(),
      listPublished: vi.fn(),
      listAll: vi.fn(),
      count: vi.fn(),
      // STORY-048a: admin CRUD methods (unused by this test)
      create: vi.fn(),
      update: vi.fn(),
      archive: vi.fn(),
    };
    mockEnrollmentRepo = {
      findByUserIdAndCourseId: vi.fn(),
      create: vi.fn(),
      findByUserId: vi.fn(),
      findByCourseId: vi.fn(),
      countByStatus: vi.fn(),
      findById: vi.fn(),
      update: vi.fn(),
    };
    mockPrerequisiteRepo = {
      create: vi.fn(),
      findRule: vi.fn(),
      listByCourseId: vi.fn().mockResolvedValue(Result.ok([])),
      update: vi.fn(),
    };
    useCase = new EnrollStudent({
      userRepo: mockUserRepo,
      courseRepo: mockCourseRepo,
      enrollmentRepo: mockEnrollmentRepo,
      prerequisiteRepo: mockPrerequisiteRepo,
      orderRepo: {
        create: vi.fn(),
        findById: vi.fn(),
        findByPaymongoPaymentId: vi.fn(),
        findByUserId: vi.fn(),
        listAll: vi.fn(),
        listRefundRequests: vi.fn(),
        sumPaidTotalMinor: vi.fn(),
        countRefundRequests: vi.fn(),
        update: vi.fn(),
        findPaidForUserAndCourse: vi.fn(),
        listPaginated: vi.fn(),
      },
      idGen: { newId: () => `enrol_${++idCounter}` },
    });
  });

  // ── happy path ─────────────────────────────────────────────

  it("returns enrollment on success", async () => {
    const user = makeUser();
    const course = makeCourse();

    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.ok(user));
    vi.mocked(mockCourseRepo.findById).mockResolvedValue(Result.ok(course));
    vi.mocked(mockEnrollmentRepo.findByUserIdAndCourseId).mockResolvedValue(null);
    vi.mocked(mockEnrollmentRepo.create).mockResolvedValue(
      Result.ok({
        id: "enrol_1",
        userId: USER_ID,
        courseId: COURSE_ID,
        status: "active" as const,
        source: "direct" as const,
        couponCode: null,
        couponDiscount: null,
        createdAt: new Date(),
        completedLessonIds: [] as string[],
        lastLessonId: null,
        progressPercent: 0,
        markLessonComplete: vi.fn(),
      }),
    );
    vi.mocked(mockUserRepo.update).mockResolvedValue(Result.ok(user));

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: COURSE_ID,
      entitlement: "admin_grant",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.id).toBe("enrol_1");
    expect(result.value.userId).toBe(USER_ID);
    expect(result.value.courseId).toBe(COURSE_ID);
  });

  it("creates enrollment with affiliate source", async () => {
    const user = makeUser();
    const course = makeCourse();

    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.ok(user));
    vi.mocked(mockCourseRepo.findById).mockResolvedValue(Result.ok(course));
    vi.mocked(mockEnrollmentRepo.findByUserIdAndCourseId).mockResolvedValue(null);
    vi.mocked(mockEnrollmentRepo.create).mockResolvedValue(
      Result.ok({
        id: "enrol_1",
        userId: USER_ID,
        courseId: COURSE_ID,
        status: "active" as const,
        source: "affiliate" as const,
        couponCode: null,
        couponDiscount: null,
        createdAt: new Date(),
        completedLessonIds: [] as string[],
        lastLessonId: null,
        progressPercent: 0,
        markLessonComplete: vi.fn(),
      }),
    );
    vi.mocked(mockUserRepo.update).mockResolvedValue(Result.ok(user));

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: COURSE_ID,
      source: "affiliate",
      entitlement: "admin_grant",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.source).toBe("affiliate");
  });

  it("creates a progress enrollment when the subscription satisfies the course tier", async () => {
    vi.mocked(mockUserRepo.findById).mockResolvedValue(
      Result.ok(makeUser({ subscriptionTier: "PRO" })),
    );
    vi.mocked(mockCourseRepo.findById).mockResolvedValue(
      Result.ok(makeCourse({ courseTier: "PRO" })),
    );
    vi.mocked(mockEnrollmentRepo.findByUserIdAndCourseId).mockResolvedValue(null);
    vi.mocked(mockEnrollmentRepo.create).mockImplementation(async (enrollment) =>
      Result.ok(enrollment),
    );

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: COURSE_ID,
      entitlement: "subscription",
      source: "subscription",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.source).toBe("subscription");
  });

  it("rejects subscription enrollment when the tier is too low", async () => {
    vi.mocked(mockUserRepo.findById).mockResolvedValue(
      Result.ok(makeUser({ subscriptionTier: "STARTER" })),
    );
    vi.mocked(mockCourseRepo.findById).mockResolvedValue(
      Result.ok(makeCourse({ courseTier: "PRO" })),
    );

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: COURSE_ID,
      entitlement: "subscription",
      source: "subscription",
    });

    expect(result).toEqual(Result.err({ kind: "paid_no_entitlement" }));
    expect(mockEnrollmentRepo.create).not.toHaveBeenCalled();
  });

  // ── error cases ──────────────────────────────────────────

  it("returns user_not_found when user does not exist", async () => {
    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.err({ kind: "not_found" }));

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: COURSE_ID,
      entitlement: "admin_grant",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("user_not_found");
  });

  it("returns course_not_found when course does not exist", async () => {
    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.ok(makeUser()));
    vi.mocked(mockCourseRepo.findById).mockResolvedValue(Result.err({ kind: "not_found" }));

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: COURSE_ID,
      entitlement: "admin_grant",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("course_not_found");
  });

  it("returns course_not_published when course is DRAFT", async () => {
    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.ok(makeUser()));
    vi.mocked(mockCourseRepo.findById).mockResolvedValue(
      Result.ok(makeCourse({ status: "DRAFT" })),
    );

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: COURSE_ID,
      entitlement: "admin_grant",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("course_not_published");
  });

  it("returns course_not_published when course is ARCHIVED", async () => {
    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.ok(makeUser()));
    vi.mocked(mockCourseRepo.findById).mockResolvedValue(
      Result.ok(makeCourse({ status: "ARCHIVED" })),
    );

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: COURSE_ID,
      entitlement: "admin_grant",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("course_not_published");
  });

  it("returns already_enrolled when enrollment record exists in DB", async () => {
    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.ok(makeUser()));
    vi.mocked(mockCourseRepo.findById).mockResolvedValue(Result.ok(makeCourse()));
    vi.mocked(mockEnrollmentRepo.findByUserIdAndCourseId).mockResolvedValue({
      id: "existing_enroll",
      userId: USER_ID,
      courseId: COURSE_ID,
      status: "active" as const,
      source: "direct" as const,
      couponCode: null,
      couponDiscount: null,
      createdAt: new Date(),
      completedLessonIds: [] as string[],
      lastLessonId: null,
      progressPercent: 0,
      markLessonComplete: vi.fn(),
    });

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: COURSE_ID,
      entitlement: "admin_grant",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("already_enrolled");
  });

  it("returns already_enrolled when DB unique constraint violated on create", async () => {
    const user = makeUser();
    const course = makeCourse();

    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.ok(user));
    vi.mocked(mockCourseRepo.findById).mockResolvedValue(Result.ok(course));
    vi.mocked(mockEnrollmentRepo.findByUserIdAndCourseId).mockResolvedValue(null);
    vi.mocked(mockEnrollmentRepo.create).mockResolvedValue(
      Result.err({ kind: "already_enrolled" }),
    );

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: COURSE_ID,
      entitlement: "admin_grant",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("already_enrolled");
  });

  // ── P1-01 prerequisite gate ────────────────────────────────

  function makeEnrollmentFixture(courseId: string, completedLessonIds: string[]) {
    return {
      id: `enroll_${courseId}`,
      userId: USER_ID,
      courseId,
      status: "active" as const,
      source: "direct" as const,
      couponCode: null,
      couponDiscount: null,
      createdAt: new Date(),
      completedLessonIds,
      lastLessonId: null,
      progressPercent: 0,
      markLessonComplete: vi.fn(),
    };
  }

  function mockCourseLookup(courses: Record<string, Course>) {
    vi.mocked(mockCourseRepo.findById).mockImplementation(async (id: string) => {
      const course = courses[id];
      if (!course) return Result.err({ kind: "not_found" });
      return Result.ok(course);
    });
  }

  it("returns prerequisite_not_met when the required course is incomplete", async () => {
    const courseA = makeCourse({
      id: "course-a",
      curriculum: {
        sections: [
          {
            id: "s1",
            title: "Section 1",
            lessons: [
              { id: "a-l1", title: "A1", type: "TEXT", content: "" },
              { id: "a-l2", title: "A2", type: "TEXT", content: "" },
            ],
          },
        ],
      },
    });
    const courseB = makeCourse({
      id: "course-b",
      price: { minor: 0, currency: "PHP" } as Course["price"],
    });
    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.ok(makeUser()));
    mockCourseLookup({ "course-a": courseA, "course-b": courseB });
    vi.mocked(mockPrerequisiteRepo.listByCourseId).mockResolvedValue(
      Result.ok([
        {
          id: "prereq-1",
          courseId: "course-b",
          requiresCourseId: "course-a",
          requiresLessonId: null,
          createdAt: new Date(),
          deletedAt: null,
          createdById: "admin-1",
          updatedById: "admin-1",
        },
      ]),
    );
    vi.mocked(mockEnrollmentRepo.findByUserId).mockResolvedValue(
      Result.ok([makeEnrollmentFixture("course-a", ["a-l1"])]),
    );
    vi.mocked(mockEnrollmentRepo.findByUserIdAndCourseId).mockResolvedValue(null);

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: "course-b",
      entitlement: "free",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toEqual({
      kind: "prerequisite_not_met",
      requiresCourseId: "course-a",
      requiresLessonId: null,
    });
  });

  it("enrolls when the required course is complete", async () => {
    const courseA = makeCourse({
      id: "course-a",
      curriculum: {
        sections: [
          {
            id: "s1",
            title: "Section 1",
            lessons: [{ id: "a-l1", title: "A1", type: "TEXT", content: "" }],
          },
        ],
      },
    });
    const courseB = makeCourse({
      id: "course-b",
      price: { minor: 0, currency: "PHP" } as Course["price"],
    });
    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.ok(makeUser()));
    mockCourseLookup({ "course-a": courseA, "course-b": courseB });
    vi.mocked(mockPrerequisiteRepo.listByCourseId).mockResolvedValue(
      Result.ok([
        {
          id: "prereq-1",
          courseId: "course-b",
          requiresCourseId: "course-a",
          requiresLessonId: null,
          createdAt: new Date(),
          deletedAt: null,
          createdById: "admin-1",
          updatedById: "admin-1",
        },
      ]),
    );
    vi.mocked(mockEnrollmentRepo.findByUserId).mockResolvedValue(
      Result.ok([makeEnrollmentFixture("course-a", ["a-l1"])]),
    );
    vi.mocked(mockEnrollmentRepo.findByUserIdAndCourseId).mockResolvedValue(null);
    vi.mocked(mockEnrollmentRepo.create).mockImplementation(async (e) => Result.ok(e));

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: "course-b",
      entitlement: "free",
    });

    expect(result.ok).toBe(true);
  });

  it("enrolls on a lesson-scoped rule when the lesson is complete", async () => {
    const courseB = makeCourse({
      id: "course-b",
      price: { minor: 0, currency: "PHP" } as Course["price"],
    });
    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.ok(makeUser()));
    mockCourseLookup({ "course-b": courseB });
    vi.mocked(mockPrerequisiteRepo.listByCourseId).mockResolvedValue(
      Result.ok([
        {
          id: "prereq-1",
          courseId: "course-b",
          requiresCourseId: "course-a",
          requiresLessonId: "a-l1",
          createdAt: new Date(),
          deletedAt: null,
          createdById: "admin-1",
          updatedById: "admin-1",
        },
      ]),
    );
    vi.mocked(mockEnrollmentRepo.findByUserId).mockResolvedValue(
      Result.ok([makeEnrollmentFixture("course-a", ["a-l1"])]),
    );
    vi.mocked(mockEnrollmentRepo.findByUserIdAndCourseId).mockResolvedValue(null);
    vi.mocked(mockEnrollmentRepo.create).mockImplementation(async (e) => Result.ok(e));

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: "course-b",
      entitlement: "free",
    });

    expect(result.ok).toBe(true);
  });

  it("admin_grant bypasses an unmet prerequisite", async () => {
    const courseB = makeCourse({ id: "course-b" });
    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.ok(makeUser()));
    mockCourseLookup({ "course-b": courseB });
    vi.mocked(mockPrerequisiteRepo.listByCourseId).mockResolvedValue(
      Result.ok([
        {
          id: "prereq-1",
          courseId: "course-b",
          requiresCourseId: "course-a",
          requiresLessonId: null,
          createdAt: new Date(),
          deletedAt: null,
          createdById: "admin-1",
          updatedById: "admin-1",
        },
      ]),
    );
    vi.mocked(mockEnrollmentRepo.findByUserIdAndCourseId).mockResolvedValue(null);
    vi.mocked(mockEnrollmentRepo.create).mockImplementation(async (e) => Result.ok(e));

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: "course-b",
      entitlement: "admin_grant",
    });

    expect(result.ok).toBe(true);
    expect(vi.mocked(mockEnrollmentRepo.findByUserId).mock.calls).toHaveLength(0);
  });

  it("returns db_error when the rule list fails", async () => {
    const courseB = makeCourse({
      id: "course-b",
      price: { minor: 0, currency: "PHP" } as Course["price"],
    });
    vi.mocked(mockUserRepo.findById).mockResolvedValue(Result.ok(makeUser()));
    mockCourseLookup({ "course-b": courseB });
    vi.mocked(mockPrerequisiteRepo.listByCourseId).mockResolvedValue(
      Result.err({ kind: "db_error", message: "boom" }),
    );

    const result = await useCase.execute({
      userId: USER_ID,
      courseId: "course-b",
      entitlement: "free",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toEqual({ kind: "db_error", message: "boom" });
  });
});
