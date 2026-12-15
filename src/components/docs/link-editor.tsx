"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { Check, ExternalLink, Link2Off } from "lucide-react";
import { cn } from "@/lib/utils";

/** Adds a scheme to bare addresses ("serika.moe" → "https://serika.moe"). */
export function normalizeHref(raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  if (/^(https?:|mailto:|tel:|\/|#)/i.test(v)) return v;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return `mailto:${v}`;
  return `https://${v}`;
}

/**
 * A small panel under the selection to add, change, open or remove a link.
 * Opened from the toolbar, the selection bubble or Mod+K.
 */
export const LinkEditor = memo(function LinkEditor({ editor, open, onClose }: { editor: Editor; open: boolean; onClose: () => void }) {
  const [value, setValue] = useState("");
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const existing = open ? ((editor.getAttributes("link").href as string | undefined) ?? "") : "";

  useLayoutEffect(() => {
    if (!open) return;
    if (editor.isActive("link")) editor.chain().extendMarkRange("link").run();
    const { from, to } = editor.state.selection;
    const a = editor.view.coordsAtPos(from);
    const b = editor.view.coordsAtPos(to);
    const width = 340;
    const left = Math.max(12, Math.min(a.left, window.innerWidth - width - 12));
    const below = b.bottom + 10;
    // Measuring the selection on screen has to happen after layout
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPos({ top: below + 60 > window.innerHeight ? a.top - 58 : below, left });
    setValue((editor.getAttributes("link").href as string | undefined) ?? "");
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [open, editor]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, onClose]);

  if (!open || !pos) return null;

  const apply = () => {
    const href = normalizeHref(value);
    if (!href) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else if (editor.state.selection.empty && !editor.isActive("link")) {
      editor
        .chain()
        .focus()
        .insertContent({ type: "text", text: value.trim(), marks: [{ type: "link", attrs: { href } }] })
        .run();
    } else {
      editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    }
    onClose();
  };

  const iconBtn =
    "grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground";

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Link"
      className="fixed z-50 flex w-[340px] items-center gap-1 rounded-lg border border-white/10 bg-popover p-1.5 shadow-xl shadow-black/50 animate-in fade-in-0 zoom-in-95"
      style={{ top: pos.top, left: pos.left }}
    >
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            apply();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
            editor.commands.focus();
          }
        }}
        placeholder="Paste or type a link"
        aria-label="Link address"
        className="h-8 min-w-0 flex-1 rounded-md bg-white/[0.04] px-2.5 text-sm outline-none placeholder:text-muted-foreground focus:bg-white/[0.06]"
      />
      <button type="button" onClick={apply} aria-label="Apply link" title="Apply" className={cn(iconBtn, "text-violet hover:text-violet")}>
        <Check className="size-4" />
      </button>
      {existing && (
        <>
          <a href={existing} target="_blank" rel="noopener noreferrer" aria-label="Open link" title="Open" className={iconBtn}>
            <ExternalLink className="size-4" />
          </a>
          <button
            type="button"
            aria-label="Remove link"
            title="Remove link"
            onClick={() => {
              editor.chain().focus().extendMarkRange("link").unsetLink().run();
              onClose();
            }}
            className={cn(iconBtn, "hover:text-danger")}
          >
            <Link2Off className="size-4" />
          </button>
        </>
      )}
    </div>
  );
});
