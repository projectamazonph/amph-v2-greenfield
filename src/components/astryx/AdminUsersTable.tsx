/**
 * AdminUsersTable — Astryx Table for /admin/users.
 *
 * "use client" only because Table's renderCell prop is a function.
 * All data fetching and filter routing stay server-side in the parent page.
 */

"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight } from "@phosphor-icons/react/dist/ssr";
import {
  Table,
  type TableColumn,
  type TablePlugin,
  useTablePagination,
  Badge,
} from "@astryxdesign/core";
import type { User } from "@/domain/entities/User";
import type { Role, SubscriptionTier } from "@/domain/entities/User";

// Must satisfy Table's `T extends Record<string, unknown>` constraint.
export interface UserRow extends Record<string, unknown> {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: Role;
  subscriptionTier: SubscriptionTier;
  twoFactorEnabled: boolean;
  createdAt: Date;
}

interface AdminUsersTableProps {
  users: UserRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  filters: {
    search?: string;
    role?: Role;
    tier?: SubscriptionTier;
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function roleBadgeVariant(role: Role) {
  switch (role) {
    case "ADMIN":
      return "error" as const;
    case "INSTRUCTOR":
      return "warning" as const;
    default:
      return "neutral" as const;
  }
}

function tierBadgeVariant(tier: SubscriptionTier) {
  switch (tier) {
    case "PRO":
      return "orange" as const; // AMPH accent = Astryx orange
    case "STARTER":
      return "blue" as const;
    default:
      return "neutral" as const;
  }
}

function initials(firstName: string, lastName: string) {
  return `${(firstName[0] ?? "").toUpperCase()}${(lastName[0] ?? "").toUpperCase()}`;
}

function buildPageHref(targetPage: number, filters: AdminUsersTableProps["filters"]) {
  const url = new URL("http://x/admin/users");
  if (filters.search) url.searchParams.set("search", filters.search);
  if (filters.role) url.searchParams.set("role", filters.role);
  if (filters.tier) url.searchParams.set("tier", filters.tier);
  url.searchParams.set("page", String(targetPage));
  return url.pathname + url.search;
}

// ── Column definitions ─────────────────────────────────────────────────────────
// renderCell receives (item: UserRow), not destructured { item }.

const COLUMNS: TableColumn<UserRow>[] = [
  {
    key: "name",
    header: "Name",
    width: { type: "proportional", value: 2 },
    renderCell: (row) => (
      <Link
        href={`/admin/users/${row.id}`}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "var(--space-3)",
          textDecoration: "none",
          color: "var(--ink-900)",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: 32,
            height: 32,
            borderRadius: "50%",
            background: "var(--surface-2)",
            color: "var(--ink-900)",
            fontSize: 11,
            fontWeight: 600,
            fontFamily: "var(--font-mono)",
            flexShrink: 0,
          }}
        >
          {initials(row.firstName, row.lastName)}
        </span>
        <span>
          {row.firstName} {row.lastName}
        </span>
      </Link>
    ),
  },
  {
    key: "email",
    header: "Email",
    width: { type: "proportional", value: 2 },
  },
  {
    key: "role",
    header: "Role",
    width: { type: "pixel", value: 100 },
    renderCell: (row) => <Badge variant={roleBadgeVariant(row.role)} label={row.role} />,
  },
  {
    key: "tier",
    header: "Tier",
    width: { type: "pixel", value: 100 },
    renderCell: (row) => (
      <Badge variant={tierBadgeVariant(row.subscriptionTier)} label={row.subscriptionTier} />
    ),
  },
  {
    key: "twoFactor",
    header: "2FA",
    width: { type: "pixel", value: 90 },
    renderCell: (row) => (
      <Badge
        variant={row.twoFactorEnabled ? "success" : "neutral"}
        label={row.twoFactorEnabled ? "On" : "Off"}
      />
    ),
  },
  {
    key: "createdAt",
    header: "Created",
    width: { type: "pixel", value: 130 },
    renderCell: (row) =>
      row.createdAt instanceof Date
        ? row.createdAt.toLocaleDateString("en-US", {
            year: "numeric",
            month: "short",
            day: "numeric",
          })
        : String(row.createdAt),
  },
];

// ── Component ─────────────────────────────────────────────────────────────────

export function AdminUsersTable({
  users,
  totalCount,
  page,
  pageSize,
  filters,
}: AdminUsersTableProps) {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const paginationPlugin = useTablePagination({
    page,
    onPageChange: () => {
      /* navigation handled by <Link> elements below */
    },
    totalItems: totalCount,
    pageSize,
    variant: "pages",
    // The plugin renders no controls: its own page buttons called a no-op
    // onPageChange, so clicking a page number did nothing. The <Link>
    // navigation below the table is the single pagination UI.
    position: "none",
    align: "center",
  }) as unknown as TablePlugin<UserRow>;

  return (
    // L11 fix: <figcaption> provides WCAG 1.3.1 accessible name for the table.
    // Visually hidden (sr-only) so it doesn't disrupt the layout. The scope="col"
    // on header cells is set by the TableColumn definition (Astryx Table handles this).
    <figure style={{ margin: 0 }}>
      <figcaption className="sr-only">User accounts</figcaption>
      <Table
        data={users}
        columns={COLUMNS}
        idKey="id"
        density="compact"
        dividers="rows"
        hasHover
        plugins={{ pagination: paginationPlugin }}
      />

      {totalPages > 1 && (
        <nav
          aria-label="Pagination"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "var(--space-6)",
            marginTop: "var(--space-6)",
            fontSize: "var(--text-sm)",
            color: "var(--ink-700)",
          }}
        >
          <Link
            href={buildPageHref(Math.max(1, page - 1), filters)}
            style={{
              color: page > 1 ? "var(--accent)" : "var(--ink-300)",
              textDecoration: "none",
              fontWeight: 500,
              cursor: page > 1 ? "pointer" : "default",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-1)" }}>
              <ArrowLeft size={16} aria-hidden /> Prev
            </span>
          </Link>
          <span
            aria-live="polite"
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 13,
            }}
          >
            Page {page} of {totalPages}
          </span>
          <Link
            href={buildPageHref(Math.min(totalPages, page + 1), filters)}
            style={{
              color: page < totalPages ? "var(--accent)" : "var(--ink-300)",
              textDecoration: "none",
              fontWeight: 500,
              cursor: page < totalPages ? "pointer" : "default",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-1)" }}>
              Next <ArrowRight size={16} aria-hidden />
            </span>
          </Link>
        </nav>
      )}
    </figure>
  );
}
