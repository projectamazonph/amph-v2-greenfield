# LEARN-060: Privacy-safe learning events

**Sprint:** Wave 6 (measurement, beta, release)
**Epic:** Career proof / job-readiness
**Points:** 2
**Owner:** Ryan

**Status:** Shipped. The event schema is documented in
`docs/LEARNING-EVENTS.md`, every named event maps to an existing persistence
row, and the account-data export now returns the two rows that were missing
(`diagnostic` and `capstoneSubmissions`).

## Goal

LEARN-060 from the build plan: "Define privacy-safe learning events for
diagnostic completion, first decision, lesson retrieval checks, tool attempt,
artefact saved, checkpoint, and capstone status." Acceptance evidence: "Events
are documented, minimised, and included in the student's account-data export
where applicable."

## What shipped

- **`docs/LEARNING-EVENTS.md`** — the schema of record: one row per named
  event with its trigger, storage location, minimal fields and export field;
  the principles (minimised, never secret, learner-scoped, exportable, no
  profiling); the deliberately excluded data; the export contract; and the
  known first-decision attribution limitation.
- **`src/usecases/ExportUserData.ts`** — adds `diagnostic` (latest stored
  pre-course diagnostic result, or null) and `capstoneSubmissions` (every
  capstone row for the learner, newest first) to `UserDataExport`. Both are
  owner-scoped reads (`userRepo.getLatestDiagnostic(userId)` and
  `capstoneRepo.listByUser(userId)`), included in the error union, and
  included in both containers.
- **`src/usecases/__tests__/ExportUserData.test.ts`** — asserts the new fields
  are present and populated.

## What is deliberately not shipped

No analytics adapter or third-party SDK. The build plan lists one as a likely
surface, not as a requirement, and adding a destination for learner data is a
privacy decision that needs an owner-approved basis and retention period.

## Operator / research items left in Wave 6

LEARN-061 (moderated beta with 10 to 15 beginners), LEARN-062 (resolve beta
blockers and publish a release scorecard) and LEARN-063 (production release
gate with a public visitor and an enrolled learner path) are research and
operator steps; they have no code deliverable in this repository.
