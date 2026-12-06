// @vitest-environment jsdom

/**
 * /admin/badges — search + pagination.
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

const mockListBadges = vi.fn();
vi.mock("@/composition/container", () => ({
  buildContainer: () => ({
    adminListBadges: { execute: mockListBadges },
  }),
}));

import BadgesPage from "../page";

function badge(overrides: Record<string, unknown> = {}) {
  return {
    slug: "first-steps",
    name: "First steps",
    description: "Finished the first module",
    iconName: "rocket",
    xpReward: 50,
    archived: false,
    ...overrides,
  };
}

async function renderPage(params: Record<string, string | undefined> = {}) {
  const element = await BadgesPage({ searchParams: Promise.resolve(params) });
  return render(element);
}

describe("/admin/badges list controls", () => {
  beforeEach(() => {
    mockListBadges.mockReset();
    mockListBadges.mockResolvedValue({
      ok: true,
      value: [badge(), badge({ slug: "night-owl", name: "Night owl", iconName: "moon" })],
    });
  });

  it("narrows the rows to the search term", async () => {
    await renderPage({ search: "night" });

    expect(screen.getByText("Night owl")).toBeInTheDocument();
    expect(screen.queryByText("First steps")).not.toBeInTheDocument();
  });

  it("says nothing matches when the search finds no row", async () => {
    await renderPage({ search: "nothing" });

    expect(screen.getByText("No badges match this search.")).toBeInTheDocument();
  });

  it("tells an empty list apart from an empty search", async () => {
    mockListBadges.mockResolvedValue({ ok: true, value: [] });

    await renderPage();

    expect(screen.getByText(/No badges yet/)).toBeInTheDocument();
  });

  it("renders the last page when the requested page is past the end", async () => {
    await renderPage({ page: "999" });

    expect(screen.getByText(/Showing 1 to 2 of 2 badges/)).toBeInTheDocument();
  });

  it("gives the search box an accessible name", async () => {
    await renderPage();

    expect(screen.getByLabelText("Search badges")).toBeInTheDocument();
  });
});
