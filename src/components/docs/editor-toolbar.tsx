"use client";

import { memo, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  ChevronDown,
  Code,
  Code2,
  Columns3,
  Highlighter,
  ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  Loader2,
  Minus,
  Plus,
  Quote,
  Redo2,
  RemoveFormatting,
  Rows3,
  Strikethrough,
  Subscript,
  Superscript,
  Table as TableIcon,
  Trash2,
  Underline,
  Undo2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { pickImage, uploadImage } from "@/lib/upload-image";
import { Hint, Shortcut, ToolButton, ToolDivider, toolClass } from "./tool-button";

export const FONT_FAMILIES = [
  { label: "Outfit", value: "" },
  { label: "Sans", value: "ui-sans-serif, system-ui, sans-serif" },
  { label: "Serif", value: "Georgia, 'Times New Roman', serif" },
  { label: "Mono", value: "ui-monospace, SFMono-Regular, Menlo, monospace" },
  { label: "Arial", value: "Arial, sans-serif" },
  { label: "Times New Roman", value: "'Times New Roman', serif" },
  { label: "Verdana", value: "Verdana, sans-serif" },
  { label: "Trebuchet MS", value: "'Trebuchet MS', sans-serif" },
];

const FONT_SIZES = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64];
const DEFAULT_SIZE = 16;

const STYLES = [
  { label: "Text", level: 0, className: "text-sm", keys: "Mod+Alt+0" },
  { label: "Heading 1", level: 1, className: "text-xl font-extrabold tracking-tight", keys: "Mod+Alt+1" },
  { label: "Heading 2", level: 2, className: "text-lg font-bold tracking-tight", keys: "Mod+Alt+2" },
  { label: "Heading 3", level: 3, className: "text-base font-semibold", keys: "Mod+Alt+3" },
] as const;

/** Text colours that read on the dark page. Empty means the default. */
export const TEXT_COLORS = [
  { name: "Default", value: "" },
  { name: "Grey", value: "#a1a1aa" },
  { name: "Red", value: "#f87171" },
  { name: "Orange", value: "#fb923c" },
  { name: "Yellow", value: "#facc15" },
  { name: "Green", value: "#4ade80" },
  { name: "Teal", value: "#2dd4bf" },
  { name: "Blue", value: "#60a5fa" },
  { name: "Violet", value: "#a78bfa" },
  { name: "Pink", value: "#f472b6" },
];

export const HIGHLIGHTS = [
  { name: "None", value: "" },
  { name: "Yellow", value: "#713f12" },
  { name: "Green", value: "#14532d" },
  { name: "Blue", value: "#1e3a8a" },
  { name: "Violet", value: "#4c1d95" },
  { name: "Pink", value: "#831843" },
  { name: "Red", value: "#7f1d1d" },
  { name: "Grey", value: "#3f3f46" },
];

const ALIGNS = [
  { value: "left", label: "Align left", icon: AlignLeft, keys: "Mod+Shift+L" },
  { value: "center", label: "Center", icon: AlignCenter, keys: "Mod+Shift+E" },
  { value: "right", label: "Align right", icon: AlignRight, keys: "Mod+Shift+R" },
  { value: "justify", label: "Justify", icon: AlignJustify, keys: "Mod+Shift+J" },
] as const;

