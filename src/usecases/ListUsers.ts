/**
 * ListUsers — paginated, filterable list of users for the admin panel.
 *
 * STORY-047: Admin users list.
 *
 * The filtering and the paging happen in the repository (a
 * database `where` + `skip`/`take` + `count`), so an admin visit
 * never pulls the whole users table into memory.
 *
 * Flow:
 *  1. Clamp the paging inputs (page >= 1, 1 <= pageSize <= 100)
 *  2. Ask the repository for one page of the filtered set
 *  3. Return { users, totalCount, page, pageSize }
 *
 * Defaults: page=1, pageSize=25. pageSize is capped at 100 to prevent
 * runaway queries. Invalid inputs (page<1, pageSize<1) are clamped to
 * the defaults.
 */

import { Result } from "@/domain/shared/Result";
import type { UserRepository } from "@/ports/repositories/UserRepository";
import type { Role, SubscriptionTier, User } from "@/domain/entities/User";

// ── Input / Output types ───────────────────────────────────────────────────

export interface ListUsersInput {
  search?: string;
  role?: Role;
  subscriptionTier?: SubscriptionTier;
  page?: number;
  pageSize?: number;
}

export type ListUsersError = { kind: "db_error"; message: string };

export type ListUsersResult = Result<
  {
    users: readonly User[];
    totalCount: number;
    page: number;
    pageSize: number;
  },
  ListUsersError
>;

// ── Constants ──────────────────────────────────────────────────────────────

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

// ── Dependencies ───────────────────────────────────────────────────────────

export interface ListUsersDeps {
  userRepo: UserRepository;
}

// ── Use Case ───────────────────────────────────────────────────────────────

export class ListUsers {
  constructor(private readonly deps: ListUsersDeps) {}

  async execute(input: ListUsersInput): Promise<ListUsersResult> {
    // ── 1. Clamp the paging inputs ────────────────────────
    const page = input.page && input.page >= 1 ? Math.floor(input.page) : DEFAULT_PAGE;
    let pageSize =
      input.pageSize && input.pageSize >= 1 ? Math.floor(input.pageSize) : DEFAULT_PAGE_SIZE;
    if (pageSize > MAX_PAGE_SIZE) pageSize = MAX_PAGE_SIZE;

    // ── 2. Load (filtered and paged by the repository) ─────
    const listResult = await this.deps.userRepo.list({
      search: input.search,
      role: input.role,
      subscriptionTier: input.subscriptionTier,
      page,
      pageSize,
    });
    if (!listResult.ok) {
      return Result.err({
        kind: "db_error",
        message:
          listResult.error.kind === "db_error" ? listResult.error.message : "Failed to load users",
      });
    }

    // ── 3. Return ─────────────────────────────────────────
    return Result.ok({
      users: listResult.value.users,
      totalCount: listResult.value.totalCount,
      page,
      pageSize,
    });
  }
}
