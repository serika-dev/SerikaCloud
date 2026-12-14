import type { SlideData, SlideElement } from "./types";

/** A look for a whole deck: solid colours and a font. No gradients. */
export interface SlideTheme {
  id: string;
  name: string;
  background: string;
  title: string;
  body: string;
  accent: string;
  /** Font for every text box ("" is the app's own, Outfit). */
  font: string;
}

export const THEMES: SlideTheme[] = [
  { id: "serika", name: "Serika", background: "#09090b", title: "#fafafa", body: "#a1a1aa", accent: "#8b5cf6", font: "" },
  { id: "violet", name: "Violet", background: "#1e1450", title: "#ffffff", body: "#c4b5fd", accent: "#a78bfa", font: "" },
  { id: "paper", name: "Paper", background: "#fafaf9", title: "#18181b", body: "#52525b", accent: "#7c3aed", font: "" },
  { id: "midnight", name: "Midnight", background: "#0b1220", title: "#f8fafc", body: "#94a3b8", accent: "#38bdf8", font: "" },
  { id: "forest", name: "Forest", background: "#0b1a13", title: "#ecfdf5", body: "#9ca3af", accent: "#34d399", font: "" },
  { id: "ember", name: "Ember", background: "#1a0f0a", title: "#fff7ed", body: "#d6b8a3", accent: "#f97316", font: "" },
  { id: "editorial", name: "Editorial", background: "#f4efe6", title: "#1c1917", body: "#57534e", accent: "#b45309", font: "Georgia, 'Times New Roman', serif" },
  { id: "mono", name: "Mono", background: "#000000", title: "#ffffff", body: "#a3a3a3", accent: "#ffffff", font: "ui-monospace, SFMono-Regular, Menlo, monospace" },
];

export function themeById(id: string | null | undefined): SlideTheme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

let seq = 0;
export const newId = () => `el_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

type Part = Omit<SlideElement, "id">;

function text(role: string, t: SlideTheme, box: [number, number, number, number], content: string, extra: Partial<SlideElement> = {}): Part {
  const isTitle = role === "title";
  const isAccent = role === "kicker" || role === "number" || role === "mark";
  return {
    type: "text",
    role,
    x: box[0],
    y: box[1],
    width: box[2],
    height: box[3],
    content,
    fontSize: 24,
    fontWeight: isTitle ? "bold" : "normal",
    fontFamily: t.font || "inherit",
    textAlign: "left",
    verticalAlign: "middle",
    color: isAccent ? t.accent : isTitle ? t.title : t.body,
    opacity: 1,
    ...extra,
  };
}

function bar(t: SlideTheme, box: [number, number, number, number]): Part {
  return { type: "shape", role: "accent", x: box[0], y: box[1], width: box[2], height: box[3], content: "", backgroundColor: t.accent, borderRadius: 2, opacity: 1 };
}

/** Ready-made slide arrangements. */
export interface SlideLayout {
  id: string;
  name: string;
  build: (t: SlideTheme) => Part[];
}

export const LAYOUTS: SlideLayout[] = [
  {
    id: "title",
    name: "Title",
    build: (t) => [
      text("title", t, [8, 30, 84, 22], "Presentation title", { fontSize: 60, textAlign: "center", verticalAlign: "bottom" }),
      bar(t, [46, 56, 8, 0.9]),
      text("subtitle", t, [14, 60, 72, 10], "A short subtitle", { fontSize: 24, textAlign: "center", verticalAlign: "top" }),
    ],
  },
  {
    id: "content",
    name: "Title and text",
    build: (t) => [
      text("title", t, [8, 9, 84, 14], "Slide title", { fontSize: 40 }),
      text("body", t, [8, 28, 84, 62], "•  First point\n•  Second point\n•  Third point", { fontSize: 24, verticalAlign: "top" }),
    ],
  },
  {
    id: "section",
    name: "Section",
    build: (t) => [
      bar(t, [8, 34, 0.9, 30]),
      text("kicker", t, [11, 34, 70, 8], "PART ONE", { fontSize: 18, fontWeight: "bold" }),
      text("title", t, [11, 42, 80, 22], "Section title", { fontSize: 56, verticalAlign: "top" }),
    ],
  },
  {
    id: "two",
    name: "Two columns",
    build: (t) => [
      text("title", t, [8, 9, 84, 14], "Compare two things", { fontSize: 40 }),
      text("kicker", t, [8, 28, 40, 7], "First", { fontSize: 22, fontWeight: "bold" }),
      text("body", t, [8, 36, 40, 54], "What makes it different, in a few lines.", { fontSize: 20, verticalAlign: "top" }),
      text("kicker", t, [52, 28, 40, 7], "Second", { fontSize: 22, fontWeight: "bold" }),
      text("body", t, [52, 36, 40, 54], "And how the other side looks.", { fontSize: 20, verticalAlign: "top" }),
    ],
  },
  {
    id: "image",
    name: "Image and text",
    build: (t) => [
      text("title", t, [6, 12, 42, 18], "A picture says it", { fontSize: 40, verticalAlign: "bottom" }),
      text("body", t, [6, 34, 42, 50], "Describe what the image shows and why it matters.", { fontSize: 22, verticalAlign: "top" }),
      { type: "image", role: "image", x: 52, y: 8, width: 42, height: 84, content: "", src: "", fit: "cover", borderRadius: 12, opacity: 1 },
    ],
  },
  {
    id: "quote",
    name: "Quote",
    build: (t) => [
      text("mark", t, [8, 10, 20, 24], "“", { fontSize: 140, fontWeight: "bold", verticalAlign: "top", fontFamily: "Georgia, serif" }),
      text("title", t, [12, 30, 76, 32], "A sentence worth remembering.", { fontSize: 44, italic: true, fontWeight: "normal" }),
      text("subtitle", t, [12, 66, 76, 8], "— Who said it", { fontSize: 22 }),
    ],
  },
  {
    id: "number",
    name: "Big number",
    build: (t) => [
      text("number", t, [8, 20, 84, 36], "90%", { fontSize: 150, fontWeight: "bold", textAlign: "center" }),
      text("body", t, [16, 60, 68, 14], "of people say this is what the number means", { fontSize: 26, textAlign: "center", verticalAlign: "top" }),
    ],
  },
  { id: "blank", name: "Blank", build: () => [] },
];

export function buildLayout(layoutId: string, theme: SlideTheme): SlideElement[] {
  const layout = LAYOUTS.find((l) => l.id === layoutId) ?? LAYOUTS[1];
  return layout.build(theme).map((p) => ({ ...p, id: newId() }));
}

/** Recolours one slide for a theme: background, text by its role, accents. Pictures stay. */
export function applyThemeToSlide(slide: SlideData, t: SlideTheme): SlideData {
  const elements = (slide.content?.elements ?? []).map((el): SlideElement => {
    if (el.type === "image") return el;
    if (el.type === "shape") return { ...el, backgroundColor: t.accent, ...(el.borderWidth ? { borderColor: t.title } : {}) };
    const role = el.role ?? ((el.fontWeight === "bold" || (el.fontSize ?? 24) >= 36) ? "title" : "body");
    const color = role === "kicker" || role === "number" || role === "mark" ? t.accent : role === "title" ? t.title : t.body;
    return { ...el, color, ...(role === "mark" ? {} : { fontFamily: t.font || "inherit" }) };
  });
  return { ...slide, background: t.background, content: { ...slide.content, elements } };
}