const menuTrigger = "inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-sm text-zinc-300 transition-colors hover:bg-white/[0.06] hover:text-foreground data-popup-open:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** The formatting bar above the page. `onLink` opens the link editor. */
export const EditorToolbar = memo(function EditorToolbar({ editor, onLink }: { editor: Editor; onLink: () => void }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      level: ([1, 2, 3] as const).find((l) => e.isActive("heading", { level: l })) ?? 0,
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      sup: e.isActive("superscript"),
      sub: e.isActive("subscript"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
      codeBlock: e.isActive("codeBlock"),
      table: e.isActive("table"),
      align: (ALIGNS.find((a) => e.isActive({ textAlign: a.value }))?.value ?? "left") as (typeof ALIGNS)[number]["value"],
      font: (e.getAttributes("textStyle").fontFamily as string | undefined) ?? "",
      size: (e.getAttributes("textStyle").fontSize as string | undefined) ?? "",
      color: (e.getAttributes("textStyle").color as string | undefined) ?? "",
      highlight: (e.getAttributes("highlight").color as string | undefined) ?? "",
      inList: e.isActive("listItem") || e.isActive("taskItem"),
    }),
  });

  const chain = () => editor.chain().focus();
  const listItem = editor.isActive("taskItem") ? "taskItem" : "listItem";
  const fontLabel = FONT_FAMILIES.find((f) => f.value === s.font)?.label ?? "Custom";
  const sizeNum = s.size ? parseInt(s.size, 10) || DEFAULT_SIZE : DEFAULT_SIZE;
  const setSize = (n: number) => {
    const v = Math.max(6, Math.min(120, n));
    chain().setMark("textStyle", { fontSize: v === DEFAULT_SIZE ? null : `${v}px` }).removeEmptyTextStyle().run();
  };
  const stepSize = (dir: 1 | -1) => {
    const next = dir > 0 ? FONT_SIZES.find((x) => x > sizeNum) : [...FONT_SIZES].reverse().find((x) => x < sizeNum);
    setSize(next ?? sizeNum + dir);
  };
  const AlignIcon = ALIGNS.find((a) => a.value === s.align)?.icon ?? AlignLeft;

  return (
    <TooltipProvider delay={350}>
      <div
        role="toolbar"
        aria-label="Formatting"
        className="flex h-11 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-white/[0.06] bg-background px-2 scrollbar-none print:hidden sm:px-3 lg:justify-center"
      >
        <ToolButton label="Undo" keys="Mod+Z" disabled={!s.canUndo} onClick={() => chain().undo().run()}>
          <Undo2 />
        </ToolButton>
        <ToolButton label="Redo" keys="Mod+Shift+Z" disabled={!s.canRedo} onClick={() => chain().redo().run()}>
          <Redo2 />
        </ToolButton>

        <ToolDivider />

        {/* Paragraph style */}
        <DropdownMenu>
          <Hint label="Text style">
            <DropdownMenuTrigger className={cn(menuTrigger, "w-[7.5rem] justify-between")}>
              <span className="truncate">{STYLES.find((x) => x.level === s.level)?.label}</span>
              <ChevronDown className="size-3.5 opacity-50" />
            </DropdownMenuTrigger>
          </Hint>
          <DropdownMenuContent className="w-60 p-1.5">
            {STYLES.map((st) => (
              <DropdownMenuItem
                key={st.level}
                onClick={() => (st.level === 0 ? chain().setParagraph().run() : chain().setHeading({ level: st.level }).run())}
                className="gap-2 py-1.5"
              >
                <Check className={cn("size-4", s.level === st.level ? "text-violet" : "invisible")} />
                <span className={cn("flex-1", st.className)}>{st.label}</span>
                <Shortcut keys={st.keys} className="opacity-60" />
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Font */}
        <DropdownMenu>
          <Hint label="Font">
            <DropdownMenuTrigger className={cn(menuTrigger, "hidden w-24 justify-between md:inline-flex")}>
              <span className="truncate" style={{ fontFamily: s.font || undefined }}>
                {fontLabel}
              </span>
              <ChevronDown className="size-3.5 opacity-50" />
            </DropdownMenuTrigger>
          </Hint>
          <DropdownMenuContent className="w-52 p-1.5">
            {FONT_FAMILIES.map((f) => (
              <DropdownMenuItem
                key={f.label}
                onClick={() => (f.value ? chain().setFontFamily(f.value).run() : chain().unsetFontFamily().run())}
                className="gap-2 py-1.5"
              >
                <Check className={cn("size-4", s.font === f.value ? "text-violet" : "invisible")} />
                <span style={{ fontFamily: f.value || undefined }}>{f.label}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Size */}
        <div className="hidden shrink-0 items-center md:flex">
          <ToolButton label="Smaller text" onClick={() => stepSize(-1)} className="min-w-7 px-1">
            <Minus className="!size-3.5" />
          </ToolButton>
          <DropdownMenu>
            <Hint label="Text size">
              <DropdownMenuTrigger className={cn(menuTrigger, "w-10 justify-center px-0 tabular-nums")}>{sizeNum}</DropdownMenuTrigger>
            </Hint>
            <DropdownMenuContent className="max-h-72 w-20 p-1">
              {FONT_SIZES.map((n) => (
                <DropdownMenuItem key={n} onClick={() => setSize(n)} className={cn("justify-center tabular-nums", n === sizeNum && "text-violet")}>
                  {n}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <ToolButton label="Bigger text" onClick={() => stepSize(1)} className="min-w-7 px-1">
            <Plus className="!size-3.5" />
          </ToolButton>
        </div>

        <ToolDivider />

        <ToolButton label="Bold" keys="Mod+B" active={s.bold} onClick={() => chain().toggleBold().run()}>
          <Bold />
        </ToolButton>
        <ToolButton label="Italic" keys="Mod+I" active={s.italic} onClick={() => chain().toggleItalic().run()}>
          <Italic />
        </ToolButton>
        <ToolButton label="Underline" keys="Mod+U" active={s.underline} onClick={() => chain().toggleUnderline().run()}>
          <Underline />
        </ToolButton>
        <ToolButton label="Strikethrough" keys="Mod+Shift+S" active={s.strike} onClick={() => chain().toggleStrike().run()}>
          <Strikethrough />
        </ToolButton>

        <ColorPopover
          label="Text colour"
          icon={<span className="text-[15px] font-bold leading-none">A</span>}
          swatch={s.color || "#fafafa"}
          colors={TEXT_COLORS}
          active={s.color}
          onPick={(c) => (c ? chain().setColor(c).run() : chain().unsetColor().run())}
        />
        <ColorPopover
          label="Highlight"
          keys="Mod+Shift+H"
          icon={<Highlighter />}
          swatch={s.highlight || "transparent"}
          colors={HIGHLIGHTS}
          active={s.highlight}
          onPick={(c) => (c ? chain().setHighlight({ color: c }).run() : chain().unsetHighlight().run())}
        />

        <div className="hidden shrink-0 items-center xl:flex">
          <ToolButton label="Inline code" keys="Mod+E" active={s.code} onClick={() => chain().toggleCode().run()}>
            <Code />
          </ToolButton>
          <ToolButton label="Superscript" keys="Mod+." active={s.sup} onClick={() => chain().toggleSuperscript().run()}>
            <Superscript />
          </ToolButton>
          <ToolButton label="Subscript" keys="Mod+," active={s.sub} onClick={() => chain().toggleSubscript().run()}>
            <Subscript />
          </ToolButton>
        </div>

        <ToolDivider />

        <ToolButton label="Link" keys="Mod+K" active={s.link} onClick={onLink}>
          <LinkIcon />
        </ToolButton>
        <ImagePopover editor={editor} />
        <TablePopover editor={editor} />

        <ToolDivider />

        {/* Alignment */}
        <DropdownMenu>
          <Hint label="Alignment">
            <DropdownMenuTrigger className={cn(menuTrigger, "px-1.5")}>
              <AlignIcon className="size-4" />
              <ChevronDown className="size-3 opacity-50" />
            </DropdownMenuTrigger>
          </Hint>
          <DropdownMenuContent className="w-52 p-1.5">
            {ALIGNS.map((a) => (
              <DropdownMenuItem key={a.value} onClick={() => chain().setTextAlign(a.value).run()} className="gap-2 py-1.5">
                <a.icon className={cn("size-4", s.align === a.value ? "text-violet" : "text-muted-foreground")} />
                <span className="flex-1">{a.label}</span>
                <Shortcut keys={a.keys} className="opacity-60" />
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <ToolButton label="Bulleted list" keys="Mod+Shift+8" active={s.bullet} onClick={() => chain().toggleBulletList().run()}>
          <List />
        </ToolButton>
        <ToolButton label="Numbered list" keys="Mod+Shift+7" active={s.ordered} onClick={() => chain().toggleOrderedList().run()}>
          <ListOrdered />
        </ToolButton>
        <ToolButton label="Checklist" keys="Mod+Shift+9" active={s.task} onClick={() => chain().toggleTaskList().run()}>
          <ListChecks />
        </ToolButton>
        <div className="hidden shrink-0 items-center lg:flex">
          <ToolButton label="Outdent" keys="Shift+Tab" disabled={!s.inList} onClick={() => chain().liftListItem(listItem).run()}>
            <IndentDecrease />
          </ToolButton>
          <ToolButton label="Indent" keys="Tab" disabled={!s.inList} onClick={() => chain().sinkListItem(listItem).run()}>
            <IndentIncrease />
          </ToolButton>
        </div>

        <ToolDivider />

        <ToolButton label="Quote" keys="Mod+Shift+B" active={s.quote} onClick={() => chain().toggleBlockquote().run()}>
          <Quote />
        </ToolButton>
        <ToolButton label="Code block" keys="Mod+Alt+C" active={s.codeBlock} onClick={() => chain().toggleCodeBlock().run()}>
          <Code2 />
        </ToolButton>
        <ToolButton label="Divider" onClick={() => chain().setHorizontalRule().run()}>
          <Minus />
        </ToolButton>
        <ToolButton label="Clear formatting" onClick={() => chain().unsetAllMarks().clearNodes().run()}>
          <RemoveFormatting />
        </ToolButton>

        {/* Table tools, while the cursor is in a table */}
        {s.table && (
          <>
            <ToolDivider />
            <DropdownMenu>
              <Hint label="Table">
                <DropdownMenuTrigger className={cn(menuTrigger, "text-violet")}>
                  <TableIcon className="size-4" />
                  <span className="hidden sm:inline">Table</span>
                  <ChevronDown className="size-3 opacity-60" />
                </DropdownMenuTrigger>
              </Hint>
              <DropdownMenuContent align="end" className="w-56 p-1.5">
                <DropdownMenuItem onClick={() => chain().addRowBefore().run()}>
                  <Rows3 className="text-muted-foreground" /> Row above
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => chain().addRowAfter().run()}>
                  <Rows3 className="text-muted-foreground" /> Row below
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => chain().addColumnBefore().run()}>
                  <Columns3 className="text-muted-foreground" /> Column left
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => chain().addColumnAfter().run()}>
                  <Columns3 className="text-muted-foreground" /> Column right
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => chain().toggleHeaderRow().run()}>
                  <TableIcon className="text-muted-foreground" /> Header row on/off
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => chain().mergeOrSplit().run()}>
                  <TableIcon className="text-muted-foreground" /> Merge or split cells
                </DropdownMenuItem>
                <div className="-mx-1.5 my-1 h-px bg-border" />
                <DropdownMenuItem variant="destructive" onClick={() => chain().deleteRow().run()}>
                  <Trash2 /> Delete row
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => chain().deleteColumn().run()}>
                  <Trash2 /> Delete column
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => chain().deleteTable().run()}>
                  <Trash2 /> Delete table
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>
    </TooltipProvider>
  );
});

function ColorPopover({
  label,
  keys,
  icon,
  swatch,
  colors,
  active,
  onPick,
}: {
  label: string;
  keys?: string;
  icon: React.ReactNode;
  swatch: string;
  colors: { name: string; value: string }[];
  active: string;
  onPick: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Hint label={label} keys={keys}>
        <PopoverTrigger className={cn(toolClass(), "relative flex-col gap-0 data-popup-open:bg-white/[0.06]")} aria-label={label}>
          <span className="grid h-4 place-items-center">{icon}</span>
          <span
            className="mt-0.5 h-[3px] w-4 rounded-full border border-white/10"
            style={{ backgroundColor: swatch === "transparent" ? undefined : swatch }}
          />
        </PopoverTrigger>
      </Hint>
      <PopoverContent align="start" className="w-auto gap-2 p-3" initialFocus={false}>
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <div className="grid grid-cols-5 gap-1.5">
          {colors.map((c) => (
            <button
              key={c.name}
              type="button"
              title={c.name}
              aria-label={c.name}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onPick(c.value);
                setOpen(false);
              }}
              className={cn(
                "relative grid size-8 place-items-center rounded-md border transition-colors",
                active === c.value ? "border-violet" : "border-white/10 hover:border-white/30",
              )}
              style={{ backgroundColor: c.value && label !== "Text colour" ? c.value : undefined }}
            >
              {label === "Text colour" ? (
                <span className="text-sm font-bold" style={{ color: c.value || "#fafafa" }}>
                  A
                </span>
              ) : (
                !c.value && <span className="h-px w-5 rotate-45 bg-white/40" />
              )}
              {active === c.value && <Check className="absolute -right-1 -top-1 size-3 rounded-full bg-primary p-px text-white" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ImagePopover({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [uploading, setUploading] = useState(false);

  const insert = (src: string) => {
    editor.chain().focus().setImage({ src }).run();
    setOpen(false);
    setUrl("");
  };

  const upload = async () => {
    const file = await pickImage();
    if (!file) return;
    setUploading(true);
    try {
      insert(await uploadImage(file));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Hint label="Image">
        <PopoverTrigger className={cn(toolClass(), "data-popup-open:bg-white/[0.06]")} aria-label="Image">
          <ImageIcon />
        </PopoverTrigger>
      </Hint>
      <PopoverContent align="start" className="w-80 gap-3 p-3">
        <p className="text-sm font-semibold">Add an image</p>
        <Button onClick={upload} disabled={uploading} className="h-9 w-full">
          {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
          Upload from your computer
        </Button>
        <p className="text-center text-xs text-muted-foreground">or paste a link</p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = url.trim();
            if (/^https:\/\//i.test(v)) insert(v);
            else toast.error("Use an https:// link to an image");
          }}
        >
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className="h-9" />
          <Button type="submit" variant="outline" className="h-9">
            Add
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function TablePopover({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState<[number, number]>([0, 0]);
  const N = 8;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Hint label="Table">
        <PopoverTrigger className={cn(toolClass(), "data-popup-open:bg-white/[0.06]")} aria-label="Insert table">
          <TableIcon />
        </PopoverTrigger>
      </Hint>
      <PopoverContent align="start" className="w-auto gap-2 p-3" initialFocus={false}>
        <p className="text-xs font-medium text-muted-foreground">
          {hover[0] ? `${hover[1]} × ${hover[0]} table` : "Pick a size"}
        </p>
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${N}, 1fr)` }} onMouseLeave={() => setHover([0, 0])}>
          {Array.from({ length: N * N }).map((_, i) => {
            const r = Math.floor(i / N) + 1;
            const c = (i % N) + 1;
            const on = r <= hover[0] && c <= hover[1];
            return (
              <button
                key={i}
                type="button"
                aria-label={`${c} by ${r}`}
                onMouseEnter={() => setHover([r, c])}
                onFocus={() => setHover([r, c])}
                onClick={() => {
                  editor.chain().focus().insertTable({ rows: r, cols: c, withHeaderRow: r > 1 }).run();
                  setOpen(false);
                }}
                className={cn("size-5 rounded-[3px] border transition-colors", on ? "border-violet bg-primary/30" : "border-white/10 bg-white/[0.02]")}
              />
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
