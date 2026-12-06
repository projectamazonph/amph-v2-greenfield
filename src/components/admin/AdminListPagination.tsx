/**
 * AdminListPagination — the pager every admin list page renders.
 *
 * Prev and Next are plain links, so paging works without JavaScript and
 * the page number stays in the URL. The current query (the search term
 * and any status filter) is preserved on every link, and the summary
 * states which slice of the result set is on screen.
 */

import Link from "next/link";
import { buildListHref } from "./adminList";
import styles from "./adminList.module.css";

export interface AdminListPaginationProps {
  /** Path the pager links to, for example "/admin/discount-codes". */
  pathname: string;
  /** The 1-based page currently on screen. */
  page: number;
  /** Rows per page. */
  pageSize: number;
  /** Rows matching the current filters, across every page. */
  totalCount: number;
  /** Query params preserved on every pager link. */
  query?: Readonly<Record<string, string | number | undefined>>;
  /** Plural noun for the summary, for example "discount codes". */
  itemLabel: string;
}

export function AdminListPagination({
  pathname,
  page,
  pageSize,
  totalCount,
  query,
  itemLabel,
}: AdminListPaginationProps) {
  if (totalCount <= 0) return null;

  const size = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(totalCount / size));
  const current = Math.min(Math.max(1, page), totalPages);
  const from = (current - 1) * size + 1;
  const to = Math.min(current * size, totalCount);
  const hasPrev = current > 1;
  const hasNext = current < totalPages;

  return (
    <nav className={styles.pagination} aria-label="Pagination">
      <p className={styles.summary}>
        Showing {from.toLocaleString()} to {to.toLocaleString()} of {totalCount.toLocaleString()}{" "}
        {itemLabel}
      </p>
      <div className={styles.pageControls}>
        <Link
          href={buildListHref(pathname, query ?? {}, { page: Math.max(1, current - 1) })}
          className={hasPrev ? styles.pageLink : styles.pageLinkDisabled}
          aria-disabled={hasPrev ? undefined : "true"}
        >
          Prev
        </Link>
        <span className={styles.pageInfo} aria-live="polite">
          Page {current.toLocaleString()} of {totalPages.toLocaleString()}
        </span>
        <Link
          href={buildListHref(pathname, query ?? {}, { page: Math.min(totalPages, current + 1) })}
          className={hasNext ? styles.pageLink : styles.pageLinkDisabled}
          aria-disabled={hasNext ? undefined : "true"}
        >
          Next
        </Link>
      </div>
    </nav>
  );
}
