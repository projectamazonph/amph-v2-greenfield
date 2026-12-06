/**
 * /admin/discount-codes — admin discount code list.
 *
 * STORY-050d. Server component.
 *
 * Search and paging are applied to the rows the list use case already
 * returned. A discount-code list is bounded (one row per promotional
 * code), so the server component filters and slices without asking the
 * repository for a second query.
 */

import Link from "next/link";
import { buildContainer } from "@/composition/container";
import { requireAdmin } from "@/lib/auth";
import { TopBar } from "@/components/admin/TopBar";
import { Card } from "@astryxdesign/core";
import {
  AdminDiscountCodesTable,
  type DiscountCodeRow,
} from "@/components/astryx/AdminDiscountCodesTable";
import { AdminListSearchForm } from "@/components/admin/AdminListSearchForm";
import { AdminListPagination } from "@/components/admin/AdminListPagination";
import {
  DEFAULT_PAGE_SIZE,
  filterRows,
  paginateRows,
  parseListQuery,
} from "@/components/admin/adminList";
import styles from "./page.module.css";

interface PageProps {
  searchParams: Promise<{ search?: string; page?: string }>;
}

export default async function DiscountCodesPage({ searchParams }: PageProps) {
  await requireAdmin();

  const params = await searchParams;
  const { search, page } = parseListQuery(params);

  const container = buildContainer();
  const r = await container.adminListDiscountCodes.execute();
  const codes = r.ok ? r.value : [];

  const filtered = filterRows(codes, search, (dc) => [dc.code, dc.type]);
  const paged = paginateRows(filtered, page, DEFAULT_PAGE_SIZE);

  // Map domain DiscountCode[] → DiscountCodeRow[]
  const rows: DiscountCodeRow[] = paged.items.map((dc) => ({
    id: dc.id,
    code: dc.code,
    type: dc.type,
    value: dc.value,
    maxUses: dc.maxUses,
    usedCount: dc.usedCount,
    validUntil: dc.validUntil,
  }));

  return (
    <div>
      <TopBar
        title="Discount codes"
        subtitle="Manage promotional discount codes"
        actions={
          <Link href="/admin/discount-codes/new" className={styles.addButton}>
            + Add discount code
          </Link>
        }
      />

      <AdminListSearchForm
        action="/admin/discount-codes"
        search={search}
        label="Search discount codes"
        placeholder="Search code or type"
      />

      <Card padding={6}>
        {paged.items.length === 0 ? (
          <p className={styles.empty}>
            {codes.length === 0
              ? "No discount codes yet. Add the first one to run a promotion."
              : "No discount codes match this search."}
          </p>
        ) : (
          <AdminDiscountCodesTable codes={rows} />
        )}
      </Card>

      <AdminListPagination
        pathname="/admin/discount-codes"
        page={paged.page}
        pageSize={paged.pageSize}
        totalCount={paged.totalCount}
        query={{ search }}
        itemLabel="discount codes"
      />
    </div>
  );
}
