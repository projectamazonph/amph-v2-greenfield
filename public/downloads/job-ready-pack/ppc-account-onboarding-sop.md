# PPC Account Onboarding SOP

A repeatable day-one SOP you run the first time you take on a new
client. Print it, walk through it on the kickoff call, and file the
completed copy under the client folder. Module 0 lesson 0.5 (Client
Onboarding) covers the same steps in lesson form; this worksheet is
where the conversation with the client turns into a checklist you
both sign off on.

Version: 2026-10-13. Pair with Module 0 lesson 0.5 (Client
Onboarding). The companion handout `new-va-onboarding-handout.pdf`
already ships under `handouts/`.

---

## How to use this SOP

- Run it on the kickoff call, with the client on the line. Anything
  that needs the client's screen (advertising console access, billing
  console) gets walked through live, not over email.
- Each step has an "Owner" column. The VA is the default owner for
  most steps; the client owns the access and billing steps.
- File the completed copy in the client folder under
  `clients/<client-slug>/onboarding-<YYYY-MM-DD>.md`. Future VAs
  reading the file should be able to reconstruct the account shape
  without asking the client anything.
- The first-week checklist (Step 6) sets the cadence for the next 30
  days. If a step slips past its target date, flag it on the next
  weekly report — do not silently let the onboarding drag.

---

## Worked example — Acme Co., kickoff 2026-08-25

### Step 1 — Confirm the advertising account

| #   | Question                                 | Answer                                      | Owner  |
| --- | ---------------------------------------- | ------------------------------------------- | ------ |
| 1.1 | Advertising account ID                   | A1B2C3D4E5                                  | Client |
| 1.2 | Account type                             | Seller (not Vendor)                         | Client |
| 1.3 | Marketplace                              | Amazon.com (US), one marketplace at kickoff | Client |
| 1.4 | Existing campaigns?                      | 4 Sponsored Products, 1 Sponsored Brands    | Client |
| 1.5 | Existing 2FA on the advertising account? | No — set up on this call                    | Client |
| 1.6 | Login email for advertising access       | ads@acme-co.example                         | Client |

### Step 2 — Two-factor setup

| #   | Question                   | Answer                                                                                                         | Owner  |
| --- | -------------------------- | -------------------------------------------------------------------------------------------------------------- | ------ |
| 2.1 | 2FA method                 | Authenticator app (1Password)                                                                                  | Client |
| 2.2 | Backup codes stored?       | Yes, in 1Password vault under "Acme Ads Backup"                                                                | Client |
| 2.3 | VA has own login with 2FA? | No — VA uses a dedicated login (`va-ryan@acme-co.example`) with their own 2FA, granted by client on 2026-08-25 | Both   |
| 2.4 | Recovery flow documented?  | If VA loses 2FA device, client resets via Amazon account recovery, then re-grants VA login                     | Both   |

### Step 3 — Billing ownership

| #   | Question                  | Answer                                         | Owner  |
| --- | ------------------------- | ---------------------------------------------- | ------ |
| 3.1 | Who pays the ad spend?    | Client (Acme Co. corporate card on file)       | Client |
| 3.2 | Card on file (last 4)     | ****1234                                       | Client |
| 3.3 | Spend cap?                | None at kickoff; review at the 30-day mark     | Both   |
| 3.4 | Invoice email?            | billing@acme-co.example                        | Client |
| 3.5 | VA has access to billing? | No — read-only on the advertising console only | Both   |

### Step 4 — Escalation contacts

| #   | Question                    | Answer                                                                  | Owner  |
| --- | --------------------------- | ----------------------------------------------------------------------- | ------ |
| 4.1 | Primary contact             | Maria Santos, Head of Growth, maria@acme-co.example, +1-555-0142        | Client |
| 4.2 | Backup contact              | Jose Reyes, Founder, jose@acme-co.example, +1-555-0188                  | Client |
| 4.3 | What counts as an emergency | Spend over ₱5,000/day with no orders, account lockout, billing failure  | Both   |
| 4.4 | What is NOT an emergency    | Single-day ACoS blip, a negative review, a competitor's price cut       | Both   |
| 4.5 | Response time SLA           | Emergencies: 2 business hours. Non-emergency questions: 1 business day. | Both   |

### Step 5 — Reporting cadence and template

| #   | Question                  | Answer                                            | Owner |
| --- | ------------------------- | ------------------------------------------------- | ----- |
| 5.1 | Report cadence            | Weekly, every Monday 8:00 AM PT                   | VA    |
| 5.2 | Report format             | Weekly Client Report (LEARN-050 resource pack)    | VA    |
| 5.3 | Send to                   | maria@acme-co.example (cc: jose@acme-co.example)  | VA    |
| 5.4 | First report date         | 2026-09-01 (week ending 2026-08-31)               | VA    |
| 5.5 | Monthly review call       | First Friday of each month, 10:00 AM PT, 30 min   | Both  |
| 5.6 | Quarterly business review | First Friday of each quarter, 10:00 AM PT, 90 min | Both  |

### Step 6 — First-week checklist

