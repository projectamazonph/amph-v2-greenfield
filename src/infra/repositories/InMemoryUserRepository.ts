/**
 * InMemoryUserRepository — a fast, synchronous fake for unit tests.
 *
 * Uses a plain Map so test runs are instant. Reset between tests
 * by calling `.clear()`.
 *
 * @example
 * ```ts
 * const repo = new InMemoryUserRepository();
 * const r = await repo.create({ id: "1", email: "a@b.com", passwordHash: "x", firstName: "Alice", lastName: "V" });
 * expect(Result.isOk(r)).toBe(true);
 * const found = await repo.findByEmail("a@b.com");
 * expect(found.value.email).toBe("a@b.com");
 * ```
 */

import type { User, SubscriptionTier, Role } from "@/domain/entities/User";
import type { UserRepository } from "@/ports/repositories/UserRepository";
import { Result } from "@/domain/shared/Result";
import type { UserError } from "@/ports/repositories/UserRepository";

export class InMemoryUserRepository implements UserRepository {
  private users = new Map<string, User>();
  private emailIndex = new Map<string, string>(); // email → id
  private passwordHashes = new Map<string, string>(); // userId → hash
  private twoFactorSecrets = new Map<string, string>(); // userId → TOTP secret
  private failedLoginCounts = new Map<string, number>(); // userId → count
  private diagnostics = new Map<
    string,
    import("@/domain/learning/diagnostic/UserDiagnosticResult").UserDiagnosticResult
  >();

  async findById(id: string): Promise<Result<User, UserError>> {
    const user = this.users.get(id);
    if (!user) return Result.err({ kind: "not_found" });
    return Result.ok(user);
  }

  async findByIds(ids: readonly string[]): Promise<Result<readonly User[], UserError>> {
    const deduped = [...new Set(ids)];
    const found = deduped.map((id) => this.users.get(id)).filter((u): u is User => u !== undefined);
    return Result.ok(found);
  }

  async listAll(): Promise<Result<readonly User[], UserError>> {
    return Result.ok(Array.from(this.users.values()));
  }

  async countByRole(role: Role): Promise<Result<number, UserError>> {
    let count = 0;
    for (const user of this.users.values()) {
      if (user.role === role) count += 1;
    }
    return Result.ok(count);
  }

  async list(filters: {
    search?: string;
    role?: Role;
    subscriptionTier?: SubscriptionTier;
    page?: number;
    pageSize?: number;
  }): Promise<
    Result<
      { users: readonly User[]; totalCount: number; page: number; pageSize: number },
      UserError
    >
  > {
    const page = Math.max(1, Math.floor(filters.page ?? 1));
    const rawPageSize = Math.max(1, Math.floor(filters.pageSize ?? 25));
    const pageSize = Math.min(rawPageSize, 100);
    const skip = (page - 1) * pageSize;

    // Every whitespace-separated token has to match the first name,
    // the last name or the email (case-insensitively). That keeps
    // "maria santos" working as a full-name search, which a plain
    // per-field OR would miss.
    const tokens = (filters.search ?? "").trim().split(/\s+/).filter(Boolean);
    const matches = (user: User): boolean => {
      if (filters.role && user.role !== filters.role) return false;
      if (filters.subscriptionTier && user.subscriptionTier !== filters.subscriptionTier) {
        return false;
      }
      if (tokens.length === 0) return true;
      const fields = [user.firstName, user.lastName, user.email].map((v) => v.toLowerCase());
      return tokens.every((token) => {
        const needle = token.toLowerCase();
        return fields.some((field) => field.includes(needle));
      });
    };

    const filtered = Array.from(this.users.values()).filter(matches);
    // Newest first, matching PrismaUserRepository.list().
    filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const totalCount = filtered.length;
    const users = filtered.slice(skip, skip + pageSize);
    return Result.ok({ users, totalCount, page, pageSize });
  }

  async findByEmail(email: string): Promise<Result<User, UserError>> {
    const id = this.emailIndex.get(email.toLowerCase());
    if (!id) return Result.err({ kind: "not_found" });
    const user = this.users.get(id);
    if (!user) return Result.err({ kind: "not_found" }); // belt-and-suspenders
    return Result.ok(user);
  }

