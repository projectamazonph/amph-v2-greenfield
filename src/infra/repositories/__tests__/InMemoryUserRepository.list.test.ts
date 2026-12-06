/**
 * InMemoryUserRepository.list.test.ts: the paginated, filtered user
 * list that backs the admin users page.
 *
 * The fake has to honour the same postconditions as
 * PrismaUserRepository.list(): role and tier filters, a
 * case-insensitive search over name and email, a totalCount for the
 * whole filtered set (not for the returned page), and the same
 * page/pageSize clamps.
 */

import { describe, it, expect } from "vitest";
import { InMemoryUserRepository } from "@/infra/repositories/InMemoryUserRepository";
import type { User } from "@/domain/entities/User";

// Internal-mutation helper: the fake keeps its users in a private Map.
function seedMap<T>(repo: object, field: string): Map<string, T> {
  return (repo as unknown as Record<string, Map<string, T>>)[field]!;
}

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "u1",
    email: "maria.santos@example.com",
    firstName: "Maria",
    lastName: "Santos",
    role: "STUDENT",
    subscriptionTier: "FREE",
    verificationStatus: "VERIFIED",
    enrolledCourseIds: [],
    twoFactorEnabled: false,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    totalXp: 0,
    emailVerifiedAt: null,
    welcomeCompletedAt: null,
    ...overrides,
  } as User;
}

function seed(repo: InMemoryUserRepository, users: User[]): void {
  const map = seedMap<User>(repo, "users");
  for (const user of users) map.set(user.id, user);
}

describe("InMemoryUserRepository.list", () => {
  it("returns every user when no filter is given, capped at the default page size", async () => {
    const repo = new InMemoryUserRepository();
    const users = Array.from({ length: 30 }, (_, i) =>
      makeUser({ id: `u${i}`, email: `u${i}@example.com` }),
    );
    seed(repo, users);

    const result = await repo.list({});

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.users.length).toBe(25);
    expect(result.value.totalCount).toBe(30);
    expect(result.value.page).toBe(1);
    expect(result.value.pageSize).toBe(25);
  });

  it("keeps only the users that match the role filter", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [
      makeUser({ id: "u_admin", role: "ADMIN" }),
      makeUser({ id: "u_student", role: "STUDENT" }),
      makeUser({ id: "u_instructor", role: "INSTRUCTOR" }),
    ]);

    const result = await repo.list({ role: "ADMIN" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.totalCount).toBe(1);
    expect(result.value.users.map((u) => u.id)).toEqual(["u_admin"]);
  });

  it("keeps only the users that match the subscription tier filter", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [
      makeUser({ id: "u_pro", subscriptionTier: "PRO" }),
      makeUser({ id: "u_free", subscriptionTier: "FREE" }),
    ]);

    const result = await repo.list({ subscriptionTier: "PRO" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.totalCount).toBe(1);
    expect(result.value.users.map((u) => u.id)).toEqual(["u_pro"]);
  });

  it("matches the search case-insensitively on the email", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [
      makeUser({ id: "u_maria", email: "MARIA@Example.com" }),
      makeUser({ id: "u_jose", email: "jose@example.com" }),
    ]);

    const result = await repo.list({ search: "maria@example" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.totalCount).toBe(1);
    expect(result.value.users.map((u) => u.id)).toEqual(["u_maria"]);
  });

  it("matches the search case-insensitively on the first or last name", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [
      makeUser({
        id: "u_maria",
        firstName: "Maria",
        lastName: "Santos",
        email: "maria.santos@example.com",
      }),
      makeUser({
        id: "u_ana",
        firstName: "Ana",
        lastName: "Reyes",
        email: "ana.reyes@example.com",
      }),
    ]);

    const byFirstName = await repo.list({ search: "maria" });
    const byLastName = await repo.list({ search: "reyes" });

    expect(byFirstName.ok).toBe(true);
    if (!byFirstName.ok) return;
    expect(byFirstName.value.users.map((u) => u.id)).toEqual(["u_maria"]);
    expect(byLastName.ok).toBe(true);
    if (!byLastName.ok) return;
    expect(byLastName.value.users.map((u) => u.id)).toEqual(["u_ana"]);
  });

  it("matches a multi-token search spread over the first and last name", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [
      makeUser({
        id: "u_maria",
        firstName: "Maria",
        lastName: "Santos",
        email: "maria.santos@example.com",
      }),
      makeUser({
        id: "u_ana",
        firstName: "Ana",
        lastName: "Reyes",
        email: "ana.reyes@example.com",
      }),
    ]);

    const result = await repo.list({ search: "maria santos" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.totalCount).toBe(1);
    expect(result.value.users.map((u) => u.id)).toEqual(["u_maria"]);
  });

  it("requires every search token to match", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [makeUser({ id: "u_maria", firstName: "Maria", lastName: "Santos" })]);

    const result = await repo.list({ search: "maria nonexistent" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.totalCount).toBe(0);
    expect(result.value.users).toEqual([]);
  });

  it("ignores a blank search", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [makeUser({ id: "u1" }), makeUser({ id: "u2" })]);

    const result = await repo.list({ search: "   " });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.totalCount).toBe(2);
  });

  it("reports the whole filtered count while returning one page of rows", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [
      makeUser({ id: "u1" }),
      makeUser({ id: "u2" }),
      makeUser({ id: "u3" }),
      makeUser({ id: "u4" }),
      makeUser({ id: "u5" }),
    ]);

    const result = await repo.list({ page: 2, pageSize: 2 });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.users.length).toBe(2);
    expect(result.value.totalCount).toBe(5);
    expect(result.value.page).toBe(2);
    expect(result.value.pageSize).toBe(2);
  });

  it("returns an empty page but the real totalCount past the last page", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [makeUser({ id: "u1" }), makeUser({ id: "u2" })]);

    const result = await repo.list({ page: 99, pageSize: 10 });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.users).toEqual([]);
    expect(result.value.totalCount).toBe(2);
  });

  it("clamps page below 1 and pageSize above 100", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [makeUser({ id: "u1" })]);

    const result = await repo.list({ page: 0, pageSize: 9999 });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.page).toBe(1);
    expect(result.value.pageSize).toBe(100);
  });

  it("orders the rows newest first", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [
      makeUser({ id: "u_old", createdAt: new Date("2026-01-01T00:00:00Z") }),
      makeUser({ id: "u_new", createdAt: new Date("2026-06-01T00:00:00Z") }),
      makeUser({ id: "u_mid", createdAt: new Date("2026-03-01T00:00:00Z") }),
    ]);

    const result = await repo.list({});

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.users.map((u) => u.id)).toEqual(["u_new", "u_mid", "u_old"]);
  });
});

describe("InMemoryUserRepository.countByRole", () => {
  it("counts only the users that hold the role", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [
      makeUser({ id: "u1", role: "STUDENT" }),
      makeUser({ id: "u2", role: "STUDENT" }),
      makeUser({ id: "u3", role: "ADMIN" }),
    ]);

    const students = await repo.countByRole("STUDENT");
    const admins = await repo.countByRole("ADMIN");

    expect(students.ok).toBe(true);
    if (!students.ok) return;
    expect(students.value).toBe(2);
    expect(admins.ok).toBe(true);
    if (!admins.ok) return;
    expect(admins.value).toBe(1);
  });

  it("returns 0 when nobody holds the role", async () => {
    const repo = new InMemoryUserRepository();
    seed(repo, [makeUser({ id: "u1", role: "STUDENT" })]);

    const result = await repo.countByRole("INSTRUCTOR");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(0);
  });
});
