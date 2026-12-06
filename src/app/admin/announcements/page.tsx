/**
 * /admin/announcements — admin list of all banners.
 *
 * P1-07 (P4 PR-A). Server component. Shows every non-deleted
 * announcement with edit links and an inline active/inactive toggle.
 *
 * Search and paging are applied to the rows the repository already
 * returned. The banner list is bounded, so the server component filters
 * and slices without asking the repository for a second query.
 */

import Link from "next/link";
import { buildContainer } from "@/composition/container";
import { requireAdmin } from "@/lib/auth";
import { announcementIsVisibleAt } from "@/domain/entities/Announcement";
import { setAnnouncementActiveAction } from "@/app/actions/adminAnnouncements.action";
import { Card } from "@/components/ui";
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

export default async function AdminAnnouncementsPage({ searchParams }: PageProps) {
  await requireAdmin();
  const params = await searchParams;
  const { search, page } = parseListQuery(params);
  const container = buildContainer();
  const result = await container.announcementRepo.listAll();
  const announcements = result.ok ? result.value : [];
  const now = container.clock.now();

  const filtered = filterRows(announcements, search, (a) => [a.title, a.level]);
  const paged = paginateRows(filtered, page, DEFAULT_PAGE_SIZE);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Announcements</h1>
          <p className={styles.subtitle}>Site-wide banners shown at the top of every page.</p>
        </div>
        <Link href="/admin/announcements/new" className={styles.newButton}>
          + New announcement
        </Link>
      </header>

      <AdminListSearchForm
        action="/admin/announcements"
        search={search}
        label="Search announcements"
        placeholder="Search title or level"
      />

      <Card>
        {paged.items.length === 0 ? (
          <p className={styles.empty}>
            {announcements.length === 0
              ? "No announcements yet. Create the first one to display a banner."
              : "No announcements match this search."}
          </p>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Title</th>
                <th scope="col">Level</th>
                <th scope="col">State</th>
                <th scope="col">Window</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paged.items.map((a) => {
                const visible = announcementIsVisibleAt(a, now);
                return (
                  <tr key={a.id}>
                    <td>
                      <Link href={`/admin/announcements/${a.id}/edit`} className={styles.titleLink}>
                        {a.title}
                      </Link>
                    </td>
                    <td>
                      <span className={`${styles.badge} ${styles[`level_${a.level}`]}`}>
                        {a.level}
                      </span>
                    </td>
                    <td>
                      <ActiveToggle announcementId={a.id} isActive={a.isActive} />
                    </td>
                    <td className={styles.window}>
                      {visible ? <span className={styles.liveDot} aria-hidden /> : null}
                      {formatWindow(a.startsAt, a.endsAt)}
                    </td>
                    <td>
                      <Link href={`/admin/announcements/${a.id}/edit`}>Edit</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <AdminListPagination
        pathname="/admin/announcements"
        page={paged.page}
        pageSize={paged.pageSize}
        totalCount={paged.totalCount}
        query={{ search }}
        itemLabel="announcements"
      />
    </main>
  );
}

function ActiveToggle({ announcementId, isActive }: { announcementId: string; isActive: boolean }) {
  async function toggle() {
    "use server";
    await setAnnouncementActiveAction({
      id: announcementId,
      active: !isActive,
    });
  }
  return (
    <form action={toggle}>
      <button
        type="submit"
        className={`${styles.toggle} ${isActive ? styles.toggleOn : styles.toggleOff}`}
        aria-label={isActive ? "Deactivate" : "Activate"}
      >
        {isActive ? "Active" : "Inactive"}
      </button>
    </form>
  );
}

function formatWindow(startsAt: Date | null, endsAt: Date | null): string {
  if (startsAt === null && endsAt === null) return "Always";
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  if (startsAt && endsAt) return `${fmt(startsAt)} → ${fmt(endsAt)}`;
  if (startsAt) return `From ${fmt(startsAt)}`;
  return `Until ${fmt(endsAt!)}`;
}
