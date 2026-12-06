/**
 * /admin/badges — admin badge list.
 *
 * STORY-050e. Server component.
 *
 * Search and paging are applied to the rows the list use case already
 * returned. The badge catalogue is bounded, so the server component
 * filters and slices without asking the repository for a second query.
 */

import Link from "next/link";
import { buildContainer } from "@/composition/container";
import { requireAdmin } from "@/lib/auth";
import { TopBar } from "@/components/admin/TopBar";
import { Card } from "@astryxdesign/core";
import { AdminBadgesTable, type BadgeRow } from "@/components/astryx/AdminBadgesTable";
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
  searchParams: Promise<{ search?: string; page?: string }>;
}

export default async function BadgesPage({ searchParams }: PageProps) {
  await requireAdmin();

  const params = await searchParams;
  const { search, page } = parseListQuery(params);

  const container = buildContainer();
  const r = await container.adminListBadges.execute();
  const badges = r.ok ? r.value : [];

  const filtered = filterRows(badges, search, (b) => [b.name, b.slug, b.description, b.iconName]);
  const paged = paginateRows(filtered, page, DEFAULT_PAGE_SIZE);

  // Map domain Badge[] → BadgeRow[] (plain serializable data for client component)
  const rows: BadgeRow[] = paged.items.map((b) => ({
    slug: b.slug,
    name: b.name,
    description: b.description,
    iconName: b.iconName,
    xpReward: b.xpReward,
    archived: b.archived,
  }));

  return (
    <div>
      <TopBar
        title="Badges"
        subtitle="Manage badge templates (XP rewards + criteria templates)"
        actions={
          <Link href="/admin/badges/new" className={styles.addButton}>
            + Add badge
          </Link>
        }
      />

      <AdminListSearchForm
        action="/admin/badges"
        search={search}
        label="Search badges"
        placeholder="Search name, slug, or icon"
      />

      {/* Table — client component handles renderCell (function props) */}
      <Card padding={6}>
        {paged.items.length === 0 ? (
          <p className={styles.empty}>
            {badges.length === 0
              ? "No badges yet. Create the first one to reward a milestone."
              : "No badges match this search."}
          </p>
        ) : (
          <AdminBadgesTable badges={rows} />
        )}
      </Card>

      <AdminListPagination
        pathname="/admin/badges"
        page={paged.page}
        pageSize={paged.pageSize}
        totalCount={paged.totalCount}
        query={{ search }}
        itemLabel="badges"
      />
    </div>
  );
}
