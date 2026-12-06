// @vitest-environment jsdom

/**
 * AdminListSearchForm + AdminListPagination — the shared chrome that
 * every admin list page renders.
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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

import { AdminListSearchForm } from "../AdminListSearchForm";
import { AdminListPagination } from "../AdminListPagination";

describe("AdminListSearchForm", () => {
  it("gives the input an accessible name from its label", () => {
    render(<AdminListSearchForm action="/admin/badges" label="Search badges" search="alpha" />);

    const input = screen.getByLabelText("Search badges");
    expect(input).toHaveAttribute("name", "search");
    expect(input).toHaveValue("alpha");
  });

  it("submits through the URL", () => {
    render(<AdminListSearchForm action="/admin/badges" label="Search badges" />);

    const form = screen.getByLabelText("Search badges").closest("form");
    expect(form).toHaveAttribute("method", "get");
    expect(form).toHaveAttribute("action", "/admin/badges");
  });

  it("keeps the existing filters and drops the page number", () => {
    render(
      <AdminListSearchForm
        action="/admin/certificates"
        label="Search certificates"
        preservedParams={{ status: "active" }}
      />,
    );

    const status = document.querySelector<HTMLInputElement>('input[name="status"]');
    expect(status?.value).toBe("active");
    expect(document.querySelector('input[name="page"]')).toBeNull();
  });
});

describe("AdminListPagination", () => {
  it("states which slice of the results is on screen", () => {
    render(
      <AdminListPagination
        pathname="/admin/badges"
        page={2}
        pageSize={25}
        totalCount={137}
        query={{ search: "alpha" }}
        itemLabel="badges"
      />,
    );

    expect(screen.getByText(/Showing 26 to 50 of 137 badges/)).toBeInTheDocument();
  });

  it("links to the previous and the next page and keeps the search", () => {
    render(
      <AdminListPagination
        pathname="/admin/badges"
        page={2}
        pageSize={25}
        totalCount={137}
        query={{ search: "alpha" }}
        itemLabel="badges"
      />,
    );

    expect(screen.getByRole("link", { name: "Prev" })).toHaveAttribute(
      "href",
      "/admin/badges?search=alpha&page=1",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/admin/badges?search=alpha&page=3",
    );
  });

  it("disables the controls on a single page", () => {
    render(
      <AdminListPagination
        pathname="/admin/badges"
        page={1}
        pageSize={25}
        totalCount={3}
        itemLabel="badges"
      />,
    );

    expect(screen.getByRole("link", { name: "Prev" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(/Showing 1 to 3 of 3 badges/)).toBeInTheDocument();
  });
});
