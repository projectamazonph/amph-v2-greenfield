/**
 * PrismaAdminAggregates.test.ts: the database-side aggregate and
 * paginated-list surface the admin pages depend on.
 *
 * Hand-rolled in-memory PrismaClient fake (the pattern used by
 * PrismaOrderRepository.test.ts), so the test stays fast and DB-free.
 * The fake records the arguments each adapter passes, so the test can
 * assert that the work really is pushed down to the database: a where
 * clause, a skip and a take, an orderBy, a separate count, and a
 * select that leaves the password hash and the TOTP secret behind.
 */

import { describe, it, expect } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { PrismaUserRepository } from "@/infra/repositories/PrismaUserRepository";
import { PrismaEnrollmentRepository } from "@/infra/repositories/PrismaEnrollmentRepository";
import { PrismaOrderRepository } from "@/infra/repositories/PrismaOrderRepository";
import { PrismaCertificateRepository } from "@/infra/repositories/PrismaCertificateRepository";
import { PrismaCourseRepository } from "@/infra/repositories/PrismaCourseRepository";

type WhereClause = Record<string, unknown>;

interface QueryArgs {
  where?: WhereClause;
  orderBy?: WhereClause;
  skip?: number;
  take?: number;
  select?: Record<string, boolean>;
}

interface AggregateArgs {
  where?: WhereClause;
  _sum?: Record<string, boolean>;
}

interface UserRow {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: "STUDENT" | "INSTRUCTOR" | "ADMIN";
  subscriptionTier: "FREE" | "STARTER" | "PRO";
  verificationStatus: "UNVERIFIED" | "VERIFIED" | "SUSPENDED";
  enrolledCourseIds: string[];
  twoFactorEnabled: boolean;
  password: string;
  twoFactorSecret: string | null;
  createdAt: Date;
  totalXp: number;
  emailVerifiedAt: Date | null;
  welcomeCompletedAt: Date | null;
  lockedUntil: Date | null;
}

function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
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
    password: "argon2-hash",
    twoFactorSecret: "TOTP-SECRET",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    totalXp: 0,
    emailVerifiedAt: null,
    welcomeCompletedAt: null,
    lockedUntil: null,
    ...overrides,
  };
}

class FakePrismaClient {
  userRows: UserRow[] = [];
  findManyArgs: QueryArgs[] = [];
  countArgs: QueryArgs[] = [];
  userCountResult = 0;

  enrollmentCountArgs: QueryArgs[] = [];
  enrollmentCountResult = 0;

  orderCountArgs: QueryArgs[] = [];
  orderCountResult = 0;
  aggregateArgs: AggregateArgs[] = [];
  aggregateResult = { _sum: { totalMinor: 0 as number | null } };

  certificateCountArgs: QueryArgs[] = [];
  certificateCountResult = 0;

  courseCountResult = 0;

  user = {
    findMany: async (args: QueryArgs) => {
      this.findManyArgs.push(args);
      const start = args.skip ?? 0;
      const end = args.take === undefined ? this.userRows.length : start + args.take;
      return this.userRows.slice(start, end);
    },
    count: async (args: QueryArgs) => {
      this.countArgs.push(args);
      return this.userCountResult;
    },
  };

  enrollment = {
    count: async (args: QueryArgs) => {
      this.enrollmentCountArgs.push(args);
      return this.enrollmentCountResult;
    },
  };

  order = {
    count: async (args: QueryArgs) => {
      this.orderCountArgs.push(args);
      return this.orderCountResult;
    },
    aggregate: async (args: AggregateArgs) => {
      this.aggregateArgs.push(args);
      return this.aggregateResult;
    },
  };

  certificate = {
    count: async (args: QueryArgs) => {
      this.certificateCountArgs.push(args);
      return this.certificateCountResult;
    },
  };

  course = {
    count: async () => this.courseCountResult,
  };
}

function asPrisma(fake: FakePrismaClient): PrismaClient {
  return fake as unknown as PrismaClient;
}

describe("PrismaUserRepository.countByRole", () => {
  it("counts the rows with that role in the database", async () => {
    const fake = new FakePrismaClient();
    fake.userCountResult = 42;
    const repo = new PrismaUserRepository(asPrisma(fake));

    const result = await repo.countByRole("STUDENT");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(42);
    expect(fake.countArgs[0]?.where).toEqual({ role: "STUDENT" });
  });
});

