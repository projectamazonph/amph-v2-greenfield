# ACoS / Bid Calculator

A one-ASIN calculator the VA fills in every quarter or whenever the
supplier's wholesale price changes. The output is the maximum CPC
the campaign should ever bid (the break-even ceiling) and the working
target CPC (the bid the campaign should hold steady at). Module 1
lesson 1.3 (ACoS, TACoS, Profitability) teaches the formulas; this
worksheet is where you do the arithmetic for one ASIN without opening
a spreadsheet.

Version: 2026-10-13. Pair with Module 1 lesson 1.3 (ACoS, TACoS,
Profitability). The companion xlsx tool — the keyword bid calculator
— already ships under `automation-tools/`.

---

## How to use this calculator

Fill in rows 1-4 once per ASIN per quarter, or whenever the supplier's
wholesale price moves more than 5%. The calculator outputs both the
absolute CPC ceiling (row 7) and the working target (row 8). Anything
in your campaign that bids higher than row 7 will lose money on every
sale; anything that bids much lower than row 8 is leaving profitable
traffic on the table.

The math:

- **Break-even ACoS** = profit margin before ads (row 3). At this
  ACoS, every peso of ad spend is matched by a peso of profit. Higher
  ACoS means the campaign is paying you to sell.
- **Max CPC at break-even** = break-even ACoS × AOV × CVR. This is
  the absolute ceiling — bid any higher and a single sale loses money
  on the ad alone, before fees.
- **Target CPC** = target ACoS × AOV × CVR. The campaign's working
  bid. Pick a target ACoS that leaves the desired profit after ads;
  the resulting CPC is the bid the campaign should hold.

AOV comes from a 30-day trailing average of the ASIN's order items,
not the buy-box price. CVR comes from the same 30-day window on
Sponsored Products, not the organic CVR. Profit margin is the ASIN's
own margin after COGS and Amazon's fees, not the brand's average.

---

## Worked example — Acme Co., ASIN B0CXYZ1234 ("Stainless Auto Water Bottle 32oz")

Reviewed 2026-10-12 after the supplier's wholesale price moved from
₱780 to ₱810.

| #   | Field                                          | Value                                                      | How to find it                                                                                                                                                              |
| --- | ---------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | ASIN                                           | B0CXYZ1234                                                 | Seller Central → Inventory → ASIN list                                                                                                                                      |
| 2   | AOV (30-day trailing)                          | ₱1,450                                                     | Seller Central → Reports → Business Reports → Detail Page Sales and Traffic by ASIN, last 30 days, `Ordered Product Sales / Orders`                                         |
| 3   | Profit margin before ads                       | 30%                                                        | (AOV − COGS − Amazon fees) / AOV. COGS moved to ₱810; fees ~14% (referral 15% on ₱1,450 minus the 5% advertising-rebate line). Margin = (1,450 − 810 − 203) / 1,450 = 30.1% |
| 4   | CVR (Sponsored Products, 30 days)              | 10.0%                                                      | Seller Central → Advertising → Campaigns → Sponsored Products → ASIN view → `7-day total sales / clicks`. Trailing 30-day: 142 sales / 1,420 clicks = 10.0%                 |
| 5   | **Break-even ACoS**                            | **30%**                                                    | Row 3. At this ACoS, ad spend equals pre-ad profit.                                                                                                                         |
| 6   | **Max CPC at break-even**                      | **₱43.50**                                                 | 0.30 × 1,450 × 0.10. The ceiling.                                                                                                                                           |
| 7   | Target ACoS                                    | 25%                                                        | Acme Co. policy: 25% ACoS ceiling for the auto-water-bottle portfolio.                                                                                                      |
| 8   | **Target CPC**                                 | **₱36.25**                                                 | 0.25 × 1,450 × 0.10. The working bid.                                                                                                                                       |
| 9   | Implied daily budget cap (CPC × 30 clicks/day) | ₱1,087.50                                                  | 36.25 × 30. Soft cap, not a hard one.                                                                                                                                       |
| 10  | Last quarter's actual ACoS                     | 22%                                                        | Pulled from Advertising reports. Under target.                                                                                                                              |
| 11  | Last quarter's actual CPC                      | ₱32.00                                                     | Pulled from Advertising reports. Under target.                                                                                                                              |
| 12  | Action                                         | Hold bids. Review again at the next supplier-price change. |                                                                                                                                                                             |

Notes on the worked example:

- Row 3 changed from 35% to 30% when the supplier raised the wholesale
  price by ₱30. Same AOV, same CVR, but the headroom for ads shrank.
  The max CPC dropped from ₱50.75 to ₱43.50 — a 14% reduction. This
  is why the calculator is per-quarter, not per-year.
- Row 7 (target ACoS = 25%) is set by Acme's portfolio policy, not
  derived from this calculator. The calculator only tells you what
  the working CPC needs to be to hit that target. If the target ACoS
  ever becomes lower than row 3 (break-even), the campaign has no
  working bid left and the conversation moves to raising the AOV or
  renegotiating the wholesale price.
- Row 8 (₱36.25) is a working bid, not a hard cap. Real auctions will
  sometimes bid higher to win placement; campaigns that strictly hold
  to row 8 will leave 5-10% of profitable traffic on the table. The
  rule: bid up to row 6 (₱43.50) when a placement justifies it, never
  above.

---

## Blank working copy — ASIN ________

Reviewed: ________.

| #   | Field                                          | Value | How to find it        |
| --- | ---------------------------------------------- | ----- | --------------------- |
| 1   | ASIN                                           |       |                       |
| 2   | AOV (30-day trailing)                          | ₱     |                       |
| 3   | Profit margin before ads                       | %     |                       |
| 4   | CVR (Sponsored Products, 30 days)              | %     |                       |
| 5   | **Break-even ACoS**                            | **%** | Row 3                 |
| 6   | **Max CPC at break-even**                      | **₱** | Row 3 × Row 2 × Row 4 |
| 7   | Target ACoS                                    | %     |                       |
| 8   | **Target CPC**                                 | **₱** | Row 7 × Row 2 × Row 4 |
| 9   | Implied daily budget cap (CPC × 30 clicks/day) | ₱     | Row 8 × 30            |
| 10  | Last quarter's actual ACoS                     | %     |                       |
| 11  | Last quarter's actual CPC                      | ₱     |                       |
| 12  | Action                                         |       |                       |

Last updated: 2026-10-13.
