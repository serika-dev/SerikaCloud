"use client";

import { memo } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface Heading {
  level: number;
  text: string;
  pos: number;
}

/** The document's headings as a list to jump between. */
export const DocOutline = memo(function DocOutline({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const { headings, current } = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const list: Heading[] = [];
      e.state.doc.descendants((node, pos) => {
        if (node.type.name === "heading") {
          list.push({ level: Number(node.attrs.level) || 1, text: node.textContent.trim(), pos });
          return false;
        }
        return node.isBlock && node.type.name !== "paragraph";
      });
      const at = e.state.selection.from;
      let cur = -1;
      list.forEach((h, i) => {
        if (h.pos <= at) cur = i;
      });
      return { headings: list, current: cur };
    },
  });

  const jump = (h: Heading) => {
    editor.chain().focus().setTextSelection(h.pos + 1).run();
    const dom = editor.view.nodeDOM(h.pos);
    if (dom instanceof HTMLElement) dom.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <aside aria-label="Outline" className="flex w-64 shrink-0 flex-col border-e border-white/[0.06] bg-background print:hidden">
      <div className="flex h-11 items-center justify-between px-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Outline</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close outline"
          className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 pb-6">
        {headings.length === 0 ? (
          <p className="px-2 py-2 text-sm leading-relaxed text-muted-foreground">
            Headings you add show up here. Type <span className="font-mono text-foreground">#</span> and a space to start one.
          </p>
        ) : (
          <ul className="space-y-px">
            {headings.map((h, i) => (
              <li key={`${h.pos}-${i}`}>
                <button
                  type="button"
                  onClick={() => jump(h)}
                  className={cn(
                    "relative w-full truncate rounded-md py-1.5 pe-2 text-left text-sm transition-colors hover:bg-white/[0.04]",
                    h.level === 1 ? "ps-3 font-semibold" : h.level === 2 ? "ps-6" : "ps-9 text-[13px]",
                    i === current ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {i === current && <span className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-violet" />}
                  {h.text || <span className="italic opacity-60">Untitled heading</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </nav>
    </aside>
  );
});
