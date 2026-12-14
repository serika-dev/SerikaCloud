"use client";

import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import { documentExtensions } from "./extensions";

/** A SerikaDocs document, read only. */
export function DocumentViewer({ content }: { content: JSONContent | null }) {
  const editor = useEditor({
    extensions: documentExtensions(),
    content: content || undefined,
    editable: false,
    immediatelyRender: false,
    editorProps: { attributes: { class: "prose prose-zinc prose-invert max-w-none focus:outline-none" } },
  });
  return <EditorContent editor={editor} />;
}
