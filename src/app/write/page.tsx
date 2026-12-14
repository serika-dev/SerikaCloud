"use client";

import { FileText, Plus } from "lucide-react";
import { ItemLibrary, type LibraryItem, type LibraryTemplate } from "@/components/shared/item-library";
import { DocThumb } from "@/components/docs/doc-thumb";
import { DOC_TEMPLATES } from "@/components/docs/templates";
import type { PreviewBlock } from "@/lib/doc-preview";

interface DocItem extends LibraryItem {
  preview?: PreviewBlock[];
  words?: number;
}

const templates: LibraryTemplate[] = DOC_TEMPLATES.map((t) => ({
  id: t.id,
  label: t.label,
  hint: t.hint,
  body: { title: t.title, ...(t.content ? { content: t.content } : {}) },
  preview:
    t.id === "blank" ? (
      <div className="grid h-full place-items-center bg-[#0e0e11]">
        <Plus className="size-7 text-violet" />
      </div>
    ) : (
      <DocThumb blocks={t.preview} />
    ),
}));

/** Copies a document: its title and everything in it. */
async function duplicateDoc(item: DocItem): Promise<string> {
  const res = await fetch(`/api/docs/${item.id}`);
  if (!res.ok) throw new Error();
  const doc = await res.json();
  const made = await fetch("/api/docs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: `Copy of ${doc.title}`, content: doc.content ?? undefined }),
  });
  if (!made.ok) throw new Error();
  return (await made.json()).id;
}

export default function DocsPage() {
  return (
    <ItemLibrary<DocItem>
      app="write"
      title="Documents"
      noun={{ one: "document", many: "documents" }}
      apiBase="/api/docs"
      routeBase="/write"
      newTitle="Untitled Document"
      emptyHint="Write something new, start from a template above, or import a Word file from inside a document."
      icon={<FileText />}
      templates={templates}
      duplicate={duplicateDoc}
      preview={(d) => <DocThumb blocks={d.preview} />}
      detail={(d) => (d.words ? `${d.words.toLocaleString()} ${d.words === 1 ? "word" : "words"}` : null)}
    />
  );
}
