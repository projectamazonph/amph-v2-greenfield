/**
 * Worksheet backfill mapping contract.
 *
 * 20261008005000_worksheet_entries_narrow_and_backfill copies the legacy
 * wide-row worksheet columns into the narrow per-H2 table. The mapping lives
 * in SQL, so nothing stops it from drifting away from
 * src/domain/artifacts/worksheetEntry.ts, which is the source of truth for
 * which (lessonSlug, h2Anchor, fieldKey) triples exist. A drifted triple
 * would write rows the app refuses to read.
 *
 * This gate parses the migration and asserts:
 *   1. every target triple is registered in the domain registry;
 *   2. every legacy column it reads exists in the legacy table;
 *   3. mapped columns plus the documented archive-only columns cover every
 *      legacy field column, so a new legacy column forces a decision.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  isWorksheetLessonSlug,
  isValidH2Anchor,
  isValidFieldKey,
} from "@/domain/artifacts/worksheetEntry";

const BACKFILL_SQL = readFileSync(
  resolve(
    __dirname,
    "../../prisma/migrations/20261008005000_worksheet_entries_narrow_and_backfill/migration.sql",
  ),
  "utf8",
);
const LEGACY_SQL = readFileSync(
  resolve(
    __dirname,
    "../../prisma/migrations/20260929180000_story_163_worksheet_entries/migration.sql",
  ),
  "utf8",
);

interface Mapping {
  lessonSlug: string;
  h2Anchor: string;
  fieldKey: string;
  legacyColumn: string;
}

const TUPLE = /\('([^']+)', '([^']+)', '([^']+)', l\."([^"]+)"\)/g;

function mappings(): Mapping[] {
  const out: Mapping[] = [];
  for (const match of BACKFILL_SQL.matchAll(TUPLE)) {
    out.push({
      lessonSlug: match[1] ?? "",
      h2Anchor: match[2] ?? "",
      fieldKey: match[3] ?? "",
      legacyColumn: match[4] ?? "",
    });
  }
  return out;
}

/** Legacy columns that carry bookkeeping rather than a student answer. */
const LEGACY_BOOKKEEPING = new Set([
  "id",
  "studentId",
  "lessonSlug",
  "createdAt",
  "updatedAt",
  "deletedAt",
  "createdById",
  "updatedById",
]);

/** Legacy answers with no narrow equivalent; they stay in the archive. */
const ARCHIVE_ONLY = ["nextReviewDate", "oneActionThisWeek", "price"];

function legacyFieldColumns(): string[] {
  const columns: string[] = [];
  for (const match of LEGACY_SQL.matchAll(/"([A-Za-z][A-Za-z0-9]*)"\s+TEXT/g)) {
    const name = match[1] ?? "";
    if (!LEGACY_BOOKKEEPING.has(name)) columns.push(name);
  }
  return columns;
}

describe("worksheet backfill mapping", () => {
  it("targets only registered lesson, anchor and field triples", () => {
    const all = mappings();
    expect(all.length).toBeGreaterThan(0);

    const invalid = all.filter(
      (m) =>
        !isWorksheetLessonSlug(m.lessonSlug) ||
        !isValidH2Anchor(m.lessonSlug, m.h2Anchor) ||
        !isValidFieldKey(m.lessonSlug, m.h2Anchor, m.fieldKey),
    );

    expect(invalid).toEqual([]);
  });

  it("reads only columns the legacy table actually has", () => {
    const legacy = new Set(legacyFieldColumns());
    const missing = mappings()
      .map((m) => m.legacyColumn)
      .filter((column) => !legacy.has(column));

    expect(missing).toEqual([]);
  });

  it("maps each legacy column at most once", () => {
    const columns = mappings().map((m) => m.legacyColumn);
    const duplicates = columns.filter((column, i) => columns.indexOf(column) !== i);

    expect(duplicates).toEqual([]);
  });

  it("covers every legacy field column: mapped or explicitly archived", () => {
    const legacy = legacyFieldColumns();
    expect(legacy.length).toBe(34);

    const mapped = new Set(mappings().map((m) => m.legacyColumn));
    const uncovered = legacy.filter(
      (column) => !mapped.has(column) && !ARCHIVE_ONLY.includes(column),
    );

    expect(uncovered).toEqual([]);
    // The archive-only list is exact, so adding a legacy column to it is a
    // deliberate change rather than a silent omission.
    expect(ARCHIVE_ONLY.filter((column) => mapped.has(column))).toEqual([]);
    expect(ARCHIVE_ONLY.filter((column) => !legacy.includes(column))).toEqual([]);
  });
});
