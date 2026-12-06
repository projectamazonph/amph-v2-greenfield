// @vitest-environment jsdom

/**
 * /admin/certificates — search + pagination.
 *
 * The certificate list is paginated in the database, so the mock below
 * behaves like the repository: it narrows the rows by the search term
 * it is handed and clamps a page past the last one. The page test then
 * proves the search term reaches the data layer and that only the
 * matching rows are rendered.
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

const mockListCertificates = vi.fn();
vi.mock("@/composition/container", () => ({
  buildContainer: () => ({
    adminListCertificates: { execute: mockListCertificates },
  }),
}));

import AdminCertificatesPage from "../page";

interface CertRow {
  id: string;
  userId: string;
  courseId: string;
  verificationHash: string;
  issuedAt: Date;
  revokedAt: Date | null;
  status: "active" | "revoked";
}

function cert(overrides: Partial<CertRow> = {}): CertRow {
  return {
    id: "cert-1",
    userId: "user-ada",
    courseId: "course-1",
    verificationHash: "a".repeat(64),
    issuedAt: new Date("2026-09-01T00:00:00Z"),
    revokedAt: null,
    status: "active",
    ...overrides,
  };
}

const ALL_CERTS: CertRow[] = [
  cert(),
  cert({ id: "cert-2", userId: "user-brian", verificationHash: "b".repeat(64) }),
];

async function renderPage(params: Record<string, string | undefined> = {}) {
  const element = await AdminCertificatesPage({ searchParams: Promise.resolve(params) });
  return render(element);
}

describe("/admin/certificates list controls", () => {
  beforeEach(() => {
    mockListCertificates.mockReset();
    mockListCertificates.mockImplementation(
      async (input: { search?: string; status?: string; page?: number; pageSize?: number }) => {
        const term = input.search?.trim().toLowerCase();
        let rows = ALL_CERTS;
        if (input.status) {
          rows = rows.filter((c) => c.status === input.status);
        }
        if (term) {
          rows = rows.filter(
            (c) =>
              c.userId.toLowerCase().includes(term) ||
              c.courseId.toLowerCase().includes(term) ||
              c.verificationHash.toLowerCase().includes(term),
          );
        }
        const pageSize = input.pageSize ?? 25;
        const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
        const page = Math.min(Math.max(1, input.page ?? 1), totalPages);
        const start = (page - 1) * pageSize;
        return {
          ok: true,
          value: {
            certificates: rows.slice(start, start + pageSize),
            users: new Map([
              ["user-ada", { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com" }],
              ["user-brian", { firstName: "Brian", lastName: "Ojo", email: "brian@example.com" }],
            ]),
            courses: new Map([["course-1", { title: "Amazon PPC 101" }]]),
            totalCount: rows.length,
            page,
            pageSize,
            counts: { all: 2, active: 2, revoked: 0 },
          },
        };
      },
    );
  });

  it("narrows the rows to the search term", async () => {
    await renderPage({ search: "brian" });

    expect(mockListCertificates).toHaveBeenCalledWith(expect.objectContaining({ search: "brian" }));
    expect(screen.getByText(/Brian Ojo/)).toBeInTheDocument();
    expect(screen.queryByText(/Ada Lovelace/)).not.toBeInTheDocument();
  });

  it("says nothing matches when the search finds no row", async () => {
    await renderPage({ search: "nobody" });

    expect(screen.getByText("No certificates match this search.")).toBeInTheDocument();
  });

  it("tells an empty list apart from an empty search", async () => {
    mockListCertificates.mockResolvedValue({
      ok: true,
      value: {
        certificates: [],
        users: new Map(),
        courses: new Map(),
        totalCount: 0,
        page: 1,
        pageSize: 25,
        counts: { all: 0, active: 0, revoked: 0 },
      },
    });

    await renderPage();

    expect(screen.getByText("No certificates have been issued yet.")).toBeInTheDocument();
  });

  it("renders the last page when the requested page is past the end", async () => {
    await renderPage({ page: "999" });

    expect(mockListCertificates).toHaveBeenCalledWith(expect.objectContaining({ page: 999 }));
    expect(screen.getByText(/Showing 1 to 2 of 2 certificates/)).toBeInTheDocument();
  });

  it("gives the search box an accessible name and reads the tab counts from counts", async () => {
    await renderPage();

    expect(screen.getByLabelText("Search certificates")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /All \(2\)/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Active \(2\)/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Revoked \(0\)/ })).toBeInTheDocument();
  });

  it("keeps the status tab when the search is submitted", async () => {
    await renderPage({ status: "active" });

    const status = document.querySelector<HTMLInputElement>('input[name="status"]');
    expect(status?.value).toBe("active");
  });
});
