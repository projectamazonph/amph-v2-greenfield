/**
 * InMemoryCertificateRepository — fast in-memory fake for tests.
 *
 * STORY-041: Certificate model + repo + IssueCertificate use case.
 */

import { Result } from "@/domain/shared/Result";
import type {
  ICertificateRepository,
  CertificateFilter,
  CertificatePage,
  CertificateRepositoryError,
  CertificateStatusCounts,
} from "@/ports/repositories/ICertificateRepository";
import type { Certificate } from "@/domain/entities/Certificate";

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

export class InMemoryCertificateRepository implements ICertificateRepository {
  private certs = new Map<string, Certificate>(); // key = cert.id

  async create(cert: Certificate): Promise<Result<Certificate, CertificateRepositoryError>> {
    // Enforce UNIQUE (userId, courseId) — mirrors DB constraint
    const duplicate = [...this.certs.values()].find(
      (c) => c.userId === cert.userId && c.courseId === cert.courseId,
    );
    if (duplicate) {
      return Result.err({
        kind: "db_error",
        message: "Certificate already exists for this user/course",
      });
    }
    this.certs.set(cert.id, cert);
    return Result.ok(cert);
  }

  async findById(id: string): Promise<Result<Certificate | null, CertificateRepositoryError>> {
    return Result.ok(this.certs.get(id) ?? null);
  }

  async findByVerificationHash(
    hash: string,
  ): Promise<Result<Certificate | null, CertificateRepositoryError>> {
    const found = [...this.certs.values()].find((c) => c.verificationHash === hash);
    return Result.ok(found ?? null);
  }

  async findByUserId(
    userId: string,
  ): Promise<Result<readonly Certificate[], CertificateRepositoryError>> {
    const found = [...this.certs.values()]
      .filter((c) => c.userId === userId)
      .sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime()); // newest first
    return Result.ok(found);
  }

  async update(cert: Certificate): Promise<Result<Certificate, CertificateRepositoryError>> {
    if (!this.certs.has(cert.id)) {
      return Result.err({ kind: "not_found" });
    }
    this.certs.set(cert.id, cert);
    return Result.ok(cert);
  }

  async listAll(filters?: {
    status?: "active" | "revoked";
  }): Promise<Result<readonly Certificate[], CertificateRepositoryError>> {
    const all = [...this.certs.values()];
    const filtered = filters?.status ? all.filter((c) => c.status === filters.status) : all;
    // Newest first, matching the order used by findByUserId so the
    // admin list view is consistent.
    const sorted = filtered.sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime());
    return Result.ok(sorted);
  }

  async listPaged(
    filter?: CertificateFilter,
  ): Promise<Result<CertificatePage, CertificateRepositoryError>> {
    // listAll owns the status filter and the newest-first order, so the
    // paged read stays consistent with the unpaged one.
    const listed = await this.listAll({ status: filter?.status });
    if (!listed.ok) {
      return Result.err(listed.error);
    }
    const search = filter?.search?.trim().toLowerCase();
    const matched = search
      ? listed.value.filter(
          (c) =>
            c.userId.toLowerCase().includes(search) ||
            c.courseId.toLowerCase().includes(search) ||
            c.verificationHash.toLowerCase().includes(search),
        )
      : [...listed.value];
    const page = Math.max(1, filter?.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, filter?.pageSize ?? DEFAULT_PAGE_SIZE));
    const start = (page - 1) * pageSize;
    return Result.ok({
      rows: matched.slice(start, start + pageSize),
      totalCount: matched.length,
      page,
      pageSize,
    });
  }

  async countByStatus(): Promise<Result<CertificateStatusCounts, CertificateRepositoryError>> {
    const all = [...this.certs.values()];
    return Result.ok({
      all: all.length,
      active: all.filter((c) => c.status === "active").length,
      revoked: all.filter((c) => c.status === "revoked").length,
    });
  }

  async countNotRevoked(): Promise<Result<number, CertificateRepositoryError>> {
    let count = 0;
    for (const cert of this.certs.values()) {
      if (cert.revokedAt === null) count += 1;
    }
    return Result.ok(count);
  }

  /** Clear all certificates. Call between tests. */
  clear(): void {
    this.certs.clear();
  }
}
