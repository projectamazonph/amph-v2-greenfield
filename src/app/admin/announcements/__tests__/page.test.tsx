// @vitest-environment jsdom

/**
 * /admin/announcements — search + pagination.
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

vi.mock("@/app/actions/adminAnnouncements.action", () => ({
  setAnnouncementActiveAction: vi.fn(async () => ({ ok: true })),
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

const mockListAnnouncements = vi.fn();
vi.mock("@/composition/container", () => ({
  buildContainer: () => ({
    announcementRepo: { listAll: mockListAnnouncements },
    clock: { now: () => new Date("2026-10-01T00:00:00Z") },
  }),
}));

import AdminAnnouncementsPage from "../page";

function announcement(overrides: Record<string, unknown> = {}) {
  return {
    id: "an-1",
    title: "Maintenance window",
    body: "The site is down for an hour.",
    level: "WARNING",
    isActive: true,
    startsAt: null,
    endsAt: null,
    dismissible: true,
    ...overrides,
  };
}

async function renderPage(params: Record<string, string | undefined> = {}) {
  const element = await AdminAnnouncementsPage({ searchParams: Promise.resolve(params) });
  return render(element);
}

describe("/admin/announcements list controls", () => {
  beforeEach(() => {
    mockListAnnouncements.mockReset();
    mockListAnnouncements.mockResolvedValue({
      ok: true,
      value: [
        announcement(),
        announcement({ id: "an-2", title: "New course launch", level: "INFO" }),
      ],
    });
  });

  it("narrows the rows to the search term", async () => {
    await renderPage({ search: "launch" });

    expect(screen.getByText("New course launch")).toBeInTheDocument();
    expect(screen.queryByText("Maintenance window")).not.toBeInTheDocument();
  });

  it("says nothing matches when the search finds no row", async () => {
    await renderPage({ search: "nothing" });

    expect(screen.getByText("No announcements match this search.")).toBeInTheDocument();
  });

  it("tells an empty list apart from an empty search", async () => {
    mockListAnnouncements.mockResolvedValue({ ok: true, value: [] });

    await renderPage();

    expect(screen.getByText(/No announcements yet/)).toBeInTheDocument();
  });

  it("renders the last page when the requested page is past the end", async () => {
    await renderPage({ page: "999" });

    expect(screen.getByText(/Showing 1 to 2 of 2 announcements/)).toBeInTheDocument();
  });

  it("gives the search box an accessible name", async () => {
    await renderPage();

    expect(screen.getByLabelText("Search announcements")).toBeInTheDocument();
  });
});
