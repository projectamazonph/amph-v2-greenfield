/**
 * LearningHome — pure selection of the learner's next action (LEARN-053).
 *
 * The dashboard's learning home summary answers one question: what is the
 * single next thing this learner should do, and why? The order mirrors the
 * build plan (LEARN-052/LEARN-053):
 *
 *   1. No active enrollment -> pick a course from the catalog.
 *   2. An enrolled course still has an incomplete lesson -> the first
 *      incomplete lesson of the earliest enrollment (not the newest one).
 *   3. Every enrolled lesson is complete -> the Foundations capstone:
 *        a. missing deliverables -> build them,
 *        b. ready and not submitted (or returned for revision) -> submit,
 *        c. submitted and waiting on a reviewer -> practice a simulator,
 *        d. passed -> review the portfolio.
 *
 * Everything here is deterministic and side-effect free. Repository reads
 * happen in GetLearningHomeSummary; this module only shapes the decision.
 */

export type LearningNextActionKind =
  | "start_course"
  | "continue_lesson"
  | "capstone_deliverable"
  | "capstone_submit"
  | "practice"
  | "review_evidence";

export interface LearningNextAction {
  readonly kind: LearningNextActionKind;
  readonly title: string;
  readonly href: string;
  readonly reason: string;
}

export interface LearningHomeLesson {
  readonly id: string;
  readonly title: string;
}

export interface LearningHomeCourse {
  readonly courseId: string;
  readonly courseSlug: string;
  readonly courseTitle: string;
  /** When the learner enrolled; the earliest enrollment is the first course. */
  readonly createdAt: Date;
  readonly lessons: readonly LearningHomeLesson[];
  readonly completedLessonIds: readonly string[];
}

export type LearningHomeCapstoneStatus = "DRAFT" | "SUBMITTED" | "NEEDS_REVISION" | "PASSED" | null;

export interface LearningHomeCapstoneState {
  readonly ready: boolean;
  readonly missingKinds: readonly string[];
  readonly submissionStatus: LearningHomeCapstoneStatus;
}

export interface LearningHomeDecisionInput {
  readonly courses: readonly LearningHomeCourse[];
  readonly capstone: LearningHomeCapstoneState;
}

export function selectLearningNextAction(input: LearningHomeDecisionInput): LearningNextAction {
  if (input.courses.length === 0) {
    return {
      kind: "start_course",
      title: "Choose your first course",
      href: "/courses",
      reason:
        "You are not enrolled in a course yet. The catalog shows each course's level and where it starts.",
    };
  }

  const ordered = [...input.courses].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.courseId.localeCompare(b.courseId),
  );

  for (const course of ordered) {
    const completed = new Set(course.completedLessonIds);
    const next = course.lessons.find((lesson) => !completed.has(lesson.id));
    if (!next) continue;

    const completedCount = course.lessons.filter((lesson) => completed.has(lesson.id)).length;
    const reason =
      completedCount === 0
        ? `This is the first lesson of ${course.courseTitle}. Every lesson ends with a short check so you know it landed.`
        : `You finished ${completedCount} of ${course.lessons.length} lessons in ${course.courseTitle}. This is the next one in order.`;

    return {
      kind: "continue_lesson",
      title: next.title,
      href: `/courses/${course.courseSlug}/lessons/${next.id}`,
      reason,
    };
  }

  const capstone = input.capstone;

  if (capstone.submissionStatus === "SUBMITTED") {
    return {
      kind: "practice",
      title: "Practice a simulator while your capstone is reviewed",
      href: "/tools",
      reason:
        "Your Foundations capstone is with a reviewer. Simulator practice is formative feedback, not a certification.",
    };
  }

  if (capstone.submissionStatus === "PASSED") {
    return {
      kind: "review_evidence",
      title: "Review your portfolio",
      href: "/portfolio",
      reason:
        "Your Foundations capstone passed. Review the evidence you built and export it when you need to present your work.",
    };
  }

  if (!capstone.ready) {
    const missingCount = capstone.missingKinds.length;
    const missingList = capstone.missingKinds.join(", ");
    return {
      kind: "capstone_deliverable",
      title: "Build the missing capstone deliverables",
      href: "/capstone",
      reason:
        missingCount > 0
          ? `The Foundations capstone needs ${missingCount} more submitted deliverable${missingCount === 1 ? "" : "s"}: ${missingList}.`
          : "The Foundations capstone is not ready to submit yet. Open the capstone page to see what is missing.",
    };
  }

  if (capstone.submissionStatus === "NEEDS_REVISION") {
    return {
      kind: "capstone_submit",
      title: "Revise and resubmit your capstone",
      href: "/capstone",
      reason:
        "A reviewer asked for changes. Update the deliverables, then resubmit them from the capstone page.",
    };
  }

  return {
    kind: "capstone_submit",
    title: "Submit your Foundations capstone",
    href: "/capstone",
    reason:
      "Every required deliverable is saved as a submitted artefact. Submit the capstone for reviewer feedback.",
  };
}
