# LEARN-053: Learning home summary

**Sprint:** Wave 5 (zero-to-one student journey)
**Epic:** Career proof / job-readiness
**Points:** 3
**Owner:** Ryan

**Status:** Shipped. `/dashboard` renders a "Your learning home" summary with the
next action and its reason, current skill evidence, available resources, and
capstone readiness.

## Goal

LEARN-053 from the build plan: "Add a learning home summary: next action, current
skill evidence, available resources, and capstone readiness." Acceptance
evidence: "The page explains why a learner should do the next item and does not
expose another learner's data."

## What shipped

- **`src/domain/services/LearningHome.ts`** — pure next-action selection:
  - no active enrollment -> start a course from `/courses`;
  - otherwise the first incomplete lesson of the earliest active enrollment
    (not the newest), with a reason that states the progress so far;
  - once every enrolled lesson is complete: missing capstone deliverables,
    then submit/resubmit the capstone when ready, then practice while a
    submitted capstone waits for review, then review the portfolio after a pass.
- **`src/usecases/GetLearningHomeSummary.ts`** — owner-scoped read model. Every
  learner-data repository is queried with the signed-in `actorId`; the
  published resource list is the only non-user data. Returns the next action,
  skill evidence (lessons completed/total, submitted and draft artefacts,
  completed simulator attempts, retrieval checks correct/total), resource
  availability for the learner's tier with up to three unlocked highlights, and
  capstone readiness against the manifest's required artefact kinds.
- **`src/components/student/LearningHomeCard.tsx`** (+ CSS module) — renders
  the four parts. Practice evidence carries the formative-only notice.
- **`src/app/dashboard/page.tsx`** — calls the use case with the signed-in
  user's id, subscription tier and the capstone manifest's required kinds. A
  failed summary read hides the section instead of failing the dashboard.
- **`src/composition/container.ts`** and **`container.test.ts`** — wired in
  both containers.

## Tests

- `src/domain/services/__tests__/LearningHome.test.ts` — 11 tests over the
  decision order and reasons.
- `src/usecases/__tests__/GetLearningHomeSummary.test.ts` — 8 tests including
  owner isolation, tier-gated resource counts, evidence counts and error
  propagation.
- `src/components/student/__tests__/LearningHomeCard.test.tsx` — 5 render
  tests.
- `src/app/dashboard/__tests__/page.test.tsx` — asserts the page requests the
  summary for the signed-in learner with the capstone's required kinds.
