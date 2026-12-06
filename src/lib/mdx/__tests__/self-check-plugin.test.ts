import { describe, expect, it } from "vitest";
import { unified } from "unified";
import remarkParse from "remark-parse";
import { parseSelfCheckAttrs, selfCheckPlugin } from "../self-check-plugin";

function transform(markdown: string): { type: string; value?: string }[] {
  const processor = unified().use(remarkParse).use(selfCheckPlugin);
  const tree = processor.parse(markdown);
  const out = processor.runSync(tree);
  const nodes: { type: string; value?: string }[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const n = node as { type?: string; value?: string; children?: unknown[] };
    if (typeof n.type === "string") nodes.push({ type: n.type, value: n.value });
    for (const child of n.children ?? []) walk(child);
  };
  walk(out);
  return nodes;
}

const BLOCK = `<SelfCheck
  id="sc-1"
  prompt="A term has 40 clicks and 0 orders. What is the move?"
  options={["Raise it.", "Hold it.", "Lower it.", "Investigate it."]}
  answerIndex={2}
  explanation="Zero orders past the learning window means performance is below target."
/>`;

describe("parseSelfCheckAttrs", () => {
  it("parses a well-formed block", () => {
    const attrs = parseSelfCheckAttrs(
      ' id="sc-1" prompt="Q?" options={["A","B"]} answerIndex={1} explanation="Because." ',
    );
    expect(attrs).toEqual({
      id: "sc-1",
      prompt: "Q?",
      options: ["A", "B"],
      answerIndex: 1,
      explanation: "Because.",
    });
  });

  it("keeps unescaped inner quotes inside a quoted attribute", () => {
    const attrs = parseSelfCheckAttrs(
      ' id="sc-2" prompt="Q?" options={["A","B"]} answerIndex={0} explanation="Ninety percent of "obvious" calls are wrong." ',
    );
    expect(attrs?.explanation).toBe('Ninety percent of "obvious" calls are wrong.');
  });

  it("tolerates a trailing comma in the options array", () => {
    const attrs = parseSelfCheckAttrs(' id="a" prompt="b" options={["A","B",]} answerIndex={0} ');
    expect(attrs?.options).toEqual(["A", "B"]);
  });

  it("returns null when a required attribute is missing", () => {
    expect(parseSelfCheckAttrs(' prompt="Q?" options={["A"]} answerIndex={0} ')).toBeNull();
  });

  it("returns null when answerIndex is out of range", () => {
    expect(
      parseSelfCheckAttrs(' id="a" prompt="b" options={["A","B"]} answerIndex={5} '),
    ).toBeNull();
  });

  it("returns null when options is not an array", () => {
    expect(parseSelfCheckAttrs(' id="a" prompt="b" options={"A"} answerIndex={0} ')).toBeNull();
  });
});

describe("selfCheckPlugin", () => {
  it("replaces an authored SelfCheck paragraph with a data-amph-block node", () => {
    const nodes = transform(BLOCK);
    const html = nodes.find((n) => n.type === "html");
    expect(html?.value).toContain('data-amph-block="self-check"');
    expect(html?.value).toContain("data-amph-props=");
    expect(html?.value).toContain("sc-1");
  });

  it("leaves ordinary paragraphs untouched", () => {
    const nodes = transform("Just a paragraph with <SelfCheck in prose.");
    expect(nodes.some((n) => n.type === "html" && (n.value ?? "").includes("self-check"))).toBe(
      false,
    );
  });

  it("leaves a malformed block untouched rather than emitting a broken check", () => {
    const nodes = transform('<SelfCheck id="x" prompt="Q?" options={["A"]} />');
    expect(nodes.some((n) => n.type === "html" && (n.value ?? "").includes("self-check"))).toBe(
      false,
    );
  });
});
