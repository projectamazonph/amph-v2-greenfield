/**
 * Practice-link contract.
 *
 * Lessons tell learners to open a SimGrid drill by URL, for example
 * "Open AdConsole Pro at `/practice/ad-console.html`". The route at
 * src/app/practice/[...slug]/page.tsx joins the slug segments with "/"
 * and looks the result up in the SimGrid manifest by exact `file`, so a
 * path carrying an extra segment (the old `/practice/simgrid/<file>.html`
 * shape) resolves to nothing and the learner gets a 404.
 *
 * This gate reads every lesson body plus the syllabus, extracts each
 * `/practice/...` path, and asserts the route would resolve it.
 */

import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { SIMGRID_SIMULATOR_META, getSimgridSimulatorByFile } from "@/lib/simgrid/manifest";

const REPO_ROOT = resolve(__dirname, "../..");
const MODULES_DIR = join(REPO_ROOT, "content", "curriculum", "modules");
const SYLLABUS_PATH = join(REPO_ROOT, "CURRICULUM-SYLLABUS.md");

function lessonFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...lessonFiles(full));
    } else if (entry.endsWith(".mdx")) {
      out.push(full);
    }
  }
  return out;
}

const PRACTICE_PATH = /\/practice\/[^\s`"'<>)\]]+/g;

function practicePathsIn(text: string): string[] {
  return (text.match(PRACTICE_PATH) ?? []).map((raw) => raw.replace(/[.,;:]+$/, ""));
}

/** The filename the practice route derives from a /practice/... URL. */
function routeFile(path: string): string {
  return path
    .replace(/^\/practice\//, "")
    .split("/")
    .join("/");
}

describe("practice links in curriculum content", () => {
  it("resolves every /practice path in every lesson through the practice route", () => {
    const unresolved: string[] = [];
    let checked = 0;

    for (const file of lessonFiles(MODULES_DIR)) {
      const text = readFileSync(file, "utf8");
      for (const path of practicePathsIn(text)) {
        checked += 1;
        if (!getSimgridSimulatorByFile(routeFile(path))) {
          unresolved.push(`${file}: ${path}`);
        }
      }
    }

    expect(unresolved).toEqual([]);
    // Guards against a regex change that silently matches nothing.
    expect(checked).toBeGreaterThan(0);
  });

  it("resolves every /practice path in the syllabus", () => {
    const text = readFileSync(SYLLABUS_PATH, "utf8");
    const unresolved = practicePathsIn(text).filter(
      (path) => !getSimgridSimulatorByFile(routeFile(path)),
    );

    expect(unresolved).toEqual([]);
  });

  it("keeps every manifest href on the canonical /practice/<file> shape", () => {
    for (const meta of SIMGRID_SIMULATOR_META) {
      expect(meta.href).toBe(`/practice/${meta.file}`);
      expect(getSimgridSimulatorByFile(meta.file)).toBeDefined();
    }
  });
});
