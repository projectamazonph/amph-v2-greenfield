import { describe, it, expect, beforeEach } from "vitest";
import { ExportUserData } from "../ExportUserData";
import { InMemoryUserRepository } from "@/infra/repositories/InMemoryUserRepository";
import { InMemoryOrderRepository } from "@/infra/payment/InMemoryOrderRepository";
import { InMemoryEnrollmentRepository } from "@/infra/repositories/InMemoryEnrollmentRepository";
import { InMemoryCertificateRepository } from "@/infra/repositories/InMemoryCertificateRepository";
import { InMemoryBadgeAwardRepository } from "@/infra/repositories/InMemoryBadgeAwardRepository";
import { InMemoryXPEventRepository } from "@/infra/repositories/InMemoryXPEventRepository";
import { InMemoryProgressEventRepository } from "@/infra/repositories/InMemoryProgressEventRepository";
import { FixedClock } from "@/ports/system/Clock";
import { InMemoryQuizAttemptRepository } from "@/infra/repositories/InMemoryQuizAttemptRepository";
import { InMemorySimulatorAttemptRepository } from "@/infra/repositories/InMemorySimulatorAttemptRepository";
import { InMemoryArtefactRepository } from "@/infra/repositories/inmemory/InMemoryArtefactRepository";
import { InMemoryRetrievalCheckRepository } from "@/infra/repositories/inmemory/InMemoryRetrievalCheckRepository";
import { InMemoryCapstoneRepository } from "@/infra/repositories/inmemory/InMemoryCapstoneRepository";
import { createCapstone } from "@/domain/entities/CapstoneSubmission";

function buildUseCase(overrides: { userRepo?: InMemoryUserRepository } = {}) {
  return new ExportUserData({
    userRepo: overrides.userRepo ?? new InMemoryUserRepository(),
    orderRepo: new InMemoryOrderRepository(),
    enrollmentRepo: new InMemoryEnrollmentRepository(),
    certificateRepo: new InMemoryCertificateRepository(),
    badgeAwardRepo: new InMemoryBadgeAwardRepository(),
    xpEventRepo: new InMemoryXPEventRepository(),
    progressEventRepo: new InMemoryProgressEventRepository(),
    quizAttemptRepo: new InMemoryQuizAttemptRepository(),
    simulatorAttemptRepo: new InMemorySimulatorAttemptRepository(),
    artefactRepo: new InMemoryArtefactRepository(),
    retrievalCheckRepo: new InMemoryRetrievalCheckRepository(),
    capstoneRepo: new InMemoryCapstoneRepository(),
    clock: new FixedClock(new Date("2026-01-01T00:00:00Z")),
  });
}

describe("ExportUserData", () => {
  let userRepo: InMemoryUserRepository;

  beforeEach(() => {
    userRepo = new InMemoryUserRepository();
  });

  it("returns user_not_found for a nonexistent user", async () => {
    const useCase = buildUseCase({ userRepo });
    const r = await useCase.execute({ userId: "ghost" });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.kind).toBe("user_not_found");
  });

  it("returns the profile and empty collections for a user with no records", async () => {
    await userRepo.create({
      id: "student_1",
      email: "student@example.com",
      passwordHash: "x",
      firstName: "Jane",
      lastName: "Doe",
    });

    const useCase = buildUseCase({ userRepo });
    const r = await useCase.execute({ userId: "student_1" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.profile.email).toBe("student@example.com");
    expect(r.value.orders).toEqual([]);
    expect(r.value.enrollments).toEqual([]);
    expect(r.value.certificates).toEqual([]);
    expect(r.value.badgeAwards).toEqual([]);
    expect(r.value.xpEvents).toEqual([]);
    expect(r.value.progressEvents).toEqual([]);
    expect(r.value.quizAttempts).toEqual([]);
    expect(r.value.simulatorAttempts).toEqual([]);
    expect(r.value.diagnostic).toBeNull();
    expect(r.value.capstoneSubmissions).toEqual([]);
    expect(r.value.exportedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(r.value.notes).toEqual([]);
    expect(JSON.parse(JSON.stringify(r.value))).toEqual(r.value);
  });

  it("includes the diagnostic result and capstone submissions (LEARN-060)", async () => {
    await userRepo.create({
      id: "student_2",
      email: "learner@example.com",
      passwordHash: "x",
      firstName: "Lina",
      lastName: "Reyes",
    });
    await userRepo.recordDiagnostic("student_2", {
      outcome: "familiar",
      completedAt: new Date("2026-01-02T03:04:05Z"),
    });
    const capstoneRepo = new InMemoryCapstoneRepository();
    const row = createCapstone({
      id: "cap_1",
      userId: "student_2",
      courseId: null,
      createdById: "student_2",
      createdAt: new Date("2026-01-03T00:00:00Z"),
    });
    if (!row.ok) throw new Error("capstone fixture failed");
    await capstoneRepo.create(row.value);

    const useCase = new ExportUserData({
      userRepo,
      orderRepo: new InMemoryOrderRepository(),
      enrollmentRepo: new InMemoryEnrollmentRepository(),
      certificateRepo: new InMemoryCertificateRepository(),
      badgeAwardRepo: new InMemoryBadgeAwardRepository(),
      xpEventRepo: new InMemoryXPEventRepository(),
      progressEventRepo: new InMemoryProgressEventRepository(),
      quizAttemptRepo: new InMemoryQuizAttemptRepository(),
      simulatorAttemptRepo: new InMemorySimulatorAttemptRepository(),
      artefactRepo: new InMemoryArtefactRepository(),
      retrievalCheckRepo: new InMemoryRetrievalCheckRepository(),
      capstoneRepo,
      clock: new FixedClock(new Date("2026-01-01T00:00:00Z")),
    });

    const r = await useCase.execute({ userId: "student_2" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.diagnostic).toMatchObject({ outcome: "familiar" });
    expect(r.value.capstoneSubmissions).toHaveLength(1);
    expect(r.value.capstoneSubmissions[0]).toMatchObject({ id: "cap_1", status: "DRAFT" });
  });
});