  async create(params: {
    id: string;
    email: string;
    passwordHash: string;
    firstName: string;
    lastName: string;
  }): Promise<Result<User, UserError>> {
    const normalizedEmail = params.email.toLowerCase();

    // Check email uniqueness
    if (this.emailIndex.has(normalizedEmail)) {
      return Result.err({ kind: "email_taken" });
    }

    const createResult = {
      id: params.id,
      email: normalizedEmail,
      firstName: params.firstName,
      lastName: params.lastName,
      role: "STUDENT" as const,
      subscriptionTier: "FREE" as const,
      verificationStatus: "UNVERIFIED" as const,
      enrolledCourseIds: Object.freeze([]),
      twoFactorEnabled: false,
      createdAt: new Date(),
      totalXp: 0,
      emailVerifiedAt: null,
      welcomeCompletedAt: null,
      lockedUntil: null,
    };

    // Use createUser entity (if available) or direct freeze
    const user = Object.freeze(createResult);

    this.users.set(params.id, user);
    this.emailIndex.set(normalizedEmail, params.id);
    this.passwordHashes.set(params.id, params.passwordHash);

    return Result.ok(user);
  }

  async update(
    id: string,
    patch: Partial<{
      firstName: string;
      lastName: string;
      avatarUrl: string;
      bio: string;
      enrolledCourseIds: readonly string[];
      emailVerifiedAt: Date | null;
      passwordHash: string;
      twoFactorEnabled: boolean;
      subscriptionTier: SubscriptionTier;
      role: Role;
    }>,
  ): Promise<Result<User, UserError>> {
    const user = this.users.get(id);
    if (!user) return Result.err({ kind: "not_found" });

    const { passwordHash, ...userPatch } = patch;
    const updated = Object.freeze({ ...user, ...userPatch });
    this.users.set(id, updated);
    if (passwordHash) {
      this.passwordHashes.set(id, passwordHash);
    }
    return Result.ok(updated);
  }

  async emailExists(email: string): Promise<Result<boolean, UserError>> {
    return Result.ok(this.emailIndex.has(email.toLowerCase()));
  }

  /**
   * Get the stored password hash for a user. Reports `not_found`
   * only when no hash was ever stored. An empty string is a real
   * value meaning "no password" (OAuth-created accounts), matching
   * PrismaUserRepository which returns the stored string as-is.
   */
  async getPasswordHash(id: string): Promise<Result<string, UserError>> {
    const hash = this.passwordHashes.get(id);
    if (hash === undefined) return Result.err({ kind: "not_found" });
    return Result.ok(hash);
  }

  async anonymizeAndDelete(id: string, anonymizedEmail: string): Promise<Result<void, UserError>> {
    const user = this.users.get(id);
    if (!user) return Result.err({ kind: "not_found" });

    const normalizedEmail = anonymizedEmail.toLowerCase();
    const existingOwnerId = this.emailIndex.get(normalizedEmail);
    if (existingOwnerId && existingOwnerId !== id) {
      // Mirrors PrismaUserRepository's P2002 handling: the real DB has a
      // unique constraint on email, so a collision must be surfaced, not
      // silently overwritten.
      return Result.err({ kind: "email_taken" });
    }

    this.emailIndex.delete(user.email);
    const updated = Object.freeze({
      ...user,
      email: normalizedEmail,
      firstName: "Deleted",
      lastName: "User",
      twoFactorEnabled: false,
    });
    this.users.set(id, updated);
    this.emailIndex.set(normalizedEmail, id);
    this.passwordHashes.set(id, "");
    this.twoFactorSecrets.delete(id);
    return Result.ok(undefined);
  }

  /** Remove all users. Call between tests. */
  clear(): void {
    this.users.clear();
    this.emailIndex.clear();
    this.passwordHashes.clear();
    this.twoFactorSecrets.clear();
    this.failedLoginCounts.clear();
    this.diagnostics.clear();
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
    const user = this.users.get(userId);
    if (!user) return Result.err({ kind: "not_found" });
    this.diagnostics.set(userId, result);
    return Result.ok(result);
  }

