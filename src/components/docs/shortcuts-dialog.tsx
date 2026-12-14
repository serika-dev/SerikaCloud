"use client";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Shortcut } from "./tool-button";

const GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: "Text",
    items: [
      ["Bold", "Mod+B"],
      ["Italic", "Mod+I"],
      ["Underline", "Mod+U"],
      ["Strikethrough", "Mod+Shift+S"],
      ["Highlight", "Mod+Shift+H"],
      ["Inline code", "Mod+E"],
      ["Link", "Mod+K"],
    ],
  },
  {
    title: "Blocks",
    items: [
      ["Text", "Mod+Alt+0"],
      ["Heading 1 / 2 / 3", "Mod+Alt+1"],
      ["Numbered list", "Mod+Shift+7"],
      ["Bulleted list", "Mod+Shift+8"],
      ["Checklist", "Mod+Shift+9"],
      ["Quote", "Mod+Shift+B"],
      ["Code block", "Mod+Alt+C"],
    ],
  },
  {
    title: "Document",
    items: [
      ["Save now", "Mod+S"],
      ["Undo", "Mod+Z"],
      ["Redo", "Mod+Shift+Z"],
      ["Print or save as PDF", "Mod+P"],
      ["Outline", "Mod+Alt+O"],
      ["This list", "Mod+/"],
    ],
  },
];

const MARKDOWN: [string, string][] = [
  ["# ", "Heading 1 (## and ### for smaller)"],
  ["- ", "Bulleted list"],
  ["1. ", "Numbered list"],
  ["[ ] ", "Checklist"],
  ["> ", "Quote"],
  ["```", "Code block"],
  ["---", "Divider"],
  ["/", "Pick any block"],
];

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto p-6 sm:max-w-3xl">
        <DialogTitle className="text-2xl font-black uppercase italic tracking-tighter">Shortcuts</DialogTitle>
        <div className="grid gap-8 md:grid-cols-3">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g.title}</h3>
              <ul className="divide-y divide-white/[0.06]">
                {g.items.map(([label, keys]) => (
                  <li key={label} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span>{label}</span>
                    <Shortcut keys={keys} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Type to format</h3>
          <ul className="grid gap-x-8 sm:grid-cols-2">
            {MARKDOWN.map(([typed, result]) => (
              <li key={typed} className="flex items-center gap-3 border-b border-white/[0.06] py-2 text-sm">
                <code className="w-12 shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-center font-mono text-xs text-violet">{typed.trim()}</code>
                <span className="text-muted-foreground">{result}</span>
              </li>
            ))}
          </ul>
        </section>
      </DialogContent>
    </Dialog>
  );
}
