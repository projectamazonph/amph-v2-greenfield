/**
 * UserRepository port — the interface for persisting and retrieving users.
 *
 * Defined in src/ports/ so the domain and use-case layers can depend on
 * this abstraction. The implementation lives in src/infra/repositories/.
 *
 * ADR-014: Every port method returns Result<T, E>. No exceptions across boundaries.
 */

import type { User, SubscriptionTier, Role } from "@/domain/entities/User";
import { Result } from "@/domain/shared/Result";

export type UserError =
  { kind: "not_found" } | { kind: "email_taken" } | { kind: "db_error"; message: string };

export interface UserRepository {
  /**
   * Find a user by their unique ID.
   * Returns not_found if the ID does not exist.
   */
  findById(id: string): Promise<Result<User, UserError>>;

  /**
   * Batch-find users by a list of IDs. Deduplicates internally.
   * Returns an empty list for an empty input array.
   *
   * Used by the audit-log page to batch-fetch actor emails in one
   * query instead of N individual findById calls (H3 fix).
   */
  findByIds(ids: readonly string[]): Promise<Result<readonly User[], UserError>>;

  /**
   * List all users. Only used where the caller genuinely needs every
   * row (exports, seeding). Admin list views use list() instead so the
   * whole users table is never pulled into memory.
   */
  listAll(): Promise<Result<readonly User[], UserError>>;

  /**
   * Count the users that hold a given role.
   *
   * Used by the admin dashboard's "total students" tile so the count
   * is done by the database instead of loading the whole users table.
   *
   * Postconditions: the returned number equals the number of user
   * rows whose role is exactly the argument. Users of every other
   * role are not counted. Does not mutate state.
   */
  countByRole(role: Role): Promise<Result<number, UserError>>;

