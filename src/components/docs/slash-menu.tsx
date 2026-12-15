"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { Editor } from "@tiptap/react";
import { cn } from "@/lib/utils";
import { filterBlockCommands, type BlockCommand } from "./block-commands";
import { Shortcut } from "./tool-button";

interface SlashState {
  query: string;
  from: number;
  to: number;
  top: number;
  left: number;
  flip: boolean;
}

const MENU_HEIGHT = 340;

/**
 * Type "/" at the start of a line (or after a space) to pick a block: headings, lists,
 * quote, code, table, divider, image. Arrow keys move, Enter picks, Escape closes.
 * `keyRef` is called from the editor's keydown handler so the menu can take those keys.
 */
export const SlashMenu = memo(function SlashMenu({
  editor,
  keyRef,
  onImage,
}: {
  editor: Editor;
  keyRef: MutableRefObject<((e: KeyboardEvent) => boolean) | null>;
  onImage: () => void;
}) {
  const [state, setState] = useState<SlashState | null>(null);
  const [index, setIndex] = useState(0);
  const dismissed = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const query = state?.query ?? null;
  const items = useMemo(() => (query === null ? [] : filterBlockCommands(query)), [query]);

  useEffect(() => {
    const update = () => {
      const { selection } = editor.state;
      if (!selection.empty || !editor.isEditable || !editor.isFocused) return setState(null);
      const { $from } = selection;
      if ($from.parent.type.name !== "paragraph") return setState(null);
      const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "￼");
      const m = /(?:^|\s)\/([\w-]{0,20})$/.exec(before);
      if (!m) {
        dismissed.current = null;
        return setState(null);
      }
      const from = $from.pos - m[1].length - 1;
      if (dismissed.current === from) return setState(null);
      const c = editor.view.coordsAtPos($from.pos);
      const flip = c.bottom + MENU_HEIGHT + 16 > window.innerHeight;
      setState((prev) => {
        if (!prev || prev.query !== m[1]) setIndex(0);
        return { query: m[1], from, to: $from.pos, top: flip ? c.top - 8 : c.bottom + 8, left: Math.min(c.left, window.innerWidth - 300), flip };
      });
    };
    const blur = () => setTimeout(() => !editor.isDestroyed && !editor.isFocused && setState(null), 120);
    editor.on("transaction", update);
    editor.on("blur", blur);
    return () => {
      editor.off("transaction", update);
      editor.off("blur", blur);
    };
  }, [editor]);

  const pick = useCallback(
    (cmd: BlockCommand) => {
      if (!state) return;
      const chain = editor.chain().focus().deleteRange({ from: state.from, to: state.to });
      if (cmd.special === "image") {
        chain.run();
        onImage();
      } else {
        cmd.run(chain, editor).run();
      }
      setState(null);
    },
    [editor, state, onImage],
  );

  // Let the editor hand us navigation keys while open
  useEffect(() => {
    keyRef.current = (e: KeyboardEvent) => {
      if (!state) return false;
      if (e.key === "Escape") {
        dismissed.current = state.from;
        setState(null);
        return true;
      }
      if (!items.length) return false;
      if (e.key === "ArrowDown") {
        setIndex((i) => (i + 1) % items.length);
        return true;
      }
      if (e.key === "ArrowUp") {
        setIndex((i) => (i - 1 + items.length) % items.length);
        return true;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        pick(items[Math.min(index, items.length - 1)]);
        return true;
      }
      return false;
    };
    return () => {
      keyRef.current = null;
    };
  }, [keyRef, state, items, index, pick]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  if (!state || items.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="Insert a block"
      className="fixed z-50 w-72 overflow-hidden rounded-lg border border-white/10 bg-popover shadow-xl shadow-black/50 animate-in fade-in-0 zoom-in-95"
      style={{ left: state.left, ...(state.flip ? { bottom: window.innerHeight - state.top } : { top: state.top }) }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <p className="border-b border-white/[0.06] px-3 py-2 text-xs text-muted-foreground">
        {state.query ? <>Blocks matching “{state.query}”</> : "Turn this line into…"}
      </p>
      <div ref={listRef} className="max-h-72 overflow-y-auto p-1">
        {items.map((cmd, i) => (
          <button
            key={cmd.id}
            type="button"
            role="option"
            aria-selected={i === index}
            data-index={i}
            onMouseEnter={() => setIndex(i)}
            onClick={() => pick(cmd)}
            className={cn("flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left", i === index && "bg-white/[0.06]")}
          >
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-md border border-white/[0.08] bg-white/[0.03]",
                i === index ? "text-violet" : "text-muted-foreground",
              )}
            >
              <cmd.icon className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{cmd.label}</span>
              <span className="block truncate text-xs text-muted-foreground">{cmd.hint}</span>
            </span>
            {cmd.keys && i === index && <Shortcut keys={cmd.keys} className="opacity-70" />}
          </button>
        ))}
      </div>
    </div>
  );
});
