import { describe, expect, it, vi } from "vitest";
import { buildTestContainer } from "@/composition/container.test";
import { Result } from "@/domain/shared/Result";
import { GetLearningHomeSummary } from "@/usecases/GetLearningHomeSummary";
import { createCourse } from "@/domain/entities/Course";
import { createEnrollment } from "@/domain/entities/Enrollment";
import { createSimulatorAttempt, submitAttempt } from "@/domain/entities/SimulatorAttempt";
import { createRetrievalCheck } from "@/domain/entities/RetrievalCheckAttempt";
import type { Course } from "@/domain/entities/Course";
import type { CapstoneStatus } from "@/domain/entities/CapstoneSubmission";

const REQUIRED_KINDS = [
  "listing-audit",
  "keyword-plan",
  "campaign-map",
  "decision-log",
  "triage-report",
  "weekly-readout",
] as const;

function makeCourse(id = "course1", lessonCount = 3): Course {
  const lessons = Array.from({ length: lessonCount }, (_, i) => ({
    id: `${id}-l${i + 1}`,
    title: `Lesson ${i + 1}`,
    type: "TEXT" as const,
    content: {},
  }));
  const created = createCourse({
    id,
    slug: `course-${id}`,
    title: `Course ${id}`,
    tagline: "Tagline",
    description: "Description",
    priceMinor: 0,
    curriculum: { sections: [{ id: `${id}-s1`, title: "Section 1", lessons }] },
  });
  if (!created.ok) throw new Error("course fixture failed");
  return created.value;
}

async function enroll(
  c: ReturnType<typeof buildTestContainer>,
  userId: string,
  course: Course,
  completed: readonly string[] = [],
  createdAt = new Date("2026-01-01T00:00:00Z"),
) {
  await c.courseRepo.create(course);
  const created = createEnrollment({
    id: `enr_${course.id}_${userId}`,
    userId,
    courseId: course.id,
    createdAt,
  });
  if (!created.ok) throw new Error("enrollment fixture failed");
  const enrollment = created.value;
  for (const lessonId of completed) {
    enrollment.markLessonComplete(
      lessonId,
      course.curriculum.sections.flatMap((s) => s.lessons).length,
    );
  }
  const stored = await c.enrollmentRepo.create(enrollment);
  if (!stored.ok) throw new Error("enrollment store failed");
}

async function submitArtefact(c: ReturnType<typeof buildTestContainer>, kind: string) {
  const saved = await c.saveArtefact.execute({
    actorId: "user-1",
    courseId: null,
    kind: kind as (typeof REQUIRED_KINDS)[number],
    title: `${kind} evidence`,
    scenarioRef: null,
    payload: { rationale: `Reason for ${kind}.` },
  });
  if (!saved.ok) throw new Error("saveArtefact failed");
  const submitted = await c.submitArtefact.execute({
    actorId: "user-1",
    artefactId: saved.value.id,
  });
  if (!submitted.ok) throw new Error("submitArtefact failed");
}