  /**
   * Paginated, filtered list of users for admin list views.
   *
   * Filtering and paging both happen in the storage layer, so an
   * admin page never loads the whole users table.
   *
   * @param filters.search - case-insensitive match on the user's
   *   first name, last name or email. The string is trimmed; a blank
   *   string means "no search filter". Whitespace-separated tokens
   *   must each match one of those three fields, so "maria santos"
   *   finds "Maria Santos".
   * @param filters.role - when set, only users with that role are returned.
   * @param filters.subscriptionTier - when set, only users with that
   *   subscription tier are returned.
   * @param filters.page - 1-based page number. Values below 1 are
   *   clamped to 1.
   * @param filters.pageSize - rows per page. Values below 1 are
   *   clamped to 1 and values above 100 are clamped to 100.
   *
   * Postconditions: users holds at most pageSize rows taken from the
   * filtered set, ordered by creation date (newest first);
   * totalCount is the number of rows in the whole filtered set, not
   * the number of returned rows; page and pageSize echo the clamped
   * values that were used. Does not mutate state.
   */
  list(filters: {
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
  >;

  /**
   * Find a user by their email address.
   * Returns not_found if no user with that email exists.
   */
  findByEmail(email: string): Promise<Result<User, UserError>>;

  /**
   * Persist a new user.
   * Returns email_taken if a user with this email already exists.
   */
  create(params: {
    id: string;
    email: string;
    passwordHash: string;
    firstName: string;
    lastName: string;
  }): Promise<Result<User, UserError>>;

  /**
   * Update a user's profile fields.
   */
  update(
    id: string,
    patch: Partial<{
      firstName: string;
      lastName: string;
      avatarUrl: string;
      bio: string;
      /**
       * Replace the user's enrolled course IDs.
       * Use appendEnrolledCourseId() in EnrollStudent to append without overwriting.
       */
      enrolledCourseIds: readonly string[];
      /**
       * STORY-007: stamp the user's email as verified. Set by the
       * VerifyEmail use case after a successful token exchange.
       */
      emailVerifiedAt: Date | null;
      /**
       * STORY-008: replace the password hash. Set by the
       * ResetPassword use case after a successful token exchange.
       */
      passwordHash: string;
      /**
       * Audit hardening: flip once ConfirmTwoFactor validates the
       * pending secret, or DisableTwoFactor turns it off. Does not
       * touch the secret itself — use setTwoFactorSecret() for that.
       */
      twoFactorEnabled: boolean;
      /**
       * Set by AdminGrantSubscription, an admin manually granting a
       * student STARTER/PRO access outside the checkout flow (e.g.
       * paid by bank transfer). Also usable to correct a mistaken grant
       * back to FREE.
       */
      subscriptionTier: SubscriptionTier;
      /**
       * Set by AdminUpdateUser — admin changes a user's role
       * (STUDENT / INSTRUCTOR / ADMIN).
       */
      role: Role;
    }>,
  ): Promise<Result<User, UserError>>;

  /**
   * Check if an email is already taken.
   */
  emailExists(email: string): Promise<Result<boolean, UserError>>;

  /**
   * Get the stored password hash for a user.
   * Used by Login to verify the password.
   * Returns not_found if the user does not exist.
   */
  getPasswordHash(userId: string): Promise<Result<string, UserError>>;

  /**
   * Update a user's total XP.
   * Called by AwardXP use case after persisting an XPEvent.
   */
  updateTotalXp(userId: string, newTotalXp: number): Promise<Result<User, UserError>>;

  /**
   * Get the stored TOTP secret for a user, or null if 2FA has never
   * been enrolled / has been disabled. Same narrow-accessor treatment
   * as getPasswordHash() — never exposed on the User entity itself.
   */
  getTwoFactorSecret(userId: string): Promise<Result<string | null, UserError>>;

  /**
   * Set (or clear, with null) the stored TOTP secret. EnableTwoFactor
   * sets a pending secret; DisableTwoFactor clears it. Does not touch
   * twoFactorEnabled — use update() for that.
   */
  setTwoFactorSecret(userId: string, secret: string | null): Promise<Result<void, UserError>>;

  /**
   * STORY-096: irreversibly scrub a user's PII and stamp deletedAt.
   * Overwrites email, firstName, lastName, phone, avatarUrl, bio, and
   * the password hash with anonymized placeholders; clears the TOTP
   * secret and disables 2FA. Does NOT touch or cascade-delete Order,
   * Enrollment, Certificate, or other financial/audit records — those
   * keep referencing this userId so tax and audit trails survive
   * account deletion, per docs/business-layer.md's receipt retention
   * rule. Callers are responsible for also revoking sessions
   * (SessionRepository.deleteAllForUser) — this method only touches
   * the User row itself.
   *
   * @param anonymizedEmail  Caller-supplied replacement email (must be
   *   unique — the use case derives it from the user's id so the
   *   original email becomes available for a fresh signup).
   */
  anonymizeAndDelete(userId: string, anonymizedEmail: string): Promise<Result<void, UserError>>;

  /**
   * Proposal 1 (account lockout): record the outcome of a login attempt.
   *
   * - `{ kind: "success" }` clears the failed-attempt streak and any
   *   active lockout (called by Login after a correct password).
   * - `{ kind: "failure" }` atomically increments the failed-attempt
   *   streak and, once it reaches `maxAttempts`, locks the account
   *   until `lockUntil` (called by Login after a wrong password). If a
   *   *previous* lockout has already expired as of `now`, the streak
   *   restarts at 1 instead of incrementing — otherwise the first
   *   wrong password after the lockout window passes would find the
   *   counter still sitting at `maxAttempts` and re-lock immediately,
   *   breaking the "N *consecutive* failures" contract.
   *
   * A single method (rather than separate get/increment/reset/lock
   * methods) keeps this port under the ISP method-count threshold
   * enforced by tests/architecture/port-segregation.test.ts — the
   * increment-then-maybe-lock comparison is trivial enough to live in
   * the adapter, while the actual policy (5 attempts / 15 minutes)
   * stays in the Login use case. Returns the resulting `lockedUntil` so
   * the caller can tell whether *this* attempt just tripped the lock.
   * The pre-attempt lockout check reads `User.lockedUntil` directly off
   * the entity already returned by findByEmail — no separate read here.
   */
  recordLoginAttempt(
    userId: string,
    outcome:
      { kind: "success" } | { kind: "failure"; maxAttempts: number; lockUntil: Date; now: Date },
  ): Promise<Result<{ lockedUntil: Date | null }, UserError>>;

  /**
   * STORY-146: stamp the user's welcome walkthrough as complete.
   * Idempotent — calling twice keeps the first timestamp.
   */
  markWelcomeCompleted(userId: string, completedAt: Date): Promise<Result<User, UserError>>;

  /**
   * STORY-146: clear the welcome timestamp so the user can re-take
   * the tour from the profile page.
   */
  resetWelcome(userId: string): Promise<Result<User, UserError>>;

  /**
   * LEARN-052 (STORY-130 follow-up): persist the user's pre-course diagnostic result.
   */
  recordDiagnostic(
    userId: string,
    result: import("@/domain/learning/diagnostic/UserDiagnosticResult").UserDiagnosticResult,
  ): Promise<
    Result<
      import("@/domain/learning/diagnostic/UserDiagnosticResult").UserDiagnosticResult,
      UserError
    >
  >;

  /**
   * LEARN-052 (STORY-130 follow-up): retrieve the latest stored diagnostic result for a user,
   * or null if no diagnostic result has been recorded.
   */
  getLatestDiagnostic(
    userId: string,
  ): Promise<
    Result<
      import("@/domain/learning/diagnostic/UserDiagnosticResult").UserDiagnosticResult | null,
      UserError
    >
  >;
}
