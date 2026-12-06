/**
 * adminList — the shared helpers behind every admin list page.
 *
 * These rules decide what a search narrows to, how a page is sliced,
 * and what the pager links look like, so they are pinned here rather
 * than repeated in each page.
 */

import { describe, it, expect } from "vitest";
import {
  DEFAULT_PAGE_SIZE,
  buildListHref,
  filterRows,
  matchesSearch,
  paginateRows,
  parseListQuery,
  parsePage,
  parseSearch,
} from "../adminList";

describe("parseSearch", () => {
  it("trims the term and drops a blank one", () => {
    expect(parseSearch("  SAVE10 ")).toBe("SAVE10");
    expect(parseSearch("   ")).toBeUndefined();
    expect(parseSearch(undefined)).toBeUndefined();
  });
});

describe("parsePage", () => {
  it("keeps a positive integer and falls back to page 1", () => {
    expect(parsePage("3")).toBe(3);
    expect(parsePage("0")).toBe(1);
    expect(parsePage("-2")).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage(undefined)).toBe(1);
  });
});

describe("parseListQuery", () => {
  it("reads the search term and the page", () => {
    expect(parseListQuery({ search: " alice ", page: "2" })).toEqual({
      search: "alice",
      page: 2,
      pageSize: DEFAULT_PAGE_SIZE,
    });
  });
});

describe("matchesSearch", () => {
  it("matches case-insensitively on any field", () => {
    expect(matchesSearch("al", ["Alice", "x"])).toBe(true);
    expect(matchesSearch("AL", ["Alice"])).toBe(true);
    expect(matchesSearch("zz", ["Alice"])).toBe(false);
  });

  it("matches everything when there is no term", () => {
    expect(matchesSearch(undefined, ["Alice"])).toBe(true);
  });
});

describe("filterRows", () => {
  const rows = [
    { code: "SAVE10", type: "PERCENTAGE" },
    { code: "WELCOME", type: "FIXED" },
  ];

  it("keeps only the rows whose fields match", () => {
    const out = filterRows(rows, "save", (r) => [r.code, r.type]);
    expect(out).toHaveLength(1);
    expect(out[0]?.code).toBe("SAVE10");
  });

  it("returns every row when there is no term", () => {
    expect(filterRows(rows, undefined, (r) => [r.code])).toHaveLength(2);
  });
});

describe("paginateRows", () => {
  const rows = Array.from({ length: 5 }, (_, i) => ({ id: i + 1 }));

  it("slices the requested page and reports the range", () => {
    const page = paginateRows(rows, 2, 2);
    expect(page.items.map((r) => r.id)).toEqual([3, 4]);
    expect(page.totalCount).toBe(5);
    expect(page.totalPages).toBe(3);
    expect(page.from).toBe(3);
    expect(page.to).toBe(4);
  });

  it("clamps a page past the last one instead of throwing", () => {
    const page = paginateRows(rows, 99, 2);
    expect(page.page).toBe(3);
    expect(page.items.map((r) => r.id)).toEqual([5]);
  });

  it("reports an empty range for an empty list", () => {
    const page = paginateRows([], 1, 10);
    expect(page.items).toHaveLength(0);
    expect(page.from).toBe(0);
    expect(page.to).toBe(0);
    expect(page.totalPages).toBe(1);
  });
});

describe("buildListHref", () => {
  it("keeps the current query and swaps the page", () => {
    const href = buildListHref("/admin/badges", { search: "alpha", status: "active" }, { page: 3 });
    expect(href).toBe("/admin/badges?search=alpha&status=active&page=3");
  });

  it("drops blank values", () => {
    expect(buildListHref("/admin/badges", { search: undefined, page: "" })).toBe("/admin/badges");
  });
});
