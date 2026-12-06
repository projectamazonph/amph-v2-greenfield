/**
 * /admin/capstone — reviewer queue (LEARN-044).
 *
 * Server component behind requireAdmin. Lists every SUBMITTED
 * capstone oldest-first with learner, date, and artefact count.
 *
 * Search and paging are applied to the rows the use case already
 * returned. The review queue drains as capstones are graded, so the
 * server component filters and slices without a second query.
 */

import Link from "next/link";
import { buildContainer } from "@/composition/container";
import { requireAdmin } from "@/lib/auth";
import { TopBar } from "@/components/admin/TopBar";
import { Card } from "@astryxdesign/core";
import { AdminListSearchForm } from "@/components/admin/AdminListSearchForm";
import { AdminListPagination } from "@/components/admin/AdminListPagination";
import {
  DEFAULT_PAGE_SIZE,
  filterRows,
  paginateRows,
  parseListQuery,
} from "@/components/admin/adminList";
import styles from "./page.module.css";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{ search?: string; page?: string }>;
}

export default async function CapstoneQueuePage({ searchParams }: PageProps) {
  await requireAdmin();
  const params = await searchParams;
  const { search, page } = parseListQuery(params);
  const container = buildContainer();
  const result = await container.listCapstoneReviewQueue.execute();

  if (!result.ok) {
    return (
      <div>
        <TopBar title="Capstone review" />
        <main id="main-content" tabIndex={-1} className={styles.page}>
          <Card padding={6}>
            <p className={styles.empty} role="alert">
              We could not load the review queue right now. Refresh to try again.
            </p>
          </Card>
        </main>
      </div>
    );
  }

  const rows = result.value;
  const filtered = filterRows(rows, search, (s) => [s.userId, s.id]);
  const paged = paginateRows(filtered, page, DEFAULT_PAGE_SIZE);

  return (
    <div>
      <TopBar title="Capstone review" />
      <main id="main-content" tabIndex={-1} className={styles.page}>
        <header className={styles.header}>
          <div>
            <span className={styles.eyebrow}>Human review</span>
            <h1 className={styles.title}>Capstone queue</h1>
            <p className={styles.subtitle}>
              Oldest submitted first. Open a row to read the six artefacts against the rubric, then
              return for revision or pass.
            </p>
          </div>
        </header>

        <AdminListSearchForm
          action="/admin/capstone"
          search={search}
          label="Search capstone submissions"
          placeholder="Search learner or submission id"
        />

        {paged.items.length === 0 ? (
          <Card padding={6}>
            <p className={styles.empty} role="status">
              {rows.length === 0
                ? "Nothing waiting. Submitted capstones show up here."
                : "No capstone submissions match this search."}
            </p>
          </Card>
        ) : (
          <ul className={styles.list}>
            {paged.items.map((submission) => (
              <li key={submission.id}>
                <Card padding={6}>
                  <div className={styles.cardHead}>
                    <h2 className={styles.cardTitle}>{submission.userId}</h2>
                  </div>
                  <p className={styles.meta}>
                    Submitted {submission.submittedAt?.toLocaleDateString("en-PH") ?? "—"}
                    {" · "}
                    {submission.artefactIds.length} artefacts
                  </p>
                  <Link href={`/admin/capstone/${submission.id}`} className={styles.detailLink}>
                    Open review
                  </Link>
                </Card>
              </li>
            ))}
          </ul>
        )}

        <AdminListPagination
          pathname="/admin/capstone"
          page={paged.page}
          pageSize={paged.pageSize}
          totalCount={paged.totalCount}
          query={{ search }}
          itemLabel="submissions"
        />
      </main>
    </div>
  );
}
