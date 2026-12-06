// @vitest-environment jsdom

/**
 * /admin/live-classes — search + pagination.
 *
 * Proves the search term narrows the rendered rows, that a page past
 * the last page still renders, that the course filter survives the
 * search, and that the search box carries an accessible name.
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAdmin: vi.fn(async () => ({ id: "admin-1", role: "ADMIN" })),
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const mockListLiveClasses = vi.fn();
vi.mock("@/composition/container", () => ({
  buildContainer: () => ({
    adminListLiveClasses: { execute: mockListLiveClasses },
  }),
}));

import LiveClassesPage from "../page";

function liveClass(overrides: Record<string, unknown> = {}) {
  return {
    id: "lc-1",
    title: "Bidding basics",
    courseId: "course-1",
    scheduledAt: new Date("2026-10-01T09:00:00Z"),
    durationMinutes: 60,
    status: "scheduled",
    ...overrides,
  };
}

async function renderPage(params: Record<string, string | undefined> = {}) {
  const element = await LiveClassesPage({ searchParams: Promise.resolve(params) });
  return render(element);
}

describe("/admin/live-classes list controls", () => {
  beforeEach(() => {
    mockListLiveClasses.mockReset();
    mockListLiveClasses.mockResolvedValue({
      ok: true,
      value: [
        liveClass(),
        liveClass({ id: "lc-2", title: "Listing audit walkthrough", courseId: "course-2" }),
      ],
    });
  });

  it("narrows the rows to the search term", async () => {
    await renderPage({ search: "listing" });

    expect(screen.getByText("Listing audit walkthrough")).toBeInTheDocument();
    expect(screen.queryByText("Bidding basics")).not.toBeInTheDocument();
  });

  it("says nothing matches when the search finds no row", async () => {
    await renderPage({ search: "nothing" });

    expect(screen.getByText("No live classes match this search.")).toBeInTheDocument();
  });

  it("tells an empty list apart from an empty search", async () => {
    mockListLiveClasses.mockResolvedValue({ ok: true, value: [] });

    await renderPage();

    expect(screen.getByText(/No live classes scheduled yet/)).toBeInTheDocument();
  });

  it("renders the last page when the requested page is past the end", async () => {
    await renderPage({ page: "999" });

    expect(screen.getByText(/Showing 1 to 2 of 2 live classes/)).toBeInTheDocument();
  });

  it("keeps the course filter and gives the search box an accessible name", async () => {
    await renderPage({ courseId: "course-1" });

    expect(mockListLiveClasses).toHaveBeenCalledWith({ courseId: "course-1" });
    const course = document.querySelector<HTMLInputElement>('input[name="courseId"]');
    expect(course?.value).toBe("course-1");
    expect(screen.getByLabelText("Search live classes")).toBeInTheDocument();
  });
});
