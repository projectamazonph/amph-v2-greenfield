/**
 * PrismaQuizAttemptRepository.test.ts — audit hardening follow-up.
 *
 * No test coverage existed for this adapter before this change. Focused
 * on the new status validation added to mapRow() (mirrors
 * PrismaOrderRepository's PaymentStatus.isValid() guard) — a corrupt or
 * legacy status string must not silently hydrate a QuizAttempt that
 * bypasses the completeQuizAttempt() transition guard.
 *
 * Hand-rolled in-memory PrismaClient fake, following the pattern
 * established by PrismaAuditLog.test.ts.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { PrismaQuizAttemptRepository } from "@/infra/repositories/PrismaQuizAttemptRepository";
import type { QuizAttempt } from "@/domain/entities/QuizAttempt";

interface QuizAttemptRow {
  id: string;
  userId: string;
  quizId: string;
  status: string;
  score: number | null;
  passed: boolean | null;
  startedAt: Date;
  completedAt: Date | null;
}

function makeRow(overrides: Partial<QuizAttemptRow> = {}): QuizAttemptRow {
  return {
    id: "qa_1",
    userId: "user_1",
    quizId: "quiz_1",
    status: "in_progress",
    score: null,
    passed: null,
    startedAt: new Date("2026-07-26T00:00:00Z"),
    completedAt: null,
    ...overrides,
  };
}

interface AnswerRow {
  attemptId: string;
  questionId: string;
  selectedOptionId: string;
}

function makeAttemptWithAnswers(overrides: Partial<QuizAttempt> = {}): QuizAttempt {
  return {
    id: "qa_1",
    userId: "user_1",
    quizId: "quiz_1",
    status: "in_progress",
    answers: [
      { questionId: "q1", selectedOptionId: "o1" },
      { questionId: "q2", selectedOptionId: "o2" },
    ],
    score: null,
    passed: null,
    startedAt: new Date("2026-07-26T00:00:00Z"),
    completedAt: null,
    ...overrides,
  };
}

class FakePrismaClient {
  rows: QuizAttemptRow[] = [];
  answers: AnswerRow[] = [];
  /** Number of $transaction calls the adapter made. */
  transactionCalls = 0;
  /** Number of answer queries the adapter made. */
  answerQueries = 0;

  quizAttempt = {
    // The writes are deferred to a microtask so they only take effect
    // when the transaction awaits them, exactly like a PrismaPromise.
    create: (args: { data: Omit<QuizAttemptRow, "startedAt"> & { startedAt?: Date } }) =>
      Promise.resolve().then(() => {
        if (this.rows.some((r) => r.id === args.data.id)) {
          const err = new Error("unique constraint violation on quiz_attempts id") as Error & {
            code: string;
          };
          err.code = "P2002";
          throw err;
        }
        const row: QuizAttemptRow = {
          ...args.data,
          startedAt: args.data.startedAt ?? new Date(),
        };
        this.rows.push(row);
        return row;
      }),
    update: (args: { where: { id: string }; data: Partial<QuizAttemptRow> }) =>
      Promise.resolve().then(() => {
        const row = this.rows.find((r) => r.id === args.where.id);
        if (!row) {
          const err = new Error("Record to update not found") as Error & { code: string };
          err.code = "P2025";
          throw err;
        }
        Object.assign(row, args.data);
        return row;
      }),
    findUnique: async (args: { where: { id: string } }) => {
      return this.rows.find((r) => r.id === args.where.id) ?? null;
    },
    findMany: async (args: {
      where: { userId?: string; quizId?: string };
      orderBy?: { startedAt: "asc" | "desc" };
    }) => {
      let rows = this.rows;
      if (args.where.userId !== undefined) {
        rows = rows.filter((r) => r.userId === args.where.userId);
      }
      if (args.where.quizId !== undefined) {
        rows = rows.filter((r) => r.quizId === args.where.quizId);
      }
      return [...rows].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
    },
    findFirst: async (args: { where: { userId: string; quizId: string } }) => {
      return (
        this.rows.find((r) => r.userId === args.where.userId && r.quizId === args.where.quizId) ??
        null
      );
    },
    count: async (args: { where: { quizId: string } }) => {
      return this.rows.filter((r) => r.quizId === args.where.quizId).length;
    },
  };

  quizAttemptAnswer = {
    createMany: (args: { data: AnswerRow[] }) =>
      Promise.resolve().then(() => {
        this.answers.push(...args.data);
        return { count: args.data.length };
      }),
    deleteMany: (args: { where: { attemptId: string } }) =>
      Promise.resolve().then(() => {
        const before = this.answers.length;
        this.answers = this.answers.filter((a) => a.attemptId !== args.where.attemptId);
        return { count: before - this.answers.length };
      }),
    findMany: async (args: { where: { attemptId: string | { in: readonly string[] } } }) => {
      this.answerQueries += 1;
      const filter = args.where.attemptId;
      if (typeof filter === "string") {
        return this.answers.filter((a) => a.attemptId === filter);
      }
      const wanted = new Set(filter.in);
      return this.answers.filter((a) => wanted.has(a.attemptId));
    },
  };

  $transaction = async <T>(ops: Promise<T>[]): Promise<T[]> => {
    this.transactionCalls += 1;
    const rowsSnapshot = [...this.rows];
    const answersSnapshot = [...this.answers];
    try {
      const results: T[] = [];
      for (const op of ops) {
        results.push(await op);
      }
      return results;
    } catch (err) {
      // Roll back, the way a real transaction would.
      this.rows = rowsSnapshot;
      this.answers = answersSnapshot;
      throw err;
    }
  };
}

