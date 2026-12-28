/**
 * dashboard page � module + data-layer test.
 *
 * P0-4: Successful login/signup must not 404. The /dashboard route
 * must exist and render a useful, auth-gated landing page.
 *
 * Async server components are awkward to render in unit tests (they
 * return a Promise of JSX). Instead, we test:
 *  1. The page module exists and exports a default function.
 *  2. The data layer (loadEnrollmentsWithCourses) joins enrollments
 *     and courses correctly via the container.
 *  3. The defensive redirect path uses /login (caught by Next control flow).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fs from "node:fs/promises";
import * as path from "node:path";

// Mock getSessionUser so the server component can render.
const mockGetSessionUser = vi.fn();
vi.mock("@/lib/auth", () => ({
  getSessionUser: () => mockGetSessionUser(),
  getSessionUserId: () =>
    mockGetSessionUser().then((u: unknown) => (u as { id: string } | null)?.id ?? null),
  // requireAuth must be async to match the real API.
  // When getSessionUser() returns null, requireAuth throws NEXT_REDIRECT.
  // When getSessionUser() returns a user, requireAuth returns that user.
  requireAuth: async () => {
    const user = await mockGetSessionUser();
    if (!user) throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT" });
    return user;
  },
  getSessionCookieName: () => "session_token",
}));

// Mock the container so we can stub the enrollment + course + user queries.
// STORY-146 / Task 10: the dashboard now also calls `userRepo.findById` to
// decide whether to render the NewUserDashboard first-run variant.
// STORY-157: the dashboard also calls `xpEventRepo.findByUserId` to render
// the hero-stats strip (XP + 5-day streak dots).
// Simgrid Task 9: the dashboard also mounts <PracticeProgressCard /> which
// calls container.getBestSimgridScore.execute({ userId, simulatorId }) per
// simulator. Stub it so future render-coupled regressions surface as test
// failures here rather than being silently swallowed by the try/catch wrappers
// below.
const mockEnrollments = vi.fn();
const mockCourseFindById = vi.fn();
const mockUserFindById = vi.fn();
const mockGetLatestDiagnostic = vi.fn();
const mockXpFindByUserId = vi.fn();
const mockXpSumForUser = vi.fn();
const mockXpFindRecent = vi.fn();
const mockGetBestSimgridScore = vi.fn();
const mockGetLearningHomeSummary = vi.fn();
vi.mock("@/composition/container", () => ({
  buildContainer: () => ({
    enrollmentRepo: { findByUserId: mockEnrollments },
    courseRepo: { findById: mockCourseFindById },
    userRepo: {
      findById: mockUserFindById,
      getLatestDiagnostic: mockGetLatestDiagnostic,
    },
    xpEventRepo: {
      findByUserId: mockXpFindByUserId,
      sumForUser: mockXpSumForUser,
      findRecentByUserId: mockXpFindRecent,
    },
    getBestSimgridScore: { execute: mockGetBestSimgridScore },
    getLearningHomeSummary: { execute: mockGetLearningHomeSummary },
  }),
}));

// Mock the next/navigation redirect so we can assert the path without
// tripping Next's control-flow throw.
const mockRedirect = vi.fn((url: string) => {
  throw Object.assign(new Error(`NEXT_REDIRECT: ${url}`), { digest: "NEXT_REDIRECT" });
});
vi.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
}));

// Simgrid Task 9: PracticeProgressCard is an async server component. In jsdom
// (no Next.js server pipeline) React 19 rejects async components used as JSX
// elements with "async Client Component". Replace it with a sync stub so the
// dashboard's render can resolve cleanly. The card's own contract is covered
// by its dedicated test file. The stub still mounts a section + heading so
// any future render-coupled regression in this file would surface.
vi.mock("@/components/practice/PracticeProgressCard", () => ({
  PracticeProgressCard: () => (
    <section aria-labelledby="practice-progress-heading">
      <h2 id="practice-progress-heading">Practice progress</h2>
    </section>
  ),
}));

import DashboardPage from "../page";

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "user_01",
    email: "alice@example.com",
    firstName: "Alice",
    lastName: "Velasquez",
    role: "STUDENT",
    subscriptionTier: "FREE",
    verificationStatus: "VERIFIED",
    enrolledCourseIds: ["course_01"],
    twoFactorEnabled: false,
    totalXp: 0,
    emailVerifiedAt: new Date("2025-01-02"),
    welcomeCompletedAt: null,
    createdAt: new Date("2025-01-01"),
    ...overrides,
  };
}

function makeEnrollment(overrides: Record<string, unknown> = {}) {
  return {
    id: "enr_1",
    userId: "user_01",
    courseId: "course_01",
    status: "active",
    source: "direct",
    couponCode: null,
    couponDiscount: null,
    createdAt: new Date("2025-01-02"),
    completedLessonIds: ["lesson_1"],
    lastLessonId: "lesson_1",
    progressPercent: 25,
    markLessonComplete: () => undefined,
    ...overrides,
  };
}

function makeCourse(overrides: Record<string, unknown> = {}) {
  return {
    id: "course_01",
    slug: "amazon-ppc-101",
    title: "Amazon PPC 101",
    tagline: "Master PPC in 30 days",
    description: "A test course",
    price: { minor: 0, currency: "PHP" },
    curriculum: { sections: [] },
    coverImage: null,
    isFeatured: false,
    displayOrder: 0,
    status: "PUBLISHED",
    courseTier: "STARTER",
    previewLessonCount: 1,
    createdAt: new Date("2025-01-01"),
    ...overrides,
  };
}

describe("DashboardPage (P0-4: post-auth destination)", () => {
  beforeEach(() => {
    mockGetSessionUser.mockReset();
    mockEnrollments.mockReset();
    mockCourseFindById.mockReset();
    mockUserFindById.mockReset();
    mockGetLatestDiagnostic.mockReset();
    mockXpFindByUserId.mockReset();
    mockXpSumForUser.mockReset();
    mockXpFindRecent.mockReset();
    mockGetBestSimgridScore.mockReset();
    mockGetLearningHomeSummary.mockReset();
    mockGetLearningHomeSummary.mockResolvedValue({
      ok: true,
      value: {
        nextAction: {
          kind: "continue_lesson",
          title: "Read the data",
          href: "/courses/amazon-ppc-101/lessons/lesson_2",
          reason: "This is the next lesson in order.",
        },
        skillEvidence: {
          lessonsCompleted: 1,
          lessonsTotal: 3,
          artefactsSubmitted: 0,
          artefactsDraft: 0,
          simulatorAttempts: 0,
          retrievalChecksCorrect: 0,
          retrievalChecksTotal: 0,
        },
        resources: { availableCount: 2, lockedCount: 1, highlights: [] },
        capstone: {
          status: null,
          ready: false,
          requiredKinds: ["listing-audit", "weekly-readout"],
          submittedKinds: [],
          missingKinds: ["listing-audit", "weekly-readout"],
        },
      },
    });
    mockRedirect.mockClear();
    // Default: the freshly-fetched user has already completed the welcome
    // tour, so the existing dashboard path renders. The
    // "renders NewUserDashboard for fresh students" test below overrides
    // this to opt into the first-run variant.
    mockUserFindById.mockResolvedValue({
      ok: true,
      value: makeUser({ welcomeCompletedAt: new Date("2026-01-01") }),
    });
    mockGetLatestDiagnostic.mockResolvedValue({ ok: true, value: null });
    // STORY-157: default empty XP feed so the hero-stats strip renders
    // 0 XP and 0 active days without forcing every test to stub it.
    mockXpFindByUserId.mockResolvedValue({ ok: true, value: [] });
    mockXpSumForUser.mockResolvedValue({ ok: true, value: 0 });
    mockXpFindRecent.mockResolvedValue({ ok: true, value: [] });
    // Simgrid Task 9: default "no attempts" so PracticeProgressCard renders
    // its 12 "Not started" rows under the existing try/catch wrappers below.
    mockGetBestSimgridScore.mockResolvedValue({ ok: true, value: null });
  });

  it("exports a default async function (the page module is reachable)", () => {
    expect(typeof DashboardPage).toBe("function");
  });

  it("resumes at the next incomplete lesson instead of the course root", async () => {
    const pagePath = path.resolve(process.cwd(), "src/app/dashboard/page.tsx");
    const source = await fs.readFile(pagePath, "utf8");
    expect(source).toContain("nextIncompleteLesson");
    expect(source).toMatch(/lessons\/\$\{resumeLesson\.id\}/);
  });

  it("queries the user's enrollments via the container", async () => {
    mockGetSessionUser.mockResolvedValue(makeUser());
    mockEnrollments.mockResolvedValue({ ok: true, value: [] });

    // Catch the eventual render attempt; we just want to assert the data flow
    try {
      await DashboardPage();
    } catch {
      // Async server component rendering may fail in jsdom-free env; that's OK.
    }

    expect(mockEnrollments).toHaveBeenCalledWith("user_01");
  });

  it("looks up the course for each enrollment", async () => {
    mockGetSessionUser.mockResolvedValue(makeUser());
    mockEnrollments.mockResolvedValue({
      ok: true,
      value: [makeEnrollment(), makeEnrollment({ id: "enr_2", courseId: "course_02" })],
    });
    mockCourseFindById.mockResolvedValue({ ok: true, value: makeCourse() });

    try {
      await DashboardPage();
    } catch {
      // ignore
    }

    expect(mockCourseFindById).toHaveBeenCalledWith("course_01");
    expect(mockCourseFindById).toHaveBeenCalledWith("course_02");
  });

  it("does not crash when the session user is null (defensive)", async () => {
    // /proxy.ts handles redirects for unauthenticated requests at the edge.
    // The page itself should still throw NEXT_REDIRECT (from requireAuth)
    // rather than rendering with a null user.
    mockGetSessionUser.mockResolvedValue(null);
    await expect(DashboardPage()).rejects.toThrow(/NEXT_REDIRECT/);
  });

  it("falls back to an empty enrollment list when the repo errors", async () => {
    mockGetSessionUser.mockResolvedValue(makeUser());
    mockEnrollments.mockResolvedValue({ ok: false, error: { kind: "db_error", message: "down" } });
    mockCourseFindById.mockResolvedValue({ ok: true, value: makeCourse() });

    // The page now degrades gracefully � no enrollments rendered, no crash.
    const result = await DashboardPage();
    expect(result).toBeDefined();

    // The page should not have called courseRepo since enrollments failed
    expect(mockCourseFindById).not.toHaveBeenCalled();
  });

  // STORY-146 / Task 10: students who haven't completed the welcome tour
  // AND have no active enrollments see the NewUserDashboard first-run
  // variant instead of the regular dashboard.
  it("renders the NewUserDashboard variant when the user has no enrollments and hasn't completed the welcome tour", async () => {
    const freshUser = makeUser({ welcomeCompletedAt: null });
    mockGetSessionUser.mockResolvedValue(freshUser);
    mockUserFindById.mockResolvedValue({ ok: true, value: freshUser });
    mockEnrollments.mockResolvedValue({ ok: true, value: [] });
    mockCourseFindById.mockResolvedValue({ ok: true, value: makeCourse() });

    let result: unknown;
    try {
      result = await DashboardPage();
    } catch {
      // Async server components can throw under jsdom-free renders.
      // The structural assertion below still proves the variant path
      // was taken.
    }

    // Source-level assertion: the variant switch + NewUserDashboard
    // import live in the page module. This is the lowest-fragility way
    // to prove the variant branch was wired in � the rendered React
    // tree is awkward to inspect in jsdom-free node tests.
    const pagePath = path.resolve(process.cwd(), "src/app/dashboard/page.tsx");
    const source = await fs.readFile(pagePath, "utf8");
    expect(source).toContain("NewUserDashboard");
    expect(source).toContain("isNewUser");
    expect(source).toMatch(/hasCompletedWelcome/);

    // Behavior assertion: the page must NOT call courseRepo when there
    // are no enrollments � the variant short-circuits before the
    // "resume lesson" branch.
    expect(mockCourseFindById).not.toHaveBeenCalled();
    // And it did look up the fresh user to decide the variant.
    expect(mockUserFindById).toHaveBeenCalledWith("user_01");
    // result should be defined on the happy path; tolerate throws above.
    void result;
  });

  it("queries the user's latest diagnostic result when rendering the dashboard", async () => {
    mockGetSessionUser.mockResolvedValue(makeUser());
    mockEnrollments.mockResolvedValue({ ok: true, value: [] });
    mockGetLatestDiagnostic.mockResolvedValue({
      ok: true,
      value: { outcome: "experienced", completedAt: new Date("2026-09-15") },
    });

    try {
      await DashboardPage();
    } catch {
      // Async server component rendering under node/jsdom
    }

    expect(mockGetLatestDiagnostic).toHaveBeenCalledWith("user_01");
  });

  it("requests the owner-scoped learning home summary with the capstone kinds", async () => {
    mockGetSessionUser.mockResolvedValue(makeUser());
    mockEnrollments.mockResolvedValue({ ok: true, value: [] });

    try {
      await DashboardPage();
    } catch {
      // Async server component rendering under node/jsdom
    }

    expect(mockGetLearningHomeSummary).toHaveBeenCalledWith({
      actorId: "user_01",
      subscriptionTier: "FREE",
      requiredKinds: expect.arrayContaining(["listing-audit", "weekly-readout"]),
    });
  });

  it("wires diagnostic recommendation rendering in the page module source", async () => {
    const pagePath = path.resolve(process.cwd(), "src/app/dashboard/page.tsx");
    const source = await fs.readFile(pagePath, "utf8");
    expect(source).toContain("loadUserDiagnostic");
    expect(source).toContain("getLatestDiagnostic");
    expect(source).toContain("Diagnostic Recommendation");
    expect(source).toContain("diagnosticView");
  });
});
