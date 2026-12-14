import type { Editor } from "@tiptap/react";
import type { ChainedCommands } from "@tiptap/core";
import {
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  ImageIcon,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Table,
  type LucideIcon,
} from "lucide-react";

/** A kind of block you can turn the current line into or insert: for the "/" menu. */
export interface BlockCommand {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  /** Extra words that find it when typed after "/". */
  aliases: string[];
  keys?: string;
  run: (chain: ChainedCommands, editor: Editor) => ChainedCommands;
  /** Needs more input first (handled by the caller). */
  special?: "image";
}

export const BLOCK_COMMANDS: BlockCommand[] = [
  { id: "p", label: "Text", hint: "Plain paragraph", icon: Pilcrow, aliases: ["paragraph", "normal", "body"], keys: "Mod+Alt+0", run: (c) => c.setParagraph() },
  { id: "h1", label: "Heading 1", hint: "Big section title", icon: Heading1, aliases: ["title", "h1", "#"], keys: "Mod+Alt+1", run: (c) => c.setHeading({ level: 1 }) },
  { id: "h2", label: "Heading 2", hint: "Medium section title", icon: Heading2, aliases: ["subtitle", "h2", "##"], keys: "Mod+Alt+2", run: (c) => c.setHeading({ level: 2 }) },
  { id: "h3", label: "Heading 3", hint: "Small section title", icon: Heading3, aliases: ["h3", "###"], keys: "Mod+Alt+3", run: (c) => c.setHeading({ level: 3 }) },
  { id: "ul", label: "Bulleted list", hint: "A simple list", icon: List, aliases: ["bullet", "unordered", "ul", "-"], keys: "Mod+Shift+8", run: (c) => c.toggleBulletList() },
  { id: "ol", label: "Numbered list", hint: "A list in order", icon: ListOrdered, aliases: ["ordered", "number", "ol", "1."], keys: "Mod+Shift+7", run: (c) => c.toggleOrderedList() },
  { id: "todo", label: "Checklist", hint: "Things to tick off", icon: CheckSquare, aliases: ["todo", "task", "checkbox", "[]"], keys: "Mod+Shift+9", run: (c) => c.toggleTaskList() },
  { id: "quote", label: "Quote", hint: "Set a passage apart", icon: Quote, aliases: ["blockquote", "citation", ">"], keys: "Mod+Shift+B", run: (c) => c.toggleBlockquote() },
  { id: "code", label: "Code block", hint: "Code with highlighting", icon: Code2, aliases: ["code", "pre", "snippet", "```"], keys: "Mod+Alt+C", run: (c) => c.toggleCodeBlock() },
  { id: "table", label: "Table", hint: "Three by three to start", icon: Table, aliases: ["grid", "rows", "columns"], run: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }) },
  { id: "hr", label: "Divider", hint: "A line between sections", icon: Minus, aliases: ["hr", "rule", "line", "separator", "---"], run: (c) => c.setHorizontalRule() },
  { id: "image", label: "Image", hint: "Upload or link a picture", icon: ImageIcon, aliases: ["picture", "photo", "img"], run: (c) => c, special: "image" },
];

export function filterBlockCommands(query: string): BlockCommand[] {
  const q = query.trim().toLowerCase();
  if (!q) return BLOCK_COMMANDS;
  return BLOCK_COMMANDS.filter(
    (cmd) => cmd.label.toLowerCase().includes(q) || cmd.aliases.some((a) => a.toLowerCase().startsWith(q)),
  );
}
