/**
 * PrismaQuizAttemptRepository — production adapter for IQuizAttemptRepository.
 *
 * STORY-031: Quiz + QuizAttempt models + repositories.
 */

import { PrismaClient } from "@prisma/client";
import { Result } from "@/domain/shared/Result";
import type {
  IQuizAttemptRepository,
  QuizAttemptRepositoryError,
} from "@/ports/repositories/IQuizAttemptRepository";
import type { QuizAttempt, QuizAttemptAnswer } from "@/domain/entities/QuizAttempt";
import { isQuizAttemptStatus } from "@/domain/entities/QuizAttempt";

export class PrismaQuizAttemptRepository implements IQuizAttemptRepository {
  constructor(private readonly db: PrismaClient) {}

  async create(attempt: QuizAttempt): Promise<Result<QuizAttempt, QuizAttemptRepositoryError>> {
    try {
      // The attempt row and its answers are written in one transaction,
      // so a failure can never leave an attempt holding only some of
      // its answers. Same shape as PrismaQuizRepository.update().
      await this.db.$transaction([
        this.db.quizAttempt.create({
          data: {
            id: attempt.id,
            userId: attempt.userId,
            quizId: attempt.quizId,
            status: attempt.status,
            score: attempt.score,
            passed: attempt.passed,
            startedAt: attempt.startedAt,
            completedAt: attempt.completedAt,
          },
        }),
        ...(attempt.answers.length > 0
          ? [
              this.db.quizAttemptAnswer.createMany({
                data: attempt.answers.map((answer) => ({
                  attemptId: attempt.id,
                  questionId: answer.questionId,
                  selectedOptionId: answer.selectedOptionId,
                })),
              }),
            ]
          : []),
      ]);

      return Result.ok(attempt);
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async update(attempt: QuizAttempt): Promise<Result<QuizAttempt, QuizAttemptRepositoryError>> {
    try {
      // The graded attempt, the deletion of the old answers and the
      // insert of the new ones are one transaction. Without it a
      // failure between the delete and the last insert would leave the
      // attempt with no answers at all.
      await this.db.$transaction([
        this.db.quizAttempt.update({
          where: { id: attempt.id },
          data: {
            status: attempt.status,
            score: attempt.score,
            passed: attempt.passed,
            completedAt: attempt.completedAt,
          },
        }),
        this.db.quizAttemptAnswer.deleteMany({ where: { attemptId: attempt.id } }),
        ...(attempt.answers.length > 0
          ? [
              this.db.quizAttemptAnswer.createMany({
                data: attempt.answers.map((answer) => ({
                  attemptId: attempt.id,
                  questionId: answer.questionId,
                  selectedOptionId: answer.selectedOptionId,
                })),
              }),
            ]
          : []),
      ]);

      return Result.ok(attempt);
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findById(id: string): Promise<Result<QuizAttempt | null, QuizAttemptRepositoryError>> {
    try {
      const row = await this.db.quizAttempt.findUnique({ where: { id } });
      if (!row) return Result.ok(null);
      const answers = await this.loadAnswers(id);
      return Result.ok(this.mapRow(row, answers));
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findByUserAndQuiz(
    userId: string,
    quizId: string,
  ): Promise<Result<readonly QuizAttempt[], QuizAttemptRepositoryError>> {
    try {
      const rows = await this.db.quizAttempt.findMany({
        where: { userId, quizId },
        orderBy: { startedAt: "desc" },
      });

      const attempts = await Promise.all(
        rows.map(
          async (row: {
            id: string;
            userId: string;
            quizId: string;
            status: string;
            score: number | null;
            passed: boolean | null;
            startedAt: Date;
            completedAt: Date | null;
          }) => {
            const answers = await this.loadAnswers(row.id);
            return this.mapRow(row, answers);
          },
        ),
      );

      return Result.ok(attempts);
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findByUserId(
    userId: string,
  ): Promise<Result<readonly QuizAttempt[], QuizAttemptRepositoryError>> {
    try {
      const rows = await this.db.quizAttempt.findMany({
        where: { userId },
        orderBy: { startedAt: "desc" },
      });
      if (rows.length === 0) return Result.ok([]);
      // One query for every answer of every attempt, grouped in memory,
      // instead of one query per attempt.
      const answersByAttempt = await this.loadAnswersForAttempts(rows.map((row) => row.id));
      const attempts = rows.map((row) => this.mapRow(row, answersByAttempt.get(row.id) ?? []));
      return Result.ok(attempts);
    } catch (err) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findLatestByUserAndQuiz(
    userId: string,
    quizId: string,
  ): Promise<Result<QuizAttempt | null, QuizAttemptRepositoryError>> {
    try {
      const row = await this.db.quizAttempt.findFirst({
        where: { userId, quizId },
        orderBy: { startedAt: "desc" },
      });
      if (!row) return Result.ok(null);
      const answers = await this.loadAnswers(row.id);
      return Result.ok(this.mapRow(row, answers));
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async countByQuizId(quizId: string): Promise<Result<number, QuizAttemptRepositoryError>> {
    try {
      const n = await this.db.quizAttempt.count({ where: { quizId } });
      return Result.ok(n);
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  private async loadAnswers(attemptId: string): Promise<QuizAttemptAnswer[]> {
    const rows = await this.db.quizAttemptAnswer.findMany({ where: { attemptId } });
    return rows.map((r: { questionId: string; selectedOptionId: string }) => ({
      questionId: r.questionId,
      selectedOptionId: r.selectedOptionId,
    }));
  }

  /**
   * Load the answers of several attempts in one query, grouped by
   * attempt id.
   */
  private async loadAnswersForAttempts(
    attemptIds: readonly string[],
  ): Promise<Map<string, QuizAttemptAnswer[]>> {
    const grouped = new Map<string, QuizAttemptAnswer[]>();
    if (attemptIds.length === 0) return grouped;
    const rows = await this.db.quizAttemptAnswer.findMany({
      where: { attemptId: { in: [...attemptIds] } },
    });
    for (const r of rows as Array<{
      attemptId: string;
      questionId: string;
      selectedOptionId: string;
    }>) {
      const answer: QuizAttemptAnswer = {
        questionId: r.questionId,
        selectedOptionId: r.selectedOptionId,
      };
      const bucket = grouped.get(r.attemptId);
      if (bucket) {
        bucket.push(answer);
      } else {
        grouped.set(r.attemptId, [answer]);
      }
    }
    return grouped;
  }

  private mapRow(
    row: {
      id: string;
      userId: string;
      quizId: string;
      status: string;
      score: number | null;
      passed: boolean | null;
      startedAt: Date;
      completedAt: Date | null;
    },
    answers: QuizAttemptAnswer[],
  ): QuizAttempt {
    if (!isQuizAttemptStatus(row.status)) {
      // Caught by the surrounding try/catch in every caller and turned
      // into a db_error. A corrupt or legacy status value must not
      // silently hydrate a QuizAttempt that bypasses the entity's
      // completeQuizAttempt() transition guard.
      throw new Error(`QuizAttempt ${row.id} has an invalid persisted status: "${row.status}"`);
    }
    return {
      id: row.id,
      userId: row.userId,
      quizId: row.quizId,
      status: row.status,
      score: row.score,
      passed: row.passed,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
      answers: Object.freeze(answers),
    };
  }
}
