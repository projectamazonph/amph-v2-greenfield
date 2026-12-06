/**
 * PrismaXPEventRepository.test.ts — covers the aggregate read and the
 * bounded recent-events read.
 *
 * Uses a hand-rolled in-memory PrismaClient fake so the test stays fast
 * and DB-free, following the pattern used by the other Prisma adapter
 * tests.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { PrismaXPEventRepository } from "@/infra/repositories/PrismaXPEventRepository";

interface XPEventRow {
  id: string;
  userId: string;
  amount: number;
  reason: string;
  refId: string | null;
  createdAt: Date;
}

class FakePrismaClient {
  rows: XPEventRow[] = [];
  findManyCalls: Array<unknown> = [];

  xPEvent = {
    findMany: async (args: {
      where: { userId: string; createdAt?: { gte: Date } };
      orderBy?: { createdAt: "asc" | "desc" };
      take?: number;
    }) => {
      this.findManyCalls.push(args);
      let rows = this.rows.filter((r) => r.userId === args.where.userId);
      if (args.where.createdAt?.gte) {
        const cutoff = args.where.createdAt.gte.getTime();
        rows = rows.filter((r) => r.createdAt.getTime() >= cutoff);
      }
      rows = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      if (typeof args.take === "number") rows = rows.slice(0, args.take);
      return rows;
    },

    aggregate: async (args: { where: { userId: string }; _sum: { amount: true } }) => {
      const total = this.rows
        .filter((r) => r.userId === args.where.userId)
        .reduce((sum, r) => sum + r.amount, 0);
      return { _sum: { amount: total } };
    },
  };
}

function makeRow(overrides: Partial<XPEventRow> = {}): XPEventRow {
  return {
    id: "xp_1",
    userId: "user_1",
    amount: 10,
    reason: "lesson_completed",
    refId: null,
    createdAt: new Date("2026-07-26T00:00:00Z"),
    ...overrides,
  };
}

describe("PrismaXPEventRepository", () => {
  let db: FakePrismaClient;
  let repo: PrismaXPEventRepository;

  beforeEach(() => {
    db = new FakePrismaClient();
    repo = new PrismaXPEventRepository(db as never);
  });

  describe("sumForUser", () => {
    it("sums the user's XP in the database", async () => {
      db.rows.push(makeRow({ id: "e1", amount: 10 }));
      db.rows.push(makeRow({ id: "e2", amount: 25 }));
      db.rows.push(makeRow({ id: "e3", userId: "user_2", amount: 100 }));

      const result = await repo.sumForUser("user_1");
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toBe(35);
    });

    it("returns 0 for a user with no XP events", async () => {
      const result = await repo.sumForUser("ghost");
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toBe(0);
    });
  });

  describe("findRecentByUserId", () => {
    it("reads only the window and caps the result at the limit", async () => {
      const cutoff = new Date("2026-07-26T00:00:00Z");
      db.rows.push(makeRow({ id: "old", createdAt: new Date("2026-07-25T00:00:00Z") }));
      db.rows.push(makeRow({ id: "new", createdAt: new Date("2026-07-27T00:00:00Z") }));

      const result = await repo.findRecentByUserId("user_1", cutoff, 5);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.map((e) => e.id)).toEqual(["new"]);

      const call = db.findManyCalls[0] as { take?: number };
      expect(call.take).toBe(5);
    });

    it("returns an empty array when nothing falls in the window", async () => {
      const result = await repo.findRecentByUserId("user_1", new Date("2026-08-01T00:00:00Z"), 5);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toEqual([]);
    });
  });
});
