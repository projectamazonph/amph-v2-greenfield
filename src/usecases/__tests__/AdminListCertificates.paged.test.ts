/**
 * AdminListCertificates — the paginated admin list path.
 *
 * The certificate table grows forever, so the admin list is paginated
 * in the database. These tests pin that the use case asks the
 * repository for one page, reports the total count, clamps a page past
 * the last one, and reads the status tab counts from counts rather
 * than from extra full list reads.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { AdminListCertificates } from "../AdminListCertificates";
import { InMemoryCertificateRepository } from "@/infra/repositories/InMemoryCertificateRepository";
import { InMemoryCourseRepository } from "@/infra/repositories/InMemoryCourseRepository";
import { InMemoryUserRepository } from "@/infra/repositories/InMemoryUserRepository";
import { createCertificate, type Certificate } from "@/domain/entities/Certificate";
import { createCourse, type Course } from "@/domain/entities/Course";

async function seedUser(
  userRepo: InMemoryUserRepository,
  id: string,
  firstName: string,
): Promise<void> {
  await userRepo.create({
    id,
    email: `${id}@test.example.com`,
    passwordHash: "placeholder",
    firstName,
    lastName: "User",
  });
}

function makeCourse(id: string, title: string): Course {
  const r = createCourse({
    id,
    slug: id,
    title,
    tagline: "t",
    description: "d",
    priceMinor: 0,
    currency: "PHP",
    coverImage: null,
    isFeatured: false,
    displayOrder: 0,
    courseTier: "PREVIEW",
    previewLessonCount: 1,
    curriculum: {
      sections: [
        {
          id: `${id}_s1`,
          title: "Section 1",
          lessons: [
            { id: `${id}_l1`, title: "Lesson 1", type: "TEXT", content: { body: "hi" } as never },
          ],
        },
      ],
    },
  });
  if (!r.ok) throw new Error("makeCourse failed: " + JSON.stringify(r.error));
  return r.value;
}

function makeCert(
  id: string,
  userId: string,
  courseId: string,
  issuedAt: string,
  status: "active" | "revoked" = "active",
): Certificate {
  const r = createCertificate({
    id,
    userId,
    courseId,
    // The entity demands a 64-character hex hash.
    verificationHash: (id.slice(-1) || "0").repeat(64),
    issuedAt: new Date(issuedAt),
  });
  if (!r.ok) throw new Error("makeCert failed: " + JSON.stringify(r.error));
  return status === "revoked"
    ? {
        ...r.value,
        status: "revoked",
        revokedAt: new Date("2026-02-01T00:00:00Z"),
        revokedReason: "test",
      }
    : r.value;
}

describe("AdminListCertificates (paged list)", () => {
  let certificateRepo: InMemoryCertificateRepository;
  let userRepo: InMemoryUserRepository;
  let courseRepo: InMemoryCourseRepository;

  beforeEach(async () => {
    certificateRepo = new InMemoryCertificateRepository();
    userRepo = new InMemoryUserRepository();
    courseRepo = new InMemoryCourseRepository();

    await courseRepo.create(makeCourse("c1", "Course 1"));
    await courseRepo.create(makeCourse("c2", "Course 2"));
    await seedUser(userRepo, "u1", "Alice");
    await seedUser(userRepo, "u2", "Bob");
    await certificateRepo.create(makeCert("cert-1", "u1", "c1", "2026-01-01T00:00:00Z"));
    await certificateRepo.create(makeCert("cert-2", "u2", "c1", "2026-02-01T00:00:00Z"));
    await certificateRepo.create(makeCert("cert-3", "u1", "c2", "2026-03-01T00:00:00Z", "revoked"));
  });

  it("returns one page plus the total count of matching certificates", async () => {
    const uc = new AdminListCertificates({ certificateRepo, userRepo, courseRepo });
    const r = await uc.execute({ page: 1, pageSize: 2 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.certificates.map((c) => c.id)).toEqual(["cert-3", "cert-2"]);
    expect(r.value.totalCount).toBe(3);
    expect(r.value.page).toBe(1);
    expect(r.value.pageSize).toBe(2);
  });

  it("clamps a page past the last one to the last page", async () => {
    const uc = new AdminListCertificates({ certificateRepo, userRepo, courseRepo });
    const r = await uc.execute({ page: 99, pageSize: 2 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.page).toBe(2);
    expect(r.value.certificates.map((c) => c.id)).toEqual(["cert-1"]);
    expect(r.value.totalCount).toBe(3);
  });

  it("narrows the list to the search term", async () => {
    const uc = new AdminListCertificates({ certificateRepo, userRepo, courseRepo });
    const r = await uc.execute({ search: "u2" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.certificates.map((c) => c.id)).toEqual(["cert-2"]);
    expect(r.value.totalCount).toBe(1);
  });

  it("narrows the list to the status filter", async () => {
    const uc = new AdminListCertificates({ certificateRepo, userRepo, courseRepo });
    const r = await uc.execute({ status: "revoked" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.certificates.map((c) => c.id)).toEqual(["cert-3"]);
    expect(r.value.totalCount).toBe(1);
  });

  it("reports the status counts for the admin tabs", async () => {
    const uc = new AdminListCertificates({ certificateRepo, userRepo, courseRepo });
    const r = await uc.execute({});
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.counts).toEqual({ all: 3, active: 2, revoked: 1 });
  });

  it("hydrates only the students and courses on the page", async () => {
    const uc = new AdminListCertificates({ certificateRepo, userRepo, courseRepo });
    const r = await uc.execute({ page: 1, pageSize: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.certificates).toHaveLength(1);
    expect(r.value.users.size).toBe(1);
    expect(r.value.courses.size).toBe(1);
  });

  it("keeps the page usable when the count query fails", async () => {
    certificateRepo.countByStatus = async () =>
      ({ ok: false, error: { kind: "db_error", message: "down" } }) as never;

    const uc = new AdminListCertificates({ certificateRepo, userRepo, courseRepo });
    const r = await uc.execute({});
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.counts).toBeNull();
    expect(r.value.certificates).toHaveLength(3);
  });
});
