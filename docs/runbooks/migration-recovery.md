# Migration recovery: worksheet_entries

**Use when:** a production deploy fails during `pnpm prisma:deploy` with a
`worksheet_entries` error, or `prisma migrate status` reports a failed
migration.

The production build command in `vercel.json` runs `pnpm prisma:deploy`
before `next build`. A failed migration therefore fails the whole deploy and
leaves the previous deployment serving traffic.

## What happened

1. PR #656 deleted two migrations that production had already applied
   (`20260924180000_drop_pricing_tier_early_bird` and
   `20260929180000_story_163_worksheet_entries`) and added
   `20261007000000_worksheet_entries`. Every deploy since then failed at the
   migration step.
2. PR #736 restored both deleted files byte-for-byte and guarded the DROP in
   `20261007000000_worksheet_entries`: it raises an exception when the legacy
   wide-row table still holds rows instead of dropping it.
3. Two follow-up migrations make the deploy land without losing rows:
   - `20261006000000_worksheet_entries_archive_legacy` renames the legacy
     wide table to `worksheet_entries_legacy_wide` and renames its index and
     constraint names so the narrow table can reuse the original names.
   - `20261008005000_worksheet_entries_narrow_and_backfill` creates the
     narrow per-H2 table when it is absent and copies every non-empty,
     non-soft-deleted legacy value that maps onto a registered
     `(lessonSlug, h2Anchor, fieldKey)` triple. The three unmapped columns
     (`price`, `oneActionThisWeek`, `nextReviewDate`) and the skipped rows
     stay in `worksheet_entries_legacy_wide`. A populated archive is kept; an
     empty one is dropped.

## Recovery steps

1. Check the migration state against production (read-only):

   ```bash
   DATABASE_URL="<production url>" pnpm prisma migrate status
   ```

2. Count the legacy rows (read-only). Read the table name that currently
   exists: `worksheet_entries` with a `productName` column means the wide
   table has not been archived yet.

   ```sql
   SELECT count(*) AS rows FROM "worksheet_entries";
   ```

3. If `_prisma_migrations` has a failed row for
   `20261007000000_worksheet_entries` (`finished_at` is NULL), clear it and
   let the next deploy re-apply it after the archive migration:

   ```bash
   DATABASE_URL="<production url>" pnpm prisma migrate resolve --rolled-back 20261007000000_worksheet_entries
   ```

4. Trigger the deploy again (or run `pnpm prisma:deploy` from a shell with
   the production `DATABASE_URL`). The order is: archive legacy table, the
   now no-op `20261007000000_worksheet_entries`, backfill, then the remaining
   pending migrations.

5. Verify after the deploy:

   ```sql
   SELECT to_regclass('public."worksheet_entries"') AS narrow_table,
          to_regclass('public."worksheet_entries_legacy_wide"') AS archive_table;
   SELECT count(*) FROM "worksheet_entries";
   SELECT count(*) FROM "worksheet_entries_legacy_wide";
   ```

   The narrow table exists. If the legacy table existed before the deploy and
   held rows, the archive table still holds those rows.

## Rollback

Do not re-introduce `DROP TABLE ... CASCADE`. If the backfill needs to be
re-run, the archive is intact: truncate only the rows whose `id` starts with
`legacy_` and re-run the backfill statement (or restore from the Neon backup
per `docs/runbooks/db-backup-restore.md`).
