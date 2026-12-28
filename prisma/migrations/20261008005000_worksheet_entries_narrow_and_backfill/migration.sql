-- Create the narrow per-H2 worksheet_entries table when it is not there yet,
-- then backfill it from the archived wide-row table.
--
-- 20261007000000_worksheet_entries creates the same table, but its guard
-- returns early when no worksheet_entries table is present. On a database
-- where 20261006000000 archived the legacy table, or where the legacy table
-- never existed, this migration is what actually creates it.
--
-- Backfill: one narrow row per legacy column that maps onto a registered
-- (lessonSlug, h2Anchor, fieldKey) triple in
-- src/domain/artifacts/worksheetEntry.ts. 31 of the 34 legacy field columns
-- map; price, oneActionThisWeek and nextReviewDate have no narrow equivalent
-- and stay in worksheet_entries_legacy_wide, which is kept whenever it holds
-- rows.
--
-- Skipped on purpose, and still preserved in the archive: soft-deleted legacy
-- rows, empty values, and rows whose student no longer exists (the narrow
-- table's foreign key would reject them).

DO $$
BEGIN
  IF to_regclass('public."worksheet_entries"') IS NULL THEN
    CREATE TABLE "worksheet_entries" (
        "id"         TEXT NOT NULL,
        "studentId"  TEXT NOT NULL,
        "lessonSlug" TEXT NOT NULL,
        "h2Anchor"   TEXT NOT NULL,
        "fieldKey"   TEXT NOT NULL,
        "value"      TEXT NOT NULL,
        "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt"  TIMESTAMP(3) NOT NULL,
        "deletedAt"  TIMESTAMP(3),
        "createdById" TEXT,
        "updatedById" TEXT,

        CONSTRAINT "worksheet_entries_pkey" PRIMARY KEY ("id")
    );

    CREATE UNIQUE INDEX "worksheet_entries_studentId_lessonSlug_h2Anchor_fieldKey_key"
        ON "worksheet_entries"("studentId", "lessonSlug", "h2Anchor", "fieldKey");

    CREATE INDEX "worksheet_entries_studentId_idx"
        ON "worksheet_entries"("studentId");

    CREATE INDEX "worksheet_entries_studentId_lessonSlug_idx"
        ON "worksheet_entries"("studentId", "lessonSlug");

    ALTER TABLE "worksheet_entries"
        ADD CONSTRAINT "worksheet_entries_studentId_fkey"
        FOREIGN KEY ("studentId") REFERENCES "users"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF to_regclass('public."worksheet_entries_legacy_wide"') IS NULL THEN
    RETURN;
  END IF;

  BEGIN
    INSERT INTO "worksheet_entries" (
      "id", "studentId", "lessonSlug", "h2Anchor", "fieldKey", "value",
      "createdAt", "updatedAt", "deletedAt", "createdById", "updatedById"
    )
    SELECT DISTINCT ON (l."studentId", m."lessonSlug", m."h2Anchor", m."fieldKey")
      'legacy_' || l."id" || '_' || m."fieldKey",
      l."studentId",
      m."lessonSlug",
      m."h2Anchor",
      m."fieldKey",
      m."value",
      l."createdAt",
      l."updatedAt",
      NULL,
      l."createdById",
      l."updatedById"
    FROM "worksheet_entries_legacy_wide" AS l
    CROSS JOIN LATERAL (
      VALUES
      ('1.1-read-ppc-data-before-you-change-it', 'meet-the-big-six', 'productName', l."productName"),
      ('1.1-read-ppc-data-before-you-change-it', 'meet-the-big-six', 'weeklyImpressions', l."weeklyImpressions"),
      ('1.1-read-ppc-data-before-you-change-it', 'meet-the-big-six', 'weeklyClicks', l."weeklyClicks"),
      ('1.1-read-ppc-data-before-you-change-it', 'meet-the-big-six', 'weeklyAdSpend', l."weeklyAdSpend"),
      ('1.1-read-ppc-data-before-you-change-it', 'meet-the-big-six', 'weeklyOrders', l."weeklyOrders"),
      ('1.1-read-ppc-data-before-you-change-it', 'meet-the-big-six', 'weeklyAdSales', l."weeklyAdSales"),
      ('1.1-read-ppc-data-before-you-change-it', 'meet-the-big-six', 'weeklyTotalSales', l."weeklyTotalSales"),
      ('1.1-read-ppc-data-before-you-change-it', 'start-with-one-case', 'dataWindow', l."dataWindow"),
      ('1.1-read-ppc-data-before-you-change-it', 'read-the-pattern-not-one-number', 'campaignObjective', l."campaignObjective"),
      ('1.1-read-ppc-data-before-you-change-it', 'ask-the-questions-in-order', 'firstQuestion', l."firstQuestionToInvestigate"),
      ('1.2-cpc-ctr', 'cpc-whats-a-click-actually-worth', 'productCvr', l."productCvr"),
      ('1.2-cpc-ctr', 'cpc-whats-a-click-actually-worth', 'targetAcos', l."targetAcos"),
      ('1.2-cpc-ctr', 'cpc-whats-a-click-actually-worth', 'maxCpc', l."maxCpc"),
      ('1.2-cpc-ctr', 'cpc-whats-a-click-actually-worth', 'actualCpc', l."actualCpc"),
      ('1.2-cpc-ctr', 'cpc-whats-a-click-actually-worth', 'aboveOrBelowMax', l."aboveOrBelowMax"),
      ('1.2-cpc-ctr', 'ctr-are-people-clicking', 'weeklyCtr', l."weeklyCtr"),
      ('1.2-cpc-ctr', 'the-cpc-ctr-relationship', 'firstCheck', l."firstCheckIfAboveMax"),
      ('1.3-acos-tacos-profitability', 'acos-the-scorecard', 'weeklyActualAcos', l."weeklyActualAcos"),
      ('1.3-acos-tacos-profitability', 'acos-the-scorecard', 'profitMarginBeforeAds', l."profitMarginBeforeAds"),
      ('1.3-acos-tacos-profitability', 'tacos-the-big-picture', 'weeklyTacos', l."weeklyTacos"),
      ('1.3-acos-tacos-profitability', 'the-profitability-equation', 'totalCostToSell', l."totalCostToSell"),
      ('1.3-acos-tacos-profitability', 'the-profitability-equation', 'breakEvenAcos', l."breakEvenAcos"),
      ('1.3-acos-tacos-profitability', 'worked-example-full-week-analysis', 'profitOrLossPerAdSale', l."profitOrLossPerAdSale"),
      ('1.4-roas-measuring-return', 'the-simple-math', 'productProfitMargin', l."productProfitMargin"),
      ('1.4-roas-measuring-return', 'the-simple-math', 'minimumRoas', l."minimumRoas"),
      ('1.4-roas-measuring-return', 'when-to-target-a-specific-roas', 'targetRoasWithCushion', l."targetRoasWithCushion"),
      ('1.4-roas-measuring-return', 'worked-example-two-campaigns-compared', 'weeklyActualRoas', l."weeklyActualRoas"),
      ('1.4-roas-measuring-return', 'worked-example-two-campaigns-compared', 'aboveOrBelowMinimum', l."aboveOrBelowMinimum"),
      ('1.5-metrics-in-practice', 'the-diagnostic-framework', 'weeklyPattern', l."weeklyPattern"),
      ('1.5-metrics-in-practice', 'the-diagnostic-framework', 'bottleneckMetric', l."bottleneckMetric"),
      ('1.5-metrics-in-practice', 'scenario-walkthrough-kitchen-scale', 'rootCauseToCheckFirst', l."rootCauseToCheckFirst")
    ) AS m("lessonSlug", "h2Anchor", "fieldKey", "value")
    WHERE l."deletedAt" IS NULL
      AND m."value" IS NOT NULL
      AND m."value" <> ''
      AND EXISTS (SELECT 1 FROM "users" AS u WHERE u."id" = l."studentId")
    ORDER BY l."studentId", m."lessonSlug", m."h2Anchor", m."fieldKey", l."updatedAt" DESC
    ON CONFLICT DO NOTHING;
  EXCEPTION WHEN undefined_column THEN
    RAISE NOTICE 'worksheet_entries_legacy_wide is missing an expected legacy column; skipping the backfill. The rows stay in the archive.';
    RETURN;
  END;

  -- A fresh database archives an empty legacy table; drop it again so no
  -- leftover table ships. A populated archive is kept.
  IF NOT EXISTS (SELECT 1 FROM "worksheet_entries_legacy_wide" LIMIT 1) THEN
    DROP TABLE "worksheet_entries_legacy_wide";
  END IF;
END $$;
