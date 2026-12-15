"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ImagePlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { boxStyle, ElementBody, justifyFor, textStyle } from "./slide-view";
import type { SlideElement } from "./types";

export type { SlideData, SlideElement } from "./types";

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const CURSOR: Record<Handle, string> = {
  nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize",
  n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize",
};

/** Snap distance, in % of the slide. */
const SNAP = 1.2;

interface Guides {
  x: number[];
  y: number[];
}

/** Finds the nearest edge/centre line within SNAP for a moving box and returns the shift. */
function snapAxis(edges: number[], targets: number[]): { delta: number; line: number | null } {
  let best = { delta: 0, line: null as number | null, dist: SNAP };
  for (const e of edges) {
    for (const t of targets) {
      const d = Math.abs(t - e);
      if (d < best.dist) best = { delta: t - e, line: t, dist: d };
    }
  }
  return { delta: best.delta, line: best.line };
}

/**
 * The slide being edited, scaled to fill the space it has. Click to select, drag to move
 * (snapping to the slide's centre and edges and to other elements), drag the handles to
 * resize (Shift keeps the shape), double-click text to type and pictures to replace them.
 *
 * Gestures (dragging, resizing, typing) are drawn from a local draft, so only the
 * canvas redraws while they run; `onCommit` gets the result once, when they end.
 * Give it `key={slideId}` so a new slide starts clean.
 */