| #   | Task                                                                                      | Target     | Done |
| --- | ----------------------------------------------------------------------------------------- | ---------- | ---- |
| 6.1 | Read the last 90 days of Sponsored Products data; write a one-page baseline note          | 2026-08-26 | ✅   |
| 6.2 | Pull the last 90 days of Search Term Reports; identify the top 20 waste terms             | 2026-08-26 | ✅   |
| 6.3 | Add the 20 waste terms as negative exact across all Sponsored Products campaigns          | 2026-08-27 | ✅   |
| 6.4 | Build the ACoS / Bid Calculator (LEARN-050) for the top-selling ASIN                      | 2026-08-27 | ✅   |
| 6.5 | Set up the weekly report template with the client's ASIN list                             | 2026-08-28 | ✅   |
| 6.6 | Send the first weekly report (with a "baseline" callout instead of a "this week" callout) | 2026-09-01 | ✅   |
| 6.7 | Schedule the first monthly review call                                                    | 2026-09-05 | ✅   |

### Step 7 — Sign-off

|                  |                                                         |
| ---------------- | ------------------------------------------------------- |
| VA name          | Ryan Roland Dabao                                       |
| VA signature     | (signed in kickoff call recording, 2026-08-25 14:00 PT) |
| Client name      | Maria Santos (Acme Co.)                                 |
| Client signature | (signed in kickoff call recording, 2026-08-25 14:00 PT) |
| Date             | 2026-08-25                                              |

Notes on the worked example:

- The 2FA step (Step 2) is the one most often skipped. The first time
  the VA is locked out at midnight on a Saturday is also the first
  time the client understands why the backup-codes question matters.
  Do the 2FA setup live on the kickoff call, not in a follow-up email.
- The escalation contact list (Step 4) names two people and a phone
  number, not just an email. A single-email escalation list gets
  ignored when the email is in the spam folder. Two people + a phone
  number survives a missed email.
- The first-week checklist (Step 6) deliberately starts with reading
  the last 90 days, not with making changes. A VA who starts making
  changes on day one is a VA who has to undo those changes on day 30
  when the baseline data tells a different story.
- The sign-off (Step 7) is recorded in the kickoff call recording,
  not in a separate document. The recording is the contract; the
  document is the summary.

---

## Blank working copy — Client: ________, kickoff ________

### Step 1 — Confirm the advertising account

| #   | Question                           | Answer | Owner |
| --- | ---------------------------------- | ------ | ----- |
| 1.1 | Advertising account ID             |        |       |
| 1.2 | Account type                       |        |       |
| 1.3 | Marketplace(s)                     |        |       |
| 1.4 | Existing campaigns?                |        |       |
| 1.5 | Existing 2FA?                      |        |       |
| 1.6 | Login email for advertising access |        |       |

### Step 2 — Two-factor setup

| #   | Question                   | Answer | Owner |
| --- | -------------------------- | ------ | ----- |
| 2.1 | 2FA method                 |        |       |
| 2.2 | Backup codes stored?       |        |       |
| 2.3 | VA has own login with 2FA? |        |       |
| 2.4 | Recovery flow documented?  |        |       |

### Step 3 — Billing ownership

| #   | Question                  | Answer | Owner |
| --- | ------------------------- | ------ | ----- |
| 3.1 | Who pays the ad spend?    |        |       |
| 3.2 | Card on file (last 4)     |        |       |
| 3.3 | Spend cap?                |        |       |
| 3.4 | Invoice email?            |        |       |
| 3.5 | VA has access to billing? |        |       |

### Step 4 — Escalation contacts

| #   | Question                    | Answer | Owner |
| --- | --------------------------- | ------ | ----- |
| 4.1 | Primary contact             |        |       |
| 4.2 | Backup contact              |        |       |
| 4.3 | What counts as an emergency |        |       |
| 4.4 | What is NOT an emergency    |        |       |
| 4.5 | Response time SLA           |        |       |

### Step 5 — Reporting cadence and template

| #   | Question                  | Answer | Owner |
| --- | ------------------------- | ------ | ----- |
| 5.1 | Report cadence            |        |       |
| 5.2 | Report format             |        |       |
| 5.3 | Send to                   |        |       |
| 5.4 | First report date         |        |       |
| 5.5 | Monthly review call       |        |       |
| 5.6 | Quarterly business review |        |       |

### Step 6 — First-week checklist

| #   | Task                                                                             | Target | Done |
| --- | -------------------------------------------------------------------------------- | ------ | ---- |
| 6.1 | Read the last 90 days; write a one-page baseline note                            |        |      |
| 6.2 | Pull the last 90 days of Search Term Reports; identify the top 20 waste terms    |        |      |
| 6.3 | Add the 20 waste terms as negative exact across all Sponsored Products campaigns |        |      |
| 6.4 | Build the ACoS / Bid Calculator (LEARN-050) for the top-selling ASIN             |        |      |
| 6.5 | Set up the weekly report template with the client's ASIN list                    |        |      |
| 6.6 | Send the first weekly report (with a "baseline" callout)                         |        |      |
| 6.7 | Schedule the first monthly review call                                           |        |      |

### Step 7 — Sign-off

|                  |     |
| ---------------- | --- |
| VA name          |     |
| VA signature     |     |
| Client name      |     |
| Client signature |     |
| Date             |     |

Last updated: 2026-10-13.
