"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import {
  Download,
  FileDown,
  Keyboard,
  ListTree,
  MoreHorizontal,
  Printer,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { SaveStatus, type SaveState } from "@/components/brand";
import { SuiteTopBar } from "@/components/layout/suite-top-bar";
import { SharePopover } from "@/components/shared/share-popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { pickImage, uploadImage } from "@/lib/upload-image";
import { documentExtensions } from "./extensions";
import { EditorToolbar } from "./editor-toolbar";
import { BubbleToolbar } from "./bubble-toolbar";
import { LinkEditor } from "./link-editor";
import { SlashMenu } from "./slash-menu";
import { DocOutline } from "./doc-outline";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { Hint, Shortcut } from "./tool-button";

interface DocumentEditorProps {
  documentId: string;
  title: string;
  onTitleChange: (title: string) => void;
  initialContent: any;
  initialShareId?: string | null;
  onSave: (content: any) => void | Promise<void>;
  /** A request is on its way to the server. */
  saving: boolean;
  /** The last save failed. */
  saveFailed: boolean;
}

const OUTLINE_PREF = "serika:write:outline";

export function DocumentEditor({
  documentId,
  title,
  onTitleChange,
  initialContent,
  initialShareId,
  onSave,
  saving,
  saveFailed,
}: DocumentEditorProps) {
  const saveTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  const importRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const [shareId, setShareId] = useState<string | null>(initialShareId || null);
  const [dirty, setDirtyState] = useState(false);
  // Only touch React state when "dirty" actually flips, not on every keystroke
  const dirtyRef = useRef(false);
  const setDirty = useCallback((v: boolean) => {
    if (dirtyRef.current === v) return;
    dirtyRef.current = v;
    setDirtyState(v);
  }, []);
  const [linkOpen, setLinkOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const slashKeyRef = useRef<((e: KeyboardEvent) => boolean) | null>(null);

  // Always call the latest onSave (the editor's onUpdate handler is long-lived)
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const pendingContent = useRef<any>(undefined);

  const debouncedSave = useCallback((content: any) => {
    pendingContent.current = content;
    setDirty(true);
    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    saveTimeout.current = setTimeout(() => {
      saveTimeout.current = undefined;
      const latest = pendingContent.current;
      pendingContent.current = undefined;
      setDirty(false);
      if (latest !== undefined) onSaveRef.current(latest);
    }, 800);
  }, [setDirty]);

  // Send any debounced change right away (before export/import/navigation)
  const flushSave = useCallback(() => {
    if (saveTimeout.current) {
      clearTimeout(saveTimeout.current);
      saveTimeout.current = undefined;
    }
    const latest = pendingContent.current;
    pendingContent.current = undefined;
    setDirty(false);
    return latest !== undefined ? onSaveRef.current(latest) : undefined;
  }, [setDirty]);

  // Don't lose the last second of typing when leaving the page
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingContent.current !== undefined) {
        flushSave();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      flushSave();
    };
  }, [flushSave]);

  // Pictures pasted or dropped into the page are uploaded, then placed
  const editorRef = useRef<Editor | null>(null);
  const insertImages = useCallback(async (files: File[], at?: number) => {
    for (const file of files) {
      const id = toast.loading(`Uploading ${file.name || "image"}`);
      try {
        const src = await uploadImage(file);
        const ed = editorRef.current;
        if (!ed) return;
        const chain = ed.chain().focus();
        (at !== undefined ? chain.insertContentAt(at, { type: "image", attrs: { src } }) : chain.setImage({ src })).run();
        toast.dismiss(id);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Upload failed", { id });
      }
    }
  }, []);

  // Built once: TipTap calls editor.setOptions() whenever these differ between renders
  const extensions = useMemo(() => documentExtensions({ placeholder: "Start writing, or type / for headings, lists, tables and more" }), []);
  const editorProps = useMemo(
    () => ({
      attributes: {
        class: "doc-content focus:outline-none",
        spellcheck: "true",
        "aria-label": "Document",
      },
      handleKeyDown: (_view, event) => slashKeyRef.current?.(event) ?? false,
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
        if (!files.length) return false;
        void insertImages(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) => f.type.startsWith("image/"));
        if (!files.length) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        void insertImages(files, pos);
        return true;
      },
    }) satisfies NonNullable<Parameters<typeof useEditor>[0]>["editorProps"],
    [insertImages],
  );

  const editor = useEditor({
    extensions,
    content: initialContent || undefined,
    editorProps,
    onUpdate: ({ editor }) => {
      debouncedSave(editor.getJSON());
    },
    immediatelyRender: false,
  });
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  useEffect(() => {
    try {
      setOutlineOpen(localStorage.getItem(OUTLINE_PREF) === "1" && window.innerWidth >= 1024);
    } catch {}
  }, []);
  const toggleOutline = useCallback(() => {
    setOutlineOpen((o) => {
      try {
        localStorage.setItem(OUTLINE_PREF, o ? "0" : "1");
      } catch {}
      return !o;
    });
  }, []);

  // Editor-wide shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === "s") {
        e.preventDefault();
        void Promise.resolve(flushSave()).then(() => toast.success("Saved", { duration: 1200 }));
      } else if (k === "k" && !e.shiftKey && !e.altKey && editor?.isFocused) {
        e.preventDefault();
        setLinkOpen(true);
      } else if (k === "/") {
        e.preventDefault();
        setHelpOpen((o) => !o);
      } else if (e.altKey && (k === "o" || e.code === "KeyO")) {
        e.preventDefault();
        toggleOutline();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor, flushSave, toggleOutline]);

  const pickAndInsertImage = useCallback(async () => {
    const file = await pickImage();
    if (file) await insertImages([file]);
  }, [insertImages]);

  // ─── Export ──────────────────────────────────────────────────────────
  const handleExport = async (format: "sdoc" | "docx") => {
    // Export reads the saved copy, so make sure the latest edits are saved first
    await flushSave();
    const a = document.createElement("a");
    a.href = `/api/docs/${documentId}/export?format=${format}`;
    a.download = `${title || "document"}.${format}`;
    a.click();
    toast.success(`Downloading .${format}`);
  };

  // ─── Import ──────────────────────────────────────────────────────────
  const handleImport = async (file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase();

    if (ext === "sdoc") {
      try {
        const data = JSON.parse(await file.text());
        if (data.content && editor) {
          editor.commands.setContent(data.content);
          debouncedSave(editor.getJSON());
          flushSave();
          toast.success("Imported .sdoc content");
        } else {
          toast.error("Invalid .sdoc file");
        }
      } catch {
        toast.error("Failed to parse .sdoc file");
      }
      return;
    }

    // For .docx, .txt, .md, .html — use server-side import API, then set content
    const form = new FormData();
    form.append("file", file);
    const id = toast.loading(`Importing ${file.name}`);
    try {
      // parseOnly: convert the file without creating a separate new document
      const res = await fetch("/api/docs/import?parseOnly=1", { method: "POST", body: form });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Import failed", { id });
        return;
      }
      const { content } = await res.json();
      if (content && editor) {
        editor.commands.setContent(content);
        debouncedSave(editor.getJSON());
        flushSave();
        toast.success(`Imported ${file.name}`, { id });
      } else {
        toast.error("Nothing to import", { id });
      }
    } catch {
      toast.error("Failed to import file", { id });
    }
  };

  const openLink = useCallback(() => setLinkOpen(true), []);
  const closeLink = useCallback(() => setLinkOpen(false), []);

  const state: SaveState = saveFailed ? "error" : saving ? "saving" : dirty ? "unsaved" : "saved";

  const iconBtn =
    "grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground data-popup-open:bg-white/[0.06] data-popup-open:text-foreground";

  return (
    <div className="flex h-full flex-col print:block print:h-auto">
      <SuiteTopBar
        app="write"
        className="print:hidden"
        title={
          <input
            ref={titleRef}
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                editor?.commands.focus("start");
              }
            }}
            placeholder="Untitled Document"
            aria-label="Document title"
            className="h-9 w-full min-w-0 truncate rounded-md border border-transparent bg-transparent px-2 text-[15px] font-semibold outline-none transition-colors placeholder:text-muted-foreground hover:border-white/[0.08] focus:border-ring focus:bg-white/[0.03]"
          />
        }
        status={<SaveStatus state={state} />}
      >
        <TooltipProvider delay={350}>
          <Hint label="Outline" keys="Mod+Alt+O">
            <button type="button" onClick={toggleOutline} aria-pressed={outlineOpen} aria-label="Outline" className={cn(iconBtn, "hidden lg:grid", outlineOpen && "bg-white/[0.06] text-foreground")}>
              <ListTree className="size-4" />
            </button>
          </Hint>
        </TooltipProvider>
        <SharePopover
          endpoint={`/api/docs/${documentId}/share`}
          viewPath="/view/doc/"
          shareId={shareId}
          onChange={setShareId}
          noun="document"
        />
        <input
          ref={importRef}
          type="file"
          accept=".sdoc,.docx,.txt,.md,.html,.htm"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleImport(file);
            e.target.value = "";
          }}
        />
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="More" className={iconBtn}>
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8} className="w-64 p-1.5">
            <DropdownMenuLabel>File</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => importRef.current?.click()} className="py-1.5">
              <Upload className="text-muted-foreground" /> Import a file…
              <span className="ms-auto text-xs text-muted-foreground">docx, md, txt</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleExport("docx")} className="py-1.5">
              <FileDown className="text-muted-foreground" /> Download as Word (.docx)
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => handleExport("sdoc")} className="py-1.5">
              <Download className="text-muted-foreground" /> Download as .sdoc
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => window.print()} className="py-1.5">
              <Printer className="text-muted-foreground" /> Print or save as PDF
              <Shortcut keys="Mod+P" className="ms-auto opacity-70" />
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setHelpOpen(true)} className="py-1.5">
              <Keyboard className="text-muted-foreground" /> Keyboard shortcuts
              <Shortcut keys="Mod+/" className="ms-auto opacity-70" />
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SuiteTopBar>

      {editor ? (
        <EditorToolbar editor={editor} onLink={openLink} />
      ) : (
        <div className="h-11 shrink-0 border-b border-white/[0.06]" />
      )}

      <div className="flex min-h-0 flex-1 print:block">
        {outlineOpen && editor && (
          <div className="hidden lg:flex">
            <DocOutline editor={editor} onClose={toggleOutline} />
          </div>
        )}
        <div
          className="doc-scroll min-w-0 flex-1 overflow-y-auto bg-[#070708] print:overflow-visible print:bg-white"
          onMouseDown={(e) => {
            // Clicking the grey around the page puts the cursor at the end
            if (e.target === e.currentTarget && editor) {
              e.preventDefault();
              editor.commands.focus("end");
            }
          }}
        >
          <div className="mx-auto w-full max-w-[880px] sm:px-6 sm:py-10 print:max-w-none print:p-0">
            <article
              className="doc-page min-h-[calc(100dvh-7rem)] bg-[#0f0f12] px-5 py-10 sm:min-h-[1056px] sm:rounded-lg sm:border sm:border-white/[0.07] sm:px-16 sm:py-16 md:px-[88px] md:py-[80px] print:min-h-0 print:border-0 print:p-0"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget && editor) {
                  e.preventDefault();
                  editor.commands.focus("end");
                }
              }}
            >
              <EditorContent editor={editor} />
            </article>
          </div>
        </div>
      </div>

      {editor && <StatusBar editor={editor} />}

      {editor && (
        <>
          <BubbleToolbar editor={editor} onLink={openLink} />
          <LinkEditor editor={editor} open={linkOpen} onClose={closeLink} />
          <SlashMenu editor={editor} keyRef={slashKeyRef} onImage={pickAndInsertImage} />
        </>
      )}
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </div>
  );
}

