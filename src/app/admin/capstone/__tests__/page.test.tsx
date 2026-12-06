// @vitest-environment jsdom

/**
 * /admin/capstone — search + pagination.
 *
 * Proves the search term narrows the rendered rows, that a page past
 * the last page still renders, and that the search box carries an
 * accessible name.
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

const mockListReviewQueue = vi.fn();
vi.mock("@/composition/container", () => ({
  buildContainer: () => ({
    listCapstoneReviewQueue: { execute: mockListReviewQueue },
  }),
}));

import CapstoneQueuePage from "../page";

function submission(overrides: Record<string, unknown> = {}) {
  return {
    id: "cap-1",
    userId: "user-alice",
    status: "SUBMITTED",
    submittedAt: new Date("2026-09-01T00:00:00Z"),
    artefactIds: ["a1", "a2"],
    ...overrides,
  };
}

async function renderPage(params: Record<string, string | undefined> = {}) {
  const element = await CapstoneQueuePage({ searchParams: Promise.resolve(params) });
  return render(element);
}

describe("/admin/capstone list controls", () => {
  beforeEach(() => {
    mockListReviewQueue.mockReset();
    mockListReviewQueue.mockResolvedValue({
      ok: true,
      value: [submission(), submission({ id: "cap-2", userId: "user-brian" })],
    });
  });

  it("narrows the rows to the search term", async () => {
    await renderPage({ search: "brian" });

    expect(screen.getByText("user-brian")).toBeInTheDocument();
    expect(screen.queryByText("user-alice")).not.toBeInTheDocument();
  });

  it("says nothing matches when the search finds no row", async () => {
    await renderPage({ search: "nothing" });

    expect(screen.getByText("No capstone submissions match this search.")).toBeInTheDocument();
  });

  it("tells an empty queue apart from an empty search", async () => {
    mockListReviewQueue.mockResolvedValue({ ok: true, value: [] });

    await renderPage();

    expect(screen.getByText(/Nothing waiting/)).toBeInTheDocument();
  });

  it("renders the last page when the requested page is past the end", async () => {
    await renderPage({ page: "999" });

    expect(screen.getByText(/Showing 1 to 2 of 2 submissions/)).toBeInTheDocument();
  });

  it("gives the search box an accessible name", async () => {
    await renderPage();

    expect(screen.getByLabelText("Search capstone submissions")).toBeInTheDocument();
  });
});
