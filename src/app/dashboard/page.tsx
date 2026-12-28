/**
 * /dashboard — authenticated student dashboard.
 *
 * P0-4 fix: this route did not exist; signup/login redirects to
 * /dashboard 404'd. Now it does, and it lists the user's active
 * enrollments with their progress.
 *
 * The /proxy.ts already redirects unauthenticated users from
 * /dashboard to /login. This page assumes `getSessionUser()`
 * returns a non-null user.
 */

import type { Metadata } from "next";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { loadDiagnosticManifest } from "@/lib/diagnostic";
import { buildContainer } from "@/composition/container";
import { requireAuth } from "@/lib/auth";
import { StudentShell } from "@/components/student/StudentShell";
import { NewUserDashboard } from "@/components/student/NewUserDashboard";
import { DashboardHeroStats } from "@/components/student/DashboardHeroStats";
import { PracticeProgressCard } from "@/components/practice/PracticeProgressCard";
import { nextIncompleteLesson } from "@/app/courses/[slug]/lessons/getLessonData";
import { CourseCover } from "@/components/student/CourseCover";
import { hasCompletedWelcome } from "@/domain/entities/User";
import { loadCapstoneManifest } from "@/lib/capstone";
import { LearningHomeCard } from "@/components/student/LearningHomeCard";
import type { Course } from "@/domain/entities/Course";
import type { Enrollment } from "@/domain/entities/Enrollment";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Dashboard | Project Amazon PH Academy",
};

export const dynamic = "force-dynamic";

interface CourseWithEnrollment {
  course: Course;
  enrollment: Enrollment;
}

interface HeroStats {
  totalXp: number;
  activeDaysOutOfFive: number;
}

async function loadEnrollmentsWithCourses(userId: string): Promise<CourseWithEnrollment[]> {
  const container = buildContainer();
  const enrollmentsResult = await container.enrollmentRepo.findByUserId(userId);
  if (!enrollmentsResult.ok) {
    // Return empty array on error - dashboard will show empty state
    return [];
  }
  const enrollments = enrollmentsResult.value;
  const results = await Promise.all(
    enrollments.map(async (enrollment): Promise<CourseWithEnrollment | null> => {
      const courseResult = await container.courseRepo.findById(enrollment.courseId);
      if (!courseResult.ok) {
        // Skip this enrollment if course lookup fails
        return null;
      }
      return { course: courseResult.value, enrollment };
    }),
  );
  // Filter out any failed lookups
  return results.filter((r): r is CourseWithEnrollment => r !== null);
}

async function loadDashboardHeroStats(userId: string): Promise<HeroStats> {
  const container = buildContainer();
  const fallback: HeroStats = { totalXp: 0, activeDaysOutOfFive: 0 };

  // Total XP is a SQL SUM, so a long-tenured learner no longer drags every
  // XP event row over the wire just to add them up in JS.
  const totalResult = await container.xpEventRepo.sumForUser(userId);
  if (!totalResult.ok) return fallback;
  const totalXp = totalResult.value;

  // Build the most-recent 5 days set from XP events. We bucket by UTC
  // date so a learner crossing midnight in a single session still counts
  // as one day; the streak service uses the same convention.
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const dayKeys: string[] = [];
  for (let offset = 0; offset < 5; offset += 1) {
    const d = new Date(today);
    d.setUTCDate(today.getUTCDate() - offset);
    dayKeys.push(d.toISOString().slice(0, 10));
  }

  // Only the five-day window is read, and only as many rows as the day
  // buckets can need.
  const windowStart = new Date(today);
  windowStart.setUTCDate(today.getUTCDate() - 4);
  const recentResult = await container.xpEventRepo.findRecentByUserId(userId, windowStart, 500);
  if (!recentResult.ok) return { totalXp, activeDaysOutOfFive: 0 };

  const activeDays = new Set<string>();
  for (const event of recentResult.value) {
    const key = new Date(event.createdAt).toISOString().slice(0, 10);
    if (dayKeys.includes(key)) activeDays.add(key);
  }

  return {
    totalXp,
    activeDaysOutOfFive: activeDays.size,
  };
}

async function loadUserDiagnostic(userId: string) {
  const container = buildContainer();
  const res = await container.userRepo.getLatestDiagnostic(userId);
  if (!res.ok || !res.value) return null;

  try {
    const manifest = loadDiagnosticManifest();
    const outcomeView = manifest.rubric.outcomes.find((o) => o.id === res.value?.outcome);
    return outcomeView ?? null;
  } catch {
    return null;
  }
}

