// @vitest-environment jsdom

/**
 * /admin/quizzes — search + pagination.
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

const mockListQuizzes = vi.fn();
vi.mock("@/composition/container", () => ({
  buildContainer: () => ({
    adminListQuizzes: { execute: mockListQuizzes },
  }),
}));

import QuizzesPage from "../page";

function quiz(overrides: Record<string, unknown> = {}) {
  return {
    id: "quiz-1",
    title: "PPC fundamentals",
    courseId: "course-1",
    passingScore: 70,
    questions: [{}, {}],
    ...overrides,
  };
}

async function renderPage(params: Record<string, string | undefined> = {}) {
  const element = await QuizzesPage({ searchParams: Promise.resolve(params) });
  return render(element);
}

describe("/admin/quizzes list controls", () => {
  beforeEach(() => {
    mockListQuizzes.mockReset();
    mockListQuizzes.mockResolvedValue({
      ok: true,
      value: {
        quizzes: [
          quiz(),
          quiz({ id: "quiz-2", title: "Listing audit drill", courseId: "course-2" }),
        ],
        courses: new Map([
          ["course-1", { title: "Amazon PPC 101" }],
          ["course-2", { title: "Advanced PPC" }],
        ]),
      },
    });
  });

  it("narrows the rows to the search term", async () => {
    await renderPage({ search: "listing" });

    expect(screen.getByText("Listing audit drill")).toBeInTheDocument();
    expect(screen.queryByText("PPC fundamentals")).not.toBeInTheDocument();
  });

  it("says nothing matches when the search finds no row", async () => {
    await renderPage({ search: "nothing" });

    expect(screen.getByText("No quizzes match this search.")).toBeInTheDocument();
  });

  it("tells an empty list apart from an empty search", async () => {
    mockListQuizzes.mockResolvedValue({
      ok: true,
      value: { quizzes: [], courses: new Map() },
    });

    await renderPage();

    expect(screen.getByText("No quizzes have been created yet.")).toBeInTheDocument();
  });

  it("renders the last page when the requested page is past the end", async () => {
    await renderPage({ page: "999" });

    expect(screen.getByText(/Showing 1 to 2 of 2 quizzes/)).toBeInTheDocument();
  });

  it("gives the search box an accessible name", async () => {
    await renderPage();

    expect(screen.getByLabelText("Search quizzes")).toBeInTheDocument();
  });
});
