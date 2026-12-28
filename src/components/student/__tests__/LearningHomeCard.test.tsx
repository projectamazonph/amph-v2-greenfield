import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LearningHomeCard } from "../LearningHomeCard";
import type { LearningHomeSummary } from "@/usecases/GetLearningHomeSummary";

const SUMMARY: LearningHomeSummary = {
  nextAction: {
    kind: "continue_lesson",
    title: "Read the data before you change it",
    href: "/courses/ppc-foundations/lessons/l1",
    reason: "This is the first lesson of PPC Foundations.",
  },
  skillEvidence: {
    lessonsCompleted: 2,
    lessonsTotal: 12,
    artefactsSubmitted: 3,
    artefactsDraft: 1,
    simulatorAttempts: 4,
    retrievalChecksCorrect: 5,
    retrievalChecksTotal: 6,
  },
  resources: {
    availableCount: 4,
    lockedCount: 2,
    highlights: [
      { id: "res_1", title: "Weekly client report", category: "template", href: "/resources" },
    ],
  },
  capstone: {
    status: "DRAFT",
    ready: false,
    requiredKinds: ["listing-audit", "weekly-readout"],
    submittedKinds: ["listing-audit"],
    missingKinds: ["weekly-readout"],
  },
};

/** React inserts comment nodes between text children; strip them so plain-text assertions read naturally. */
function render(summary: LearningHomeSummary): string {
  return renderToString(createElement(LearningHomeCard, { summary })).replace(/<!-- -->/g, "");
}

describe("LearningHomeCard", () => {
  it("renders the next action with its link and reason", () => {
    const html = render(SUMMARY);
    expect(html).toContain("Your learning home");
    expect(html).toContain(`href="/courses/ppc-foundations/lessons/l1"`);
    expect(html).toContain("Read the data before you change it");
    expect(html).toContain("This is the first lesson of PPC Foundations.");
  });

  it("renders skill evidence counts and the formative-score notice", () => {
    const html = render(SUMMARY);
    expect(html).toContain("2");
    expect(html).toContain("12");
    expect(html).toContain("3");
    expect(html).toContain("(1 draft)");
    expect(html).toContain("5");
    expect(html).toContain("6");
    expect(html).toContain("Practice scores stay formative.");
  });

  it("renders capstone readiness and the missing deliverable", () => {
    const html = render(SUMMARY);
    expect(html).toContain("Capstone readiness");
    expect(html).toContain("Draft");
    expect(html).toContain("1 of 2");
    expect(html).toContain("weekly-readout");
    expect(html).toContain(`href="/capstone"`);
  });

  it("renders resource availability and highlights", () => {
    const html = render(SUMMARY);
    expect(html).toContain("4 ready to download");
    expect(html).toContain("2 on a higher tier");
    expect(html).toContain("Weekly client report");
    expect(html).toContain(`href="/resources"`);
  });

  it("uses the singular draft wording and the all-ready capstone copy", () => {
    const html = render({
      ...SUMMARY,
      skillEvidence: { ...SUMMARY.skillEvidence, artefactsDraft: 0 },
      resources: { availableCount: 1, lockedCount: 0, highlights: [] },
      capstone: {
        ...SUMMARY.capstone,
        status: "SUBMITTED",
        ready: true,
        missingKinds: [],
      },
    });
    expect(html).not.toContain("draft)");
    expect(html).not.toContain("on a higher tier");
    expect(html).toContain("All 2 required deliverables are saved as submitted artefacts.");
    expect(html).toContain("In review");
  });
});
