# Repo-wide review: Project Amazon PH Academy

**Date:** 2026-12-06
**Repo state:** branch `fix/migration-drift-restore` at `f3ba24a`, one commit ahead of `main` (`e7f29dc`)
**Scope:** whole repository, across code implementation, runtime efficiency, UI functionality and accessibility, and curriculum content
**Method:** three completed read-only sweeps (efficiency, UI/a11y, content) plus direct verification of every high-severity claim against source. The architecture and security lane was covered by my own spot checks rather than a sweep; see section 9. Findings marked **verified** were re-checked by me directly, including one empirical render test. Findings marked **reported** carry line-level citations from a sweep that I did not re-verify individually.

---

## 1. Gate state measured today

| Check                                                 | Result                                                                                                   |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck`                                      | clean (exit 0)                                                                                           |
| `pnpm lint`                                           | 0 errors, 4 warnings (3 of them the same `no-html-link-for-pages` warning repeated inside one test file) |
| `pnpm test`                                           | 5,439 tests across 569 files, 3 skipped                                                                  |
| `pnpm build`, `test:e2e`, `test:coverage`, Lighthouse | not run                                                                                                  |

The suite is green but fragile. The first full run, taken while four sweeps were also running, produced 7 failures across 4 files, all timeouts or cascades from timeouts. A second run under lighter load produced 1 failure. Both suspect files pass in isolation (13/13). `vitest.config.ts` sets no `testTimeout`, so the 5s default applies, and several tests do a dynamic `await import(...)` of a route that pulls in `next/server`. On a loaded machine that exceeds 5s.

**Recommendation:** set `testTimeout: 15000` in `vitest.config.ts` and drop the per-test dynamic imports in `src/app/api/health/ready/__tests__/route.test.ts` and `src/app/signup/__tests__/page.test.tsx` in favour of one top-level import. Low risk, removes a class of flaky CI failures.

---

## 2. P0: fix before the next production deploy

### 2.1 A destructive `DROP TABLE ... CASCADE` will run against production (verified)

**Where:** `prisma/migrations/20261007000000_worksheet_entries/migration.sql:22` (added by `f3ba24a` on this branch)

```sql
DROP TABLE IF EXISTS "worksheet_entries" CASCADE;
```

**Why it matters:** `vercel.json` runs `pnpm prisma:deploy` on every production build, so this statement executes against the production database on the next deploy. It is irreversible without a backup.

**What I verified:**

- Both restored migration files are byte-identical to the versions deleted by PR #656 (git blob hashes match `a1ab2c2^`), so the restore is checksum-safe.
- `prisma/schema.prisma:1638-1657` (narrow per-H2 `WorksheetEntry`) matches the table this migration creates, so there is no schema drift after it runs.
- On a fresh database the sequence is: create the wide 34-column table (restored `20260929180000`), then drop it, then create the narrow one. Wasteful but correct.

**What I could not verify, and what you must check first:**

1. Whether production's `_prisma_migrations` already contains `20260929180000` and `20261007000000`. The migration's own comment asserts the first is applied and the second is not. If that is wrong in either direction, deploy either skips the DROP entirely or fails on "relation already exists".
2. Whether the wide `worksheet_entries` table holds any student rows. The comment claims the feature never shipped to a populated environment. `src/app/actions/saveWorksheetEntry.action.ts` is a live write path for the narrow shape, and the wide shape shipped in PR #639, so this claim needs a `SELECT count(*)` against production, not a comment.
3. `CASCADE` silently drops any dependent object that references the table. Confirm nothing does.

**Safer alternative:** guard the drop so it only fires on an empty table, or rename the old table and copy rows into the new shape. Either keeps the deploy reversible. Run `prisma migrate status` against production before merging.

### 2.2 Twelve lessons send learners to a route that 404s (verified)

**Where:** 12 lessons, for example `content/curriculum/modules/0-onboarding/0.4-ad-console-pro.mdx:53`: "Open AdConsole Pro at `/practice/simgrid/ad-console.html`."

**Why it is broken:** the route is `src/app/practice/[...slug]/page.tsx`, which joins the slug segments with `/` and looks the result up in `src/lib/simgrid/manifest.ts` by exact `file` match. For that URL the joined value is `simgrid/ad-console.html`; the manifest entries are bare filenames such as `ad-console.html` with `href: "/practice/ad-console.html"`. No match, so the page calls `notFound()`.

**Fix:** replace `/practice/simgrid/<file>.html` with `/practice/<file>.html` in the 12 lessons, plus `content/CURRICULUM-SYLLABUS.md:52-63` and `docs/runbooks/simgrid-practice.md:20,27,34`. Add a gate test that every `/practice/...` path in a lesson resolves to a manifest `file`. Copy-only, no risk.

### 2.3 No in-lesson self-check renders; learners see raw source (verified empirically)

**Where:** all 26 `<SelfCheck>` blocks in `content/curriculum/modules/**`, rendered by `src/app/courses/[slug]/lessons/LessonContent.tsx:638-651` (`ReactMarkdown` + `rehypeRaw` + a `SelfCheck` entry in the components map).

**Proof.** I rendered both shapes through the repo's own installed `react-markdown` + `rehype-raw` + `remark-gfm`:

```
JSX-BRACE   => <p>&lt;SelfCheck id="x" prompt="Q?" options={["A","B"]} answerIndex={1} /&gt;</p>
PLAIN-HTML  => <p><selfcheck id="x" prompt="Q?" options="A,B" answerindex="1"></selfcheck></p>
```

Two independent causes:

1. The blocks use JSX expression attributes (`options={[...]}`, `answerIndex={1}`). CommonMark plus `parse5` do not parse those, so the whole tag becomes escaped text and the learner reads source code in the lesson body.
2. Even an HTML-style attribute form produces a lowercased `selfcheck` tag with lowercased `answerindex`, which matches neither the `SelfCheck` key in the components map nor the `answerIndex` prop.

**Consequence:** every retrieval check in the course is invisible, and LEARN-040 tracking (`src/app/actions/recordRetrievalCheck.action.ts`) never fires. `src/domain/curriculum/__tests__/SelfCheckBlocks.test.ts` validates the source attributes with a regex, so CI stays green. `docs/stories/STORY-122.md:53` claims the blocks render without editing.

**Fix, pick one:** render lesson bodies through the MDX compiler that is already wired but unused (`mdxRenderer` in `src/composition/container.ts:875`), or convert the blocks to the `:::` directive form the renderer already supports for worksheets and callouts. Add a render test that asserts a real `SelfCheck` element reaches the DOM, so this cannot regress silently again.

---

## 3. P1: efficiency and data access

Most of these live in the Prisma adapters, which `vitest.config.ts` excludes from coverage entirely. The ones in use cases survived because their tests run against in-memory repositories, which cannot reveal query counts.

1. **Admin dashboard issues 1 + 3N queries per page load (verified).** `src/usecases/GetAdminDashboardStats.ts:66,90-91,99-100,112-113` loads every user with `listAll()`, then loops all users three times, awaiting `enrollmentRepo.findByUserId`, `orderRepo.findByUserId` and `certificateRepo.findByUserId` per user. At 500 students that is roughly 1,500 round trips for one admin page. The file's own `// SCALE:` comments name the fix. Replace with `count()` / `aggregate()` port methods.
2. **`pendingRefunds` is wrong above 100 (verified).** The same use case asks for `limit: 1_000_000`, but `src/infra/repositories/PrismaOrderRepository.ts:170` clamps to `Math.min(limit ?? 50, 100)`. Past 100 pending refunds the dashboard under-reports. A `count()` fixes both.
3. **Course page hydrates the entire quiz tree to show titles and counts (verified).** `src/infra/repositories/PrismaQuizRepository.ts:97-131` runs one query per quiz, one per question, one per option. `src/app/courses/[slug]/page.tsx:387-393` reads only `id`, `title`, `questions.length` and `passingScore`. With 13 quizzes and ~87 questions that is hundreds of queries per course view, and it ships answer keys to a page that never uses them. Add a `findSummariesByCourseId` projection using `_count`.
4. **No indexes on any quiz foreign key (verified).** `prisma/schema.prisma:654-701`: `Quiz`, `QuizQuestion` and `QuizOption` declare no `@@index` at all, yet they are filtered by `courseId`, `quizId` and `questionId`. Every lookup is a sequential scan. Additive DDL, low risk.
5. **Catalog read is a per-module N+1 and runs twice per request (verified).** `src/usecases/GetCatalogCourse.ts:105,120` issues one lesson query per module. `src/app/courses/[slug]/page.tsx:41` calls it in `generateMetadata` and `:63` calls it again in the page body. Add `findByModuleIds` and memoize per request with React `cache()`.
6. **Admin users list loads the whole table, including password hashes, then paginates in memory (verified).** `src/usecases/ListUsers.ts:67-92` calls `userRepo.listAll()` (`PrismaUserRepository.ts:41`, no `where`, no `take`, no `select`) and slices in JS to render 25 rows. Add a filtered, paginated port method with a `select` that omits `password` and `twoFactorSecret`.
7. **Admin payments email search runs one user query per buyer (verified).** `src/usecases/AdminListPayments.ts:76-77` loops `userRepo.findById`. The batch primitive already exists at `PrismaUserRepository.ts:26` (`findByIds`) and the audit-log page uses it correctly. One-line fix.
8. **Quiz attempt writes are per-row inserts with no transaction (verified).** `src/infra/repositories/PrismaQuizAttemptRepository.ts:35,64`: a 10-question submission is 11 sequential round trips, and a mid-loop failure leaves an attempt with partial answers. `PrismaQuizRepository.update:181` and `PrismaModuleRepository.reorder:124` already show the `$transaction` pattern. Use `createMany` inside a transaction.
9. **The proxy reads the database on every request (verified).** `src/proxy.ts:274` calls `checkMaintenanceMode`, which at `:101-102` runs `getMaintenanceStatus.execute()` against `PrismaMaintenanceSettingRepository.getCurrent()` (`findUnique`). The matcher covers every non-asset path, including RSC navigation requests and API routes. `GetMaintenanceStatus` has no cache despite its docblock calling itself "optimised for the proxy hot path". Cache the flag in module scope for 15 to 30 seconds, or skip the read for asset and RSC paths.
10. **There is no data caching, and the one `revalidate` is inert (verified).** `src/app/courses/page.tsx:20` sets `revalidate = 3600`, but the same component calls `getSessionUser()` (`:39`), which reads `cookies()` (`src/lib/auth.ts:116`). That makes the route dynamic, so the revalidation window never applies. Cache only the catalog query.
11. **Dashboard sums every XP event row in JS (verified).** `src/app/dashboard/page.tsx:68-72` reads all of a user's `XPEvent` rows and reduces them to one integer. `XPEvent` has only `@@index([userId])`, so the `createdAt desc` sort is unindexed, while `ProgressEvent` and `AuditLog` already have composite indexes. Add `@@index([userId, createdAt])` and an aggregate port method.
12. **Lesson page refetches course, enrollment and user, and discards a JSON blob (reported).** `src/app/courses/[slug]/lessons/[lessonId]/page.tsx:107,158,170` plus `AuthorizeLessonAccess.ts:74,93,102` re-read rows the page already has. Pass the loaded course and enrollment into the authorization use case, keeping the authorization logic itself untouched.
13. **Lesson catalog over-fetches every lesson body (reported).** `PrismaLessonRepository.ts:43` has no `select`, so the `content` JSON for all 57 lessons crosses the wire to compute titles and counts. Add a summary projection.

---

## 4. P2: UI functionality and accessibility

Verified unless noted.

1. **First-run dashboard has a card that links to itself.** `src/components/student/NewUserDashboard.tsx:40` renders a "Dashboard" card pointing at `/dashboard`, and `src/app/dashboard/page.tsx:135` re-selects that same component for any student with no enrollment and no completed welcome. Clicking it reloads the identical page. Point the card at `/welcome` or add a primary tour CTA.
2. **Command palette selection is invisible to screen readers.** `src/components/ui/CommandPalette.tsx:126-128` keeps focus in the input with no `aria-activedescendant`, and the options are `<button role="option">` elements. Arrow-key navigation is the advertised primary interaction and is visual-only. Give each option an `id` and set `aria-activedescendant` on the input.
3. **Notification dropdown cannot be dismissed and unread state is color-only.** `src/components/ui/NotificationBell.tsx:129` opens a `role="dialog"` panel with no Escape handler, no outside-click handler and no focus move. Unread is only `.unread { background: var(--accent-soft) }` (`NotificationBell.module.css:94`), with no text equivalent.
4. **"Mark as Complete" has no in-flight state and stays enabled after completion.** `src/app/courses/[slug]/lessons/[lessonId]/page.tsx:330` uses `Button`, while `src/components/ui/SubmitButton.tsx:20` already implements `useFormStatus` pending handling. Progress writes are idempotent (`MarkLessonComplete.ts:75`), so this is a feedback defect, not data corruption.
5. **`/admin/users` filter controls have no accessible name.** `src/app/admin/users/page.tsx:134-145`: an input with only a placeholder and two unlabeled selects. `src/app/admin/audit-log/page.tsx:127-145` shows the correct label pattern.
6. **Admin page-number pagination is a dead control.** `src/components/astryx/AdminUsersTable.tsx:181` passes `onPageChange: () => {}` while the Astryx plugin renders real controls (`node_modules/@astryxdesign/core/src/Table/plugins/pagination/useTablePagination.tsx:229,280` wires `onChange: onPageChange` into `<Pagination>`). Same no-op in `AdminCoursesTable.tsx:145` and `AdminResourcesTable.tsx:171`. `AdminPaymentsTable.tsx:156` has the working handler to copy.
7. **"Revoke all sessions" fires on a single click.** `src/app/admin/users/[id]/page.tsx:430` uses a plain `SubmitButton`, while the sibling destructive actions at `:359` and `:451` use `ConfirmSubmitButton`. The component is already imported in that file.
8. **The public FAQ says a shipped simulator does not exist.** `src/app/faq/faqContent.ts:113` says "I haven't built a connected-account simulator yet", while `src/infra/simulator/buildSimulatorRegistry.ts:31` registers it and `/tools` lists it as graded. Copy-only fix.
9. **96 of 105 pages have no title.** Only 9 `page.tsx` files export `metadata` or `generateMetadata`, and `src/app/layout.tsx:40` sets a flat title with no `template`. Every tab and history entry reads the same. Add a template and per-page titles on learner routes first.
10. **Four admin routes have no `loading.tsx`.** Confirmed missing for `src/app/admin/announcements/` (including its `new` and `[id]/edit` children) and `src/app/admin/maintenance/`; the other 101 page directories have one.
11. **Bell and "Mark all read" are below comfortable touch targets.** `NotificationBell.module.css:11-12` is 32x32, and the mark-all control is 13px text with no padding, in the primary mobile surface.
12. **`/tools` reads the registry and discards it.** `src/app/tools/page.tsx:150` assigns `registered` and never uses it; the cards are a hardcoded array. Either derive the cards from the registry or delete the line.
13. **Eight admin list pages have no search, filter or pagination (reported).** `discount-codes`, `live-classes`, `quizzes`, `badges`, `simulators`, `certificates`, `announcements` and `capstone` render unbounded tables. The GET-filter pattern already exists on `/admin/users`.

---

## 5. P2: curriculum content

**Context that frames all of this:** the curriculum now has **57 lessons**, not the 45 that `CLAUDE.md` and `docs/audit-2026-09-23-lesson-arithmetic.md` describe. Twelve SimGrid drill lessons landed on 2026-10-05, after the arithmetic audit, so 21% of the course has never been through the figure recompute, the answer-key check or the voice pass.

Verified by me today:

1. **`6.4`'s keyed answer contradicts the lesson's own decision rule.** The lesson defines **Lower** as "confidence is high, performance is below target" (`6-bidding-lab/6.4-bid-decisions.mdx:40`) and **Investigate** as requiring a mixed signal such as high CTR with weak CVR (`:41`). The self-check asks about "40 clicks, 0 orders, ACoS undefined" and keys `answerIndex={3}`, Investigate (`:81-83`). Forty clicks is past the lesson's own 30-click learning window, so confidence is high and performance is below target, which is exactly Lower. The stem gives no CTR and no CVR, so Investigate's precondition is never met, and the only Lower option ("by 50%") is disqualified by the separate small-step rule. The question has no defensible correct answer.
2. **`9.5` contradicts itself on the click threshold.** Body `:34` says "60 clicks and 0 orders is a fact", the pitfall `:69` repeats it, but the keyed option `:75` says "wait for 30+ clicks". Pick one number.
3. **`9.5`'s explanation attribute contains unescaped double quotes.** `9-weekly-optimization/9.5-sqp-studio.mdx:77`: `explanation="... Ninety percent of "obvious" negations ..."`. The attribute terminates at the first inner quote. This is currently masked because the block never renders (see 2.3), and `SelfCheckBlocks.test.ts:41-45` reads the truncated text with a regex, so CI passes.
4. **`8.3` prints the same "Pro Tips" section twice.** `8-competitive-intelligence/8.3-competitor-benchmarking.mdx:211` and `:225` are byte-identical five-bullet lists, each with its own worksheet directive, so the `pro-tips` anchor resolves to the second copy while the first worksheet sits under a different anchor.
5. **The 12 new lessons are tested by no quiz.** `content/curriculum/quiz-questions.json` still holds 13 quizzes and 87 questions, unchanged since the audit. Note that adding a question moves a module's effective pass bar (4 questions means 3 of 4 is 75%, 5 questions means 4 of 5 is 80%).
6. **The 12 new lessons ship no worksheet artifact** while 44 of 57 lessons do, yet each still carries an `## Evidence` section promising "the artifact that proves the workflow ran end to end" with nowhere to write one.

Reported by the content sweep with line citations, not individually re-verified:

7. Two new lessons number their steps out of order (`4.5:29-33`, `11.5:29-32`).
8. `3.4` states three different sets of "facts" (`:13`, `:29`, `:48`).
9. `7.4` names three actions in the objective and four in the body (`:13` vs `:46`, `:58`); "isolate" is never defined.
10. `9.4` promises "three places pacing is set" and never lists them (`:13`).
11. Voice-guide breaches the content gate cannot see: `## Pro Tips` headings ship in `8.1:145`, `8.2:176`, `8.3:211,225` because the gate's regex appends a trailing `\b` and misses the plural, and `6.3:176` ends with an exclamation mark the guide bans outside CTAs. Renaming the headings also touches `src/domain/artifacts/worksheetEntry.ts`, which hardcodes `h2Title: "Pro Tips"`.
12. Stale counts and paths in four documents: `CLAUDE.md` and the arithmetic audit say 45 lessons, and `CURRICULUM-SYLLABUS.md` plus `docs/runbooks/simgrid-practice.md` still cite `/practice/simgrid/`.

**Still open from the 2026-09-23 audit** (re-confirmed as unresolved): the `7.1` 5-click vs `7.3` 10-click vs 30-click ladder, which the new lessons extend to a fourth rung; `2.4` vs `4.1` budget splits; `1.1:187`'s five `## Check` questions with no answer key; `0.2:38` and `8.3:311` claiming the course ends before Modules 9 to 11; Module 0 Q4 keyed on a bid mechanism taught only in Module 6; and 29 fact cards still reading "Last verified: pending content-owner review".

---

## 6. Architecture, security and test hygiene

Verified by me today:

- **Layer boundaries hold in production code.** No `next`, `@prisma/client`, `paymongo`, `resend` or `server-only` import exists in `src/domain`, `src/usecases` or `src/ports`, and no `@prisma/client` or `@/infra` import exists in `src/app` outside `__tests__`. `new PrismaClient()` appears only in `src/infra/database/prisma.ts`.
- **One boundary smell in tests:** six `src/domain/curriculum/__tests__/*.test.ts` files import `@/infra/content/NodeContentReader`. The domain test suite therefore depends on an infra adapter. Low severity, but it is the kind of dependency that later becomes a production import.
- **Payment webhook path is sound.** `src/app/api/webhooks/paymongo/route.ts` verifies the HMAC signature before parsing, records every inbound request to the webhook event log before business logic, and returns 503 without leaking the raw error.
- **Student write actions resolve identity from the session.** `saveWorksheetEntry.action.ts` rejects a mismatched `studentId` with `forbidden_actor` and passes the session id downstream; `recordRetrievalCheck.action.ts` does the same.
- **Admin mutations do audit.** 68 of 171 use case files reference the audit log. The 25 `Admin*` files that do not are all reads, except `AdminProcessRefund`, which delegates to `RefundOverride` where the audit write lives.
- **Money stays in integer minor units** (`*Minor: number`) across ports and use cases, and `Money` wraps it in the domain. One exception worth noting: the `totalRevenuePhp` loop in `src/usecases/GetAdminDashboardStats.ts` sums `order.totalMinor / 100` as floats for the revenue figure. It is display-only, but it is the one place money leaves the integer representation.
- **No `console.log` in `src`** outside an ESLint-rule test fixture, and no empty catch blocks.
- **Dead wiring confirmed:** `src/lib/toolBridge.ts` and `src/lib/glossary.ts` are imported only by their own tests, `GlossaryTermButton` has no importer, and nothing under `src/app` references `toolBridge`. Learners still get no clickable lesson-to-tool link and no glossary popover.
- **The proxy writes three headers nobody reads.** `src/proxy.ts:333-335` sets `x-amph-user-id`, `x-amph-session-id` and `x-amph-role` on the **response**, while the comment above says "attach user context to request headers for downstream use". Nothing in `src` reads them. There is no auth bypass today, precisely because they are response headers. If someone "fixes" the comment by moving them to request headers without stripping client-supplied values, that becomes an auth bypass.
- **A stale runtime comment:** `src/proxy.ts:202` says the file runs on the Edge Runtime, yet the same file performs Prisma reads for maintenance status and session revocation. Production works, so it must be running on Node. The comment should be corrected so nobody later "optimises" it into a real Edge deployment.
- **Skipped tests:** one named skip at `src/hooks/__tests__/useUnsavedChanges.test.tsx:166` ("S11: does not accumulate listeners on strict-mode double-mount"), plus two more skipped tests elsewhere in the 3 skipped reported by the run.
- **Documentation drift:** `AGENTS.md` says Vitest collects from three globs, but `vitest.config.ts` has six (it also collects `scripts/__tests__/**/*.test.ts`). `STATE.md` records 5,208 tests across 538 files; today it is 5,439 across 569.
- **Untracked root scratch files are not gitignored:** `cred-output.txt` (419 bytes), `push-pending-branches.sh`, `tmp-commit-msg-state.md`, `tmp-pr-body.md`, `tmp-restore-migrations.mjs` and two `scripts/.archive-*-2026-09-25/` directories. I scanned `cred-output.txt` for credential patterns (secret, token, password, api key, bearer, JWT, connection strings) and found none, so it looks like tool output rather than a leak. It is still one `git add -A` away from being committed under that name.
- **ESLint cannot reach content.** `eslint.config.mjs:15-21` globally ignores `**/*.md`, `**/*.mdx` and `**/*.json`, which is why the voice rule never fires on lessons and the content voice tests exist instead.

---

## 7. Quick wins (each well under 30 minutes)

1. Point the 12 lessons and 2 docs at `/practice/<file>.html`.
2. Replace the per-buyer loop in `AdminListPayments.ts:76-77` with the existing `findByIds`.
3. Add `@@index` on `Quiz.courseId`, `QuizQuestion.quizId`, `QuizOption.questionId`, plus `XPEvent(userId, createdAt)`, in one migration.
4. Wrap `PrismaQuizAttemptRepository` create and update in `$transaction` with `createMany`.
5. Swap the lesson completion `Button` for `SubmitButton` and disable it once complete.
6. Wrap "Revoke all sessions" in `ConfirmSubmitButton`.
7. Give `/admin/users` filters real labels.
8. Fix the three no-op `onPageChange` handlers, or set the plugin position to `"none"`.
9. Cache the maintenance flag in the proxy for 15 to 30 seconds.
10. Fix the FAQ line that denies the connected-account simulator exists.
11. Add `testTimeout` to `vitest.config.ts` and remove the per-test dynamic imports.
12. Fix `9.5`'s unescaped quotes and the duplicate `Pro Tips` block in `8.3`.
13. Delete the unused `registered` line in `/tools`, or derive the cards from it.

---

## 8. Checked and found fine

Code items below were verified by me. The three content items at the end come from the content sweep and were not re-verified individually.

- `src/composition/container.test.ts` is the only `*.test.ts` outside `__tests__` and `tests/`. That is deliberate: it is the test container builder, not a spec, so no test is silently uncollected.
- `buildContainer()` memoizes into a module singleton, so repeated calls per request are free.
- Session revocation is a single primary-key lookup and is correctly indexed.
- Audit-log pagination uses a real keyset cursor backed by `@@index([createdAt, id])`, and its actor emails are batch-fetched with `findByIds`.
- `PrismaModuleRepository.reorder` already uses the `$transaction` array pattern.
- No `$` or USD figure survives anywhere in `content/curriculum/**` or the quiz bank.
- `content/curriculum/public-claims.json` matches what ships: 57 lessons, per-module minutes and counts agree with lesson frontmatter, and six simulators.
- `/portfolio/export` is not a dead link; the route handler sets `Content-Disposition` correctly.
- The 12 new lessons' tool-bridge targets all map to real vendored SimGrid files; only the URL prefix is wrong.

---

## 9. Limitations

- **No rendered-UI verification.** UI and accessibility findings are source-level. I did not start the app or inspect rendered screens at desktop and mobile sizes, because a populated local database was not confirmed and the machine was saturated by the test suite. Treat the a11y items as strong leads, and confirm the top three (command palette, notification dropdown, admin pagination) in a browser before fixing.
- **Production database state is unverified.** Section 2.1 depends on `_prisma_migrations` contents and on whether `worksheet_entries` holds rows. Both need an operator query.
- **The architecture and security sweep did not return.** That lane is covered by the spot checks in section 6, which are real but not exhaustive. A dedicated pass over authorization on every server action, and over audit coverage on every admin mutation, is still worth running.
- **Verification status is marked per finding.** Items labelled verified were re-checked by me, including one empirical render test. Items labelled reported come from a sweep with line citations that I did not re-verify individually.
