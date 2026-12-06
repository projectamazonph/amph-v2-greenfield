/**
 * PrismaUserRepository — Story 002.
 *
 * The production adapter for the UserRepository port.
 * All methods return Result<T, E> — never throw across the layer boundary.
 */

import { PrismaClient, Prisma } from "@prisma/client";
import { Result } from "@/domain/shared/Result";
import type { UserRepository, UserError } from "@/ports/repositories/UserRepository";
import type { Role, SubscriptionTier } from "@/domain/entities/User";

/**
 * Columns the admin users list reads.
 *
 * `password` and `twoFactorSecret` are deliberately absent: the list
 * only renders profile data, so the secret columns never leave the
 * database. The same treatment the password hash gets elsewhere.
 */
const ADMIN_USER_LIST_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  subscriptionTier: true,
  verificationStatus: true,
  enrolledCourseIds: true,
  twoFactorEnabled: true,
  createdAt: true,
  totalXp: true,
  emailVerifiedAt: true,
  welcomeCompletedAt: true,
  lockedUntil: true,
} as const;

export class PrismaUserRepository implements UserRepository {
  constructor(private readonly db: PrismaClient) {}

  async findById(id: string): Promise<Result<import("@/domain/entities/User").User, UserError>> {
    try {
      const row = await this.db.user.findUnique({ where: { id } });
      if (!row) return Result.err({ kind: "not_found" });
      return Result.ok(this.mapRow(row));
    } catch (err) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findByIds(
    ids: readonly string[],
  ): Promise<Result<readonly import("@/domain/entities/User").User[], UserError>> {
    const deduped = [...new Set(ids)];
    if (deduped.length === 0) return Result.ok([]);
    try {
      const rows = await this.db.user.findMany({
        where: { id: { in: deduped } },
      });
      return Result.ok(rows.map((r) => this.mapRow(r)));
    } catch (err) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async listAll(): Promise<Result<readonly import("@/domain/entities/User").User[], UserError>> {
    try {
      const rows = await this.db.user.findMany({ orderBy: { createdAt: "desc" } });
      return Result.ok(rows.map((r) => this.mapRow(r)));
    } catch (err) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async countByRole(role: Role): Promise<Result<number, UserError>> {
    try {
      const count = await this.db.user.count({ where: { role } });
      return Result.ok(count);
    } catch (err) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async list(filters: {
    search?: string;
    role?: Role;
    subscriptionTier?: SubscriptionTier;
    page?: number;
    pageSize?: number;
  }): Promise<
    Result<
      {
        users: readonly import("@/domain/entities/User").User[];
        totalCount: number;
        page: number;
        pageSize: number;
      },
      UserError
    >
  > {
    const page = Math.max(1, Math.floor(filters.page ?? 1));
    const rawPageSize = Math.max(1, Math.floor(filters.pageSize ?? 25));
    const pageSize = Math.min(rawPageSize, 100);
    const skip = (page - 1) * pageSize;

    const where: Prisma.UserWhereInput = {};
    if (filters.role) where.role = filters.role;
    if (filters.subscriptionTier) where.subscriptionTier = filters.subscriptionTier;

    // Every whitespace-separated token has to match the first name,
    // the last name or the email (case-insensitively). That keeps
    // "maria santos" working as a full-name search, which a plain
    // per-field OR would miss.
    const tokens = (filters.search ?? "").trim().split(/\s+/).filter(Boolean);
    if (tokens.length > 0) {
      const tokenFilters: Prisma.UserWhereInput[] = tokens.map((token) => ({
        OR: [
          { firstName: { contains: token, mode: "insensitive" } },
          { lastName: { contains: token, mode: "insensitive" } },
          { email: { contains: token, mode: "insensitive" } },
        ],
      }));
      where.AND = tokenFilters;
    }

    try {
      const [rows, totalCount] = await Promise.all([
        this.db.user.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: pageSize,
          select: ADMIN_USER_LIST_SELECT,
        }),
        this.db.user.count({ where }),
      ]);
      return Result.ok({
        users: rows.map((r) => this.mapRow(r)),
        totalCount,
        page,
        pageSize,
      });
    } catch (err) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async findByEmail(
    email: string,
  ): Promise<Result<import("@/domain/entities/User").User, UserError>> {
    try {
      const row = await this.db.user.findUnique({
        where: { email: email.toLowerCase() },
      });
      if (!row) return Result.err({ kind: "not_found" });
      return Result.ok(this.mapRow(row));
    } catch (err) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async create(params: {
    id: string;
    email: string;
    passwordHash: string;
    firstName: string;
    lastName: string;
  }): Promise<Result<import("@/domain/entities/User").User, UserError>> {
    try {
      const row = await this.db.user.create({
        data: {
          id: params.id,
          email: params.email.toLowerCase(),
          password: params.passwordHash,
          firstName: params.firstName,
          lastName: params.lastName,
          role: "STUDENT",
          emailVerificationToken: null,
          verificationStatus: "UNVERIFIED",
          subscriptionTier: "FREE",
          simulatorAccess: "NONE",
          enrolledCourseIds: [],
          twoFactorEnabled: false,
        },
      });
      return Result.ok(this.mapRow(row));
    } catch (err: unknown) {
      // Prisma error code P2002 = unique constraint violation (email_taken)
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: string }).code === "P2002"
      ) {
        return Result.err({ kind: "email_taken" });
      }
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async update(
    id: string,
    patch: Partial<{
      firstName: string;
      lastName: string;
      avatarUrl: string;
      bio: string;
      enrolledCourseIds: string[];
      emailVerifiedAt: Date | null;
      passwordHash: string;
      twoFactorEnabled: boolean;
      subscriptionTier: SubscriptionTier;
      role: Role;
    }>,
  ): Promise<Result<import("@/domain/entities/User").User, UserError>> {
    try {
      // Map the passwordHash patch field to Prisma's `password` column.
      const { passwordHash, ...rest } = patch;
      const data: Record<string, unknown> = { ...rest };
      if (passwordHash !== undefined) data["password"] = passwordHash;
      const row = await this.db.user.update({
        where: { id },
        data,
      });
      return Result.ok(this.mapRow(row));
    } catch (err: unknown) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: string }).code === "P2025"
      ) {
        return Result.err({ kind: "not_found" });
      }
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async emailExists(email: string): Promise<Result<boolean, UserError>> {
    try {
      const row = await this.db.user.findUnique({
        where: { email: email.toLowerCase() },
        select: { id: true },
      });
      return Result.ok(row !== null);
    } catch (err) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async getPasswordHash(id: string): Promise<Result<string, UserError>> {
    try {
      const row = await this.db.user.findUnique({
        where: { id },
        select: { password: true },
      });
      if (!row) return Result.err({ kind: "not_found" });
      return Result.ok(row.password);
    } catch (err) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async anonymizeAndDelete(id: string, anonymizedEmail: string): Promise<Result<void, UserError>> {
    try {
      await this.db.user.update({
        where: { id },
        data: {
          email: anonymizedEmail.toLowerCase(),
          firstName: "Deleted",
          lastName: "User",
          phone: null,
          avatarUrl: null,
          bio: null,
          password: "",
          twoFactorSecret: null,
          twoFactorEnabled: false,
          deletedAt: new Date(),
        },
      });
      return Result.ok(undefined);
    } catch (err: unknown) {
      if (err && typeof err === "object" && "code" in err) {
        const code = (err as { code: string }).code;
        if (code === "P2025") {
          return Result.err({ kind: "not_found" });
        }
        // P2002 = unique constraint violation. The anonymized email is
        // deterministic per userId, so a collision here would mean the
        // same account was already anonymized (idempotency edge case) or
        // an extremely unlikely hash collision — surface it rather than
        // silently overwriting another row.
        if (code === "P2002") {
          return Result.err({ kind: "email_taken" });
        }
      }
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  /**
   * STORY-146: stamp the user's welcome walkthrough as complete.
   *
   * Idempotent — calling twice keeps the first timestamp. Mirrors
   * InMemoryUserRepository.markWelcomeCompleted: if the row already
   * has a welcomeCompletedAt, this is a no-op and the existing User
   * is returned unchanged. Implementation uses updateMany with a
   * `welcomeCompletedAt: null` filter so the no-op happens in the
   * database (no race against a concurrent mark), then re-reads the
   * row to return the (possibly pre-existing) User entity.
   */
  async markWelcomeCompleted(
    userId: string,
    completedAt: Date,
  ): Promise<Result<import("@/domain/entities/User").User, UserError>> {
    try {
      await this.db.user.updateMany({
        where: { id: userId, welcomeCompletedAt: null },
        data: { welcomeCompletedAt: completedAt },
      });
      const row = await this.db.user.findUnique({ where: { id: userId } });
      if (!row) return Result.err({ kind: "not_found" });
      return Result.ok(this.mapRow(row));
    } catch (err: unknown) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: string }).code === "P2025"
      ) {
        return Result.err({ kind: "not_found" });
      }
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  /**
   * STORY-146: clear the welcome timestamp so the user can re-take
   * the tour. Mirrors InMemoryUserRepository.resetWelcome: a no-op
   * when welcomeCompletedAt is already null.
   */
  async resetWelcome(
    userId: string,
  ): Promise<Result<import("@/domain/entities/User").User, UserError>> {
    try {
      await this.db.user.updateMany({
        where: { id: userId, welcomeCompletedAt: { not: null } },
        data: { welcomeCompletedAt: null },
      });
      const row = await this.db.user.findUnique({ where: { id: userId } });
      if (!row) return Result.err({ kind: "not_found" });
      return Result.ok(this.mapRow(row));
    } catch (err: unknown) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: string }).code === "P2025"
      ) {
        return Result.err({ kind: "not_found" });
      }
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async recordDiagnostic(
    userId: string,
    result: import("@/domain/learning/diagnostic/UserDiagnosticResult").UserDiagnosticResult,
  ): Promise<
    Result<
      import("@/domain/learning/diagnostic/UserDiagnosticResult").UserDiagnosticResult,
      UserError
    >
  > {
    try {
      const payload = {
        outcome: result.outcome,
        completedAt: result.completedAt.toISOString(),
      };
      await this.db.user.update({
        where: { id: userId },
        data: { diagnostic: payload },
      });
      return Result.ok(result);
    } catch (err: unknown) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: string }).code === "P2025"
      ) {
        return Result.err({ kind: "not_found" });
      }
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async getLatestDiagnostic(
    userId: string,
  ): Promise<
    Result<
      import("@/domain/learning/diagnostic/UserDiagnosticResult").UserDiagnosticResult | null,
      UserError
    >
  > {
    try {
      const row = await this.db.user.findUnique({
        where: { id: userId },
        select: { diagnostic: true },
      });
      if (!row) return Result.err({ kind: "not_found" });
      if (!row.diagnostic || typeof row.diagnostic !== "object") {
        return Result.ok(null);
      }
      const raw = row.diagnostic as Record<string, unknown>;
      const { createDiagnosticResult } =
        await import("@/domain/learning/diagnostic/UserDiagnosticResult");
      const outcome = raw.outcome;
      const completedAt =
        typeof raw.completedAt === "string" || typeof raw.completedAt === "number"
          ? new Date(raw.completedAt)
          : new Date();
      return Result.ok(createDiagnosticResult(outcome, completedAt));
    } catch (err) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  // ── Private helpers ────────────────────────────────────────

  async updateTotalXp(
    userId: string,
    newTotalXp: number,
  ): Promise<Result<import("@/domain/entities/User").User, UserError>> {
    try {
      const row = await this.db.user.update({
        where: { id: userId },
        data: { totalXp: newTotalXp },
      });
      return Result.ok(this.mapRow(row));
    } catch (err: unknown) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: string }).code === "P2025"
      ) {
        return Result.err({ kind: "not_found" });
      }
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async getTwoFactorSecret(id: string): Promise<Result<string | null, UserError>> {
    try {
      const row = await this.db.user.findUnique({
        where: { id },
        select: { twoFactorSecret: true },
      });
      if (!row) return Result.err({ kind: "not_found" });
      return Result.ok(row.twoFactorSecret);
    } catch (err) {
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async setTwoFactorSecret(id: string, secret: string | null): Promise<Result<void, UserError>> {
    try {
      await this.db.user.update({
        where: { id },
        data: { twoFactorSecret: secret },
      });
      return Result.ok(undefined);
    } catch (err: unknown) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: string }).code === "P2025"
      ) {
        return Result.err({ kind: "not_found" });
      }
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  async recordLoginAttempt(
    id: string,
    outcome:
      { kind: "success" } | { kind: "failure"; maxAttempts: number; lockUntil: Date; now: Date },
  ): Promise<Result<{ lockedUntil: Date | null }, UserError>> {
    try {
      if (outcome.kind === "success") {
        await this.db.user.update({
          where: { id },
          data: { failedLoginCount: 0, lockedUntil: null },
        });
        return Result.ok({ lockedUntil: null });
      }

      // If a previous lockout has already expired, the streak restarts
      // at 1 instead of incrementing — otherwise the first wrong
      // password after the window passes would find the counter still
      // sitting at maxAttempts and re-lock immediately.
      const existing = await this.db.user.findUnique({
        where: { id },
        select: { lockedUntil: true },
      });
      if (!existing) return Result.err({ kind: "not_found" });
      const priorLockExpired = existing.lockedUntil !== null && existing.lockedUntil <= outcome.now;

      const row = await this.db.user.update({
        where: { id },
        data: priorLockExpired
          ? { failedLoginCount: 1, lockedUntil: null }
          : { failedLoginCount: { increment: 1 } },
        select: { failedLoginCount: true },
      });
      if (row.failedLoginCount < outcome.maxAttempts) {
        return Result.ok({ lockedUntil: null });
      }
      await this.db.user.update({
        where: { id },
        data: { lockedUntil: outcome.lockUntil },
      });
      return Result.ok({ lockedUntil: outcome.lockUntil });
    } catch (err: unknown) {
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code: string }).code === "P2025"
      ) {
        return Result.err({ kind: "not_found" });
      }
      return Result.err({ kind: "db_error", message: String(err) });
    }
  }

  // ── Private helpers ────────────────────────────────────────

  private mapRow(row: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: Role;
    subscriptionTier: "FREE" | "STARTER" | "PRO";
    verificationStatus: "UNVERIFIED" | "VERIFIED" | "SUSPENDED";
    enrolledCourseIds: string[];
    twoFactorEnabled: boolean;
    createdAt: Date;
    totalXp: number;
    emailVerifiedAt: Date | null;
    welcomeCompletedAt: Date | null;
    lockedUntil?: Date | null;
  }) {
    return Object.freeze({
      id: row.id,
      email: row.email,
      firstName: row.firstName,
      lastName: row.lastName,
      role: row.role,
      subscriptionTier: row.subscriptionTier,
      verificationStatus: row.verificationStatus,
      enrolledCourseIds: Object.freeze([...row.enrolledCourseIds]),
      twoFactorEnabled: row.twoFactorEnabled,
      createdAt: row.createdAt,
      totalXp: row.totalXp,
      emailVerifiedAt: row.emailVerifiedAt,
      welcomeCompletedAt: row.welcomeCompletedAt ?? null,
      lockedUntil: row.lockedUntil ?? null,
    });
  }
}
