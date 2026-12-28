import { describe, expect, it } from "vitest";
import {
  selectLearningNextAction,
  type LearningHomeCapstoneState,
  type LearningHomeCourse,
} from "@/domain/services/LearningHome";

function course(overrides: Partial<LearningHomeCourse> = {}): LearningHomeCourse {
  return {
    courseId: "course_1",
    courseSlug: "ppc-foundations",
    courseTitle: "PPC Foundations",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    lessons: [
      { id: "l1", title: "Read the data" },
      { id: "l2", title: "CPC and CTR" },
      { id: "l3", title: "ACoS and TACoS" },
    ],
    completedLessonIds: [],
    ...overrides,
  };
}

function capstone(overrides: Partial<LearningHomeCapstoneState> = {}): LearningHomeCapstoneState {
  return {
    ready: false,
    missingKinds: ["listing-audit", "weekly-readout"],
    submissionStatus: null,
    ...overrides,
  };
}

describe("selectLearningNextAction", () => {
  it("points an unenrolled learner at the catalog", () => {
    const action = selectLearningNextAction({ courses: [], capstone: capstone() });
    expect(action.kind).toBe("start_course");
    expect(action.href).toBe("/courses");
  });

  it("starts at the first lesson of a fresh enrollment", () => {
    const action = selectLearningNextAction({ courses: [course()], capstone: capstone() });
    expect(action.kind).toBe("continue_lesson");
    expect(action.title).toBe("Read the data");
    expect(action.href).toBe("/courses/ppc-foundations/lessons/l1");
    expect(action.reason).toContain("first lesson of PPC Foundations");
  });

  it("skips completed lessons and counts them in the reason", () => {
    const action = selectLearningNextAction({
      courses: [course({ completedLessonIds: ["l1"] })],
      capstone: capstone(),
    });
    expect(action.kind).toBe("continue_lesson");
    expect(action.title).toBe("CPC and CTR");
    expect(action.href).toBe("/courses/ppc-foundations/lessons/l2");
    expect(action.reason).toContain("1 of 3");
  });

  it("follows the earliest incomplete enrollment, not the newest one", () => {
    const older = course({
      courseId: "course_old",
      courseSlug: "old-course",
      courseTitle: "Older Course",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      lessons: [{ id: "old-l1", title: "Old first lesson" }],
    });
    const newer = course({
      courseId: "course_new",
      courseSlug: "new-course",
      courseTitle: "Newer Course",
      createdAt: new Date("2026-02-01T00:00:00Z"),
      lessons: [{ id: "new-l1", title: "New first lesson" }],
    });
    const action = selectLearningNextAction({ courses: [newer, older], capstone: capstone() });
    expect(action.title).toBe("Old first lesson");
    expect(action.href).toContain("/courses/old-course/");
  });

  it("moves on to the next course once the earliest one is finished", () => {
    const finished = course({
      courseId: "course_a",
      courseSlug: "finished-course",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      completedLessonIds: ["l1", "l2", "l3"],
    });
    const open = course({
      courseId: "course_b",
      courseSlug: "open-course",
      courseTitle: "Open Course",
      createdAt: new Date("2026-02-01T00:00:00Z"),
      lessons: [{ id: "b1", title: "Open first lesson" }],
    });
    const action = selectLearningNextAction({ courses: [finished, open], capstone: capstone() });
    expect(action.title).toBe("Open first lesson");
  });

  it("asks for the missing capstone deliverables once every lesson is complete", () => {
    const action = selectLearningNextAction({
      courses: [course({ completedLessonIds: ["l1", "l2", "l3"] })],
      capstone: capstone({ missingKinds: ["listing-audit", "weekly-readout"] }),
    });
    expect(action.kind).toBe("capstone_deliverable");
    expect(action.href).toBe("/capstone");
    expect(action.reason).toContain("2 more submitted deliverables");
    expect(action.reason).toContain("listing-audit, weekly-readout");
  });

  it("uses the singular wording for one missing deliverable", () => {
    const action = selectLearningNextAction({
      courses: [course({ completedLessonIds: ["l1", "l2", "l3"] })],
      capstone: capstone({ missingKinds: ["weekly-readout"] }),
    });
    expect(action.reason).toContain("1 more submitted deliverable");
    expect(action.reason).not.toContain("deliverables");
  });

  it("invites submission when the capstone is ready and never submitted", () => {
    const action = selectLearningNextAction({
      courses: [course({ completedLessonIds: ["l1", "l2", "l3"] })],
      capstone: capstone({ ready: true, missingKinds: [], submissionStatus: null }),
    });
    expect(action.kind).toBe("capstone_submit");
    expect(action.title).toBe("Submit your Foundations capstone");
    expect(action.href).toBe("/capstone");
  });

  it("asks for a revision when the reviewer returned the capstone", () => {
    const action = selectLearningNextAction({
      courses: [course({ completedLessonIds: ["l1", "l2", "l3"] })],
      capstone: capstone({ ready: true, missingKinds: [], submissionStatus: "NEEDS_REVISION" }),
    });
    expect(action.kind).toBe("capstone_submit");
    expect(action.title).toBe("Revise and resubmit your capstone");
  });

  it("suggests practice while a submitted capstone waits for review", () => {
    const action = selectLearningNextAction({
      courses: [course({ completedLessonIds: ["l1", "l2", "l3"] })],
      capstone: capstone({ ready: true, missingKinds: [], submissionStatus: "SUBMITTED" }),
    });
    expect(action.kind).toBe("practice");
    expect(action.href).toBe("/tools");
  });

  it("points a passed learner at the portfolio", () => {
    const action = selectLearningNextAction({
      courses: [course({ completedLessonIds: ["l1", "l2", "l3"] })],
      capstone: capstone({ ready: true, missingKinds: [], submissionStatus: "PASSED" }),
    });
    expect(action.kind).toBe("review_evidence");
    expect(action.href).toBe("/portfolio");
  });
});
