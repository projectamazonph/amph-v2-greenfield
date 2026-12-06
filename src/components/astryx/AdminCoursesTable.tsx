/**
 * AdminCoursesTable — Astryx Table for /admin/courses.
 *
 * "use client" only because Table's renderCell prop is a function.
 */

"use client";

import { ArrowLeft, ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import {
  Table,
  type TableColumn,
  type TablePlugin,
  useTablePagination,
  Badge,
} from "@astryxdesign/core";
import type { CourseStatus } from "@/domain/entities/Course";
import { courseLessonCount } from "@/domain/entities/Course";
import { formatPhp } from "@/app/admin/_lib/formatPhp";

// Must satisfy Table's `T extends Record<string, unknown>` constraint.
export interface CourseRow extends Record<string, unknown> {
  id: string;
  title: string;
  slug: string;
  status: CourseStatus;
  priceMinor: number;
  lessonCount: number;
  createdAt: Date;
}

interface AdminCoursesTableProps {
  courses: CourseRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  filters: {
    search?: string;
    status?: CourseStatus;
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function statusBadgeVariant(status: CourseStatus) {
  switch (status) {
    case "PUBLISHED":
      return "orange" as const; // AMPH accent = Astryx orange
    case "ARCHIVED":
      return "neutral" as const;
    case "DRAFT":
      return "warning" as const;
    default:
      return "neutral" as const;
  }
}

function buildPageHref(targetPage: number, filters: AdminCoursesTableProps["filters"]) {
  const url = new URL("http://x/admin/courses");
  if (filters.search) url.searchParams.set("search", filters.search);
  if (filters.status) url.searchParams.set("status", filters.status);
  url.searchParams.set("page", String(targetPage));
  return url.pathname + url.search;
}

// ── Column definitions ─────────────────────────────────────────────────────────

const COLUMNS: TableColumn<CourseRow>[] = [
  {
    key: "title",
    header: "Title",
    width: { type: "proportional", value: 2 },
    renderCell: (row) => (
      <Link
        href={`/admin/courses/${row.id}`}
        style={{
          color: "var(--ink-900)",
          textDecoration: "none",
          fontWeight: 500,
        }}
      >
        {row.title}
      </Link>
    ),
  },
  {
    key: "slug",
    header: "Slug",
    width: { type: "proportional", value: 1 },
    renderCell: (row) => (
      <code style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{row.slug}</code>
    ),
  },
  {
    key: "status",
    header: "Status",
    width: { type: "pixel", value: 110 },
    renderCell: (row) => <Badge variant={statusBadgeVariant(row.status)} label={row.status} />,
  },
  {
    key: "price",
    header: "Price",
    width: { type: "pixel", value: 100 },
    renderCell: (row) => (
      <span style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
        {formatPhp(row.priceMinor / 100)}
      </span>
    ),
  },
  {
    key: "lessons",
    header: "Lessons",
    width: { type: "pixel", value: 80 },
    renderCell: (row) => String(row.lessonCount),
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

export function AdminCoursesTable({
  courses,
  totalCount,
  page,
  pageSize,
  filters,
}: AdminCoursesTableProps) {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const paginationPlugin = useTablePagination({
    page,
    onPageChange: () => {},
    totalItems: totalCount,
    pageSize,
    variant: "pages",
    // The plugin renders no controls: its own page buttons called a no-op
    // onPageChange, so clicking a page number did nothing. The <Link>
    // navigation below the table is the single pagination UI.
    position: "none",
    align: "center",
  }) as unknown as TablePlugin<CourseRow>;

  return (
    <figure style={{ margin: 0 }}>
      <figcaption className="sr-only">Courses</figcaption>
      <Table
        data={courses}
        columns={COLUMNS}
        idKey="id"
        density="compact"
        dividers="rows"
        hasHover
        plugins={{ pagination: paginationPlugin }}
      />

      {courses.length === 0 && (
        <p
          style={{
            padding: "var(--space-8)",
            textAlign: "center",
            color: "var(--ink-700)",
            fontSize: "var(--text-sm)",
          }}
        >
          No courses match the current filters.
        </p>
      )}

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
            <ArrowLeft size={16} aria-hidden /> Prev
          </Link>
          <span aria-live="polite" style={{ fontFamily: "var(--font-mono)", fontSize: 13 }}>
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
            Next <ArrowRight size={16} aria-hidden />
          </Link>
        </nav>
      )}
    </figure>
  );
}
