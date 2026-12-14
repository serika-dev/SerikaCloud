"use client";

import { Plus, Presentation } from "lucide-react";
import { ItemLibrary, type LibraryItem, type LibraryTemplate } from "@/components/shared/item-library";
import { SlideView } from "@/components/present/slide-view";
import { buildLayout, themeById } from "@/components/present/themes";
import type { SlideElement } from "@/components/present/types";

interface PresentationItem extends LibraryItem {
  _count?: { slides: number };
  slides?: { id: string; background: string; content?: { elements?: SlideElement[] } | null }[];
}

/** A themed starter deck: a title slide, then the given layouts. */
function deck(themeId: string, title: string, layouts: string[]): LibraryTemplate["after"] {
  return async (id) => {
    const t = themeById(themeId);
    const res = await fetch(`/api/present/${id}`);
    if (!res.ok) throw new Error();
    const p = await res.json();
    const first = p.slides?.[0];
    const titleEls = buildLayout("title", t).map((el) => (el.role === "title" ? { ...el, content: title } : el));
    if (first) {
      const r = await fetch(`/api/present/${id}/slides`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slideId: first.id, layout: "title", background: t.background, content: { elements: titleEls } }),
      });
      if (!r.ok) throw new Error();
    }
    for (const layout of layouts) {
      const r = await fetch(`/api/present/${id}/slides`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layout, background: t.background, content: { elements: buildLayout(layout, t) } }),
      });
      if (!r.ok) throw new Error();
    }
  };
}

const STARTERS: { id: string; label: string; hint: string; theme: string; title: string; layouts: string[] }[] = [
  { id: "pitch", label: "Pitch", hint: "Serika · 6 slides", theme: "serika", title: "The big idea", layouts: ["content", "number", "two", "quote", "section"] },
  { id: "update", label: "Team update", hint: "Midnight · 4 slides", theme: "midnight", title: "Team update", layouts: ["content", "number", "content"] },
  { id: "lesson", label: "Lesson", hint: "Paper · 5 slides", theme: "paper", title: "Today's lesson", layouts: ["section", "content", "image", "quote"] },
  { id: "story", label: "Story", hint: "Editorial · 4 slides", theme: "editorial", title: "A short story", layouts: ["image", "quote", "content"] },
];

const templates: LibraryTemplate[] = [
  {
    id: "blank",
    label: "Blank deck",
    hint: "One title slide",
    body: { title: "Untitled Presentation", theme: "serika" },
    after: deck("serika", "Untitled Presentation", []),
    preview: (
      <div className="grid h-full place-items-center bg-[#09090b]">
        <Plus className="size-7 text-violet" />
      </div>
    ),
  },
  ...STARTERS.map((s) => {
    const t = themeById(s.theme);
    const els = buildLayout("title", t).map((el) => (el.role === "title" ? { ...el, content: s.title } : el.role === "subtitle" ? { ...el, content: s.hint.split(" · ")[0] } : el));
    return {
      id: s.id,
      label: s.label,
      hint: s.hint,
      body: { title: s.title, theme: s.theme },
      after: deck(s.theme, s.title, s.layouts),
      preview: <SlideView background={t.background} elements={els} />,
    };
  }),
];

/** Copies a deck: title, theme, then every slide in order. */
async function duplicateDeck(item: PresentationItem): Promise<string> {
  const res = await fetch(`/api/present/${item.id}`);
  if (!res.ok) throw new Error();
  const src = await res.json();
  const made = await fetch("/api/present", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: `Copy of ${src.title}`, theme: src.theme }),
  });
  if (!made.ok) throw new Error();
  const copy = await made.json();
  const [first, ...rest] = src.slides ?? [];
  const firstCopy = copy.slides?.[0];
  if (first && firstCopy) {
    await fetch(`/api/present/${copy.id}/slides`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slideId: firstCopy.id, content: first.content, background: first.background, notes: first.notes, layout: first.layout }),
    });
  }
  for (const s of rest) {
    const r = await fetch(`/api/present/${copy.id}/slides`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: s.content, background: s.background, notes: s.notes, layout: s.layout }),
    });
    if (!r.ok) throw new Error();
  }
  return copy.id;
}

export default function PresentPage() {
  return (
    <ItemLibrary<PresentationItem>
      app="present"
      title="Presentations"
      noun={{ one: "presentation", many: "presentations" }}
      apiBase="/api/present"
      routeBase="/present"
      newTitle="Untitled Presentation"
      emptyHint="Start from a deck above, or make a blank one, add slides, and present it full screen."
      icon={<Presentation />}
      aspect="aspect-video"
      templates={templates}
      duplicate={duplicateDeck}
      preview={(p) => {
        const s = p.slides?.[0];
        return s ? (
          <SlideView background={s.background} elements={Array.isArray(s.content?.elements) ? s.content!.elements! : []} className="h-full" />
        ) : (
          <div className="grid h-full place-items-center bg-[#09090b]">
            <Presentation className="size-8 text-white/20" />
          </div>
        );
      }}
      detail={(p) => {
        const n = p._count?.slides ?? 0;
        return `${n} ${n === 1 ? "slide" : "slides"}`;
      }}
    />
  );
}