describe("PrismaQuizAttemptRepository", () => {
  let db: FakePrismaClient;
  let repo: PrismaQuizAttemptRepository;

  beforeEach(() => {
    db = new FakePrismaClient();
    repo = new PrismaQuizAttemptRepository(db as never);
  });

  describe("happy path", () => {
    it("findById maps a valid row to a QuizAttempt with its answers", async () => {
      db.rows.push(makeRow());
      db.answers.push({ attemptId: "qa_1", questionId: "q1", selectedOptionId: "o1" });

      const result = await repo.findById("qa_1");
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value?.status).toBe("in_progress");
      expect(result.value?.answers).toEqual([{ questionId: "q1", selectedOptionId: "o1" }]);
    });

    it("findById returns ok(null) when not found", async () => {
      const result = await repo.findById("nope");
      expect(result.ok).toBe(true);
      expect(result.ok && result.value).toBeNull();
    });

    it("findByUserAndQuiz maps every matching row", async () => {
      db.rows.push(makeRow({ id: "qa_1", status: "completed" }));
      db.rows.push(makeRow({ id: "qa_2", status: "in_progress" }));
      const result = await repo.findByUserAndQuiz("user_1", "quiz_1");
      expect(result.ok && result.value).toHaveLength(2);
    });

    it("findLatestByUserAndQuiz maps the row", async () => {
      db.rows.push(makeRow());
      const result = await repo.findLatestByUserAndQuiz("user_1", "quiz_1");
      expect(result.ok && result.value?.id).toBe("qa_1");
    });
  });

  // ── Atomic writes ───────────────────────────────────────────

  describe("create writes the attempt and its answers atomically", () => {
    it("persists the attempt and every answer in one transaction", async () => {
      const result = await repo.create(makeAttemptWithAnswers());
      expect(result.ok).toBe(true);
      expect(db.transactionCalls).toBe(1);
      expect(db.rows).toHaveLength(1);
      expect(db.answers).toHaveLength(2);
      expect(db.answers.map((a) => a.questionId)).toEqual(["q1", "q2"]);
    });

    it("still writes the attempt when it carries no answers", async () => {
      const result = await repo.create(makeAttemptWithAnswers({ answers: [] }));
      expect(result.ok).toBe(true);
      expect(db.transactionCalls).toBe(1);
      expect(db.rows).toHaveLength(1);
      expect(db.answers).toHaveLength(0);
    });

    it("returns db_error and writes nothing when the attempt row fails", async () => {
      db.rows.push(makeRow({ id: "qa_1" }));
      const result = await repo.create(makeAttemptWithAnswers());
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe("db_error");
      expect(db.answers).toHaveLength(0);
    });
  });

  describe("update replaces the answers inside one transaction", () => {
    it("swaps the old answers for the new ones in a single transaction", async () => {
      db.rows.push(makeRow({ id: "qa_1", status: "in_progress" }));
      db.answers.push({ attemptId: "qa_1", questionId: "old-q", selectedOptionId: "old-o" });

      const result = await repo.update(
        makeAttemptWithAnswers({
          status: "completed",
          score: 100,
          passed: true,
          completedAt: new Date("2026-07-26T01:00:00Z"),
        }),
      );
      expect(result.ok).toBe(true);
      expect(db.transactionCalls).toBe(1);
      expect(db.answers.map((a) => a.questionId)).toEqual(["q1", "q2"]);
    });

    it("returns db_error when the attempt does not exist", async () => {
      const result = await repo.update(makeAttemptWithAnswers());
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe("db_error");
    });
  });

  // ── Batched answer reads ────────────────────────────────────

  describe("findByUserId reads every attempt's answers in one query", () => {
    it("groups the answers per attempt with a single answer query", async () => {
      db.rows.push(makeRow({ id: "qa_1" }));
      db.rows.push(makeRow({ id: "qa_2" }));
      db.answers.push({ attemptId: "qa_1", questionId: "q1", selectedOptionId: "o1" });
      db.answers.push({ attemptId: "qa_2", questionId: "q9", selectedOptionId: "o9" });

      const result = await repo.findByUserId("user_1");
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toHaveLength(2);
      expect(db.answerQueries).toBe(1);
      const first = result.value.find((a) => a.id === "qa_1");
      const second = result.value.find((a) => a.id === "qa_2");
      expect(first?.answers).toEqual([{ questionId: "q1", selectedOptionId: "o1" }]);
      expect(second?.answers).toEqual([{ questionId: "q9", selectedOptionId: "o9" }]);
    });

    it("returns an empty array without querying answers when the user has no attempts", async () => {
      const result = await repo.findByUserId("user_1");
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toEqual([]);
      expect(db.answerQueries).toBe(0);
    });
  });

  describe("corrupt status guard", () => {
    it("findById returns db_error for an invalid persisted status", async () => {
      db.rows.push(makeRow({ status: "not_a_real_status" }));
      const result = await repo.findById("qa_1");
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe("db_error");
    });

    it("findByUserAndQuiz returns db_error if any row has an invalid status", async () => {
      db.rows.push(makeRow({ id: "qa_1", status: "in_progress" }));
      db.rows.push(makeRow({ id: "qa_2", status: "bogus" }));
      const result = await repo.findByUserAndQuiz("user_1", "quiz_1");
      expect(result.ok).toBe(false);
    });

    it("findLatestByUserAndQuiz returns db_error for an invalid persisted status", async () => {
      db.rows.push(makeRow({ status: "bogus" }));
      const result = await repo.findLatestByUserAndQuiz("user_1", "quiz_1");
      expect(result.ok).toBe(false);
    });
  });
});
