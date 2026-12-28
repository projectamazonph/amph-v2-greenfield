/**
 * GetLearningHomeSummary — the learner's dashboard read model (LEARN-053).
 *
 * Composes one owner-scoped summary for the signed-in learner:
 *   - nextAction: the single next step and why (pure selection lives in
 *     domain/services/LearningHome),
 *   - skillEvidence: lesson, artefact, simulator and retrieval-check counts,
 *   - resources: how many download-center resources the tier can open, plus
 *     a few unlocked highlights,
 *   - capstone: readiness against the manifest's required artefact kinds.
 *
 * Every learner-data read is scoped by input.actorId; the resource list is
 * public published content. No other learner's data can enter the result.
 */

import { Result } from "@/domain/shared/Result";
import { checkKindReadiness } from "@/domain/services/Capstone";
import {
  selectLearningNextAction,
  type LearningHomeCapstoneStatus,
  type LearningHomeCourse,
  type LearningNextAction,
} from "@/domain/services/LearningHome";
import { subscriptionMeetsCourseTier } from "@/domain/values/CourseAccessTier";
import type { SubscriptionTier } from "@/domain/entities/User";
import type { IEnrollmentRepository } from "@/ports/repositories/IEnrollmentRepository";
import type { CourseRepository } from "@/ports/repositories/CourseRepository";
import type { IArtefactRepository } from "@/ports/repositories/IArtefactRepository";
import type { ICapstoneRepository } from "@/ports/repositories/ICapstoneRepository";
import type { ISimulatorAttemptRepository } from "@/ports/repositories/ISimulatorAttemptRepository";
import type { IRetrievalCheckRepository } from "@/ports/repositories/IRetrievalCheckRepository";
import type { IResourceRepository } from "@/ports/repositories/IResourceRepository";

export interface GetLearningHomeSummaryInput {
  /** The signed-in learner. Also the ownership scope for every read. */
  actorId: string;
  subscriptionTier: SubscriptionTier;
  /** Artefact kinds the Foundations capstone requires (from the manifest). */
  requiredKinds: readonly string[];
}

export interface LearningHomeResourceHighlight {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly href: string;
}

export interface LearningHomeSummary {
  readonly nextAction: LearningNextAction;
  readonly skillEvidence: {
    readonly lessonsCompleted: number;
    readonly lessonsTotal: number;
    readonly artefactsSubmitted: number;
    readonly artefactsDraft: number;
    readonly simulatorAttempts: number;
    readonly retrievalChecksCorrect: number;
    readonly retrievalChecksTotal: number;
  };
  readonly resources: {
    readonly availableCount: number;
    readonly lockedCount: number;
    readonly highlights: readonly LearningHomeResourceHighlight[];
  };
  readonly capstone: {
    readonly status: LearningHomeCapstoneStatus;
    readonly ready: boolean;
    readonly requiredKinds: readonly string[];
    readonly submittedKinds: readonly string[];
    readonly missingKinds: readonly string[];
  };
}

export type GetLearningHomeSummaryError = { kind: "db_error"; message: string };

export interface GetLearningHomeSummaryDeps {
  enrollmentRepo: IEnrollmentRepository;
  courseRepo: CourseRepository;
  artefactRepo: IArtefactRepository;
  capstoneRepo: ICapstoneRepository;
  simulatorAttemptRepo: ISimulatorAttemptRepository;
  retrievalCheckRepo: IRetrievalCheckRepository;
  resourceRepo: IResourceRepository;
}

export class GetLearningHomeSummary {
  constructor(private readonly deps: GetLearningHomeSummaryDeps) {}

