"use client";

import { memo, useState, type ReactNode } from "react";
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  BringToFront,
  Check,
  Copy,
  Italic,
  Minus,
  Plus,
  SendToBack,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SlideView } from "./slide-view";
import { THEMES, type SlideTheme } from "./themes";
import type { SlideElement } from "./types";

export const SLIDE_FONTS = [
  { label: "Outfit", value: "inherit" },
  { label: "Sans", value: "ui-sans-serif, system-ui, sans-serif" },
  { label: "Serif", value: "Georgia, 'Times New Roman', serif" },
  { label: "Mono", value: "ui-monospace, SFMono-Regular, Menlo, monospace" },
  { label: "Arial", value: "Arial, sans-serif" },
  { label: "Impact", value: "Impact, sans-serif" },
  { label: "Trebuchet MS", value: "'Trebuchet MS', sans-serif" },
];

const PALETTE = [
  "#ffffff", "#e4e4e7", "#a1a1aa", "#52525b", "#18181b", "#000000",
  "#8b5cf6", "#a78bfa", "#ec4899", "#ef4444", "#f97316", "#facc15",
  "#22c55e", "#14b8a6", "#38bdf8", "#3b82f6",
];

const BACKGROUNDS = [
  "#000000", "#09090b", "#18181b", "#1e1450", "#0b1220", "#0b1a13",
  "#1a0f0a", "#3b0764", "#7c3aed", "#2563eb", "#f4efe6", "#fafaf9", "#ffffff",
];

export type ArrangeAction = "front" | "forward" | "backward" | "back";
export type AlignAction = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

/** A labelled group in the panel. */
function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="space-y-3 border-b border-white/[0.06] px-4 py-4 last:border-0">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1">{children}</div>
    </div>
  );
}

const seg = (on: boolean) =>
  cn(
    "grid h-8 min-w-8 place-items-center rounded-md px-1.5 transition-colors [&_svg]:size-4",
    on ? "bg-primary/20 text-violet" : "text-muted-foreground hover:bg-white/[0.06] hover:text-foreground",
  );

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; icon: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg border border-white/[0.08] p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" title={o.label} aria-label={o.label} aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={seg(value === o.value)}>
          {o.icon}
        </button>
      ))}
    </div>
  );
}

/** Swatches plus a custom colour. */
export function ColorPicker({ value, onChange, colors = PALETTE, extra }: { value?: string; onChange: (c: string) => void; colors?: string[]; extra?: string[] }) {
  const all = Array.from(new Set([...(extra ?? []), ...colors].map((c) => c.toLowerCase())));
  const current = (value || "").toLowerCase();
  return (
    <div className="grid grid-cols-8 gap-1.5">
      {all.map((c) => (
        <button
          key={c}
          type="button"
          title={c}
          aria-label={`Colour ${c}`}
          onClick={() => onChange(c)}
          className={cn("relative aspect-square rounded-md border transition-transform hover:scale-110", current === c ? "border-violet ring-1 ring-violet" : "border-white/15")}
          style={{ backgroundColor: c }}
        >
          {current === c && <Check className="absolute inset-0 m-auto size-3 text-white mix-blend-difference" />}
        </button>
      ))}
      <label
        title="Custom colour"
        className="relative grid aspect-square cursor-pointer place-items-center overflow-hidden rounded-md border border-dashed border-white/25 text-muted-foreground hover:text-foreground"
      >
        <Plus className="size-3.5" />
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(current) ? current : "#ffffff"} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  );
}