export default async function DashboardPage() {
  const user = await requireAuth();

  const pairs = await loadEnrollmentsWithCourses(user.id);
  const heroStats = await loadDashboardHeroStats(user.id);
  const diagnosticView = await loadUserDiagnostic(user.id);

  // "Continue learning" = in-progress (0 < progress < 100)
  const inProgress = pairs.filter(
    (p) => p.enrollment.progressPercent > 0 && p.enrollment.progressPercent < 100,
  );
  // "All my courses" includes everything (active, in-progress, completed)
  const allActive = pairs.filter((p) => p.enrollment.status === "active");

  // STORY-146 / Task 10: students who haven't completed the welcome tour
  // AND have no active enrollments get a first-run variant instead of the
  // regular dashboard. The session-loaded `User` already carries
  // `welcomeCompletedAt`, but we re-fetch via `userRepo.findById` to keep
  // parity with `/welcome` (Task 9) and to surface a stale-cookie /
  // deleted-account case as "fall through to the regular dashboard"
  // rather than rendering the variant with phantom data.
  const foundFresh = await buildContainer().userRepo.findById(user.id);
  const effectiveUser = foundFresh.ok ? foundFresh.value : user;
  const isNewUser = !hasCompletedWelcome(effectiveUser) && allActive.length === 0;

  if (isNewUser) {
    return (
      <StudentShell user={user}>
        <NewUserDashboard user={user} />
      </StudentShell>
    );
  }

  // LEARN-053: the learning home summary (next action and why, skill
  // evidence, available resources, capstone readiness). A failed read hides
  // the section rather than failing the whole dashboard.
  const capstoneKinds = loadCapstoneManifest().deliverables.map((d) => d.artefactKind);
  const learningHomeResult = await buildContainer().getLearningHomeSummary.execute({
    actorId: user.id,
    subscriptionTier: user.subscriptionTier,
    requiredKinds: capstoneKinds,
  });
  const learningHome = learningHomeResult.ok ? learningHomeResult.value : null;

  // Resume the newest active course at its next incomplete lesson. If a
  // learner has not completed anything yet, this deliberately becomes a
  // start CTA rather than forcing them through the course overview first.
  const resumePair = allActive
    .filter((pair) => pair.enrollment.progressPercent < 100)
    .slice()
    .sort(
      (a, b) =>
        new Date(b.enrollment.createdAt).getTime() - new Date(a.enrollment.createdAt).getTime(),
    )[0];
  const resumeLesson = resumePair
    ? nextIncompleteLesson(
        resumePair.course,
        resumePair.enrollment.completedLessonIds,
        resumePair.enrollment.lastLessonId ?? "",
      )
    : null;

  return (
    <StudentShell user={user}>
      <main id="main-content" tabIndex={-1} className={styles.page}>
        {/* Welcome */}
        <header className={styles.hero}>
          <div className={styles.heroText}>
            <h1 className={styles.heroTitle}>Welcome back, {user.firstName}.</h1>
            <p className={styles.heroSubtitle}>
              {allActive.length === 0
                ? "You haven't started any courses yet."
                : `You're enrolled in ${allActive.length} course${allActive.length === 1 ? "" : "s"}.`}
            </p>
          </div>
          <DashboardHeroStats
            totalXp={heroStats.totalXp}
            activeDaysOutOfFive={heroStats.activeDaysOutOfFive}
          />
        </header>

        {diagnosticView && (
          <section className={styles.section} aria-labelledby="diagnostic-recommendation-title">
            <Card padding="comfortable" className={styles.diagnosticCard}>
              <div className={styles.diagnosticCardHeader}>
                <span className={styles.diagnosticBadge}>Diagnostic Recommendation</span>
                <h2 id="diagnostic-recommendation-title" className={styles.diagnosticTitle}>
                  {diagnosticView.label}
                </h2>
              </div>
              <p className={styles.diagnosticSummary}>{diagnosticView.summary}</p>
              <p className={styles.diagnosticEmphasis}>
                <strong>Starting emphasis:</strong> {diagnosticView.startingEmphasis}
              </p>
              <div className={styles.diagnosticActions}>
                <Link href="/dashboard/diagnostic" className={styles.retakeLink}>
                  Retake diagnostic
                </Link>
              </div>
            </Card>
          </section>
        )}

        {resumePair && resumeLesson && (
          <section className={styles.continueCard} aria-labelledby="continue-learning-title">
            <div className={styles.continueCardCover} aria-hidden="true">
              <CourseCover
                title={resumePair.course.title}
                slug={resumePair.course.slug}
                coverImage={resumePair.course.coverImage}
                width={1280}
                height={420}
              />
              <span className={styles.continueCardScrim} />
            </div>
            <div className={styles.continueCardBody}>
              <div className={styles.continueCardMeta}>
                <span className={styles.continueStatusPill}>
                  {resumePair.enrollment.progressPercent === 0 ? "Start here" : "In progress"}
                </span>
                <span className={styles.continuePct}>
                  {resumePair.enrollment.progressPercent}% complete
                </span>
              </div>
              <h2 id="continue-learning-title" className={styles.continueTitle}>
                {resumePair.course.title}
              </h2>
              <p className={styles.continueLesson}>
                Next up: <strong>{resumeLesson.title}</strong>
              </p>
              <div className={styles.continueCardActions}>
                <Link
                  href={`/courses/${resumePair.course.slug}/lessons/${resumeLesson.id}`}
                  className={styles.continueBtn}
                >
                  {resumePair.enrollment.progressPercent === 0
                    ? "Start lesson"
                    : "Continue learning"}
                </Link>
                <Link href="/portfolio" className={styles.portfolioLink}>
                  View portfolio
                </Link>
              </div>
            </div>
            <div
              className={styles.continueProgressTrack}
              role="progressbar"
              aria-label={`Continue learning progress: ${resumePair.course.title} ${resumePair.enrollment.progressPercent}% complete`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={resumePair.enrollment.progressPercent}
            >
              <span
                className={styles.continueProgressFill}
                style={{ width: `${resumePair.enrollment.progressPercent}%` }}
                aria-hidden="true"
              />
            </div>
          </section>
        )}

        {learningHome && <LearningHomeCard summary={learningHome} />}

        {/* Continue learning */}
        {inProgress.length > 0 && (
          <section className={styles.section} aria-labelledby="continue-learning-section-title">
            <h2 id="continue-learning-section-title" className={styles.sectionTitle}>
              Continue learning
            </h2>
            <div className={styles.grid}>
              {inProgress.map(({ course, enrollment }) => (
                <Link key={enrollment.id} href={`/courses/${course.slug}`} className={styles.card}>
                  <CourseCover
                    title={course.title}
                    slug={course.slug}
                    coverImage={course.coverImage}
                    width={640}
                    height={240}
                    className={styles.cardCover}
                  />
                  <h3 className={styles.cardTitle}>{course.title}</h3>
                  <p className={styles.cardTagline}>{course.tagline}</p>
                  <div
                    className={styles.progressBar}
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={enrollment.progressPercent}
                    aria-label={`${course.title} progress: ${enrollment.progressPercent}% complete`}
                  >
                    <div
                      className={styles.progressFill}
                      style={{ width: `${enrollment.progressPercent}%` }}
                      aria-hidden="true"
                    />
                    {[25, 50, 75].map((pct) => (
                      <span
                        key={pct}
                        className={`${styles.milestone} ${enrollment.progressPercent >= pct ? styles.reached : ""}`}
                        style={{ left: `${pct}%` }}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <p className={styles.progressLabel}>{enrollment.progressPercent}% complete</p>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* My courses */}
        <section className={styles.section} aria-labelledby="my-courses-title">
          <div className={styles.sectionHeader}>
            <h2 id="my-courses-title" className={styles.sectionTitle}>
              My courses
            </h2>
            <Link href="/courses" className={styles.browseLink}>
              Browse the catalog <ArrowRight size={16} aria-hidden />
            </Link>
          </div>

          {allActive.length === 0 ? (
            <div className={styles.emptyState}>
              <p className={styles.emptyText}>
                You don't have any courses yet. Browse the catalog to get started.
              </p>
              <Link href="/courses" className={styles.browseButton}>
                Browse courses
              </Link>
            </div>
          ) : (
            <ul className={styles.list}>
              {allActive.map(({ course, enrollment }) => (
                <li key={enrollment.id} className={styles.listItem}>
                  <Link href={`/courses/${course.slug}`} className={styles.listLink}>
                    <div className={styles.listMain}>
                      <span className={styles.listTitle}>{course.title}</span>
                      <span className={styles.listTagline}>{course.tagline}</span>
                    </div>
                    <div className={styles.listMeta}>
                      <span className={styles.listProgress}>{enrollment.progressPercent}%</span>
                      {enrollment.progressPercent === 100 && (
                        <span className={styles.completedBadge}>Completed</span>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Quick Actions */}
        <section className={styles.section} aria-labelledby="quick-actions-title">
          <h2 id="quick-actions-title" className={styles.sectionTitle}>
            Quick Actions
          </h2>
          <div className={styles.quickActions}>
            <Link href="/courses" className={styles.quickBtn}>
              Browse Catalog
            </Link>
            <Link href="/tools" className={styles.quickBtn}>
              Simulators
            </Link>
            <Link href="/profile" className={styles.quickBtn}>
              My Profile
            </Link>
          </div>
        </section>

        {/* SimGrid practice (Task 9) — async server component; lists
            every simulator alongside the viewer's best score. Placed
            after the existing tool cards and before the page footer
            so students see their practice without leaving the
            dashboard. */}
        <PracticeProgressCard />
      </main>
    </StudentShell>
  );
}
