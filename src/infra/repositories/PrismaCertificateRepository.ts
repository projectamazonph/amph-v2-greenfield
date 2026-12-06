/**
 * PrismaCertificateRepository — production adapter for ICertificateRepository.
 *
 * STORY-041: Certificate model + repo + IssueCertificate use case.
 */

import { PrismaClient } from "@prisma/client";
import { Result } from "@/domain/shared/Result";
import type {
  ICertificateRepository,
  CertificateFilter,
  CertificatePage,
  CertificateRepositoryError,
  CertificateStatusCounts,
} from "@/ports/repositories/ICertificateRepository";
import type { Certificate, CertificateStatus } from "@/domain/entities/Certificate";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CertificateRow = any;

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

export class PrismaCertificateRepository implements ICertificateRepository {
  constructor(private readonly db: PrismaClient) {}

  async create(cert: Certificate): Promise<Result<Certificate, CertificateRepositoryError>> {
    try {
      const row = await this.db.certificate.create({
        data: {
          id: cert.id,
          userId: cert.userId,
          courseId: cert.courseId,
          verificationHash: cert.verificationHash,
          issuedAt: cert.issuedAt,
          revokedAt: cert.revokedAt,
          revokedReason: cert.revokedReason,
          status: cert.status,
        },
      });
      return Result.ok(this.mapRow(row));
    } catch (err: unknown) {
      const msg = String(err);
      // P2002 = unique constraint violation (userId+courseId or verificationHash collision)
      if (msg.includes("P2002") || msg.includes("unique")) {
        return Result.err({ kind: "db_error", message: "Certificate already exists" });
      }
      return Result.err({ kind: "db_error", message: msg });
    }
  }

  async findById(id: string): Promise<Result<Certificate | null, CertificateRepositoryError>> {
    try {
      const row = await this.db.certificate.findUnique({ where: { id } });
      return Result.ok(row ? this.mapRow(row) : null);
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findByVerificationHash(
    hash: string,
  ): Promise<Result<Certificate | null, CertificateRepositoryError>> {
    try {
      const row = await this.db.certificate.findUnique({ where: { verificationHash: hash } });
      return Result.ok(row ? this.mapRow(row) : null);
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findByUserId(
    userId: string,
  ): Promise<Result<readonly Certificate[], CertificateRepositoryError>> {
    try {
      const rows: CertificateRow[] = await this.db.certificate.findMany({
        where: { userId },
        orderBy: { issuedAt: "desc" },
      });
      return Result.ok(rows.map((r) => this.mapRow(r)));
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async update(cert: Certificate): Promise<Result<Certificate, CertificateRepositoryError>> {
    try {
      const row = await this.db.certificate.update({
        where: { id: cert.id },
        data: {
          revokedAt: cert.revokedAt,
          revokedReason: cert.revokedReason,
          status: cert.status,
        },
      });
      return Result.ok(this.mapRow(row));
    } catch (err: unknown) {
      const msg = String(err);
      // P2025 = record not found
      if (msg.includes("P2025") || msg.includes("Record to update not found")) {
        return Result.err({ kind: "not_found" });
      }
      return Result.err({ kind: "db_error", message: msg });
    }
  }

  async listAll(filters?: {
    status?: "active" | "revoked";
  }): Promise<Result<readonly Certificate[], CertificateRepositoryError>> {
    try {
      const rows: CertificateRow[] = await this.db.certificate.findMany({
        where: filters?.status ? { status: filters.status } : undefined,
        orderBy: { issuedAt: "desc" },
      });
      return Result.ok(rows.map((r) => this.mapRow(r)));
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async listPaged(
    filter?: CertificateFilter,
  ): Promise<Result<CertificatePage, CertificateRepositoryError>> {
    const page = Math.max(1, filter?.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, filter?.pageSize ?? DEFAULT_PAGE_SIZE));
    const search = filter?.search?.trim();
    try {
      const where = {
        ...(filter?.status !== undefined ? { status: filter.status } : {}),
        ...(search
          ? {
              OR: [
                { userId: { contains: search, mode: "insensitive" as const } },
                { courseId: { contains: search, mode: "insensitive" as const } },
                { verificationHash: { contains: search, mode: "insensitive" as const } },
              ],
            }
          : {}),
      };
      const [rows, totalCount] = await Promise.all([
        this.db.certificate.findMany({
          where,
          orderBy: { issuedAt: "desc" },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        this.db.certificate.count({ where }),
      ]);
      return Result.ok({
        rows: rows.map((r) => this.mapRow(r)),
        totalCount,
        page,
        pageSize,
      });
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async countByStatus(): Promise<Result<CertificateStatusCounts, CertificateRepositoryError>> {
    try {
      const [all, active, revoked] = await Promise.all([
        this.db.certificate.count({}),
        this.db.certificate.count({ where: { status: "active" } }),
        this.db.certificate.count({ where: { status: "revoked" } }),
      ]);
      return Result.ok({ all, active, revoked });
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async countNotRevoked(): Promise<Result<number, CertificateRepositoryError>> {
    try {
      const count = await this.db.certificate.count({ where: { revokedAt: null } });
      return Result.ok(count);
    } catch (err: unknown) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  private mapRow(row: CertificateRow): Certificate {
    return {
      id: row.id,
      userId: row.userId,
      courseId: row.courseId,
      verificationHash: row.verificationHash,
      issuedAt: row.issuedAt,
      revokedAt: row.revokedAt,
      revokedReason: row.revokedReason,
      status: row.status as CertificateStatus,
    };
  }
}
