/**
 * LearningHomeCard — dashboard learning-home summary (LEARN-053).
 *
 * Presentational server component. All data is computed by
 * GetLearningHomeSummary (owner-scoped); this component only renders the
 * four parts the build plan asks for: the next action and why, current
 * skill evidence, available resources, and capstone readiness.
 *
 * Practice and quiz evidence is labelled formative; nothing here claims a
 * certification, job readiness, or a hiring signal.
 */

import Link from "next/link";
import { Card } from "@astryxdesign/core";
import type { LearningHomeSummary } from "@/usecases/GetLearningHomeSummary";
import styles from "./LearningHomeCard.module.css";

const CAPSTONE_STATUS_LABELS: Record<string, string> = {
  not_started: "Not started",
  draft: "Draft",
  submitted: "In review",
  needs_revision: "Needs revision",
  passed: "Passed",
};

function capstoneStatusKey(status: LearningHomeSummary["capstone"]["status"]): string {
  switch (status) {
    case null:
      return "not_started";
    case "DRAFT":
      return "draft";
    case "SUBMITTED":
      return "submitted";
    case "NEEDS_REVISION":
      return "needs_revision";
    case "PASSED":
      return "passed";
  }
}

export function LearningHomeCard({ summary }: { summary: LearningHomeSummary }) {
  const { nextAction, skillEvidence, resources, capstone } = summary;
  const capstoneStatus = capstoneStatusKey(capstone.status);

  return (
    <section className={styles.section} aria-labelledby="learning-home-title">
      <h2 id="learning-home-title" className={styles.sectionTitle}>
        Your learning home
      </h2>

      <Card padding={6} className={styles.nextCard}>
        <p className={styles.eyebrow}>Next step</p>
        <h3 className={styles.nextTitle}>
          <Link href={nextAction.href} className={styles.nextLink}>
            {nextAction.title}
          </Link>
        </h3>
        <p className={styles.nextReason}>{nextAction.reason}</p>
      </Card>

      <div className={styles.grid}>
        <Card padding={6} className={styles.panel}>
          <h3 className={styles.panelTitle}>Skill evidence</h3>
          <dl className={styles.stats}>
            <div className={styles.statRow}>
              <dt>Lessons completed</dt>
              <dd>
                {skillEvidence.lessonsCompleted} of {skillEvidence.lessonsTotal}
              </dd>
            </div>
            <div className={styles.statRow}>
              <dt>Artefacts submitted</dt>
              <dd>
                {skillEvidence.artefactsSubmitted}
                {skillEvidence.artefactsDraft > 0
                  ? ` (${skillEvidence.artefactsDraft} draft${skillEvidence.artefactsDraft === 1 ? "" : "s"})`
                  : ""}
              </dd>
            </div>
            <div className={styles.statRow}>
              <dt>Simulator attempts</dt>
              <dd>{skillEvidence.simulatorAttempts}</dd>
            </div>
            <div className={styles.statRow}>
              <dt>Retrieval checks correct</dt>
              <dd>
                {skillEvidence.retrievalChecksCorrect} of {skillEvidence.retrievalChecksTotal}
              </dd>
            </div>
          </dl>
          <p className={styles.note}>
            Practice scores stay formative. They are not a certification, job-readiness signal, or
            hiring credential.
          </p>
        </Card>

        <Card padding={6} className={styles.panel}>
          <h3 className={styles.panelTitle}>Capstone readiness</h3>
          <p className={styles.statusLine}>
            Status: <span className={styles.status}>{CAPSTONE_STATUS_LABELS[capstoneStatus]}</span>
          </p>
          {capstone.ready ? (
            <p className={styles.body}>
              All {capstone.requiredKinds.length} required deliverables are saved as submitted
              artefacts.
            </p>
          ) : (
            <p className={styles.body}>
              {capstone.missingKinds.length} of {capstone.requiredKinds.length} deliverables still
              missing: <strong>{capstone.missingKinds.join(", ")}</strong>.
            </p>
          )}
          <Link href="/capstone" className={styles.panelLink}>
            Open the capstone
          </Link>
        </Card>

        <Card padding={6} className={styles.panel}>
          <h3 className={styles.panelTitle}>Resources</h3>
          <p className={styles.body}>
            {resources.availableCount} ready to download
            {resources.lockedCount > 0 ? `, ${resources.lockedCount} on a higher tier` : ""}.
          </p>
          {resources.highlights.length > 0 ? (
            <ul className={styles.resourceList}>
              {resources.highlights.map((resource) => (
                <li key={resource.id}>
                  <Link href={resource.href} className={styles.resourceLink}>
                    {resource.title}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          <Link href="/resources" className={styles.panelLink}>
            Open the download center
          </Link>
        </Card>
      </div>
    </section>
  );
}
