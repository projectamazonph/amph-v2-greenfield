/**
 * adminList — shared helpers for the admin list pages.
 *
 * Every admin list page (discount codes, live classes, quizzes, badges,
 * simulator scenarios, announcements, capstone queue, certificates)
 * shows a search box plus a pager. These helpers keep the parsing,
 * filtering, and paging rules identical across all of them and keep the
 * URL the single source of truth, so a list can be shared as a link and
 * still works without JavaScript.
 *
 * The rules here are deliberately plain functions: they hold no state
 * and touch no framework, so the pages can call them straight from a
 * server component.
 */

/** Rows per page. Matches the page size /admin/users already ships. */
export const DEFAULT_PAGE_SIZE = 25;

/**
 * A parsed list query: the trimmed search term, the 1-based page
 * number, and the rows per page.
 */
export interface AdminListQuery {
  search?: string;
  page: number;
  pageSize: number;
}

/**
 * Normalize a raw `search` query param. A blank value becomes
 * undefined so "no search" and "search for nothing" behave the same.
 */
export function parseSearch(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Parse a 1-based `page` query param. Anything that is not a positive
 * integer falls back to page 1.
 */
export function parsePage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/**
 * Read the shared list params out of a page's searchParams.
 */
export function parseListQuery(params: { search?: string; page?: string }): AdminListQuery {
  return {
    search: parseSearch(params.search),
    page: parsePage(params.page),
    pageSize: DEFAULT_PAGE_SIZE,
  };
}

/**
 * Case-insensitive substring match over the given fields. A missing
 * search term matches every row.
 */
export function matchesSearch(
  term: string | undefined,
  fields: readonly (string | null | undefined)[],
): boolean {
  if (!term) return true;
  const needle = term.toLowerCase();
  return fields.some((field) => typeof field === "string" && field.toLowerCase().includes(needle));
}

/**
 * Keep only the rows whose searchable fields match the search term.
 */
export function filterRows<T>(
  rows: readonly T[],
  term: string | undefined,
  fieldsOf: (row: T) => readonly (string | null | undefined)[],
): T[] {
  if (!term) return [...rows];
  return rows.filter((row) => matchesSearch(term, fieldsOf(row)));
}

export interface PaginatedRows<T> {
  /** The rows on the requested page. */
  items: T[];
  /** Rows matching the current filters, across every page. */
  totalCount: number;
  /** The page that was actually served (clamped to the last page). */
  page: number;
  pageSize: number;
  totalPages: number;
  /** 1-based index of the first row on the page. 0 when the page is empty. */
  from: number;
  /** 1-based index of the last row on the page. 0 when the page is empty. */
  to: number;
}

/**
 * Slice rows into a page.
 *
 * A page beyond the last one clamps to the last page instead of
 * throwing, so a stale `?page=999` link still renders a list.
 */
export function paginateRows<T>(
  rows: readonly T[],
  page: number,
  pageSize: number,
): PaginatedRows<T> {
  const size = Math.max(1, pageSize);
  const totalCount = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / size));
  const current = Math.min(Math.max(1, page), totalPages);
  const start = (current - 1) * size;
  const items = rows.slice(start, start + size);
  const from = items.length === 0 ? 0 : start + 1;
  const to = items.length === 0 ? 0 : start + items.length;
  return { items, totalCount, page: current, pageSize: size, totalPages, from, to };
}

/**
 * Build a link that keeps the current query and swaps the page number.
 * Blank values are dropped so the URL stays readable.
 */
export function buildListHref(
  pathname: string,
  query: Readonly<Record<string, string | number | undefined>>,
  overrides: Readonly<Record<string, string | number | undefined>> = {},
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...query, ...overrides })) {
    if (value === undefined || value === "") continue;
    params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${pathname}?${search}` : pathname;
}
