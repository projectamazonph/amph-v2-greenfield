# Privacy-safe learning events (LEARN-060)

**Status:** Defined and mapped to the existing persistence layer and the
student's account-data export. No third-party analytics SDK is installed.

This document is the schema of record for the learning events the build plan
names: diagnostic completion, first decision, lesson retrieval checks, tool
attempts, artefact saves, checkpoints and capstone status. Every event is
stored in PostgreSQL as data the learner already owns, is readable only by that
learner (or an admin route that requires `requireAdmin`), and is returned in
the learner's own account-data export.

## Principles

1. **Minimised.** An event records only what is needed to explain the
   learner's progress: an outcome, a score, a reference to curriculum content,
   and a timestamp. No free-form telemetry, no device or network metadata.
2. **Never secret.** Passwords, password hashes, TOTP secrets, session tokens,
   JWT contents, email bodies, payment card data and provider payloads are
   never part of a learning event. `User.password` and
   `User.twoFactorSecret` are not exposed on the domain `User` entity and are
   never read by the export.
3. **Learner-scoped.** Every read path takes the authenticated `actorId` (or
   the owner's `userId` in the export) and filters to that learner. Admin
   review reads (capstone queue) are separate, audited, and never included in
   another learner's export.
4. **Exportable.** If an event is recorded, it appears in `ExportUserData`
   (`src/usecases/ExportUserData.ts`), unless the row is soft-deleted.
5. **No behavioural profiling.** There is no analytics adapter or destination in
   the codebase today. If one is added, it may consume only the columns listed
   below, and only with a documented lawful basis and retention period.

## Event schema

| Event                      | When it is recorded                                                                  | Stored in (Prisma model / repository)                                                                                                                                | Minimal fields                                                                                                                    | Export field                                                       |
| -------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `diagnostic.completed`     | Learner finishes the optional pre-course diagnostic (`/dashboard/diagnostic` action) | `User.diagnostic` JSONB via `UserRepository.recordDiagnostic` / `getLatestDiagnostic`                                                                                | `outcome` (`new` / `familiar` / `experienced`), `completedAt`                                                                     | `diagnostic`                                                       |
| `first_decision.completed` | Learner completes the guided first decision from `/dashboard/first-decision`         | A practised `SimulatorAttempt` for `bid-elevator` (started, submitted and graded through `StartSimulatorAttempt`, `SubmitSimulatorAttempt`, `GradeSimulatorAttempt`) | `simulatorId`, `mode`, `status`, `score`, timestamps, decisions                                                                   | `simulatorAttempts`                                                |
| `retrieval_check.answered` | Learner answers an in-lesson `<SelfCheck>` block                                     | `RetrievalCheckAttempt` via `RecordRetrievalCheck` / `IRetrievalCheckRepository`                                                                                     | `lessonSlug`, `checkId`, `correct`, `createdAt`                                                                                   | `retrievalCheckAttempts`                                           |
| `tool_attempt.recorded`    | Learner submits and receives feedback from any registered simulator                  | `SimulatorAttempt` + `SimulatorDecision` via `ISimulatorAttemptRepository`                                                                                           | `simulatorId`, `scenarioId`, `scenarioVersion`, `difficulty`, `mode`, `status`, `score`, `scoreDimensions`, decisions, timestamps | `simulatorAttempts`                                                |
| `artefact.saved`           | Learner saves or submits a portfolio artefact from a tool debrief                    | `LearnerArtefact` via `SaveArtefact` / `SubmitArtefact`                                                                                                              | `kind`, `title`, `status`, `scenarioRef`, `payload` (learner-authored rationale and fields), `submittedAt`                        | `artefacts`                                                        |
| `checkpoint.completed`     | Lesson marked complete, course started/completed, or a module quiz attempt finishes  | `ProgressEvent` (`lesson_completed` / `course_started` / `course_completed`) and `QuizAttempt`                                                                       | `courseId`, `lessonId`, `type`, `metadata`; `quizId`, `answers`, `score`, `passed`, timestamps                                    | `progressEvents`, `quizAttempts`                                   |
| `capstone.status_changed`  | Learner submits the capstone, or a reviewer returns/passes it                        | `CapstoneSubmission` via `SubmitCapstone`, `ReturnCapstoneForReview`, `PassCapstoneReview`                                                                           | `status`, `artefactIds`, `reviewerNote`, `submittedAt`, `decidedAt`, `decidedById`                                                | `capstoneSubmissions`                                              |
| Supporting records         | XP awarded, badge earned, enrollment created, order paid, certificate issued         | `XPEvent`, `BadgeAward`, `Enrollment`, `Order`, `Certificate`                                                                                                        | The entity's own learner-facing fields                                                                                            | `xpEvents`, `badgeAwards`, `enrollments`, `orders`, `certificates` |

## Deliberately excluded

- Credentials: `password`, `twoFactorSecret`, verification and reset tokens.
- Session material: JWT payloads, session ids, cookie values, IP addresses,
  user agents.
- Payment provider internals: PayMongo signatures and raw webhook bodies
  (these live in the webhook event log, not in a learner's export).
- Email content and delivery logs.
- Anything belonging to another learner.

## Account-data export contract

`ExportUserData` returns one JSON object with:

```text
exportedAt, profile{id,email,firstName,lastName,role,subscriptionTier,totalXp,createdAt},
orders, enrollments, certificates, badgeAwards, xpEvents, progressEvents,
quizAttempts, simulatorAttempts, artefacts, retrievalCheckAttempts,
diagnostic, capstoneSubmissions, notes
```

- `diagnostic` is the latest stored diagnostic result (`outcome`,
  `completedAt`) or `null`.
- `capstoneSubmissions` lists every capstone row for the learner, newest
  first, including status, attached artefact ids and reviewer note.
- `notes` stays empty; it exists so an export consumer can tell "no notes"
  from "field missing".

Every array is produced by an owner-scoped repository read
(`...Repo.findByUserId(userId)`, `listByUser(userId)`) and round-tripped
through `JSON.parse(JSON.stringify(...))` so the payload is plain JSON.

## Known limitation

The first-decision route is attribution only. The learner's bid-elevator
practice attempt is persisted like any other attempt, but the
`?from=first-decision` query string is not stored, so an export cannot
distinguish "first decision completed via the guided route" from "first
decision completed from the tool directly". Adding an explicit marker would
need a schema column or a dedicated event row; this document does not claim
one exists.
