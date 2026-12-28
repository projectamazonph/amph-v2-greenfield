-- Archive the legacy wide-row worksheet_entries table instead of dropping it.
--
-- Context: 20261007000000_worksheet_entries creates the narrow per-H2 table
-- under the same name. The 2026-12-06 revision of that migration refused to
-- drop a populated legacy table, so the first production deploy after the
-- audit fix pass failed rather than destroy student rows.
--
-- This migration runs before it and moves the legacy table out of the way
-- without losing anything:
--   * the wide table is renamed to worksheet_entries_legacy_wide and every
--     row stays in it;
--   * its index and constraint names are renamed with it, because Postgres
--     keeps those names and the narrow table needs worksheet_entries_pkey,
--     worksheet_entries_studentId_idx and worksheet_entries_studentId_fkey;
--   * 20261008005000_worksheet_entries_narrow_and_backfill then creates the
--     narrow table and copies across the fields that map onto it.
--
-- Idempotent: nothing happens unless a wide-row table (one that still has the
-- legacy productName column) is present under the name worksheet_entries.

DO $$
BEGIN
  -- Identifier names are quoted inside to_regclass on purpose: an unquoted
  -- name is case-folded, so to_regclass('public.worksheet_entries_studentId_idx')
  -- looks for worksheet_entries_studentid_idx, finds nothing, and the rename
  -- below is silently skipped.
  IF to_regclass('public."worksheet_entries"') IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'worksheet_entries'
      AND column_name = 'productName'
  ) THEN
    -- The narrow table is already in place; there is nothing to archive.
    RETURN;
  END IF;

  ALTER TABLE "worksheet_entries" RENAME TO "worksheet_entries_legacy_wide";

  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'worksheet_entries_pkey'
      AND conrelid = 'public.worksheet_entries_legacy_wide'::regclass
  ) THEN
    ALTER TABLE "worksheet_entries_legacy_wide"
      RENAME CONSTRAINT "worksheet_entries_pkey" TO "worksheet_entries_legacy_wide_pkey";
  END IF;

  IF to_regclass('public."worksheet_entries_studentId_lessonSlug_key"') IS NOT NULL THEN
    ALTER INDEX "worksheet_entries_studentId_lessonSlug_key"
      RENAME TO "worksheet_entries_legacy_wide_studentId_lessonSlug_key";
  END IF;

  IF to_regclass('public."worksheet_entries_studentId_idx"') IS NOT NULL THEN
    ALTER INDEX "worksheet_entries_studentId_idx"
      RENAME TO "worksheet_entries_legacy_wide_studentId_idx";
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'worksheet_entries_studentId_fkey'
      AND conrelid = 'public.worksheet_entries_legacy_wide'::regclass
  ) THEN
    ALTER TABLE "worksheet_entries_legacy_wide"
      RENAME CONSTRAINT "worksheet_entries_studentId_fkey"
      TO "worksheet_entries_legacy_wide_studentId_fkey";
  END IF;
END $$;
