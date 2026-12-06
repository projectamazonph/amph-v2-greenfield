/**
 * InMemoryCertificateRepository.countNotRevoked.test.ts: the aggregate
 * that backs the admin dashboard's "certificates issued" tile.
 *
 * The fake has to honour the same postcondition as
 * PrismaCertificateRepository.countNotRevoked(): a certificate with a
 * revokedAt timestamp is not counted.
 */

import { describe, it, expect } from "vitest";
import { InMemoryCertificateRepository } from "@/infra/repositories/InMemoryCertificateRepository";
import type { Certificate } from "@/domain/entities/Certificate";

function makeCertificate(
  id: string,
  userId: string,
  courseId: string,
  revoked: boolean,
): Certificate {
  return {
    id,
    userId,
    courseId,
    verificationHash: `hash_${id}`,
    issuedAt: new Date(),
    revokedAt: revoked ? new Date() : null,
    revokedReason: revoked ? "Test revocation" : null,
    status: revoked ? "revoked" : "active",
  };
}

describe("InMemoryCertificateRepository.countNotRevoked", () => {
  it("counts only the certificates that were not revoked", async () => {
    const repo = new InMemoryCertificateRepository();
    await repo.create(makeCertificate("cert1", "u1", "c1", false));
    await repo.create(makeCertificate("cert2", "u2", "c1", false));
    await repo.create(makeCertificate("cert3", "u3", "c1", true));

    const result = await repo.countNotRevoked();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(2);
  });

  it("returns 0 when there is no certificate", async () => {
    const repo = new InMemoryCertificateRepository();

    const result = await repo.countNotRevoked();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(0);
  });
});
