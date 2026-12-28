# Negative Keyword Log

A running log of every negative exact and negative phrase you add across
campaigns, sorted by source. One row per added term; do not edit past rows.
This is the audit trail Module 2 lesson 2.3 (Negative Keywords) and Module 7
lesson 7.2 (Negative Keywords) both recommend: every term you add has a
reason, and the reason is in this file.

Version: 2026-10-13. Pair with Module 2 lesson 2.3 (Negative Keywords) and
Module 7 lesson 7.2 (Negative Keywords). The companion automation tool —
the STR Winner/Bleeder Scanner — already ships under `automation-tools/`.

---

## How to use this log

- One row per term you add. The campaign name, the term itself, the match
  type (exact or phrase), the source (STR pass, manual, client ask), the
  reason, and the date. Do not skip columns; a future audit will look at
  every column.
- Append at the bottom, never edit past rows. If you need to undo a
  negative, add a new row with the same term, `match type = exact`,
  `source = "undo"`, and the reason "removed on 2026-…". The log is a
  history, not a snapshot.
- Run a fresh STR pass every Monday before the weekly report (Module 9
  lesson 9.1). Anything with 7+ clicks, zero orders, and ACoS above
  60% goes in the log as a negative exact the same day.
- File the log under the campaign folder. One log per client is fine for
  clients with five or fewer campaigns; larger clients get one log per
  brand portfolio.

---

## Worked example — Acme Co., ASIN B0CXYZ1234 ("Stainless Auto Water Bottle 32oz")

Twelve terms added across four STR passes and one client ask, between
2026-08-25 and 2026-10-12. All exact-match unless noted.

| #   | Date       | Campaign                       | Term        | Match | Source            | Reason                                                                                                   |
| --- | ---------- | ------------------------------ | ----------- | ----- | ----------------- | -------------------------------------------------------------------------------------------------------- |
| 1   | 2026-08-25 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | kids        | exact | STR pass (week 1) | Wrong audience — adult-targeted ASIN, 14 clicks / 0 orders / 78% ACoS                                    |
| 2   | 2026-08-25 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | school      | exact | STR pass (week 1) | Same — back-to-school searchers are not buyers of a 32oz stainless bottle, 9 / 0 / 81%                   |
| 3   | 2026-09-01 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | glass       | exact | STR pass (week 2) | Wrong material — listing is stainless not glass, 11 / 0 / 64%                                            |
| 4   | 2026-09-01 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | cheap       | exact | STR pass (week 2) | Price-intent mismatch — listing price is ₱1,450, 6 / 0 / 92%                                             |
| 5   | 2026-09-08 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | knock off   | exact | Manual (Ryan)     | Brand safety — competitor searchers, 4 / 0 / 110%                                                        |
| 6   | 2026-09-08 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | off-brand   | exact | Manual (Ryan)     | Same as above, 3 / 0 / 88%                                                                               |
| 7   | 2026-09-15 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | used        | exact | STR pass (week 4) | Refurbished-intent — listing is new, 5 / 0 / 71%                                                         |
| 8   | 2026-09-15 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | refurbished | exact | STR pass (week 4) | Same as above, 2 / 0 / 68%                                                                               |
| 9   | 2026-09-22 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | broken      | exact | STR pass (week 5) | Defective-intent — listing is new in box, 3 / 0 / 84%                                                    |
| 10  | 2026-09-22 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | leaking     | exact | STR pass (week 5) | Defective-intent — same as above, 2 / 0 / 79%                                                            |
| 11  | 2026-10-06 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | manual      | exact | STR pass (week 8) | Off-intent — "instruction manual" search, 4 / 0 / 66%                                                    |
| 12  | 2026-10-06 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | replacement | exact | STR pass (week 8) | Off-intent — "replacement lid" search, 3 / 0 / 73%                                                       |
| 13  | 2026-10-12 | SP-AUTO-WBOTTLE-32OZ-EXACT-MAN | kids        | exact | Undo              | Removed on 2026-10-12 — `B0CXYZ1234` adding a kids-edition SKU in Q1 2027, this negative re-applies then |

Notes on the worked example:

- The first eight terms (rows 1-8) cut the campaign's ACoS from 34% in
  week 1 to 24% in week 5. Most of the spend was on terms that were never
  going to convert for this ASIN.
- Rows 9-10 ("broken", "leaking") cluster around the same defect-intent
  search pattern. If a single new SKU gets the same defect-intent
  traffic, copy the two terms across the campaign without re-running an
  STR pass.
- Row 13 is the undo pattern. Audit history matters more than a clean
  current state; future VAs reading this log six months from now will
  want to know why "kids" was a negative and then was not.
- Phrase-match negatives (not in this example) are reserved for cases
  where the intent is shared across many words — e.g. "free", "pdf",
  "tutorial" added as negative phrase to a Premium-priced ASIN. The
  source column reads "STR pass (phrase)" so the same audit logic
  applies.

---

## Blank working copy — week of ________

| #   | Date | Campaign | Term | Match | Source | Reason |
| --- | ---- | -------- | ---- | ----- | ------ | ------ |
| 1   |      |          |      | exact |        |        |
| 2   |      |          |      | exact |        |        |
| 3   |      |          |      | exact |        |        |
| 4   |      |          |      | exact |        |        |
| 5   |      |          |      | exact |        |        |
| 6   |      |          |      | exact |        |        |
| 7   |      |          |      | exact |        |        |
| 8   |      |          |      | exact |        |        |
| 9   |      |          |      | exact |        |        |
| 10  |      |          |      | exact |        |        |
| 11  |      |          |      | exact |        |        |
| 12  |      |          |      | exact |        |        |
| 13  |      |          |      | exact |        |        |
| 14  |      |          |      | exact |        |        |
| 15  |      |          |      | exact |        |        |

Undo rows (append below with `source = "undo"`):

| #   | Date | Campaign | Term | Match | Source | Reason |
| --- | ---- | -------- | ---- | ----- | ------ | ------ |
|     |      |          |      | exact | undo   |        |

Last updated: 2026-10-13.
