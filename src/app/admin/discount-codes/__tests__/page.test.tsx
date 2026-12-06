// @vitest-environment jsdom

/**
 * /admin/discount-codes — search + pagination.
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

const mockListDiscountCodes = vi.fn();
vi.mock("@/composition/container", () => ({
  buildContainer: () => ({
    adminListDiscountCodes: { execute: mockListDiscountCodes },
  }),
}));

import DiscountCodesPage from "../page";

function code(overrides: Record<string, unknown> = {}) {
  return {
    id: "dc-1",
    code: "SAVE10",
    type: "PERCENTAGE",
    value: 10,
    maxUses: 100,
    usedCount: 3,
    validUntil: null,
    ...overrides,
  };
}

async function renderPage(params: Record<string, string | undefined> = {}) {
  const element = await DiscountCodesPage({ searchParams: Promise.resolve(params) });
  return render(element);
}

describe("/admin/discount-codes list controls", () => {
  beforeEach(() => {
    mockListDiscountCodes.mockReset();
    mockListDiscountCodes.mockResolvedValue({
      ok: true,
      value: [code(), code({ id: "dc-2", code: "WELCOME", type: "FIXED", value: 500 })],
    });
  });

  it("narrows the rows to the search term", async () => {
    await renderPage({ search: "welcome" });

    expect(screen.getByText("WELCOME")).toBeInTheDocument();
    expect(screen.queryByText("SAVE10")).not.toBeInTheDocument();
  });

  it("says nothing matches when the search finds no row", async () => {
    await renderPage({ search: "nothing" });

    expect(screen.getByText("No discount codes match this search.")).toBeInTheDocument();
  });

  it("tells an empty list apart from an empty search", async () => {
    mockListDiscountCodes.mockResolvedValue({ ok: true, value: [] });

    await renderPage();

    expect(screen.getByText(/No discount codes yet/)).toBeInTheDocument();
  });

  it("renders the last page when the requested page is past the end", async () => {
    await renderPage({ page: "999" });

    expect(screen.getByText(/Showing 1 to 2 of 2 discount codes/)).toBeInTheDocument();
    expect(screen.getByText("SAVE10")).toBeInTheDocument();
  });

  it("gives the search box an accessible name", async () => {
    await renderPage();

    expect(screen.getByLabelText("Search discount codes")).toBeInTheDocument();
  });
});
