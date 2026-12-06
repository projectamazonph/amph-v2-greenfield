/**
 * Self-check block contract.
 *
 * The lesson renderer turns an authored `<SelfCheck ... />` block into a
 * real component through `parseSelfCheckAttrs`. When that parse returns
 * null the plugin leaves the node untouched and the learner reads raw
 * source instead of a retrieval check, which is how all 26 blocks were
 * invisible before the plugin existed. `SelfCheckBlocks.test.ts` in
 * `src/domain/curriculum/__tests__` validates the source attributes with
 * a regex and cannot see a malformed value, so this gate runs the real
 * parser over every authored block.
 */

import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseSelfCheckAttrs } from "@/lib/mdx/self-check-plugin";

const MODULES_DIR = resolve(__dirname, "../../content/curriculum/modules");
const SELF_CHECK_TAG = /<SelfCheck\b([\s\S]*?)\/>/g;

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

describe("authored self-check blocks", () => {
  it("parse into valid props with the renderer's own parser", () => {
    const unparsed: string[] = [];
    let total = 0;

    for (const file of lessonFiles(MODULES_DIR)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(SELF_CHECK_TAG)) {
        total += 1;
        if (!parseSelfCheckAttrs(match[1] ?? "")) {
          unparsed.push(`${file}: ${(match[0] ?? "").slice(0, 80)}`);
        }
      }
    }

    expect(unparsed).toEqual([]);
    // Guards against a regex change that silently matches nothing.
    expect(total).toBeGreaterThan(0);
  });

  it("use a unique id per block", () => {
    const seen = new Map<string, string>();
    const duplicates: string[] = [];

    for (const file of lessonFiles(MODULES_DIR)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(SELF_CHECK_TAG)) {
        const attrs = parseSelfCheckAttrs(match[1] ?? "");
        if (!attrs) continue;
        const previous = seen.get(attrs.id);
        if (previous) {
          duplicates.push(`${attrs.id} in ${previous} and ${file}`);
        } else {
          seen.set(attrs.id, file);
        }
      }
    }

    expect(duplicates).toEqual([]);
  });
});