  async execute(
    input: GetLearningHomeSummaryInput,
  ): Promise<Result<LearningHomeSummary, GetLearningHomeSummaryError>> {
    const [enrollmentsRes, artefactsRes, capstoneRes, attemptsRes, checksRes, resourcesRes] =
      await Promise.all([
        this.deps.enrollmentRepo.findByUserId(input.actorId),
        this.deps.artefactRepo.listByUser(input.actorId),
        this.deps.capstoneRepo.findLatestByUser(input.actorId),
        this.deps.simulatorAttemptRepo.findByUserId(input.actorId),
        this.deps.retrievalCheckRepo.listByUser(input.actorId),
        this.deps.resourceRepo.listPublished(),
      ]);

    if (!enrollmentsRes.ok) return Result.err(toDbError(enrollmentsRes.error));
    if (!artefactsRes.ok) return Result.err(toDbError(artefactsRes.error));
    if (!capstoneRes.ok) return Result.err(toDbError(capstoneRes.error));
    if (!attemptsRes.ok) return Result.err(toDbError(attemptsRes.error));
    if (!checksRes.ok) return Result.err(toDbError(checksRes.error));
    if (!resourcesRes.ok) return Result.err(toDbError(resourcesRes.error));

    const activeEnrollments = enrollmentsRes.value.filter((e) => e.status === "active");
    const courses: LearningHomeCourse[] = [];
    for (const enrollment of activeEnrollments) {
      const courseRes = await this.deps.courseRepo.findById(enrollment.courseId);
      if (!courseRes.ok) {
        if (courseRes.error.kind === "not_found") continue;
        return Result.err(toDbError(courseRes.error));
      }
      const course = courseRes.value;
      courses.push({
        courseId: course.id,
        courseSlug: course.slug,
        courseTitle: course.title,
        createdAt: enrollment.createdAt,
        lessons: course.curriculum.sections.flatMap((section) =>
          section.lessons.map((lesson) => ({ id: lesson.id, title: lesson.title })),
        ),
        completedLessonIds: enrollment.completedLessonIds,
      });
    }

    const artefacts = artefactsRes.value;
    const submittedArtefacts = artefacts.filter((a) => a.status === "SUBMITTED");
    const draftArtefacts = artefacts.filter((a) => a.status === "DRAFT");

    const readiness = checkKindReadiness(
      input.requiredKinds,
      submittedArtefacts.map((a) => a.kind),
    );

    const submission = capstoneRes.value;
    const capstoneStatus: LearningHomeCapstoneStatus = submission ? submission.status : null;

    const attempts = attemptsRes.value.filter(
      (attempt) => attempt.status === "submitted" || attempt.status === "graded",
    );
    const checks = checksRes.value;

    const publishedResources = resourcesRes.value;
    const unlocked = publishedResources.filter((resource) =>
      subscriptionMeetsCourseTier(input.subscriptionTier, resource.accessTier),
    );
    const lockedCount = publishedResources.length - unlocked.length;

    const lessonsTotal = courses.reduce((sum, course) => sum + course.lessons.length, 0);
    const lessonsCompleted = courses.reduce((sum, course) => {
      const completed = new Set(course.completedLessonIds);
      return sum + course.lessons.filter((lesson) => completed.has(lesson.id)).length;
    }, 0);

    const nextAction = selectLearningNextAction({
      courses,
      capstone: {
        ready: readiness.ready,
        missingKinds: readiness.missingKinds,
        submissionStatus: capstoneStatus,
      },
    });

    return Result.ok({
      nextAction,
      skillEvidence: {
        lessonsCompleted,
        lessonsTotal,
        artefactsSubmitted: submittedArtefacts.length,
        artefactsDraft: draftArtefacts.length,
        simulatorAttempts: attempts.length,
        retrievalChecksCorrect: checks.filter((check) => check.correct).length,
        retrievalChecksTotal: checks.length,
      },
      resources: {
        availableCount: unlocked.length,
        lockedCount,
        highlights: unlocked.slice(0, 3).map((resource) => ({
          id: resource.id,
          title: resource.title,
          category: resource.category,
          href: "/resources",
        })),
      },
      capstone: {
        status: capstoneStatus,
        ready: readiness.ready,
        requiredKinds: readiness.requiredKinds,
        submittedKinds: readiness.submittedKinds,
        missingKinds: readiness.missingKinds,
      },
    });
  }
}

function toDbError(error: { kind: string; message?: string }): GetLearningHomeSummaryError {
  return {
    kind: "db_error",
    message: typeof error.message === "string" ? error.message : error.kind,
  };
}