describe("GetLearningHomeSummary", () => {
  it("returns a start_course action and zero counts for a fresh learner", async () => {
    const c = buildTestContainer();
    const result = await c.getLearningHomeSummary.execute({
      actorId: "user-1",
      subscriptionTier: "FREE",
      requiredKinds: REQUIRED_KINDS,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.nextAction.kind).toBe("start_course");
    expect(result.value.skillEvidence).toEqual({
      lessonsCompleted: 0,
      lessonsTotal: 0,
      artefactsSubmitted: 0,
      artefactsDraft: 0,
      simulatorAttempts: 0,
      retrievalChecksCorrect: 0,
      retrievalChecksTotal: 0,
    });
    expect(result.value.capstone.ready).toBe(false);
    expect(result.value.capstone.missingKinds).toHaveLength(6);
  });

  it("points an enrolled learner at the first incomplete lesson", async () => {
    const c = buildTestContainer();
    const course = makeCourse("course1", 3);
    await enroll(c, "user-1", course);
    const result = await c.getLearningHomeSummary.execute({
      actorId: "user-1",
      subscriptionTier: "STARTER",
      requiredKinds: REQUIRED_KINDS,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.nextAction.kind).toBe("continue_lesson");
    expect(result.value.nextAction.href).toBe("/courses/course-course1/lessons/course1-l1");
    expect(result.value.skillEvidence.lessonsCompleted).toBe(0);
    expect(result.value.skillEvidence.lessonsTotal).toBe(3);
  });

  it("does not expose another learner's lessons, artefacts or capstone", async () => {
    const c = buildTestContainer();
    const course = makeCourse("course1", 1);
    await enroll(c, "user-1", course, ["course1-l1"]);
    await enroll(c, "user-2", course);
    await submitArtefact(c, "listing-audit");
    const result = await c.getLearningHomeSummary.execute({
      actorId: "user-2",
      subscriptionTier: "FREE",
      requiredKinds: REQUIRED_KINDS,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.nextAction.kind).toBe("continue_lesson");
    expect(result.value.skillEvidence.lessonsCompleted).toBe(0);
    expect(result.value.skillEvidence.artefactsSubmitted).toBe(0);
    expect(result.value.capstone.submittedKinds).toEqual([]);
  });

  it("moves to capstone deliverables when every lesson is complete", async () => {
    const c = buildTestContainer();
    const course = makeCourse("course1", 2);
    await enroll(c, "user-1", course, ["course1-l1", "course1-l2"]);
    const result = await c.getLearningHomeSummary.execute({
      actorId: "user-1",
      subscriptionTier: "STARTER",
      requiredKinds: REQUIRED_KINDS,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.nextAction.kind).toBe("capstone_deliverable");
    expect(result.value.nextAction.reason).toContain("listing-audit");
  });

  it("counts submitted and draft artefacts, retrieval checks and simulator attempts, then invites capstone submission", async () => {
    const c = buildTestContainer();
    const course = makeCourse("course1", 1);
    await enroll(c, "user-1", course, ["course1-l1"]);
    for (const kind of REQUIRED_KINDS) await submitArtefact(c, kind);
    const draft = await c.saveArtefact.execute({
      actorId: "user-1",
      courseId: null,
      kind: "decision-log",
      title: "Draft decision",
      scenarioRef: null,
      payload: { rationale: "Draft reason." },
    });
    expect(draft.ok).toBe(true);
    const attempt = createSimulatorAttempt({
      id: "att_1",
      attemptId: "ATT-1",
      userId: "user-1",
      simulatorId: "bid-elevator",
      scenarioId: "scen_1",
      startedAt: new Date("2026-01-02T00:00:00Z"),
    });
    const submittedAttempt = submitAttempt(attempt, new Date("2026-01-02T01:00:00Z"));
    if (!submittedAttempt.ok) throw new Error("attempt fixture failed");
    expect((await c.simulatorAttemptRepo.create(submittedAttempt.value)).ok).toBe(true);
    const check1 = createRetrievalCheck({
      id: "rc_1",
      userId: "user-1",
      lessonSlug: "1.1-read-ppc-data",
      checkId: "c1",
      correct: true,
      createdById: "user-1",
    });
    const check2 = createRetrievalCheck({
      id: "rc_2",
      userId: "user-1",
      lessonSlug: "1.1-read-ppc-data",
      checkId: "c2",
      correct: false,
      createdById: "user-1",
    });
    if (check1.ok) await c.retrievalCheckRepo.record(check1.value);
    if (check2.ok) await c.retrievalCheckRepo.record(check2.value);
    const result = await c.getLearningHomeSummary.execute({
      actorId: "user-1",
      subscriptionTier: "STARTER",
      requiredKinds: REQUIRED_KINDS,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.nextAction.kind).toBe("capstone_submit");
    expect(result.value.skillEvidence.artefactsSubmitted).toBe(6);
    expect(result.value.skillEvidence.artefactsDraft).toBe(1);
    expect(result.value.skillEvidence.simulatorAttempts).toBe(1);
    expect(result.value.skillEvidence.retrievalChecksCorrect).toBe(1);
    expect(result.value.skillEvidence.retrievalChecksTotal).toBe(2);
    expect(result.value.capstone.ready).toBe(true);
  });

  it("reports a submitted capstone as practice and a passed capstone as review", async () => {
    const c = buildTestContainer();
    const course = makeCourse("course1", 1);
    await enroll(c, "user-1", course, ["course1-l1"]);
    for (const kind of REQUIRED_KINDS) await submitArtefact(c, kind);
    const submitted = await c.submitCapstone.execute({
      actorId: "user-1",
      courseId: null,
      requiredKinds: REQUIRED_KINDS,
    });
    expect(submitted.ok).toBe(true);
    const waiting = await c.getLearningHomeSummary.execute({
      actorId: "user-1",
      subscriptionTier: "STARTER",
      requiredKinds: REQUIRED_KINDS,
    });
    expect(waiting.ok).toBe(true);
    if (waiting.ok) {
      expect(waiting.value.capstone.status).toBe("SUBMITTED");
      expect(waiting.value.nextAction.kind).toBe("practice");
    }

    const latest = await c.capstoneRepo.findLatestByUser("user-1");
    if (!latest.ok || !latest.value) throw new Error("missing capstone row");
    const passed = await c.capstoneRepo.update({
      ...latest.value,
      status: "PASSED" as CapstoneStatus,
    });
    expect(passed.ok).toBe(true);
    const done = await c.getLearningHomeSummary.execute({
      actorId: "user-1",
      subscriptionTier: "STARTER",
      requiredKinds: REQUIRED_KINDS,
    });
    expect(done.ok).toBe(true);
    if (done.ok) expect(done.value.nextAction.kind).toBe("review_evidence");
  });

  it("counts only unlocked published resources for the learner tier", async () => {
    const c = buildTestContainer();
    const starter = await c.createResource.execute({
      id: "res_starter",
      title: "Starter template",
      description: "For starter tier",
      category: "template",
      fileType: "md",
      fileUrl: "/downloads/template.md",
      accessTier: "STARTER",
      actorId: "admin-1",
    });
    const preview = await c.createResource.execute({
      id: "res_preview",
      title: "Preview guide",
      description: "For everyone",
      category: "guide",
      fileType: "md",
      fileUrl: "/downloads/guide.md",
      accessTier: "PREVIEW",
      actorId: "admin-1",
    });
    expect(starter.ok).toBe(true);
    expect(preview.ok).toBe(true);

    const free = await c.getLearningHomeSummary.execute({
      actorId: "user-1",
      subscriptionTier: "FREE",
      requiredKinds: REQUIRED_KINDS,
    });
    if (!free.ok) throw new Error("expected summary");
    expect(free.value.resources.availableCount).toBe(1);
    expect(free.value.resources.lockedCount).toBe(1);
    expect(free.value.resources.highlights.map((r) => r.id)).toEqual(["res_preview"]);

    const paid = await c.getLearningHomeSummary.execute({
      actorId: "user-1",
      subscriptionTier: "STARTER",
      requiredKinds: REQUIRED_KINDS,
    });
    if (!paid.ok) throw new Error("expected summary");
    expect(paid.value.resources.availableCount).toBe(2);
    expect(paid.value.resources.lockedCount).toBe(0);
  });

  it("returns db_error when a repository read fails", async () => {
    const c = buildTestContainer();
    const spy = vi
      .spyOn(c.enrollmentRepo, "findByUserId")
      .mockResolvedValue(Result.err({ kind: "db_error", message: "boom" }));
    const result = await c.getLearningHomeSummary.execute({
      actorId: "user-1",
      subscriptionTier: "FREE",
      requiredKinds: REQUIRED_KINDS,
    });
    spy.mockRestore();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toEqual({ kind: "db_error", message: "boom" });
  });
});
