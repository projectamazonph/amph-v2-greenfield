/**
 * /courses/[slug]/lessons/[lessonId] — Lesson Page
 * Story 026
 *
 * Renders a lesson's content with a sidebar navigation.
 * Access: enrolled users get full access; preview tier gives limited access.
 *
 * Migrated to CSS Modules + design tokens (no Tailwind classes).
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Clock, ListChecks, Play } from "@phosphor-icons/react/dist/ssr";

import { buildContainer } from "@/composition/container";
import { courseIsAvailable } from "@/domain/entities/Course";
import { getSessionUserId } from "@/lib/auth";
import { getLessonData, withCatalogCurriculum } from "../getLessonData";
import { LessonContent } from "../LessonContent";
import { Module1WorksheetReadView } from "@/components/lesson/Module1WorksheetReadView";
import type { Lesson as CatalogLesson } from "@/domain/entities/Course";
import type { Lesson } from "@/domain/entities/Lesson";
import type { Enrollment } from "@/domain/entities/Enrollment";
import { LessonSidebar } from "../LessonSidebar";
import { LessonNavButtons } from "../LessonNavButtons";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { CourseAccessNotice } from "@/components/student/CourseAccessNotice";
import { Confetti } from "@/components/ui/Confetti";
import { markLessonCompleteAction } from "@/app/actions/markLessonComplete.action";
import styles from "./page.module.css";

function estimateReadingMinutes(lesson: CatalogLesson): {
  minutes: number;
  kind: "video" | "reading" | "quiz";
} {
  if (typeof lesson.plannedMinutes === "number" && lesson.plannedMinutes > 0) {
    return {
      minutes: lesson.plannedMinutes,
      kind: lesson.type === "VIDEO" ? "video" : lesson.type === "QUIZ" ? "quiz" : "reading",
    };
  }
  const content = lesson.content;
  if (lesson.type === "VIDEO") {
    const duration =
      typeof content === "object" && content !== null && "durationMinutes" in content
        ? Number((content as { durationMinutes: unknown }).durationMinutes)
        : 0;
    if (!Number.isFinite(duration) || duration <= 0) return { minutes: 1, kind: "video" };
    return { minutes: Math.max(1, Math.round(duration)), kind: "video" };
  }
  if (lesson.type === "QUIZ") {
    const questions =
      typeof content === "object" &&
      content !== null &&
      "questions" in content &&
      Array.isArray((content as { questions: unknown }).questions)
        ? (content as { questions: unknown[] }).questions.length
        : 0;
    return { minutes: Math.max(1, questions), kind: "quiz" };
  }
  // TEXT: estimate from word count (avg 200 wpm)
  const body =
    typeof content === "object" &&
    content !== null &&
    "body" in content &&
    typeof (content as { body: unknown }).body === "string"
      ? (content as { body: string }).body.trim()
      : "";
  if (!body) return { minutes: 1, kind: "reading" };
  const words = body.split(/\s+/).filter(Boolean).length;
  return { minutes: Math.max(1, Math.round(words / 200)), kind: "reading" };
}

interface PageProps {
  params: Promise<{ slug: string; lessonId: string }>;
  searchParams: Promise<{ completed?: string; completeError?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug, lessonId } = await params;
  const container = buildContainer();
  const catalog = await container.getCatalogCourse.execute(slug);

  if (!catalog.ok) {
    return { title: "Course Not Found | Project Amazon PH Academy" };
  }

  const lessonLocation = catalog.value.modules
    .flatMap((module) => module.lessons.map((lesson) => ({ module, lesson })))
    .find(({ lesson }) => lesson.id === lessonId);
  if (!lessonLocation) {
    return { title: "Lesson Not Found | Project Amazon PH Academy" };
  }

  return {
    title: `${lessonLocation.lesson.title} | ${catalog.value.title} | Project Amazon PH Academy`,
    description: `${lessonLocation.module.title}: ${lessonLocation.lesson.title}`,
  };
}

export default async function LessonPage({ params, searchParams }: PageProps) {
  const { slug, lessonId } = await params;
  const completionStatus = await searchParams;
  const container = buildContainer();

  // ── Fetch course and authoritative catalog read model ───
  const courseResult = await container.courseRepo.findBySlug(slug);
  const catalogResult = await container.getCatalogCourse.execute(slug);
  if (
    !courseResult.ok ||
    !courseIsAvailable(courseResult.value) ||
    !catalogResult.ok ||
    catalogResult.value.courseId !== courseResult.value.id
  ) {
    notFound();
  }

  const catalog = catalogResult.value;
  const lessonLocation = catalog.modules
    .flatMap((module) => module.lessons.map((lesson) => ({ module, lesson })))
    .find(({ lesson }) => lesson.id === lessonId);
  if (!lessonLocation) notFound();

  const selectedLessonResult = await container.lessonRepo.findById(lessonId);
  if (
    !selectedLessonResult.ok ||
    selectedLessonResult.value.moduleId !== lessonLocation.module.id
  ) {
    notFound();
  }
  const course = withCatalogCurriculum(courseResult.value, catalog, selectedLessonResult.value);

  // ── Find lesson ─────────────────────────────────────────
  const lessonData = getLessonData(course, lessonId);
  if (!lessonData) {
    notFound();
  }
  const { lesson, sectionTitle } = lessonData;
  const lessonTargets = course.curriculum.sections.flatMap((section) =>
    section.lessons.map((curriculumLesson) => ({
      id: curriculumLesson.id,
      title: curriculumLesson.title,
      sectionTitle: section.title,
    })),
  );
  const previousLesson = lessonData.prevLessonId
    ? (lessonTargets.find((target) => target.id === lessonData.prevLessonId) ?? null)
    : null;
  const nextLesson = lessonData.nextLessonId
    ? (lessonTargets.find((target) => target.id === lessonData.nextLessonId) ?? null)
    : null;

  // ── Access check (P0-5) ─────────────────────────────
  // Single source of truth: AuthorizeLessonAccess decides per-lesson
  // for every user state (anonymous, authed-preview, enrolled,
  // refunded, admin). The page MUST NOT re-implement this logic.
  const userId = await getSessionUserId();

  // Load completed lessons from the enrollment (if enrolled).
  let completedLessonIds: string[] = [];
  let hasActiveEnrollment = false;
  let enrollment: Enrollment | null = null;
  if (userId) {
    enrollment = await container.enrollmentRepo.findByUserIdAndCourseId(userId, course.id);
    if (enrollment) {
      completedLessonIds = enrollment.completedLessonIds;
      hasActiveEnrollment = enrollment.status === "active";
    }
  }

  // The page already holds the course row and this learner's enrollment,
  // so hand both to the use case and let it skip its own reads. The
  // decision logic is untouched; only the duplicate queries go away.
  const authResult = await container.authorizeLessonAccess.execute({
    userId: userId ?? "",
    courseId: course.id,
    lessonId,
    course: courseResult.value,
    enrollment,
  });

  if (!authResult.ok) {
    return (
      <CourseAccessNotice
        courseSlug={slug}
        courseTitle={course.title}
        feature="lesson"
        reason="verification_unavailable"
        signedIn={Boolean(userId)}
      />
    );
  }

  if (authResult.value.kind === "denied") {
    return (
      <CourseAccessNotice
        courseSlug={slug}
        courseTitle={course.title}
        feature="lesson"
        reason={authResult.value.reason === "prerequisite" ? "prerequisite" : "preview_limit"}
        previousLessonTitle={authResult.value.previousLessonTitle}
        signedIn={Boolean(userId)}
      />
    );
  }

  const isCompleted = completedLessonIds.includes(lessonId);
  const completeLesson = markLessonCompleteAction.bind(null, {
    courseId: course.id,
    courseSlug: slug,
    lessonId,
  });

  return (
    <div className={styles.layout}>
      {/* Sidebar navigation */}
      <LessonSidebar
        course={{ slug: course.slug, title: course.title, curriculum: course.curriculum }}
        currentLessonId={lessonId}
        completedLessonIds={completedLessonIds}
      />

      {/* Main content */}
      <main id="main-content" tabIndex={-1} className={styles.main}>
        <div className={styles.content}>
          {/* Breadcrumb */}
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <ol className={styles.breadcrumbList}>
              <li>
                <Link href="/courses" className={styles.breadcrumbLink}>
                  Courses
                </Link>
              </li>
              <li aria-hidden className={styles.breadcrumbSeparator}>
                /
              </li>
              <li>
                <Link
                  href={`/courses/${slug}`}
                  className={`${styles.breadcrumbLink} ${styles.breadcrumbTruncate}`}
                >
                  {course.title}
                </Link>
              </li>
              <li aria-hidden className={styles.breadcrumbSeparator}>
                /
              </li>
              <li className={styles.breadcrumbCurrent}>{lesson.title}</li>
            </ol>
          </nav>

          <Link href={`/courses/${slug}`} className={styles.backBtn}>
            Back to Course
          </Link>

          {/* Lesson header */}
          <section className={styles.lessonHeader} aria-labelledby="lesson-title">
            <div className={styles.heroKicker}>
              <span>Learning step</span>
              <span>{sectionTitle}</span>
            </div>
            <h1 id="lesson-title" className={styles.lessonTitle}>
              {lesson.title}
            </h1>
            <p className={styles.lessonOutcome}>
              Use this lesson to make one clearer next decision in your PPC workflow.
            </p>
            {(() => {
              const est = estimateReadingMinutes(lesson);
              const label =
                est.kind === "video"
                  ? `${est.minutes} min video`
                  : est.kind === "quiz"
                    ? `~${est.minutes} min quiz`
                    : `${est.minutes} min read`;
              const Icon = est.kind === "video" ? Play : est.kind === "quiz" ? ListChecks : Clock;
              return (
                <div className={styles.lessonMeta}>
                  <span className={styles.lessonMetaItem}>
                    <Icon size={14} aria-hidden className={styles.lessonMetaIcon} />
                    {label}
                  </span>
                  <span className={styles.lessonMetaItem}>Read, decide, then apply</span>
                </div>
              );
            })()}
          </section>

          {/* Lesson body */}
          <section className={styles.lessonWorkspace} aria-label="Lesson workspace">
            <div className={styles.workspaceHeading}>
              <span>Lesson workspace</span>
              <p>Work through one idea, then use the evidence before your next move.</p>
            </div>
            <LessonContent lesson={selectedLessonResult.value} courseSlug={slug} />
          </section>

          {/* STORY-164: Lesson 1.5 one-page read view of the Module 1
              worksheet. Only mounted for the recap lesson, only when
              the learner has an active enrollment — read view is
              student-self data, not preview-tier material. */}
          {hasActiveEnrollment && lessonId === "1.5-metrics-in-practice" ? (
            <Module1WorksheetReadViewAsync studentId={userId ?? ""} />
          ) : null}

          {completionStatus.completed === "1" ? (
            <>
              <Confetti trigger />
              <p className="alert-success" role="status">
                Lesson complete. Your course progress is updated.
              </p>
            </>
          ) : null}
          {completionStatus.completeError ? (
            <p className="alert-error" role="alert">
              {completionStatus.completeError === "prerequisite_locked"
                ? "Finish the previous lesson before marking this one complete."
                : "We could not update your progress. Refresh the page and try again."}
            </p>
          ) : null}

          {hasActiveEnrollment ? (
            <section className={styles.completionCard} aria-label="Lesson completion">
              <div>
                <p className={styles.completionEyebrow}>Apply the learning</p>
                <h2 className={styles.completionTitle}>
                  {isCompleted ? "This step is recorded." : "Ready to close this step?"}
                </h2>
                <p className={styles.completionText}>
                  {isCompleted
                    ? "Your progress is updated. Continue when you are ready for the next decision."
                    : "Mark this lesson complete after you have worked through the evidence and practice."}
                </p>
              </div>
              <form action={completeLesson} className={styles.completionForm}>
                {/* SubmitButton reads useFormStatus, so the control shows a
                    pending state while the server action runs and stays
                    disabled once the lesson is recorded. */}
                <SubmitButton variant={isCompleted ? "ghost" : "primary"} disabled={isCompleted}>
                  {isCompleted ? "Completed" : "Mark as Complete"}
                </SubmitButton>
              </form>
            </section>
          ) : null}

          {/* Prev / Next navigation */}
          <div className={styles.navFooter}>
            <p className={styles.navFooterLabel}>Continue your pathway</p>
            <LessonNavButtons
              courseSlug={slug}
              prevLesson={previousLesson}
              nextLesson={nextLesson}
            />
          </div>
        </div>
      </main>
    </div>
  );
}

/**
 * STORY-164 async wrapper around the read view. Renders nothing
 * when the use case fails, so a partial summary never reaches the
 * learner. The wrapper keeps the page itself a server component.
 */
async function Module1WorksheetReadViewAsync({ studentId }: { readonly studentId: string }) {
  if (!studentId) return null;
  const container = buildContainer();
  const result = await container.getModule1WorksheetSummary.execute({ studentId });
  if (!result.ok) return null;
  return <Module1WorksheetReadView summary={result.value} />;
}
