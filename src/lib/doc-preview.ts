/**
 * A small, plain-text look at a SerikaDocs document (TipTap JSON), for the cards on the
 * document list: the first few blocks as text, and a word count. No HTML is produced.
 */

export interface PreviewBlock {
  /** h1–h3 for headings, li for list and task items, q for quotes, p for the rest. */
  kind: "h1" | "h2" | "h3" | "p" | "li" | "q";
  text: string;
}

export interface DocPreview {
  blocks: PreviewBlock[];
  words: number;
}

interface Node {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: Node[];
}

function textOf(node: Node): string {
  if (typeof node.text === "string") return node.text;
  if (node.type === "hardBreak") return " ";
  return (node.content ?? []).map(textOf).join("");
}

function countWords(text: string): number {
  const m = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return m ? m.length : 0;
}

export function docPreview(content: unknown, maxBlocks = 6, maxChars = 160): DocPreview {
  const blocks: PreviewBlock[] = [];
  let words = 0;

  const visit = (node: Node, inQuote: boolean) => {
    if (!node || typeof node !== "object") return;
    switch (node.type) {
      case "heading":
      case "paragraph":
      case "codeBlock": {
        const text = textOf(node).replace(/\s+/g, " ").trim();
        words += countWords(text);
        if (text && blocks.length < maxBlocks) {
          const level = Number(node.attrs?.level);
          const kind: PreviewBlock["kind"] =
            node.type === "heading" ? (level === 1 ? "h1" : level === 2 ? "h2" : "h3") : inQuote ? "q" : "p";
          blocks.push({ kind, text: text.slice(0, maxChars) });
        }
        return;
      }
      case "listItem":
      case "taskItem": {
        // The item's own text, then any nested lists
        const own = (node.content ?? []).filter((c) => c.type === "paragraph");
        const text = own.map(textOf).join(" ").replace(/\s+/g, " ").trim();
        words += countWords(text);
        if (text && blocks.length < maxBlocks) blocks.push({ kind: "li", text: text.slice(0, maxChars) });
        for (const c of node.content ?? []) if (c.type !== "paragraph") visit(c, inQuote);
        return;
      }
      case "blockquote":
        for (const c of node.content ?? []) visit(c, true);
        return;
      default:
        for (const c of node.content ?? []) visit(c, inQuote);
    }
  };

  visit(content as Node, false);
  return { blocks, words };
}
