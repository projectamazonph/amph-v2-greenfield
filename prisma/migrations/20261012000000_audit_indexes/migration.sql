-- Audit pass: the quiz tree and the XP event log were read through
-- columns that had no supporting index.
--
-- Quiz / QuizQuestion / QuizOption are filtered on courseId, quizId
-- and questionId respectively. The Prisma schema declared no
-- @@index at all on those three models, so every read was a
-- sequential scan.
--
-- XPEvent is filtered on userId and sorted by createdAt desc; the
-- existing single-column userId index cannot satisfy that sort.
--
-- Deliberately NOT CREATE INDEX CONCURRENTLY: this migration carries
-- four statements and runs inside Prisma's default per-migration
-- transaction wrapper, which keeps the four indexes atomic with each
-- other. The earlier index migrations in this repo use CONCURRENTLY
-- because each of them carried a single statement and opted out of
-- the transaction wrapper. These four tables are small (quizzes,
-- quiz questions, quiz options, XP events), so a plain CREATE INDEX
-- completes in milliseconds.
--
-- IF NOT EXISTS matches the convention used by the other index
-- migrations in this repo, so re-applying the file after a partial
-- apply is safe.

CREATE INDEX IF NOT EXISTS "quizzes_courseId_idx" ON "quizzes"("courseId");
CREATE INDEX IF NOT EXISTS "quiz_questions_quizId_idx" ON "quiz_questions"("quizId");
CREATE INDEX IF NOT EXISTS "quiz_options_questionId_idx" ON "quiz_options"("questionId");
CREATE INDEX IF NOT EXISTS "xp_events_userId_createdAt_idx" ON "xp_events"("userId", "createdAt");
