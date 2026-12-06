/**
 * InMemoryXPEventRepository.test.ts — covers the aggregate read and the
 * bounded recent-events read that replaced the "load every XP row and
 * sum it in JS" dashboard path.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { InMemoryXPEventRepository } from "@/infra/repositories/InMemoryXPEventRepository";
import { createXPEvent } from "@/domain/entities/XPEvent";
import type { XPEvent } from "@/domain/entities/XPEvent";

function makeEvent(overrides: Partial<XPEvent> & { id: string }): XPEvent {
  const result = createXPEvent({
    id: overrides.id,
    userId: overrides.userId ?? "user-1",
    amount: overrides.amount ?? 10,
    reason: overrides.reason ?? "lesson_completed",
    refId: overrides.refId,
    createdAt: overrides.createdAt ?? new Date("2026-07-26T00:00:00Z"),
  });
  if (!result.ok) throw new Error("Fixture creation failed");
  return result.value;
}

describe("InMemoryXPEventRepository", () => {
  let repo: InMemoryXPEventRepository;

  beforeEach(() => {
    repo = new InMemoryXPEventRepository();
  });

  describe("sumForUser", () => {
    it("sums only the events of the given user", async () => {
      await repo.create(makeEvent({ id: "e1", userId: "user-1", amount: 10 }));
      await repo.create(makeEvent({ id: "e2", userId: "user-1", amount: 25 }));
      await repo.create(makeEvent({ id: "e3", userId: "user-2", amount: 100 }));

      const result = await repo.sumForUser("user-1");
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
    it("returns only the events at or after the cutoff, newest first", async () => {
      const cutoff = new Date("2026-07-26T00:00:00Z");
      await repo.create(
        makeEvent({ id: "old", userId: "user-1", createdAt: new Date("2026-07-25T00:00:00Z") }),
      );
      await repo.create(
        makeEvent({ id: "new", userId: "user-1", createdAt: new Date("2026-07-27T00:00:00Z") }),
      );
      await repo.create(
        makeEvent({ id: "other", userId: "user-2", createdAt: new Date("2026-07-27T00:00:00Z") }),
      );

      const result = await repo.findRecentByUserId("user-1", cutoff, 10);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.map((e) => e.id)).toEqual(["new"]);
    });

    it("never returns more rows than the limit", async () => {
      const cutoff = new Date("2026-07-26T00:00:00Z");
      await repo.create(
        makeEvent({ id: "a", userId: "user-1", createdAt: new Date("2026-07-26T01:00:00Z") }),
      );
      await repo.create(
        makeEvent({ id: "b", userId: "user-1", createdAt: new Date("2026-07-26T02:00:00Z") }),
      );
      await repo.create(
        makeEvent({ id: "c", userId: "user-1", createdAt: new Date("2026-07-26T03:00:00Z") }),
      );

      const result = await repo.findRecentByUserId("user-1", cutoff, 2);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toHaveLength(2);
      expect(result.value.map((e) => e.id)).toEqual(["c", "b"]);
    });

    it("returns an empty array when nothing falls in the window", async () => {
      const result = await repo.findRecentByUserId("user-1", new Date("2026-08-01T00:00:00Z"), 10);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toEqual([]);
    });
  });
});