/** A number field that commits on Enter or blur, with steppers. */
function NumberField({ label, value, onChange, step = 1, min, max, suffix }: { label: string; value: number; onChange: (n: number) => void; step?: number; min?: number; max?: number; suffix?: string }) {
  const [draft, setDraft] = useState(String(round1(value)));
  // Follow changes made elsewhere (dragging on the canvas, undo)
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setDraft(String(round1(value)));
  }
  const commit = (n: number) => {
    if (!Number.isFinite(n)) return setDraft(String(round1(value)));
    const v = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
    onChange(v);
    setDraft(String(round1(v)));
  };
  return (
    <label className="flex h-8 items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.02] ps-2 focus-within:border-ring">
      <span className="w-3 text-[11px] font-medium text-muted-foreground">{label}</span>
      <input
        inputMode="decimal"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => commit(parseFloat(draft))}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") commit(parseFloat(draft));
          if (e.key === "ArrowUp") {
            e.preventDefault();
            commit(value + (e.shiftKey ? step * 10 : step));
          }
          if (e.key === "ArrowDown") {
            e.preventDefault();
            commit(value - (e.shiftKey ? step * 10 : step));
          }
        }}
        className="h-full w-full min-w-0 bg-transparent text-sm tabular-nums outline-none"
      />
      {suffix && <span className="pe-2 text-xs text-muted-foreground">{suffix}</span>}
    </label>
  );
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function Slider({ value, min, max, onChange, suffix }: { value: number; min: number; max: number; onChange: (n: number) => void; suffix: string }) {
  return (
    <div className="flex items-center gap-3">
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-1.5 flex-1 cursor-pointer accent-[#8b5cf6]" />
      <span className="w-11 text-right text-xs text-muted-foreground tabular-nums">
        {value}
        {suffix}
      </span>
    </div>
  );
}

/** The right-hand panel: the selected element's settings, or the slide's when nothing is selected. */
export const Inspector = memo(function Inspector({
  background,
  element,
  theme,
  onElement,
  onDelete,
  onDuplicate,
  onArrange,
  onAlign,
  onBackground,
  onTheme,
  onReplaceImage,
}: {
  background: string;
  element: SlideElement | null;
  theme: SlideTheme;
  onElement: (patch: Partial<SlideElement>, coalesce?: string) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onArrange: (a: ArrangeAction) => void;
  onAlign: (a: AlignAction) => void;
  onBackground: (c: string) => void;
  onTheme: (t: SlideTheme) => void;
  onReplaceImage: () => void;
}) {
  const themeColors = [theme.title, theme.body, theme.accent, theme.background];

  if (!element) {
    return (
      <div className="flex h-full flex-col overflow-y-auto">
        <div className="flex h-12 shrink-0 items-center border-b border-white/[0.06] px-4">
          <p className="text-sm font-semibold">Slide</p>
        </div>
        <Section title="Background">
          <ColorPicker value={background} onChange={onBackground} colors={BACKGROUNDS} extra={[theme.background]} />
        </Section>
        <Section title="Theme">
          <p className="-mt-1 text-xs text-muted-foreground">Recolours every slide. You can undo it.</p>
          <div className="grid grid-cols-2 gap-2">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onTheme(t)}
                className={cn("group text-left", "focus-visible:outline-none")}
              >
                <div className={cn("overflow-hidden rounded-md border transition-colors", theme.id === t.id ? "border-violet" : "border-white/10 group-hover:border-white/30")}>
                  <ThemeSwatch theme={t} />
                </div>
                <p className={cn("mt-1 flex items-center gap-1 text-xs", theme.id === t.id ? "text-foreground" : "text-muted-foreground")}>
                  {theme.id === t.id && <span className="size-1.5 rounded-full bg-violet" />}
                  {t.name}
                </p>
              </button>
            ))}
          </div>
        </Section>
        <div className="px-4 py-4 text-xs leading-relaxed text-muted-foreground">
          Click something on the slide to change it. Double-click text to type.
        </div>
      </div>
    );
  }

  const kind = element.type === "text" ? "Text" : element.type === "image" ? "Picture" : "Shape";

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.06] ps-4 pe-2">
        <p className="text-sm font-semibold">{kind}</p>
        <div className="flex items-center">
          <button type="button" onClick={onDuplicate} title="Duplicate" aria-label="Duplicate" className={seg(false)}>
            <Copy />
          </button>
          <button type="button" onClick={onDelete} title="Delete" aria-label="Delete" className={cn(seg(false), "hover:text-danger")}>
            <Trash2 />
          </button>
        </div>
      </div>

      {element.type === "text" && (
        <Section title="Text">
          <select
            value={element.fontFamily || "inherit"}
            onChange={(e) => onElement({ fontFamily: e.target.value })}
            aria-label="Font"
            className="h-8 w-full rounded-md border border-white/[0.08] bg-[#111114] px-2 text-sm outline-none focus:border-ring"
            style={{ fontFamily: element.fontFamily && element.fontFamily !== "inherit" ? element.fontFamily : undefined }}
          >
            {SLIDE_FONTS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2">
            <div className="flex items-center">
              <button type="button" aria-label="Smaller" onClick={() => onElement({ fontSize: Math.max(8, (element.fontSize || 24) - 2) }, "size")} className={seg(false)}>
                <Minus />
              </button>
              <div className="w-16">
                <NumberField label="" value={element.fontSize || 24} min={6} max={400} onChange={(n) => onElement({ fontSize: n })} suffix="pt" />
              </div>
              <button type="button" aria-label="Bigger" onClick={() => onElement({ fontSize: Math.min(400, (element.fontSize || 24) + 2) }, "size")} className={seg(false)}>
                <Plus />
              </button>
            </div>
            <div className="ms-auto flex">
              <button type="button" aria-label="Bold" aria-pressed={element.fontWeight === "bold"} onClick={() => onElement({ fontWeight: element.fontWeight === "bold" ? "normal" : "bold" })} className={seg(element.fontWeight === "bold")}>
                <Bold />
              </button>
              <button type="button" aria-label="Italic" aria-pressed={!!element.italic} onClick={() => onElement({ italic: !element.italic })} className={seg(!!element.italic)}>
                <Italic />
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <Segmented
              value={(element.textAlign as "left" | "center" | "right") || "center"}
              onChange={(v) => onElement({ textAlign: v })}
              options={[
                { value: "left", label: "Align left", icon: <AlignLeft /> },
                { value: "center", label: "Center", icon: <AlignCenter /> },
                { value: "right", label: "Align right", icon: <AlignRight /> },
              ]}
            />
            <Segmented
              value={element.verticalAlign || "middle"}
              onChange={(v) => onElement({ verticalAlign: v })}
              options={[
                { value: "top", label: "Top", icon: <ArrowUpToLine /> },
                { value: "middle", label: "Middle", icon: <AlignCenterVertical /> },
                { value: "bottom", label: "Bottom", icon: <ArrowDownToLine /> },
              ]}
            />
          </div>
          <p className="pt-1 text-xs text-muted-foreground">Colour</p>
          <ColorPicker value={element.color} onChange={(c) => onElement({ color: c }, "color")} extra={themeColors} />
        </Section>
      )}

      {element.type === "shape" && (
        <Section title="Shape">
          <p className="text-xs text-muted-foreground">Fill</p>
          <ColorPicker value={element.backgroundColor} onChange={(c) => onElement({ backgroundColor: c }, "fill")} extra={themeColors} />
          <p className="pt-1 text-xs text-muted-foreground">Corners</p>
          <Slider value={Math.min(element.borderRadius || 0, 120)} min={0} max={120} suffix="" onChange={(n) => onElement({ borderRadius: n }, "radius")} />
          <p className="pt-1 text-xs text-muted-foreground">Outline</p>
          <Slider value={element.borderWidth || 0} min={0} max={16} suffix="pt" onChange={(n) => onElement({ borderWidth: n }, "border")} />
          {(element.borderWidth || 0) > 0 && <ColorPicker value={element.borderColor || "#ffffff"} onChange={(c) => onElement({ borderColor: c }, "bcolor")} extra={themeColors} />}
        </Section>
      )}

      {element.type === "image" && (
        <Section title="Picture">
          <Button variant="outline" className="h-9 w-full" onClick={onReplaceImage}>
            <Upload className="size-4" />
            {element.src ? "Replace picture" : "Upload a picture"}
          </Button>
          <Row label="Fit">
            <div className="flex rounded-lg border border-white/[0.08] p-0.5 text-xs">
              {(["contain", "cover"] as const).map((f) => (
                <button key={f} type="button" onClick={() => onElement({ fit: f })} className={cn("h-7 rounded-md px-2.5", (element.fit || "contain") === f ? "bg-primary/20 text-violet" : "text-muted-foreground hover:text-foreground")}>
                  {f === "contain" ? "Whole picture" : "Fill box"}
                </button>
              ))}
            </div>
          </Row>
          <p className="pt-1 text-xs text-muted-foreground">Corners</p>
          <Slider value={Math.min(element.borderRadius || 0, 120)} min={0} max={120} suffix="" onChange={(n) => onElement({ borderRadius: n }, "radius")} />
        </Section>
      )}

      <Section title="Position">
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="X" value={element.x} onChange={(n) => onElement({ x: n })} suffix="%" />
          <NumberField label="Y" value={element.y} onChange={(n) => onElement({ y: n })} suffix="%" />
          <NumberField label="W" value={element.width} min={1} onChange={(n) => onElement({ width: n })} suffix="%" />
          <NumberField label="H" value={element.height} min={1} onChange={(n) => onElement({ height: n })} suffix="%" />
          <NumberField label="↻" value={element.rotation || 0} min={-360} max={360} onChange={(n) => onElement({ rotation: n })} suffix="°" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-y-2">
          <div className="flex">
            {([
              ["left", "Align to left edge", <AlignStartVertical key="l" />],
              ["hcenter", "Centre across", <AlignCenterVertical key="c" />],
              ["right", "Align to right edge", <AlignEndVertical key="r" />],
              ["top", "Align to top", <AlignStartHorizontal key="t" />],
              ["vcenter", "Centre up and down", <AlignCenterHorizontal key="m" />],
              ["bottom", "Align to bottom", <AlignEndHorizontal key="b" />],
            ] as [AlignAction, string, ReactNode][]).map(([a, label, icon]) => (
              <button key={a} type="button" title={label} aria-label={label} onClick={() => onAlign(a)} className={seg(false)}>
                {icon}
              </button>
            ))}
          </div>
        </div>
        <Row label="Layer">
          <button type="button" title="Bring to front" aria-label="Bring to front" onClick={() => onArrange("front")} className={seg(false)}>
            <BringToFront />
          </button>
          <button type="button" title="Send to back" aria-label="Send to back" onClick={() => onArrange("back")} className={seg(false)}>
            <SendToBack />
          </button>
        </Row>
      </Section>

      <Section title="Opacity">
        <Slider value={Math.round((element.opacity ?? 1) * 100)} min={0} max={100} suffix="%" onChange={(n) => onElement({ opacity: n / 100 }, "opacity")} />
      </Section>
    </div>
  );
});

/** A tiny title slide in a theme's colours. */
export function ThemeSwatch({ theme }: { theme: SlideTheme }) {
  return (
    <SlideView
      background={theme.background}
      elements={[
        { id: "t", type: "text", x: 10, y: 24, width: 80, height: 30, content: "Aa", fontSize: 150, fontWeight: "bold", textAlign: "left", color: theme.title, fontFamily: theme.font || "inherit" },
        { id: "b", type: "shape", x: 11, y: 62, width: 20, height: 4, content: "", backgroundColor: theme.accent, borderRadius: 8 },
        { id: "s", type: "shape", x: 11, y: 72, width: 56, height: 3, content: "", backgroundColor: theme.body, borderRadius: 8, opacity: 0.6 },
      ]}
    />
  );
}
