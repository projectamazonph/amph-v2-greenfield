/**
 * /admin/live-classes — admin live class list.
 *
 * STORY-050c. Server component.
 *
 * Search and paging are applied to the rows the list use case already
 * returned. A live-class schedule is bounded, so the server component
 * filters and slices without asking the repository for a second query.
 */

import Link from "next/link";
import { buildContainer } from "@/composition/container";
import { requireAdmin } from "@/lib/auth";
import { TopBar } from "@/components/admin/TopBar";
import { Card } from "@astryxdesign/core";
import type { LiveClassStatus } from "@/domain/entities/LiveClass";
import {
  AdminLiveClassesTable,
  type LiveClassRow,
} from "@/components/astryx/AdminLiveClassesTable";
import { AdminListSearchForm } from "@/components/admin/AdminListSearchForm";
import { AdminListPagination } from "@/components/admin/AdminListPagination";
import {
  DEFAULT_PAGE_SIZE,
  filterRows,
  paginateRows,
  parseListQuery,
} from "@/components/admin/adminList";
import styles from "./page.module.css";

interface PageProps {
  searchParams: Promise<{ search?: string; page?: string; courseId?: string }>;
}

export default async function LiveClassesPage({ searchParams }: PageProps) {
  await requireAdmin();
  const sp = await searchParams;
  const { search, page } = parseListQuery(sp);
  const courseId = sp.courseId?.trim() || undefined;

  const container = buildContainer();
  const r = await container.adminListLiveClasses.execute({ courseId });
  const liveClasses = r.ok ? r.value : [];

  const filtered = filterRows(liveClasses, search, (lc) => [lc.title, lc.courseId, lc.status]);
  const paged = paginateRows(filtered, page, DEFAULT_PAGE_SIZE);

  // Map domain LiveClass[] → LiveClassRow[]
  const rows: LiveClassRow[] = paged.items.map((lc) => ({
    id: lc.id,
    title: lc.title,
    courseId: lc.courseId,
    scheduledAt: lc.scheduledAt,
    durationMinutes: lc.durationMinutes,
    status: lc.status as LiveClassStatus,
  }));

  return (
    <div>
      <TopBar
        title="Live classes"
        subtitle="Schedule and manage live class sessions"
        actions={
          <Link href="/admin/live-classes/new" className={styles.addButton}>
            + Add live class
          </Link>
        }
      />

      <AdminListSearchForm
        action="/admin/live-classes"
        search={search}
        label="Search live classes"
        placeholder="Search title, course, or status"
        preservedParams={{ courseId }}
      />

      <Card padding={6}>
        {paged.items.length === 0 ? (
          <p className={styles.empty}>
            {liveClasses.length === 0
              ? "No live classes scheduled yet."
              : "No live classes match this search."}
          </p>
        ) : (
          <AdminLiveClassesTable liveClasses={rows} />
        )}
      </Card>

      <AdminListPagination
        pathname="/admin/live-classes"
        page={paged.page}
        pageSize={paged.pageSize}
        totalCount={paged.totalCount}
        query={{ search, courseId }}
        itemLabel="live classes"
      />
    </div>
  );
}
