// src/lib/mdx/self-check-plugin.ts
/**
 * selfCheckPlugin - remark plugin that turns authored `<SelfCheck ... />`
 * blocks into the `data-amph-block` HTML shape the lesson renderer already
 * understands.
 *
 * Why this exists: lesson bodies are rendered with react-markdown +
 * rehype-raw, which cannot parse JSX expression attributes. Every authored
 * `<SelfCheck options={[...]} answerIndex={1} />` therefore reached the
 * learner as escaped source text, and the `SelfCheck` entry in the
 * components map never matched. Converting the block in the mdast stage
 * keeps the authored syntax unchanged and makes the component render.
 *
 * Output: the paragraph (or raw html node) is replaced with
 * `<div data-amph-block="self-check" data-amph-props='{json}'></div>`,
 * where the JSON carries id, prompt, options, answerIndex and explanation.
 * The renderer parses that JSON and mounts the real component.
 */

import { visit } from "unist-util-visit";
import type { Root, Paragraph, Text, Html } from "mdast";

export interface SelfCheckAttrs {
  id: string;
  prompt: string;
  options: string[];
  answerIndex: number;
  explanation: string;
}

const SELF_CHECK_TAG = /^\s*<SelfCheck\b([\s\S]*?)\/>\s*$/;

/**
 * Scans a JSX-ish attribute list. Supports `name="value"` (including values
 * that contain unescaped quotes, which the curriculum does contain),
 * `name='value'` and `name={expression}`. Returns null when the list cannot
 * be scanned, so the caller can leave the node untouched.
 */
function scanAttributes(body: string): Record<string, string> | null {
  const attrs: Record<string, string> = {};
  let i = 0;
  const n = body.length;

  while (i < n) {
    while (i < n && /\s/.test(body[i] ?? "")) i += 1;
    if (i >= n) break;

    const nameMatch = /^[A-Za-z][\w-]*/.exec(body.slice(i));
    if (!nameMatch) return null;
    const name = nameMatch[0];
    i += name.length;

    while (i < n && /\s/.test(body[i] ?? "")) i += 1;
    if (body[i] !== "=") return null;
    i += 1;
    while (i < n && /\s/.test(body[i] ?? "")) i += 1;

    const open = body[i];

    if (open === "{") {
      let depth = 0;
      let inString: string | null = null;
      let escaped = false;
      let j = i;
      for (; j < n; j += 1) {
        const c = body[j] ?? "";
        if (inString !== null) {
          if (escaped) {
            escaped = false;
          } else if (c === "\\") {
            escaped = true;
          } else if (c === inString) {
            inString = null;
          }
          continue;
        }
        if (c === '"' || c === "'") {
          inString = c;
        } else if (c === "{") {
          depth += 1;
        } else if (c === "}") {
          depth -= 1;
          if (depth === 0) break;
        }
      }
      if (j >= n) return null;
      attrs[name] = body.slice(i + 1, j);
      i = j + 1;
      continue;
    }

    if (open === '"' || open === "'") {
      // A closing quote is only a real terminator when what follows is the
      // next attribute, the tag end, or the end of the input. That keeps
      // unescaped inner quotes from truncating the value.
      let end = -1;
      let j = i + 1;
      while (j < n) {
        const idx = body.indexOf(open, j);
        if (idx === -1) break;
        const rest = body.slice(idx + 1);
        if (/^\s*(?:[A-Za-z][\w-]*\s*=|\/?>|\s*$)/.test(rest)) {
          end = idx;
          break;
        }
        j = idx + 1;
      }
      if (end === -1) return null;
      attrs[name] = body.slice(i + 1, end);
      i = end + 1;
      continue;
    }

    return null;
  }

  return attrs;
}

/**
 * Parses the attribute body of a `<SelfCheck ... />` tag into validated
 * props. Returns null when a required attribute is missing or malformed, so
 * the plugin leaves the block alone rather than rendering a broken check.
 */
export function parseSelfCheckAttrs(body: string): SelfCheckAttrs | null {
  const raw = scanAttributes(body);
  if (!raw) return null;

  const id = raw.id?.trim() ?? "";
  const prompt = raw.prompt?.trim() ?? "";
  const explanation = raw.explanation?.trim() ?? "";
  if (id === "" || prompt === "") return null;

  let options: string[];
  try {
    // JSX allows a trailing comma; JSON.parse does not.
    const parsed: unknown = JSON.parse((raw.options ?? "").replace(/,(\s*[}\]])/g, "$1"));
    if (!Array.isArray(parsed)) return null;
    options = parsed.map((option) => String(option));
  } catch {
    return null;
  }
  if (options.length === 0) return null;

  const answerIndex = Number.parseInt(raw.answerIndex ?? "", 10);
  if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) {
    return null;
  }

  return { id, prompt, options, answerIndex, explanation };
}

function escapeAttributeValue(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function toBlockHtml(attrs: SelfCheckAttrs): string {
  const json = escapeAttributeValue(JSON.stringify(attrs));
  return `<div data-amph-block="self-check" data-amph-props='${json}'></div>`;
}

export function selfCheckPlugin() {
  return (tree: Root) => {
    visit(tree, "paragraph", (node: Paragraph, index, parent) => {
      if (!parent || index === undefined) return;
      if (node.children.length === 0) return;
      if (!node.children.every((child) => child.type === "text")) return;

      const value = node.children.map((child) => (child as Text).value).join("");
      const match = value.match(SELF_CHECK_TAG);
      if (!match) return;

      const attrs = parseSelfCheckAttrs(match[1] ?? "");
      if (!attrs) return;

      const replacement = { type: "html", value: toBlockHtml(attrs) } as unknown as Html;
      (parent.children as unknown[])[index] = replacement;
    });

    // Some bodies arrive with the tag already parsed as a raw html node.
    visit(tree, "html", (node: Html, index, parent) => {
      if (!parent || index === undefined) return;
      const match = node.value.match(SELF_CHECK_TAG);
      if (!match) return;
      const attrs = parseSelfCheckAttrs(match[1] ?? "");
      if (!attrs) return;
      (parent.children as unknown[])[index] = {
        type: "html",
        value: toBlockHtml(attrs),
      } as unknown as Html;
    });
  };
}
