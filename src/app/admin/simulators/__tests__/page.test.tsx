// @vitest-environment jsdom

/**
 * /admin/simulators — search + pagination.
 *
 * Proves the search term narrows the rendered rows, that a page past
 * the last page still renders, that the simulator filter survives the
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

const mockListScenarios = vi.fn();
vi.mock("@/composition/container", () => ({
  buildContainer: () => ({
    adminListScenarios: { execute: mockListScenarios },
  }),
}));

import AdminSimulatorsPage from "../page";

function scenario(overrides: Record<string, unknown> = {}) {
  return {
    id: "sc-1",
    scenarioKey: "bid-basics",
    version: 1,
    status: "published",
    simulatorId: "bid-elevator",
    name: "Bid basics",
    difficulty: "beginner",
    estimatedMinutes: 10,
    ...overrides,
  };
}

async function renderPage(params: Record<string, string | undefined> = {}) {
  const element = await AdminSimulatorsPage({ searchParams: Promise.resolve(params) });
  return render(element);
}

describe("/admin/simulators list controls", () => {
  beforeEach(() => {
    mockListScenarios.mockReset();
    mockListScenarios.mockResolvedValue({
      ok: true,
      value: {
        scenarios: [
          scenario(),
          scenario({
            id: "sc-2",
            scenarioKey: "triage-basics",
            simulatorId: "str-triage",
            name: "Triage basics",
          }),
        ],
      },
    });
  });

  it("narrows the rows to the search term", async () => {
    await renderPage({ search: "triage" });

    expect(screen.getByText("Triage basics")).toBeInTheDocument();
    expect(screen.queryByText("Bid basics")).not.toBeInTheDocument();
  });

  it("says nothing matches when the search finds no row", async () => {
    await renderPage({ search: "nothing" });

    expect(screen.getByText("No scenarios match this search.")).toBeInTheDocument();
  });

  it("tells an empty list apart from an empty search", async () => {
    mockListScenarios.mockResolvedValue({ ok: true, value: { scenarios: [] } });

    await renderPage();

    expect(screen.getByText(/No scenarios yet/)).toBeInTheDocument();
  });

  it("renders the last page when the requested page is past the end", async () => {
    await renderPage({ page: "999" });

    expect(screen.getByText(/Showing 1 to 2 of 2 scenarios/)).toBeInTheDocument();
  });

  it("keeps the simulator filter and gives the search box an accessible name", async () => {
    await renderPage({ simulatorId: "str-triage" });

    expect(mockListScenarios).toHaveBeenCalledWith({ simulatorId: "str-triage" });
    const simulator = document.querySelector<HTMLInputElement>('input[name="simulatorId"]');
    expect(simulator?.value).toBe("str-triage");
    expect(screen.getByLabelText("Search simulator scenarios")).toBeInTheDocument();
  });
});