export const SlideCanvas = memo(function SlideCanvas({
  slideId,
  background,
  elements: saved,
  selectedId,
  onSelect,
  onCommit,
  editingId,
  onEditingChange,
  onPickImage,
}: {
  slideId: string;
  background: string;
  elements: SlideElement[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** The slide id travels with the change: a commit can arrive after another slide opened. */
  onCommit: (slideId: string, elements: SlideElement[]) => void;
  editingId: string | null;
  onEditingChange: (id: string | null) => void;
  onPickImage: (elementId: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [guides, setGuides] = useState<Guides>({ x: [], y: [] });
  const [draft, setDraft] = useState<SlideElement[] | null>(null);
  const elements = draft ?? saved;

  // Fit 16:9 into whatever room the editor gives the canvas
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const fit = () => {
      const r = wrap.getBoundingClientRect();
      const pad = r.width < 640 ? 24 : 64;
      setWidth(Math.max(200, Math.floor(Math.min(r.width - pad, ((r.height - pad) * 16) / 9))));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  const startMove = (e: ReactPointerEvent, el: SlideElement) => {
    if (e.button !== 0 || editingId === el.id) return;
    e.stopPropagation();
    onSelect(el.id);
    const stage = stageRef.current?.getBoundingClientRect();
    if (!stage) return;
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    let latest = elements;
    const others = elements.filter((o) => o.id !== el.id);
    const xTargets = [0, 50, 100, ...others.flatMap((o) => [o.x, o.x + o.width / 2, o.x + o.width])];
    const yTargets = [0, 50, 100, ...others.flatMap((o) => [o.y, o.y + o.height / 2, o.y + o.height])];

    const move = (me: PointerEvent) => {
      const dx = ((me.clientX - sx) / stage.width) * 100;
      const dy = ((me.clientY - sy) / stage.height) * 100;
      if (!moved && Math.hypot(me.clientX - sx, me.clientY - sy) < 3) return;
      moved = true;
      let x = el.x + dx;
      let y = el.y + dy;
      let gx: number | null = null;
      let gy: number | null = null;
      if (!me.altKey) {
        const sxr = snapAxis([x, x + el.width / 2, x + el.width], xTargets);
        const syr = snapAxis([y, y + el.height / 2, y + el.height], yTargets);
        x += sxr.delta;
        y += syr.delta;
        gx = sxr.line;
        gy = syr.line;
      }
      x = Math.max(-el.width + 2, Math.min(98, x));
      y = Math.max(-el.height + 2, Math.min(98, y));
      setGuides({ x: gx === null ? [] : [gx], y: gy === null ? [] : [gy] });
      latest = elements.map((o) => (o.id === el.id ? { ...o, x: round(x), y: round(y) } : o));
      setDraft(latest);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setGuides({ x: [], y: [] });
      setDraft(null);
      if (moved) onCommit(slideId, latest);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const startResize = (e: ReactPointerEvent, el: SlideElement, h: Handle) => {
    e.stopPropagation();
    e.preventDefault();
    const stage = stageRef.current?.getBoundingClientRect();
    if (!stage) return;
    const sx = e.clientX;
    const sy = e.clientY;
    const ratio = el.width / el.height;
    let latest = elements;
    const move = (me: PointerEvent) => {
      const dx = ((me.clientX - sx) / stage.width) * 100;
      const dy = ((me.clientY - sy) / stage.height) * 100;
      let { x, y, width: w, height: hh } = el;
      if (h.includes("e")) w = el.width + dx;
      if (h.includes("w")) {
        w = el.width - dx;
        x = el.x + dx;
      }
      if (h.includes("s")) hh = el.height + dy;
      if (h.includes("n")) {
        hh = el.height - dy;
        y = el.y + dy;
      }
      // Shift on a corner keeps the proportions
      if (me.shiftKey && h.length === 2) {
        const byW = w / ratio;
        if (h.includes("n")) y = el.y + el.height - byW;
        hh = byW;
      }
      if (w < 3) {
        if (h.includes("w")) x = el.x + el.width - 3;
        w = 3;
      }
      if (hh < 3) {
        if (h.includes("n")) y = el.y + el.height - 3;
        hh = 3;
      }
      latest = elements.map((o) => (o.id === el.id ? { ...o, x: round(x), y: round(y), width: round(w), height: round(hh) } : o));
      setDraft(latest);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDraft(null);
      if (latest !== elements) onCommit(slideId, latest);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const scale = width / 960;

  return (
    <div
      ref={wrapRef}
      className="relative grid h-full w-full place-items-center overflow-hidden"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onSelect(null);
          onEditingChange(null);
        }
      }}
    >
      {width > 0 && (
        <div
          ref={stageRef}
          className="relative aspect-video select-none overflow-hidden rounded-[3px] shadow-[0_0_0_1px_rgba(255,255,255,0.08),0_20px_60px_-20px_rgba(0,0,0,0.8)] [container-type:inline-size]"
          style={{ width, backgroundColor: background || "#000" }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              onSelect(null);
              onEditingChange(null);
            }
          }}
        >
          {elements.map((el) => {
            const selected = el.id === selectedId;
            const editing = el.id === editingId;
            return (
              <div
                key={el.id}
                data-element={el.id}
                className={cn("group absolute", !editing && "cursor-move")}
                style={boxStyle(el)}
                onPointerDown={(e) => startMove(e, el)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (el.type === "text") onEditingChange(el.id);
                  else if (el.type === "image") onPickImage(el.id);
                }}
              >
                {editing && el.type === "text" ? (
                  <TextEditor
                    el={el}
                    onDone={(t) => {
                      if (t !== el.content) onCommit(slideId, elements.map((o) => (o.id === el.id ? { ...o, content: t } : o)));
                      onEditingChange(null);
                    }}
                  />
                ) : (
                  <ElementBody
                    el={el}
                    placeholder={
                      el.type === "text" ? (
                        <span className="opacity-40">Double-click to type</span>
                      ) : el.type === "image" ? (
                        <div className="grid h-full w-full place-items-center rounded-[0.6cqw] border-2 border-dashed border-current/30 text-[1.6cqw]" style={{ color: "rgba(255,255,255,0.45)", borderColor: "rgba(255,255,255,0.25)", backgroundColor: "rgba(255,255,255,0.03)" }}>
                          <span className="flex flex-col items-center gap-[0.8cqw]">
                            <ImagePlus className="size-[3.4cqw]" />
                            Double-click to add a picture
                          </span>
                        </div>
                      ) : null
                    }
                  />
                )}

                {/* Hover and selection outlines (kept 1px whatever the zoom) */}
                {!selected && !editing && (
                  <div className="pointer-events-none absolute inset-0 outline outline-1 outline-violet/0 transition-[outline-color] group-hover:outline-violet/60" />
                )}
                {(selected || editing) && <div className="pointer-events-none absolute inset-0 outline outline-[1.5px] outline-violet" />}
                {selected && !editing &&
                  HANDLES.map((h) => (
                    <div
                      key={h}
                      onPointerDown={(e) => startResize(e, el, h)}
                      className="absolute z-10 size-[9px] rounded-full border-[1.5px] border-violet bg-white"
                      style={{
                        cursor: CURSOR[h],
                        top: h.includes("n") ? -4.5 : h.includes("s") ? undefined : "calc(50% - 4.5px)",
                        bottom: h.includes("s") ? -4.5 : undefined,
                        left: h.includes("w") ? -4.5 : h.includes("e") ? undefined : "calc(50% - 4.5px)",
                        right: h.includes("e") ? -4.5 : undefined,
                      }}
                    />
                  ))}
              </div>
            );
          })}

          {/* Snap guides */}
          {guides.x.map((g) => (
            <div key={`gx${g}`} className="pointer-events-none absolute inset-y-0 w-px bg-[#f472b6]" style={{ left: `${g}%` }} />
          ))}
          {guides.y.map((g) => (
            <div key={`gy${g}`} className="pointer-events-none absolute inset-x-0 h-px bg-[#f472b6]" style={{ top: `${g}%` }} />
          ))}
        </div>
      )}
      <span className="sr-only">Slide at {Math.round(scale * 100)}%</span>
    </div>
  );
});

const round = (n: number) => Math.round(n * 100) / 100;

/** In-place text editing: plain text, styled exactly like the slide shows it. */
function TextEditor({ el, onDone }: { el: SlideElement; onDone: (t: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  // The typed text, kept outside the DOM: clicking elsewhere removes this box in the same
  // event, and a removed element gets no blur, so unmounting has to save it too.
  const text = useRef(el.content);
  const onDoneRef = useRef(onDone);
  useLayoutEffect(() => {
    onDoneRef.current = onDone;
  });

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.innerText = el.content;
    node.focus();
    // Select everything so typing replaces placeholder-ish text
    const range = document.createRange();
    range.selectNodeContents(node);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    return () => {
      if (done.current) return;
      done.current = true;
      onDoneRef.current(text.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone(text.current);
  };

  return (
    <div
      className="flex h-full w-full cursor-text flex-col overflow-hidden p-[0.6cqw]"
      style={{ justifyContent: justifyFor(el), backgroundColor: el.backgroundColor || undefined }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        ref={ref}
        contentEditable="plaintext-only"
        suppressContentEditableWarning
        role="textbox"
        aria-multiline
        aria-label="Slide text"
        className="min-h-[1em] outline-none"
        style={textStyle(el)}
        onInput={(e) => {
          text.current = e.currentTarget.innerText.replace(/\n$/, "");
        }}
        onBlur={finish}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) {
            e.preventDefault();
            finish();
          }
        }}
      />
    </div>
  );
}
