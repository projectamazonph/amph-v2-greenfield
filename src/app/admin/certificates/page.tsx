/**
 * /admin/certificates — admin list of every issued certificate.
 *
 * STORY-092 (US-009). Server component. requireAdmin() first, then
 * buildContainer() and AdminListCertificates.execute({}) which returns
 * { certificates, users, courses, totalCount, page, pageSize, counts }.
 * Tab control via ?status= search param (default "all"). Empty state
 * handled inline.
 *
 * The certificate table grows by one row per issued certificate and
 * never shrinks, so the list is paginated in the database: the use
 * case asks the repository for one page plus the total count, and the
 * status tabs read their numbers from counts instead of from three
 * full list reads.
 *
 * The detail/revoke flow lives at /admin/certificates/[id] (separate
 * page in this folder).
 */

import Link from "next/link";
import { buildContainer } from "@/composition/container";
import { requireAdmin } from "@/lib/auth";
import { TopBar } from "@/components/admin/TopBar";
import { Card } from "@astryxdesign/core";
import {
  AdminCertificatesTable,
  type CertificateRow,
} from "@/components/admin/AdminCertificatesTable";
import { AdminListSearchForm } from "@/components/admin/AdminListSearchForm";
import { AdminListPagination } from "@/components/admin/AdminListPagination";
import { DEFAULT_PAGE_SIZE, parseListQuery } from "@/components/admin/adminList";
import styles from "./page.module.css";

type StatusFilter = "all" | "active" | "revoked";

interface PageProps {
  searchParams: Promise<{ status?: string; search?: string; page?: string }>;
}

/**
 * Build a tab link. The search term survives a tab switch; the page
 * number does not, so switching tabs lands on page 1.
 */
function buildHref(
  current: { status?: string; search?: string },
  updates: { status?: string },
): string {
  const merged = { ...current, ...updates };
  const params = new URLSearchParams();
  if (merged.search) params.set("search", merged.search);
  if (merged.status && merged.status !== "all") {
    params.set("status", merged.status);
  }
  const s = params.toString();
  return s ? `/admin/certificates?${s}` : "/admin/certificates";
}

export default async function AdminCertificatesPage({ searchParams }: PageProps) {
  const params = await searchParams;
  await requireAdmin();

  const container = buildContainer();

  // Default to "all" — most admins want to see the full history.
  const status: StatusFilter =
    params.status === "active" || params.status === "revoked" ? params.status : "all";
  const { search, page } = parseListQuery(params);

  const result = await container.adminListCertificates.execute({
    ...(status === "all" ? {} : { status }),
    search,
    page,
    pageSize: DEFAULT_PAGE_SIZE,
  });

  if (!result.ok) {
    return (
      <div>
        <TopBar title="Certificates" />
        <Card padding={6}>
          <p className={styles.error}>Failed to load: {String(result.error.kind)}</p>
        </Card>
      </div>
    );
  }

  const {
    certificates,
    users,
    courses,
    totalCount,
    page: currentPage,
    pageSize,
    counts,
  } = result.value;

  // Map domain Certificate[] → CertificateRow[] (plain serializable
  // for the client component).
  const rows: CertificateRow[] = certificates.map((c) => {
    const user = users.get(c.userId);
    const course = courses.get(c.courseId);
    const userName = user ? `${user.firstName} ${user.lastName}`.trim() : "(unknown)";
    return {
      id: c.id,
      userId: c.userId,
      userName: userName === "" ? "(no name)" : userName,
      userEmail: user?.email ?? c.userId,
      courseId: c.courseId,
      courseTitle: course?.title ?? "(missing course)",
      status: c.status,
      issuedAt: c.issuedAt.toISOString(),
      verificationHash: c.verificationHash,
    };
  });

  // Tab counts come from the count query, not from extra full list
  // reads. They count the whole inventory, so they do not narrow with
  // the search term.
  const allCount = counts?.all ?? null;
  const activeCount = counts?.active ?? null;
  const revokedCount = counts?.revoked ?? null;

  return (
    <div>
      <TopBar
        title="Certificates"
        subtitle={`${totalCount.toLocaleString()} certificate${totalCount === 1 ? "" : "s"} ${
          status === "all" ? "total" : status
        }`}
      />

      <nav className={styles.tabs} aria-label="Certificate status">
        <Link
          href={buildHref(params, { status: "all" })}
          className={[styles.tab, status === "all" ? styles.tabActive : ""]
            .filter(Boolean)
            .join(" ")}
          aria-current={status === "all" ? "page" : undefined}
        >
          All{allCount !== null ? ` (${allCount.toLocaleString()})` : ""}
        </Link>
        <Link
          href={buildHref(params, { status: "active" })}
          className={[styles.tab, status === "active" ? styles.tabActive : ""]
            .filter(Boolean)
            .join(" ")}
          aria-current={status === "active" ? "page" : undefined}
        >
          Active{activeCount !== null ? ` (${activeCount.toLocaleString()})` : ""}
        </Link>
        <Link
          href={buildHref(params, { status: "revoked" })}
          className={[styles.tab, status === "revoked" ? styles.tabActive : ""]
            .filter(Boolean)
            .join(" ")}
          aria-current={status === "revoked" ? "page" : undefined}
        >
          Revoked{revokedCount !== null ? ` (${revokedCount.toLocaleString()})` : ""}
        </Link>
      </nav>

      <AdminListSearchForm
        action="/admin/certificates"
        search={search}
        label="Search certificates"
        placeholder="Search student id, course id, or hash"
        preservedParams={{ status: status === "all" ? undefined : status }}
      />

      <Card padding={0}>
        {rows.length === 0 ? (
          <p className={styles.empty}>
            {allCount === 0
              ? "No certificates have been issued yet."
              : search
                ? "No certificates match this search."
                : status === "all"
                  ? "No certificates found."
                  : `No ${status} certificates.`}
          </p>
        ) : (
          <AdminCertificatesTable certificates={rows} />
        )}
      </Card>

      <AdminListPagination
        pathname="/admin/certificates"
        page={currentPage}
        pageSize={pageSize}
        totalCount={totalCount}
        query={{ search, status: status === "all" ? undefined : status }}
        itemLabel="certificates"
      />
    </div>
  );
}
