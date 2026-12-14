// @ts-expect-error bun:test is supplied by the Bun test runtime.
import { describe, expect, test } from "bun:test";
import { docPreview } from "../src/lib/doc-preview";

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("docPreview", () => {
  test("headings, paragraphs, list items and quotes become blocks in order", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Title" }] },
        p("First paragraph here."),
        { type: "bulletList", content: [{ type: "listItem", content: [p("One"), { type: "bulletList", content: [{ type: "listItem", content: [p("Nested")] }] }] }] },
        { type: "blockquote", content: [p("Quoted")] },
        { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [p("Done task")] }] },
      ],
    };
    const { blocks, words } = docPreview(doc, 10);
    expect(blocks).toEqual([
      { kind: "h1", text: "Title" },
      { kind: "p", text: "First paragraph here." },
      { kind: "li", text: "One" },
      { kind: "li", text: "Nested" },
      { kind: "q", text: "Quoted" },
      { kind: "li", text: "Done task" },
    ]);
    expect(words).toBe(9);
  });

  test("stops collecting blocks at the limit but keeps counting words", () => {
    const doc = { type: "doc", content: [p("a b"), p("c d"), p("e f")] };
    const { blocks, words } = docPreview(doc, 2);
    expect(blocks.length).toBe(2);
    expect(words).toBe(6);
  });

  test("empty or odd content gives an empty preview", () => {
    expect(docPreview(null)).toEqual({ blocks: [], words: 0 });
    expect(docPreview("nope")).toEqual({ blocks: [], words: 0 });
    expect(docPreview({ type: "doc", content: [p("   ")] })).toEqual({ blocks: [], words: 0 });
  });

  test("long text is cut to the character limit", () => {
    const { blocks } = docPreview({ type: "doc", content: [p("x".repeat(500))] }, 6, 50);
    expect(blocks[0].text.length).toBe(50);
  });
});
