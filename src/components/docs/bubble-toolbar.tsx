"use client";

import { memo } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Bold, Code, Highlighter, Italic, Link as LinkIcon, Strikethrough, Underline } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ToolButton, ToolDivider } from "./tool-button";
import { HIGHLIGHTS } from "./editor-toolbar";

/** A small bar over selected text with the formatting people reach for most. */
export const BubbleToolbar = memo(function BubbleToolbar({ editor, onLink }: { editor: Editor; onLink: () => void }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      highlight: e.isActive("highlight"),
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
    }),
  });
  const chain = () => editor.chain().focus();

  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: "top", offset: 8 }}
      shouldShow={({ editor: e, state }) => {
        const { selection } = state;
        if (selection.empty || !e.isEditable) return false;
        if (e.isActive("codeBlock") || e.isActive("image")) return false;
        // Text selections only (not a selected table cell block or node)
        return state.doc.textBetween(selection.from, selection.to).trim().length > 0;
      }}
      className="z-40"
    >
      <TooltipProvider delay={400}>
        <div className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-popover p-1 shadow-xl shadow-black/50 print:hidden">
          <ToolButton label="Heading 1" keys="Mod+Alt+1" active={s.h1} onClick={() => chain().toggleHeading({ level: 1 }).run()} className="px-1.5 text-xs font-bold">
            H1
          </ToolButton>
          <ToolButton label="Heading 2" keys="Mod+Alt+2" active={s.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()} className="px-1.5 text-xs font-bold">
            H2
          </ToolButton>
          <ToolDivider className="mx-0.5" />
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
          <ToolButton label="Inline code" keys="Mod+E" active={s.code} onClick={() => chain().toggleCode().run()}>
            <Code />
          </ToolButton>
          <ToolButton
            label="Highlight"
            keys="Mod+Shift+H"
            active={s.highlight}
            onClick={() => (s.highlight ? chain().unsetHighlight().run() : chain().setHighlight({ color: HIGHLIGHTS[1].value }).run())}
          >
            <Highlighter />
          </ToolButton>
          <ToolDivider className="mx-0.5" />
          <ToolButton label="Link" keys="Mod+K" active={s.link} onClick={onLink}>
            <LinkIcon />
          </ToolButton>
        </div>
      </TooltipProvider>
    </BubbleMenu>
  );
});
