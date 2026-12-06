/**
 * Unit tests for the paginated certificate reads on
 * InMemoryCertificateRepository: listPaged and countByStatus.
 *
 * The fake is the test double for the Prisma adapter, so both must
 * narrow by the same filters and report the same counts.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { InMemoryCertificateRepository } from "../InMemoryCertificateRepository";
import { createCertificate, type Certificate } from "@/domain/entities/Certificate";

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const HASH_C = "c".repeat(64);

function makeCert(
  overrides: Partial<{
    id: string;
    userId: string;
    courseId: string;
    verificationHash: string;
    issuedAt: Date;
    status: "active" | "revoked";
  }> = {},
): Certificate {
  const r = createCertificate({
    id: overrides.id ?? "cert-1",
    userId: overrides.userId ?? "u-1",
    courseId: overrides.courseId ?? "c-1",
    verificationHash: overrides.verificationHash ?? HASH_A,
    issuedAt: overrides.issuedAt ?? new Date("2025-01-01T00:00:00Z"),
  });
  if (!r.ok) throw new Error("makeCert failed: " + JSON.stringify(r.error));
  return overrides.status
    ? {
        ...r.value,
        status: overrides.status,
        revokedAt: overrides.status === "revoked" ? new Date() : null,
      }
    : r.value;
}

describe("InMemoryCertificateRepository.listPaged", () => {
  let repo: InMemoryCertificateRepository;

  beforeEach(async () => {
    repo = new InMemoryCertificateRepository();
    await repo.create(
      makeCert({
        id: "cert-1",
        userId: "u-1",
        courseId: "c-1",
        verificationHash: HASH_A,
        issuedAt: new Date("2025-01-01T00:00:00Z"),
      }),
    );
    await repo.create(
      makeCert({
        id: "cert-2",
        userId: "u-2",
        courseId: "c-2",
        verificationHash: HASH_B,
        issuedAt: new Date("2025-02-01T00:00:00Z"),
      }),
    );
    await repo.create(
      makeCert({
        id: "cert-3",
        userId: "u-3",
        courseId: "c-3",
        verificationHash: HASH_C,
        issuedAt: new Date("2025-03-01T00:00:00Z"),
        status: "revoked",
      }),
    );
  });

  it("returns one page and the total count of matching rows", async () => {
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

    const byCourse = await repo.listPaged({ search: "c-3" });
    expect(byCourse.ok).toBe(true);
    if (!byCourse.ok) return;
    expect(byCourse.value.rows.map((c) => c.id)).toEqual(["cert-3"]);

    const byHash = await repo.listPaged({ search: HASH_B });
    expect(byHash.ok).toBe(true);
    if (!byHash.ok) return;
    expect(byHash.value.rows.map((c) => c.id)).toEqual(["cert-2"]);
  });

  it("returns no rows when the search matches nothing", async () => {
    const r = await repo.listPaged({ search: "nobody" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.rows).toHaveLength(0);
    expect(r.value.totalCount).toBe(0);
  });

  it("propagates the error from listAll", async () => {
    repo.listAll = async () =>
      ({ ok: false, error: { kind: "db_error", message: "down" } }) as never;

    const r = await repo.listPaged();
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.kind).toBe("db_error");
  });
});

describe("InMemoryCertificateRepository.countByStatus", () => {
  it("counts the certificates in each status", async () => {
    const repo = new InMemoryCertificateRepository();
    await repo.create(makeCert({ id: "cert-1", userId: "u-1", courseId: "c-1" }));
    await repo.create(
      makeCert({
        id: "cert-2",
        userId: "u-2",
        courseId: "c-2",
        verificationHash: HASH_B,
        status: "revoked",
      }),
    );

    const r = await repo.countByStatus();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toEqual({ all: 2, active: 1, revoked: 1 });
  });

  it("counts zero when there are no certificates", async () => {
    const repo = new InMemoryCertificateRepository();

    const r = await repo.countByStatus();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toEqual({ all: 0, active: 0, revoked: 0 });
  });
});
