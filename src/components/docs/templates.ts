import type { JSONContent } from "@tiptap/react";
import type { PreviewBlock } from "@/lib/doc-preview";

const text = (t: string, marks?: JSONContent["marks"]): JSONContent => ({ type: "text", text: t, ...(marks ? { marks } : {}) });
const p = (...parts: (string | JSONContent)[]): JSONContent => ({
  type: "paragraph",
  content: parts.length ? parts.map((x) => (typeof x === "string" ? text(x) : x)) : undefined,
});
const h = (level: 1 | 2 | 3, t: string): JSONContent => ({ type: "heading", attrs: { level }, content: [text(t)] });
const bullets = (...items: string[]): JSONContent => ({
  type: "bulletList",
  content: items.map((t) => ({ type: "listItem", content: [p(t)] })),
});
const tasks = (...items: string[]): JSONContent => ({
  type: "taskList",
  content: items.map((t) => ({ type: "taskItem", attrs: { checked: false }, content: [p(t)] })),
});
const bold = (t: string) => text(t, [{ type: "bold" }]);
const muted = (t: string) => text(t, [{ type: "italic" }]);

export interface DocTemplate {
  id: string;
  label: string;
  hint: string;
  title: string;
  content?: JSONContent;
  /** What the card shows (the same shape the document list gets from the API). */
  preview: PreviewBlock[];
}

function previewOf(content?: JSONContent): PreviewBlock[] {
  const out: PreviewBlock[] = [];
  const walk = (n: JSONContent) => {
    if (out.length >= 6) return;
    const t = (n.content ?? []).map((c) => c.text ?? "").join("");
    if (n.type === "heading") out.push({ kind: (`h${n.attrs?.level ?? 1}` as PreviewBlock["kind"]), text: t });
    else if (n.type === "paragraph" && t) out.push({ kind: "p", text: t });
    else if (n.type === "listItem" || n.type === "taskItem") {
      const first = n.content?.[0];
      out.push({ kind: "li", text: (first?.content ?? []).map((c) => c.text ?? "").join("") });
    } else (n.content ?? []).forEach(walk);
  };
  if (content) walk(content);
  return out;
}

const make = (t: Omit<DocTemplate, "preview">): DocTemplate => ({ ...t, preview: previewOf(t.content) });

export const DOC_TEMPLATES: DocTemplate[] = [
  make({ id: "blank", label: "Blank document", hint: "Start from nothing", title: "Untitled Document" }),
  make({
    id: "meeting",
    label: "Meeting notes",
    hint: "Agenda, notes, actions",
    title: "Meeting notes",
    content: {
      type: "doc",
      content: [
        h(1, "Meeting notes"),
        p(bold("Date: "), muted("today"), "   ", bold("Attendees: "), muted("who was there")),
        h(2, "Agenda"),
        bullets("First topic", "Second topic"),
        h(2, "Notes"),
        p(),
        h(2, "Action items"),
        tasks("Owner: what happens next"),
      ],
    },
  }),
  make({
    id: "brief",
    label: "Project brief",
    hint: "Goals, scope, timeline",
    title: "Project brief",
    content: {
      type: "doc",
      content: [
        h(1, "Project brief"),
        p(muted("One sentence on what this project is and why it matters.")),
        h(2, "Goals"),
        bullets("What success looks like", "How we will measure it"),
        h(2, "Scope"),
        p("What's in, and just as important, what's out."),
        h(2, "Timeline"),
        tasks("Kick-off", "First version", "Launch"),
        h(2, "Open questions"),
        p(),
      ],
    },
  }),
  make({
    id: "update",
    label: "Weekly update",
    hint: "Done, next, blockers",
    title: "Weekly update",
    content: {
      type: "doc",
      content: [
        h(1, "Weekly update"),
        h(2, "Done this week"),
        bullets("Something shipped"),
        h(2, "Next week"),
        bullets("What comes next"),
        h(2, "Blockers"),
        p(muted("Nothing in the way, or what is.")),
      ],
    },
  }),
  make({
    id: "letter",
    label: "Letter",
    hint: "A plain, formal letter",
    title: "Letter",
    content: {
      type: "doc",
      content: [
        p("Your name"),
        p("Street, City"),
        p(),
        p("Date"),
        p(),
        p("Dear ...,"),
        p("Write your letter here."),
        p(),
        p("Kind regards,"),
        p("Your name"),
      ],
    },
  }),
];