/**
 * Words, characters and reading time along the bottom. Counted a moment after typing
 * pauses (counting a long document on every keystroke made typing lag).
 */
const StatusBar = memo(function StatusBar({ editor }: { editor: Editor }) {
  const [counts, setCounts] = useState({ words: 0, chars: 0, selWords: 0 });

  useEffect(() => {
    const words = (t: string) => t.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const count = () => {
      timer = undefined;
      if (editor.isDestroyed) return;
      const { doc, selection } = editor.state;
      const text = doc.textBetween(0, doc.content.size, " ", " ");
      const next = {
        words: words(text),
        chars: text.replace(/\s/g, "").length,
        selWords: selection.empty ? 0 : words(doc.textBetween(selection.from, selection.to, " ", " ")),
      };
      setCounts((c) => (c.words === next.words && c.chars === next.chars && c.selWords === next.selWords ? c : next));
    };
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(count, 300);
    };
    count();
    editor.on("update", soon);
    editor.on("selectionUpdate", soon);
    return () => {
      if (timer) clearTimeout(timer);
      editor.off("update", soon);
      editor.off("selectionUpdate", soon);
    };
  }, [editor]);

  const { words, chars, selWords } = counts;
  const minutes = Math.max(1, Math.round(words / 230));
  return (
    <div className="flex h-8 shrink-0 items-center justify-between gap-4 border-t border-white/[0.06] bg-background px-4 text-xs text-muted-foreground tabular-nums print:hidden">
      <span>
        {selWords > 0 ? `${selWords.toLocaleString()} of ` : ""}
        {words.toLocaleString()} {words === 1 ? "word" : "words"}
        <span className="mx-2 text-white/15">·</span>
        {chars.toLocaleString()} characters
        <span className="mx-2 hidden text-white/15 sm:inline">·</span>
        <span className="hidden sm:inline">{words ? `${minutes} min read` : "Empty"}</span>
      </span>
      <span className="hidden md:inline">
        Type <span className="font-mono text-foreground/80">/</span> for blocks
      </span>
    </div>
  );
});