describe("PrismaUserRepository.list", () => {
  it("pushes the filtering and the paging down to the database", async () => {
    const fake = new FakePrismaClient();
    fake.userRows = Array.from({ length: 80 }, (_, i) =>
      makeUserRow({ id: `u${i}`, email: `u${i}@example.com` }),
    );
    fake.userCountResult = 137;
    const repo = new PrismaUserRepository(asPrisma(fake));

    const result = await repo.list({
      search: "maria santos",
      role: "STUDENT",
      subscriptionTier: "PRO",
      page: 3,
      pageSize: 25,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const findArgs = fake.findManyArgs[0];
    expect(findArgs).toBeDefined();
    expect(findArgs?.skip).toBe(50);
    expect(findArgs?.take).toBe(25);
    expect(findArgs?.orderBy).toEqual({ createdAt: "desc" });
    expect(findArgs?.where).toMatchObject({
      role: "STUDENT",
      subscriptionTier: "PRO",
    });
    expect(findArgs?.where?.["AND"]).toBeDefined();

    // The count has to be computed over the same filtered set.
    expect(fake.countArgs.length).toBe(1);
    expect(fake.countArgs[0]?.where).toEqual(findArgs?.where);

    expect(result.value.totalCount).toBe(137);
    expect(result.value.page).toBe(3);
    expect(result.value.pageSize).toBe(25);
    expect(result.value.users.length).toBe(25);
    expect(result.value.users[0]?.id).toBe("u50");
  });

  it("never reads the password hash or the TOTP secret", async () => {
    const fake = new FakePrismaClient();
    fake.userRows = [makeUserRow()];
    const repo = new PrismaUserRepository(asPrisma(fake));

    await repo.list({});

    const select = fake.findManyArgs[0]?.select ?? {};
    expect(Object.keys(select)).not.toContain("password");
    expect(Object.keys(select)).not.toContain("twoFactorSecret");
    expect(Object.keys(select)).toContain("email");
  });

  it("clamps the page size to 100", async () => {
    const fake = new FakePrismaClient();
    const repo = new PrismaUserRepository(asPrisma(fake));

    const result = await repo.list({ page: 1, pageSize: 9999 });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.pageSize).toBe(100);
    expect(fake.findManyArgs[0]?.take).toBe(100);
  });
});

describe("PrismaEnrollmentRepository.countByStatus", () => {
  it("counts the rows with that status in the database", async () => {
    const fake = new FakePrismaClient();
    fake.enrollmentCountResult = 7;
    const repo = new PrismaEnrollmentRepository(asPrisma(fake));

    const result = await repo.countByStatus("active");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(7);
    expect(fake.enrollmentCountArgs[0]?.where).toEqual({ status: "active" });
  });
});

describe("PrismaOrderRepository.sumPaidTotalMinor", () => {
  it("sums the totalMinor of the paid orders in the database", async () => {
    const fake = new FakePrismaClient();
    fake.aggregateResult = { _sum: { totalMinor: 62500 } };
    const repo = new PrismaOrderRepository(asPrisma(fake));

    const result = await repo.sumPaidTotalMinor();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(62500);
    expect(fake.aggregateArgs[0]).toEqual({
      where: { status: "PAID" },
      _sum: { totalMinor: true },
    });
  });

  it("returns 0 when the database has no paid order", async () => {
    const fake = new FakePrismaClient();
    fake.aggregateResult = { _sum: { totalMinor: null } };
    const repo = new PrismaOrderRepository(asPrisma(fake));

    const result = await repo.sumPaidTotalMinor();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(0);
  });
});

describe("PrismaOrderRepository.countRefundRequests", () => {
  it("counts the pending refund requests in the database", async () => {
    const fake = new FakePrismaClient();
    fake.orderCountResult = 150;
    const repo = new PrismaOrderRepository(asPrisma(fake));

    const result = await repo.countRefundRequests({ status: "pending" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(150);
    expect(fake.orderCountArgs[0]?.where).toEqual({
      refundRequestedAt: { not: null },
      refundProcessedAt: null,
    });
  });

  it("counts the processed refund requests in the database", async () => {
    const fake = new FakePrismaClient();
    const repo = new PrismaOrderRepository(asPrisma(fake));

    await repo.countRefundRequests({ status: "processed" });

    expect(fake.orderCountArgs[0]?.where).toEqual({
      refundRequestedAt: { not: null },
      refundProcessedAt: { not: null },
    });
  });
});

describe("PrismaCertificateRepository.countNotRevoked", () => {
  it("counts the certificates without a revokedAt timestamp", async () => {
    const fake = new FakePrismaClient();
    fake.certificateCountResult = 12;
    const repo = new PrismaCertificateRepository(asPrisma(fake));

    const result = await repo.countNotRevoked();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(12);
    expect(fake.certificateCountArgs[0]?.where).toEqual({ revokedAt: null });
  });
});

describe("PrismaCourseRepository.count", () => {
  it("counts every course in the database", async () => {
    const fake = new FakePrismaClient();
    fake.courseCountResult = 3;
    const repo = new PrismaCourseRepository(asPrisma(fake));

    const result = await repo.count();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toBe(3);
  });
});
