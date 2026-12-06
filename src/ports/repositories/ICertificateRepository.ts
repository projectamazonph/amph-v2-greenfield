/**
 * ICertificateRepository — port for persisting and querying certificates.
 *
 * STORY-041: Certificate model + repo + IssueCertificate use case.
 *
 * ADR-014: Every port method returns Result<T, E>. No exceptions across boundaries.
 */

import { Result } from "@/domain/shared/Result";
import type { Certificate, CertificateStatus } from "@/domain/entities/Certificate";

/** Errors that can arise when reading or writing certificates. */
export type CertificateRepositoryError =
  { kind: "not_found" } | { kind: "db_error"; message: string };

/**
 * Query options for the paginated admin certificate list.
 */
export interface CertificateFilter {
  /** Narrows the list to active or revoked certificates. */
  status?: CertificateStatus;
  /**
   * Case-insensitive substring matched against the certificate's own
   * columns: the student id, the course id, and the verification hash.
   */
  search?: string;
  /** 1-based page number. */
  page?: number;
  /** Rows per page. */
  pageSize?: number;
}

/**
 * One page of certificates plus the number of rows the query matched
 * across every page, so the caller can render a pager.
 */
export interface CertificatePage {
  rows: readonly Certificate[];
  totalCount: number;
  page: number;
  pageSize: number;
}

/**
 * Row counts per certificate status, used by the admin status tabs.
 */
export interface CertificateStatusCounts {
  all: number;
  active: number;
  revoked: number;
}

export interface ICertificateRepository {
  /**
   * Persist a new certificate.
   * The repository must enforce a UNIQUE constraint on (userId, courseId).
   */
  create(cert: Certificate): Promise<Result<Certificate, CertificateRepositoryError>>;

  /**
   * Find a certificate by its primary key.
   * Returns null if no certificate exists with that id.
   */
  findById(id: string): Promise<Result<Certificate | null, CertificateRepositoryError>>;

  /**
   * Find a certificate by its public verification hash.
   * Used by the public `/certificates/[hash]` view (STORY-043).
   * Returns null if no certificate matches the hash.
   */
  findByVerificationHash(
    hash: string,
  ): Promise<Result<Certificate | null, CertificateRepositoryError>>;

  /**
   * Find all certificates for a user, newest first.
   */
  findByUserId(userId: string): Promise<Result<readonly Certificate[], CertificateRepositoryError>>;

  /**
   * Persist changes to an existing certificate.
   * Used by RevokeCertificate (STORY-044).
   */
  update(cert: Certificate): Promise<Result<Certificate, CertificateRepositoryError>>;

  /**
   * List every certificate in the system, newest first.
   *
   * Intended for the admin certificate surface (STORY-092 / US-009).
   * The student-facing `findByUserId` is preferred for student reads
   * (cheaper, scoped). The optional `status` filter narrows the
   * result to active or revoked certificates only.
   */
  listAll(filters?: {
    status?: CertificateStatus;
  }): Promise<Result<readonly Certificate[], CertificateRepositoryError>>;

  /**
   * One page of certificates for the admin list, newest first.
   *
   * Postconditions: `rows` holds at most `pageSize` certificates and
   * `totalCount` is the number of certificates matching the filter
   * across every page. The optional `search` term matches the student
   * id, the course id, or the verification hash, case-insensitively.
   * `page` is 1-based and never below 1.
   *
   * Errors: `db_error` — the database rejected the read.
   */
  listPaged(
    filter?: CertificateFilter,
  ): Promise<Result<CertificatePage, CertificateRepositoryError>>;

  /**
   * Count the certificates in each status.
   *
   * Postconditions: `all` equals the number of certificate rows,
   * `active` the number with status "active", and `revoked` the
   * number with status "revoked". Does not mutate state.
   *
   * Errors: `db_error` — the database rejected the read.
   */
  countByStatus(): Promise<Result<CertificateStatusCounts, CertificateRepositoryError>>;

  /**
   * Count the certificates that have not been revoked.
   *
   * Used by the admin dashboard's "certificates issued" tile so the
   * count is done by the database instead of one query per user.
   *
   * Postconditions: the returned number equals the number of
   * certificate rows with no revokedAt timestamp. Revoked
   * certificates are not counted. Does not mutate state.
   */
  countNotRevoked(): Promise<Result<number, CertificateRepositoryError>>;
}