  async getLatestDiagnostic(
    userId: string,
  ): Promise<
    Result<
      import("@/domain/learning/diagnostic/UserDiagnosticResult").UserDiagnosticResult | null,
      UserError
    >
  > {
    const user = this.users.get(userId);
    if (!user) return Result.err({ kind: "not_found" });
    const stored = this.diagnostics.get(userId) ?? null;
    return Result.ok(stored);
  }

  async getTwoFactorSecret(id: string): Promise<Result<string | null, UserError>> {
    if (!this.users.has(id)) return Result.err({ kind: "not_found" });
    return Result.ok(this.twoFactorSecrets.get(id) ?? null);
  }

  async setTwoFactorSecret(id: string, secret: string | null): Promise<Result<void, UserError>> {
    if (!this.users.has(id)) return Result.err({ kind: "not_found" });
    if (secret === null) {
      this.twoFactorSecrets.delete(id);
    } else {
      this.twoFactorSecrets.set(id, secret);
    }
    return Result.ok(undefined);
  }

  async updateTotalXp(userId: string, newTotalXp: number): Promise<Result<User, UserError>> {
    const user = this.users.get(userId);
    if (!user) return Result.err({ kind: "not_found" });
    const updated = { ...user, totalXp: newTotalXp };
    this.users.set(userId, updated);
    return Result.ok(updated);
  }

  async recordLoginAttempt(
    userId: string,
    outcome:
      { kind: "success" } | { kind: "failure"; maxAttempts: number; lockUntil: Date; now: Date },
  ): Promise<Result<{ lockedUntil: Date | null }, UserError>> {
    const user = this.users.get(userId);
    if (!user) return Result.err({ kind: "not_found" });

    if (outcome.kind === "success") {
      this.failedLoginCounts.delete(userId);
      this.users.set(userId, Object.freeze({ ...user, lockedUntil: null }));
      return Result.ok({ lockedUntil: null });
    }

    // If a previous lockout has already expired, the streak restarts
    // at 1 instead of incrementing — otherwise the first wrong
    // password after the window passes would find the counter still
    // sitting at maxAttempts and re-lock immediately.
    const currentLockedUntil = user.lockedUntil ?? null;
    const priorLockExpired = currentLockedUntil !== null && currentLockedUntil <= outcome.now;
    const nextCount = priorLockExpired ? 1 : (this.failedLoginCounts.get(userId) ?? 0) + 1;
    this.failedLoginCounts.set(userId, nextCount);
    const lockedUntil = nextCount >= outcome.maxAttempts ? outcome.lockUntil : null;
    if (lockedUntil || priorLockExpired) {
      this.users.set(userId, Object.freeze({ ...user, lockedUntil }));
    }
    return Result.ok({ lockedUntil });
  }

  async markWelcomeCompleted(userId: string, completedAt: Date): Promise<Result<User, UserError>> {
    const user = this.users.get(userId);
    if (!user) return Result.err({ kind: "not_found" });
    if (user.welcomeCompletedAt !== null) return Result.ok(user);
    const updated = Object.freeze({ ...user, welcomeCompletedAt: completedAt });
    this.users.set(userId, updated);
    return Result.ok(updated);
  }

  async resetWelcome(userId: string): Promise<Result<User, UserError>> {
    const user = this.users.get(userId);
    if (!user) return Result.err({ kind: "not_found" });
    if (user.welcomeCompletedAt === null) return Result.ok(user);
    const updated = Object.freeze({ ...user, welcomeCompletedAt: null });
    this.users.set(userId, updated);
    return Result.ok(updated);
  }

  /** Pre-load with a set of users (for integration test fixtures). */
  seed(
    users: Array<{
      id: string;
      email: string;
      passwordHash: string;
      firstName: string;
      lastName: string;
    }>,
  ): void {
    users.forEach((u) => {
      this.create(u); // sync in memory
    });
  }

  /**
   * Add a course ID to a user's enrolledCourseIds.
   * Used in tests to simulate enrollment.
   */
  addEnrollment(userId: string, courseId: string): void {
    const user = this.users.get(userId);
    if (!user) return;
    const updated = Object.freeze({
      ...user,
      enrolledCourseIds: Object.freeze([...user.enrolledCourseIds, courseId]),
    });
    this.users.set(userId, updated);
  }

  /** Number of users stored. Use in tests. */
  count(): number {
    return this.users.size;
  }
}
