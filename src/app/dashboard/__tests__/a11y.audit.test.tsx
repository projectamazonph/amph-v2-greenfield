// @vitest-environment jsdom
/// <reference types="@testing-library/jest-dom" />

import "vitest-axe/extend-expect";

import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.unmock("@/components/student/StudentSidebar");

const mockRequireAuth = vi.fn();
const mockEnrollments = vi.fn();
const mockCourseFindById = vi.fn();
const mockUserFindById = vi.fn();
const mockXpFindByUserId = vi.fn();
const mockXpSumForUser = vi.fn();
const mockXpFindRecent = vi.fn();
// Simgrid Task 9: dashboard now mounts <PracticeProgressCard /> which calls
// container.getBestSimgridScore.execute({ userId, simulatorId }). Stub it
// here so the audit's render of the page resolves to the dashboard DOM
// instead of crashing on an undefined port.
const mockGetBestSimgridScore = vi.fn();
// LEARN-053: the dashboard now also calls
// container.getLearningHomeSummary.execute(...) to render the learning home
// card. Stub it here; the default below resolves to a failed read, which hides
// the card and keeps this audit on the dashboard's existing surface.
const mockGetLearningHomeSummary = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireAuth: () => mockRequireAuth(),
}));

vi.mock("@/composition/container", () => ({
  buildContainer: () => ({
    enrollmentRepo: { findByUserId: mockEnrollments },
    courseRepo: { findById: mockCourseFindById },
    // STORY-146 / Task 10: the dashboard now also calls `userRepo.findById`
    // to decide whether to render the NewUserDashboard first-run variant.
    userRepo: {
      findById: mockUserFindById,
      getLatestDiagnostic: async () => ({ ok: true, value: null }),
      recordDiagnostic: vi.fn(),
    },
    // STORY-157: hero-stats strip reads XP totals via xpEventRepo.
    xpEventRepo: {
      findByUserId: mockXpFindByUserId,
      sumForUser: mockXpSumForUser,
      findRecentByUserId: mockXpFindRecent,
    },
    // Simgrid Task 9: PracticeProgressCard on the dashboard calls
    // getBestSimgridScore.execute({ userId, simulatorId }) once per
    // simulator. Stub with a "no attempts" payload so the card renders
    // a row of "Not started" without crashing the dashboard render.
    getBestSimgridScore: { execute: mockGetBestSimgridScore },
    getLearningHomeSummary: { execute: mockGetLearningHomeSummary },
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  usePathname: () => "/dashboard",
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/components/student/CourseCover", () => ({
  CourseCover: ({ title }: { title: string }) => <div aria-label={`${title} cover`} role="img" />,
}));

// Simgrid Task 9: PracticeProgressCard is an async server component � calling
// it inside JSX in jsdom makes it "an async Client Component", which React 19
// rejects. Replace it with a sync stub that renders the same landmark
// surface so the dashboard's render succeeds and the audit can scan the
// resulting DOM. The card's own contract is covered by its dedicated test
// (`src/components/practice/__tests__/PracticeProgressCard.test.tsx`); here
// we just need the dashboard to mount it cleanly.
vi.mock("@/components/practice/PracticeProgressCard", () => ({
  PracticeProgressCard: () => (
    <section aria-labelledby="practice-progress-heading">
      <h2 id="practice-progress-heading">Practice progress</h2>
    </section>
  ),
}));

import DashboardPage from "../page";
import { StudentSidebar } from "@/components/student/StudentSidebar";

function makeUser() {
  return {
    id: "user_01",
    email: "student@example.com",
    firstName: "Student",
    lastName: "Example",
    role: "STUDENT",
    subscriptionTier: "FREE",
    verificationStatus: "VERIFIED",
    enrolledCourseIds: [],
    createdAt: new Date("2025-01-01"),
    // STORY-146: returning student so the sidebar "?" badge stays out of
    // the audit's a11y scan (only relevant when welcome is incomplete
    // and the account is < 7 days old).
    welcomeCompletedAt: new Date("2025-01-02"),
  };
}

function makeCourse() {
  return {
    id: "course_01",
    slug: "ppc-foundations",
    title: "PPC Foundations",
    tagline: "Build a reliable operating model.",
    description: "A test course.",
    price: { minor: 0, currency: "PHP", formatted: "PHP 0" },
    curriculum: {
      sections: [
        {
          id: "section_01",
          title: "Foundations",
          lessons: [
            {
              id: "lesson_01",
              title: "Account structure",
              type: "TEXT",
              content: { type: "TEXT", body: "Body" },
            },
          ],
        },
      ],
    },
    coverImage: null,
    isFeatured: false,
    displayOrder: 0,
    status: "PUBLISHED",
    courseTier: "STARTER",
    previewLessonCount: 1,
    createdAt: new Date("2025-01-01"),
  };
}

function makeEnrollment(overrides: Record<string, unknown> = {}) {
  return {
    id: "enrollment_01",
    userId: "user_01",
    courseId: "course_01",
    status: "active",
    source: "direct",
    couponCode: null,
    couponDiscount: null,
    createdAt: new Date("2025-01-02"),
    completedLessonIds: [],
    lastLessonId: null,
    progressPercent: 0,
    ...overrides,
  };
}

describe("student dashboard accessibility audit", () => {
  beforeEach(() => {
    mockRequireAuth.mockReset();
    mockEnrollments.mockReset();
    mockCourseFindById.mockReset();
    mockUserFindById.mockReset();
    mockXpFindByUserId.mockReset();
    mockXpSumForUser.mockReset();
    mockXpFindRecent.mockReset();
    mockGetBestSimgridScore.mockReset();
    mockGetLearningHomeSummary.mockReset();
    // LEARN-053: default to a failed summary read so the learning home section
    // is hidden and the existing dashboard a11y surface stays unchanged.
    mockGetLearningHomeSummary.mockResolvedValue({
      ok: false,
      error: { code: "unavailable", message: "stubbed" },
    });
    mockRequireAuth.mockResolvedValue(makeUser());
    // Default: freshly-fetched user has already completed the welcome
    // tour, so the existing dashboard path renders (and not the
    // NewUserDashboard first-run variant, which would change the
    // a11y surface for this audit).
    mockUserFindById.mockResolvedValue({ ok: true, value: makeUser() });
    // STORY-157: default empty XP feed so the hero-stats strip renders
    // gracefully under the a11y audit.
    mockXpFindByUserId.mockResolvedValue({ ok: true, value: [] });
    mockXpSumForUser.mockResolvedValue({ ok: true, value: 0 });
    mockXpFindRecent.mockResolvedValue({ ok: true, value: [] });
    // Simgrid Task 9: default "no attempts" payload so PracticeProgressCard
    // renders its 12 "Not started" rows without each row needing its own stub.
    mockGetBestSimgridScore.mockResolvedValue({ ok: true, value: null });
  });

  it("has no axe violations in the empty dashboard state", async () => {
    mockEnrollments.mockResolvedValue({ ok: true, value: [] });
    const { container } = render(await DashboardPage());

    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations in the enrolled resume state", async () => {
    mockEnrollments.mockResolvedValue({ ok: true, value: [makeEnrollment()] });
    mockCourseFindById.mockResolvedValue({ ok: true, value: makeCourse() });
    const { container } = render(await DashboardPage());

    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations when the real student sidebar is present", async () => {
    mockEnrollments.mockResolvedValue({ ok: true, value: [] });
    const dashboard = await DashboardPage();
    const { container } = render(
      <>
        <StudentSidebar user={makeUser()} />
        {dashboard}
      </>,
    );

    expect(await axe(container)).toHaveNoViolations();
  });

  it("exposes course progress as a named progressbar", async () => {
    mockEnrollments.mockResolvedValue({
      ok: true,
      value: [makeEnrollment({ progressPercent: 25 })],
    });
    mockCourseFindById.mockResolvedValue({ ok: true, value: makeCourse() });
    render(await DashboardPage());

    const progress = screen.getByRole("progressbar", {
      name: "PPC Foundations progress: 25% complete",
    });
    expect(progress).toHaveAttribute("aria-valuemin", "0");
    expect(progress).toHaveAttribute("aria-valuemax", "100");
    expect(progress).toHaveAttribute("aria-valuenow", "25");
  });

  it("keeps the dashboard contrast and motion contracts explicit", () => {
    const css = readFileSync(resolve(__dirname, "../page.module.css"), "utf8");
    expect(css).toMatch(
      /\.continueBtn\s*\{[\s\S]*?background:\s*var\(--accent\);[\s\S]*?color:\s*var\(--accent-ink\);/,
    );
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.progressFill/);
  });

  it("names the dashboard learning sections for landmark navigation", () => {
    const source = readFileSync(resolve(__dirname, "../page.tsx"), "utf8");
    expect(source).toContain('aria-labelledby="continue-learning-section-title"');
    expect(source).toContain('id="continue-learning-section-title"');
    expect(source).toContain('aria-labelledby="my-courses-title"');
    expect(source).toContain('aria-labelledby="quick-actions-title"');
  });

  // Simgrid Task 9 (Task 14: renamed to "Practice progress"): lock the
  // dashboard's "Practice progress" landmark so a future mount
  // regression (e.g. accidentally removing the section or dropping the
  // labelledby) trips a test rather than silently regressing the
  // landmark surface.
  it("exposes the Practice progress landmark on the rendered dashboard", async () => {
    mockEnrollments.mockResolvedValue({ ok: true, value: [] });
    render(await DashboardPage());

    expect(screen.getByRole("region", { name: "Practice progress" })).toBeDefined();
  });

  it("provides a visible focus contract for all dashboard action paths", () => {
    const css = readFileSync(resolve(__dirname, "../page.module.css"), "utf8");
    expect(css).toMatch(/\.card:focus-visible,[\s\S]*?\.quickBtn:focus-visible/);
    expect(css).toMatch(/outline:\s*2px solid var\(--accent\)/);
    expect(css).toMatch(/outline-offset:\s*2px/);
  });

  it("documents reduced-motion coverage for the shared mobile navigation", () => {
    const sidebarCss = readFileSync(
      resolve(process.cwd(), "src/components/student/StudentSidebar.module.css"),
      "utf8",
    );
    const toggleCss = readFileSync(
      resolve(process.cwd(), "src/components/ui/MobileNavToggle.module.css"),
      "utf8",
    );
    expect(sidebarCss).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    expect(toggleCss).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  });
});
