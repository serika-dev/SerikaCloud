"use client";

import { memo, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { SlideThumb, SlideView } from "./slide-view";
import { LAYOUTS, buildLayout, type SlideTheme } from "./themes";
import type { SlideData } from "./types";

/** The layout picker for a new slide, drawn in the deck's theme. */
export function LayoutPicker({ theme, onPick, children, side = "right", align = "end" }: {
  theme: SlideTheme;
  onPick: (layoutId: string) => void;
  children: React.ReactElement;
  side?: "right" | "bottom" | "top";
  align?: "start" | "end" | "center";
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={children} />
      <PopoverContent side={side} align={align} sideOffset={8} className="w-[26rem] gap-3 p-3">
        <p className="text-sm font-semibold">New slide</p>
        <div className="grid grid-cols-3 gap-2.5">
          {LAYOUTS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => {
                onPick(l.id);
                setOpen(false);
              }}
              className="group text-left"
            >
              <div className="overflow-hidden rounded-md border border-white/10 transition-colors group-hover:border-violet group-focus-visible:border-violet">
                <SlideView background={theme.background} elements={buildLayout(l.id, theme)} />
              </div>
              <p className="mt-1 truncate text-xs text-muted-foreground group-hover:text-foreground">{l.name}</p>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Every slide as a thumbnail. Click to open one, drag to reorder, the menu for the rest.
 * Vertical beside the canvas on wide screens, a strip under it on small ones.
 */
export const SlideSorter = memo(function SlideSorter({
  slides,
  activeIndex,
  theme,
  orientation,
  onSelect,
  onMove,
  onDuplicate,
  onDelete,
  onAdd,
}: {
  slides: SlideData[];
  activeIndex: number;
  theme: SlideTheme;
  orientation: "vertical" | "horizontal";
  onSelect: (index: number) => void;
  onMove: (from: number, to: number) => void;
  onDuplicate: (index: number) => void;
  onDelete: (index: number) => void;
  onAdd: (layoutId: string) => void;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const vertical = orientation === "vertical";

  // Keep the open slide in view
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-slide-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeIndex]);

  const addButton = (
    <LayoutPicker theme={theme} onPick={onAdd} side={vertical ? "right" : "top"} align={vertical ? "end" : "start"}>
      <button
        type="button"
        className={cn(
          "flex shrink-0 items-center justify-center gap-2 rounded-lg border border-dashed border-white/15 text-sm text-muted-foreground transition-colors hover:border-violet hover:text-foreground data-popup-open:border-violet",
          vertical ? "h-10 w-full" : "aspect-video h-full",
        )}
      >
        <Plus className="size-4" />
        {vertical && "New slide"}
      </button>
    </LayoutPicker>
  );

  return (
    <div className={cn("flex min-h-0", vertical ? "h-full flex-col" : "h-full flex-row items-stretch")}>
      <ol
        ref={listRef}
        aria-label="Slides"
        className={cn(
          "min-h-0 flex-1",
          vertical ? "space-y-1 overflow-y-auto px-3 py-3" : "flex gap-2 overflow-x-auto px-3 py-2 scrollbar-none",
        )}
        onDragOver={(e) => e.preventDefault()}
      >
        {slides.map((slide, i) => {
          const active = i === activeIndex;
          const showBefore = drag !== null && drop === i && drop !== drag && drop !== drag + 1;
          const showAfter = drag !== null && i === slides.length - 1 && drop === slides.length && drag !== slides.length - 1;
          return (
            <li
              key={slide.id}
              data-slide-index={i}
              draggable
              onDragStart={(e) => {
                setDrag(i);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", String(i));
              }}
              onDragOver={(e) => {
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                const after = vertical ? e.clientY > r.top + r.height / 2 : e.clientX > r.left + r.width / 2;
                setDrop(after ? i + 1 : i);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag !== null && drop !== null) {
                  const to = drop > drag ? drop - 1 : drop;
                  if (to !== drag) onMove(drag, to);
                }
                setDrag(null);
                setDrop(null);
              }}
              onDragEnd={() => {
                setDrag(null);
                setDrop(null);
              }}
              className={cn("group relative shrink-0", vertical ? "flex gap-2" : "h-full", drag === i && "opacity-40")}
            >
              {showBefore && <DropLine vertical={vertical} edge="before" />}
              {showAfter && <DropLine vertical={vertical} edge="after" />}
              {vertical && (
                <span className={cn("w-5 shrink-0 pt-1 text-right text-xs tabular-nums", active ? "font-semibold text-violet" : "text-muted-foreground")}>
                  {i + 1}
                </span>
              )}
              <button
                type="button"
                onClick={() => onSelect(i)}
                aria-label={`Slide ${i + 1}`}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "relative block overflow-hidden rounded-md outline-none ring-offset-2 ring-offset-background transition-shadow",
                  vertical ? "w-full" : "aspect-video h-full",
                  active ? "ring-2 ring-violet" : "ring-1 ring-white/10 hover:ring-white/30 focus-visible:ring-2 focus-visible:ring-violet/70",
                )}
              >
                <SlideThumb background={slide.background} elements={slide.content?.elements ?? EMPTY} />
                {!vertical && <span className="absolute bottom-0.5 left-1 text-[10px] font-semibold text-white/70 mix-blend-difference">{i + 1}</span>}
              </button>
              <div className={cn("absolute top-1 opacity-0 transition-opacity group-hover:opacity-100 has-[[data-popup-open]]:opacity-100", vertical ? "right-1" : "right-1")}>
                <DropdownMenu>
                  <DropdownMenuTrigger aria-label={`Slide ${i + 1} options`} className="grid size-6 place-items-center rounded bg-black/70 text-white/80 hover:text-white">
                    <MoreHorizontal className="size-3.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-44">
                    <DropdownMenuItem onClick={() => onDuplicate(i)}>
                      <Copy className="text-muted-foreground" /> Duplicate
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={i === 0} onClick={() => onMove(i, i - 1)}>
                      <ArrowUp className="text-muted-foreground" /> Move up
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={i === slides.length - 1} onClick={() => onMove(i, i + 1)}>
                      <ArrowDown className="text-muted-foreground" /> Move down
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" disabled={slides.length <= 1} onClick={() => onDelete(i)}>
                      <Trash2 /> Delete slide
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          );
        })}
      </ol>
      <div className={cn("shrink-0", vertical ? "border-t border-white/[0.06] p-3" : "border-s border-white/[0.06] py-2 pe-3 ps-2")}>{addButton}</div>
    </div>
  );
});

const EMPTY: never[] = [];

function DropLine({ vertical, edge }: { vertical: boolean; edge: "before" | "after" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute z-10 rounded-full bg-violet",
        vertical
          ? cn("left-7 right-0 h-0.5", edge === "before" ? "-top-[3px]" : "-bottom-[3px]")
          : cn("inset-y-0 w-0.5", edge === "before" ? "-left-[5px]" : "-right-[5px]"),
      )}
    />
  );
}
