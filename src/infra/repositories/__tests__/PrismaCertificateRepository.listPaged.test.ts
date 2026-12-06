/**
 * PrismaCertificateRepository adapter test for the paginated reads:
 * listPaged and countByStatus.
 *
 * Uses a hand-rolled in-memory PrismaClient fake so the test stays fast
 * and DB-free, following the pattern established by
 * PrismaDiscountCodeRepository.test.ts.
 */

import { describe, it, expect, beforeEach } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { PrismaCertificateRepository } from "@/infra/repositories/PrismaCertificateRepository";

interface CertRow {
  id: string;
  userId: string;
  courseId: string;
  verificationHash: string;
  issuedAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  status: string;
}

interface WhereClause {
  status?: string;
  OR?: Array<Record<string, { contains?: string; mode?: string }>>;
}

function matches(row: CertRow, where?: WhereClause): boolean {
  if (!where) return true;
  if (typeof where.status === "string" && row.status !== where.status) return false;
  if (where.OR) {
    const hit = where.OR.some((clause) =>
      Object.entries(clause).some(([field, spec]) => {
        if (typeof spec.contains !== "string") return false;
        const value = row[field as keyof CertRow];
        if (typeof value !== "string") return false;
        const insensitive = spec.mode === "insensitive";
        const haystack = insensitive ? value.toLowerCase() : value;
        const needle = insensitive ? spec.contains.toLowerCase() : spec.contains;
        return haystack.includes(needle);
      }),
    );
    if (!hit) return false;
  }
  return true;
}

class FakePrisma {
  rows: CertRow[] = [];
  failNext = false;

  certificate = {
    findMany: async (args: {
      where?: WhereClause;
      orderBy?: { issuedAt?: string };
      skip?: number;
      take?: number;
    }) => {
      if (this.failNext) {
        this.failNext = false;
        throw new Error("forced findMany error");
      }
      const filtered = this.rows.filter((r) => matches(r, args.where));
      const sorted = [...filtered].sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime());
      const skip = args.skip ?? 0;
      const take = args.take ?? sorted.length;
      return sorted.slice(skip, skip + take);
    },
    count: async (args: { where?: WhereClause }) => {
      if (this.failNext) {
        this.failNext = false;
        throw new Error("forced count error");
      }
      return this.rows.filter((r) => matches(r, args.where)).length;
    },
  };
}

function makeRepo() {
  const db = new FakePrisma();
  const repo = new PrismaCertificateRepository(db as unknown as PrismaClient);
  return { db, repo };
}

function row(overrides: Partial<CertRow> = {}): CertRow {
  return {
    id: "cert-1",
    userId: "u-1",
    courseId: "c-1",
    verificationHash: "a".repeat(64),
    issuedAt: new Date("2025-01-01T00:00:00Z"),
    revokedAt: null,
    revokedReason: null,
    status: "active",
    ...overrides,
  };
}

describe("PrismaCertificateRepository.listPaged", () => {
  let db: FakePrisma;
  let repo: PrismaCertificateRepository;

  beforeEach(() => {
    const built = makeRepo();
    db = built.db;
    repo = built.repo;
    db.rows = [
      row({ id: "cert-1", issuedAt: new Date("2025-01-01T00:00:00Z") }),
      row({
        id: "cert-2",
        userId: "u-2",
        courseId: "c-2",
        verificationHash: "b".repeat(64),
        issuedAt: new Date("2025-02-01T00:00:00Z"),
      }),
      row({
        id: "cert-3",
        userId: "u-3",
        courseId: "c-3",
        verificationHash: "c".repeat(64),
        issuedAt: new Date("2025-03-01T00:00:00Z"),
        status: "revoked",
        revokedAt: new Date("2025-04-01T00:00:00Z"),
      }),
    ];
  });

  it("returns the first page newest first, plus the total count", async () => {
    const r = await repo.listPaged({ page: 1, pageSize: 2 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.rows.map((c) => c.id)).toEqual(["cert-3", "cert-2"]);
    expect(r.value.totalCount).toBe(3);
    expect(r.value.page).toBe(1);
    expect(r.value.pageSize).toBe(2);
  });

  it("returns the second page", async () => {
    const r = await repo.listPaged({ page: 2, pageSize: 2 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.rows.map((c) => c.id)).toEqual(["cert-1"]);
    expect(r.value.totalCount).toBe(3);
  });

  it("returns no rows for a page past the end but keeps the total count", async () => {
    const r = await repo.listPaged({ page: 99, pageSize: 2 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.rows).toHaveLength(0);
    expect(r.value.totalCount).toBe(3);
  });

  it("filters by status", async () => {
    const r = await repo.listPaged({ status: "revoked" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.rows.map((c) => c.id)).toEqual(["cert-3"]);
    expect(r.value.totalCount).toBe(1);
  });

  it("searches the student id, the course id, and the hash, case-insensitively", async () => {
    const byUser = await repo.listPaged({ search: "U-2" });
    expect(byUser.ok).toBe(true);
    if (!byUser.ok) return;
    expect(byUser.value.rows.map((c) => c.id)).toEqual(["cert-2"]);
    expect(byUser.value.totalCount).toBe(1);

    const byCourse = await repo.listPaged({ search: "c-3" });
    expect(byCourse.ok).toBe(true);
    if (!byCourse.ok) return;
    expect(byCourse.value.rows.map((c) => c.id)).toEqual(["cert-3"]);

    const byHash = await repo.listPaged({ search: "B".repeat(64) });
    expect(byHash.ok).toBe(true);
    if (!byHash.ok) return;
    expect(byHash.value.rows.map((c) => c.id)).toEqual(["cert-2"]);
  });

  it("returns db_error when Prisma throws", async () => {
    db.failNext = true;

    const r = await repo.listPaged();
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.kind).toBe("db_error");
  });
});

describe("PrismaCertificateRepository.countByStatus", () => {
  it("counts the certificates in each status", async () => {
    const { db, repo } = makeRepo();
    db.rows = [
      row({ id: "cert-1" }),
      row({
        id: "cert-2",
        userId: "u-2",
        courseId: "c-2",
        verificationHash: "b".repeat(64),
        status: "revoked",
        revokedAt: new Date("2025-04-01T00:00:00Z"),
      }),
    ];

    const r = await repo.countByStatus();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toEqual({ all: 2, active: 1, revoked: 1 });
  });

  it("returns db_error when Prisma throws", async () => {
    const { db, repo } = makeRepo();
    db.failNext = true;

    const r = await repo.countByStatus();
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.kind).toBe("db_error");
  });
});
