import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LessonContent } from "../LessonContent";
import type { Lesson } from "@/domain/entities/Lesson";

/**
 * Regression lock for the SelfCheck rendering defect: authored
 * `<SelfCheck ... />` blocks used to reach the learner as escaped source
 * text, because react-markdown cannot parse JSX expression attributes and
 * the components map never matched the lowercased tag name. The block must
 * now render as the real interactive component.
 */
function textLesson(body: string): Lesson {
  return {
    id: "lesson-1",
    moduleId: "module-1",
    title: "Reading PPC data",
    type: "TEXT",
    content: { body },
    plannedMinutes: 10,
    displayOrder: 1,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  } as unknown as Lesson;
}

const BODY = `Intro paragraph.

<SelfCheck
  id="sc-render"
  prompt="A term has 40 clicks and 0 orders. What is the move?"
  options={["Raise it.", "Hold it.", "Lower it.", "Investigate it."]}
  answerIndex={2}
  explanation="Zero orders past the learning window means performance is below target."
/>

Closing paragraph.`;

describe("LessonContent self-check rendering", () => {
  it("renders the SelfCheck component instead of raw source", () => {
    const html = renderToStaticMarkup(
      <LessonContent lesson={textLesson(BODY)} courseSlug="ppc-foundations" />,
    );

    expect(html).toContain("Check your understanding");
    expect(html).toContain("A term has 40 clicks and 0 orders. What is the move?");
    expect(html).toContain("Lower it.");
    expect(html).not.toContain("&lt;SelfCheck");
    expect(html).not.toContain("answerIndex={2}");
  });

  it("still renders surrounding prose", () => {
    const html = renderToStaticMarkup(
      <LessonContent lesson={textLesson(BODY)} courseSlug="ppc-foundations" />,
    );

    expect(html).toContain("Intro paragraph.");
    expect(html).toContain("Closing paragraph.");
  });
});
