/**
 * courses-page.test.ts — SOLID regression guard for the /courses page.
 *
 * The /courses page is an async React Server Component that fetches
 * course data via buildContainer().listCatalogCourses.execute() (STORY-014).
 * We can't use react-dom/server.renderToString directly because async server
 * components need React's special SSR pipeline (not a sync string
 * render). The meaningful test surface for the page is:
 *
 * 1. **Use case behavior** (ListCatalogCourses): covered in
 *    src/usecases/__tests__/ListCatalogCourses.test.ts
 * 2. **Container wiring**: covered in
 *    src/composition/container.test.ts
 * 3. **SOLID regression guard**: this file
 *
 * The regression guard ensures the page NEVER instantiates
 * InMemory* adapters directly. If a future refactor reverts to the
 * broken pattern (which silently produced empty catalogs), this
 * test catches it.
 *
 * TDD: this is the minimum test that locks in the bug fix from
 * Tier A. More comprehensive testing of the page is the
 * responsibility of integration tests (Playwright, future story).
 */

import { describe, it, expect } from "vitest";
import * as fs from "node:fs/promises";
import * as path from "node:path";

describe("/courses page — SOLID regression guard", () => {
  it("does NOT use InMemoryCourseRepository directly", async () => {
    const pagePath = path.resolve(process.cwd(), "src/app/courses/page.tsx");
    const source = await fs.readFile(pagePath, "utf8");
    expect(source).not.toMatch(/new\s+InMemoryCourseRepository/);
    expect(source).not.toMatch(/from\s+["']@\/infra\/repositories\/InMemoryCourseRepository/);
  });

  it("DOES use buildContainer() to access the data layer", async () => {
    const pagePath = path.resolve(process.cwd(), "src/app/courses/page.tsx");
    const source = await fs.readFile(pagePath, "utf8");
    // The page must consult the composition root
    expect(source).toMatch(/buildContainer/);
    // And the use case is dispatched through the container
    expect(source).toMatch(/listCatalogCourses\.execute/);
  });
});

describe("/courses page — student-facing copy", () => {
  // The landing FAQ is explicit: we teach agency-side PPC for VAs, not
  // Amazon FBA selling. The catalog page must mirror that positioning.
  it("does NOT describe the offering as 'Amazon FBA training' in meta or hero", async () => {
    const pagePath = path.resolve(process.cwd(), "src/app/courses/page.tsx");
    const source = await fs.readFile(pagePath, "utf8");
    expect(source).not.toMatch(/Amazon FBA training/);
    expect(source).not.toMatch(/Amazon FBA courses/);
  });

  it("DOES use Amazon PPC and agency-side positioning", async () => {
    const pagePath = path.resolve(process.cwd(), "src/app/courses/page.tsx");
    const source = await fs.readFile(pagePath, "utf8");
    expect(source).toMatch(/Amazon PPC/);
    expect(source).toMatch(/agency-side/i);
  });
});

describe("/courses page — catalog card meta line", () => {
  // Tiers with no on-demand lessons (currently Ultimate Transformation,
  // which is live-cohort only) must not display a bare "0 lessons"
  // because the marketing page promises the tier includes the Mastery
  // content plus live classes. Show the tier-appropriate label instead.
  it("does NOT render a bare '0 lessons' for live-cohort tiers", async () => {
    const pagePath = path.resolve(process.cwd(), "src/app/courses/page.tsx");
    const source = await fs.readFile(pagePath, "utf8");
    // The card meta block must branch on lessonCount > 0.
    expect(source).toMatch(/lessonCount\s*>\s*0/);
  });

  it("DOES show a 'Live cohort' style label when lessonCount is 0", async () => {
    const pagePath = path.resolve(process.cwd(), "src/app/courses/page.tsx");
    const source = await fs.readFile(pagePath, "utf8");
    expect(source).toMatch(/Live cohort/);
  });
});

describe("/courses page — dynamic rendering", () => {
  // The route reads the session (getSessionUser), so a cookies() read
  // opts it out of static generation. A `revalidate` window never
  // applied, and it claimed a freshness guarantee it did not have.
  const readPage = () =>
    fs.readFile(path.resolve(process.cwd(), "src/app/courses/page.tsx"), "utf8");

  it("does NOT export a revalidate window", async () => {
    const source = await readPage();
    expect(source).not.toMatch(/export const revalidate/);
  });

  it("documents that the route is dynamic because it reads the session", async () => {
    const source = await readPage();
    expect(source).toMatch(/DYNAMIC, not ISR/);
    expect(source).toMatch(/getSessionUser/);
  });
});

describe("/courses page — cover artwork", () => {
  it("uses the shared course-cover fallback instead of a letter placeholder", async () => {
    const pagePath = path.resolve(process.cwd(), "src/app/courses/page.tsx");
    const source = await fs.readFile(pagePath, "utf8");
    expect(source).toMatch(/CourseCover/);
    expect(source).not.toMatch(/cardImagePlaceholderLetter/);
  });
});
