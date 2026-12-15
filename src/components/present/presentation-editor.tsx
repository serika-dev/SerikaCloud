"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Circle,
  Download,
  FileDown,
  ImagePlus,
  Keyboard,
  LayoutTemplate,
  Minus,
  MoreHorizontal,
  NotebookText,
  Palette,
  PanelRight,
  Play,
  Plus,
  Redo2,
  Square,
  Type,
  Undo2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { SaveStatus, type SaveState } from "@/components/brand";
import { SuiteTopBar } from "@/components/layout/suite-top-bar";
import { SharePopover } from "@/components/shared/share-popover";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { pickImage, uploadImage } from "@/lib/upload-image";
import { useMediaQuery, useStableCallback } from "@/lib/use-stable-callback";
import { Hint, Shortcut, ToolDivider, toolClass } from "@/components/docs/tool-button";
import { SlideCanvas } from "./slide-canvas";
import { PresentMode } from "./present-mode";
import { Inspector, ThemeSwatch, type AlignAction, type ArrangeAction } from "./inspector";
import { LayoutPicker, SlideSorter } from "./slide-sorter";
import { THEMES, applyThemeToSlide, buildLayout, newId, themeById, type SlideTheme } from "./themes";
import type { PresentationData, SlideData, SlideElement } from "./types";

interface PresentationEditorProps {
  presentation: PresentationData;
  onUpdate: (p: PresentationData) => void;
}

/** What undo/redo restores: each slide's look (not which slides exist). */
type Snapshot = { id: string; content: SlideData["content"]; background: string }[];

const HISTORY_LIMIT = 100;
const NO_ELEMENTS: SlideElement[] = [];

function isTyping(target: EventTarget | null) {
  const t = target as HTMLElement | null;
  return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
}

export function PresentationEditor({ presentation, onUpdate }: PresentationEditorProps) {
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [title, setTitle] = useState(presentation.title);
  const [presenting, setPresenting] = useState<number | null>(null);
  const [savingCount, setSavingCount] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [shareId, setShareId] = useState<string | null>(presentation.shareId || null);
  const [themeId, setThemeId] = useState(presentation.theme);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [notesOpen, setNotesOpen] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [historyLen, setHistoryLen] = useState({ undo: 0, redo: 0 });

  const slides = presentation.slides;
  const activeSlide = slides[activeSlideIndex];
  const theme = themeById(themeId);
  const selectedElement = activeSlide?.content?.elements?.find((el) => el.id === selectedElementId) || null;

  // Latest presentation state, so async handlers (uploads, slow requests) never
  // apply their change on top of a stale snapshot and drop newer edits.
  const presentationRef = useRef(presentation);
  presentationRef.current = presentation;
  const activeRef = useRef(activeSlideIndex);
  activeRef.current = activeSlideIndex;

  const commit = useCallback(
    (next: PresentationData) => {
      presentationRef.current = next;
      onUpdate(next);
    },
    [onUpdate],
  );

  // Keep the active index valid when slides come and go
  useEffect(() => {
    if (activeSlideIndex > slides.length - 1) setActiveSlideIndex(Math.max(0, slides.length - 1));
  }, [slides.length, activeSlideIndex]);

  useEffect(() => {
    document.title = `${title.trim() || "Untitled Presentation"} | Present`;
  }, [title]);

  // Narrow windows start with the inspector folded away
  useEffect(() => {
    if (window.innerWidth < 1280) setInspectorOpen(false);
  }, []);

  // ─── Saving ──────────────────────────────────────────────────────────
  const busy = useCallback((delta: number) => setSavingCount((n) => Math.max(0, n + delta)), []);

  // Title: one request in flight at a time, always sending the newest value
  const pendingTitle = useRef<string | null>(null);
  const titleSaving = useRef(false);
  const saveTitle = async (newTitle: string) => {
    setTitle(newTitle);
    pendingTitle.current = newTitle;
    if (titleSaving.current) return;
    titleSaving.current = true;
    busy(1);
    try {
      while (pendingTitle.current !== null) {
        const value = pendingTitle.current;
        pendingTitle.current = null;
        const res = await fetch(`/api/present/${presentation.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: value }),
        });
        if (!res.ok) throw new Error();
      }
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
      toast.error("Failed to save title");
    } finally {
      titleSaving.current = false;
      busy(-1);
    }
  };

  // Slides: per-slide save queue. Only one PATCH per slide is in flight and the
  // newest state is sent next, so out-of-order responses can't overwrite newer content.
  const pendingSlides = useRef(new Map<string, SlideData>());
  const runningSlides = useRef(new Set<string>());
  const saveSlide = useCallback(
    (slide: SlideData) => {
      pendingSlides.current.set(slide.id, slide);
      if (runningSlides.current.has(slide.id)) return;
      runningSlides.current.add(slide.id);
      busy(1);
      (async () => {
        try {
          let next: SlideData | undefined;
          while ((next = pendingSlides.current.get(slide.id))) {
            pendingSlides.current.delete(slide.id);
            const res = await fetch(`/api/present/${presentation.id}/slides`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                slideId: next.id,
                content: next.content,
                background: next.background,
                notes: next.notes,
                layout: next.layout,
              }),
            });
            if (res.status === 404) break; // slide was deleted meanwhile
            if (!res.ok) throw new Error();
          }
          setSaveFailed(false);
        } catch {
          setSaveFailed(true);
          toast.error("Failed to save slide");
        } finally {
          runningSlides.current.delete(slide.id);
          busy(-1);
        }
      })();
    },
    [presentation.id, busy],
  );

  // Don't leave while saves are pending
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (runningSlides.current.size || pendingSlides.current.size || titleSaving.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // ─── History ─────────────────────────────────────────────────────────
  const undoStack = useRef<Snapshot[]>([]);
  const redoStack = useRef<Snapshot[]>([]);
  const lastPush = useRef<{ key: string; at: number } | null>(null);

  const snapshot = (): Snapshot => presentationRef.current.slides.map((s) => ({ id: s.id, content: s.content, background: s.background }));
  const syncHistoryLen = () => setHistoryLen({ undo: undoStack.current.length, redo: redoStack.current.length });

  /** Remember the state before a change. Changes with the same key in quick succession are one step. */
  const pushHistory = (snap: Snapshot = snapshot(), key?: string) => {
    const now = Date.now();
    if (key && lastPush.current?.key === key && now - lastPush.current.at < 800) {
      lastPush.current.at = now;
      return;
    }
    lastPush.current = key ? { key, at: now } : null;
    undoStack.current.push(snap);
    if (undoStack.current.length > HISTORY_LIMIT) undoStack.current.shift();
    redoStack.current = [];
    syncHistoryLen();
  };

  const restore = (snap: Snapshot) => {
    const current = presentationRef.current;
    const byId = new Map(snap.map((s) => [s.id, s]));
    const changed: SlideData[] = [];
    const nextSlides = current.slides.map((s) => {
      const old = byId.get(s.id);
      if (!old || (old.content === s.content && old.background === s.background)) return s;
      const updated = { ...s, content: old.content, background: old.background };
      changed.push(updated);
      return updated;
    });
    commit({ ...current, slides: nextSlides });
    changed.forEach(saveSlide);
    // Show the slide that changed
    if (changed.length === 1) {
      const i = nextSlides.findIndex((s) => s.id === changed[0].id);
      if (i >= 0) setActiveSlideIndex(i);
    }
    setEditingId(null);
  };

  const undo = () => {
    const snap = undoStack.current.pop();
    if (!snap) return;
    redoStack.current.push(snapshot());
    lastPush.current = null;
    restore(snap);
    syncHistoryLen();
  };
  const redo = () => {
    const snap = redoStack.current.pop();
    if (!snap) return;
    undoStack.current.push(snapshot());
    lastPush.current = null;
    restore(snap);
    syncHistoryLen();
  };

  // ─── Slide changes ───────────────────────────────────────────────────
  // Apply a change to one slide (by id) on top of the latest state and save it
  const updateSlide = (slideId: string, change: (s: SlideData) => SlideData, persist = true) => {
    const current = presentationRef.current;
    const target = current.slides.find((s) => s.id === slideId);
    if (!target) return;
    const updatedSlide = change(target);
    commit({ ...current, slides: current.slides.map((s) => (s.id === slideId ? updatedSlide : s)) });
    if (persist) saveSlide(updatedSlide);
  };

  /** Canvas changes: live while dragging (done=false), one history step and a save when done. */
  const onCanvasCommit = (slideId: string, elements: SlideElement[]) => {
    if (!presentationRef.current.slides.some((s) => s.id === slideId)) return;
    pushHistory();
    updateSlide(slideId, (s) => ({ ...s, content: { ...s.content, elements } }));
  };

  const setElements = (fn: (els: SlideElement[]) => SlideElement[], key?: string) => {
    const slide = presentationRef.current.slides[activeRef.current];
    if (!slide) return;
    pushHistory(snapshot(), key);
    updateSlide(slide.id, (s) => ({ ...s, content: { ...s.content, elements: fn(s.content?.elements ?? []) } }));
  };

  const updateSelected = (patch: Partial<SlideElement>, key?: string) => {
    const id = selectedElementId;
    if (!id) return;
    setElements((els) => els.map((el) => (el.id === id ? { ...el, ...patch } : el)), key ? `${id}:${key}` : undefined);
  };

  const addElement = (kind: "text" | "title" | "rect" | "rounded" | "circle" | "line" | "image", src?: string) => {
    const base = { id: newId(), content: "", opacity: 1 };
    const t = theme;
    const font = t.font || "inherit";
    const el: SlideElement =
      kind === "text" || kind === "title"
        ? {
            ...base,
            type: "text",
            role: kind === "title" ? "title" : "body",
            x: 15,
            y: kind === "title" ? 12 : 38,
            width: 70,
            height: kind === "title" ? 16 : 22,
            content: kind === "title" ? "Heading" : "Your text here",
            fontSize: kind === "title" ? 44 : 24,
            fontWeight: kind === "title" ? "bold" : "normal",
            fontFamily: font,
            textAlign: "left",
            verticalAlign: kind === "title" ? "middle" : "top",
            color: kind === "title" ? t.title : t.body,
          }
        : kind === "image"
          ? { ...base, type: "image", role: "image", x: 30, y: 20, width: 40, height: 60, src: src ?? "", fit: "contain" }
          : {
              ...base,
              type: "shape",
              role: "accent",
              x: kind === "line" ? 20 : 38,
              y: kind === "line" ? 49.5 : 32,
              width: kind === "line" ? 60 : kind === "circle" ? 20 : 24,
              height: kind === "line" ? 1 : kind === "circle" ? (20 * 16) / 9 : 36,
              backgroundColor: t.accent,
              borderRadius: kind === "circle" ? 999 : kind === "rounded" ? 24 : kind === "line" ? 4 : 0,
            };
    setElements((els) => [...els, el]);
    setSelectedElementId(el.id);
    if (el.type === "text") setEditingId(el.id);
  };

  const insertImage = async () => {
    const file = await pickImage();
    if (!file) return;
    const id = toast.loading("Uploading picture");
    try {
      const src = await uploadImage(file);
      addElement("image", src);
      toast.dismiss(id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed", { id });
    }
  };

  /** Upload into an existing picture box (double-click or the inspector). */
  const replaceImage = async (elementId: string) => {
    const file = await pickImage();
    if (!file) return;
    const slideId = presentationRef.current.slides[activeRef.current]?.id;
    const id = toast.loading("Uploading picture");
    try {
      const src = await uploadImage(file);
      if (!slideId) return;
      pushHistory();
      // Resolved against the latest slide state: the upload may have taken a while
      updateSlide(slideId, (s) => ({
        ...s,
        content: { ...s.content, elements: (s.content?.elements ?? []).map((el) => (el.id === elementId ? { ...el, src } : el)) },
      }));
      toast.dismiss(id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed", { id });
    }
  };

  const deleteSelected = () => {
    const id = selectedElementId;
    if (!id) return;
    setElements((els) => els.filter((el) => el.id !== id));
    setSelectedElementId(null);
    setEditingId(null);
  };

  const duplicateSelected = () => {
    if (!selectedElement) return;
    const dupe: SlideElement = { ...selectedElement, id: newId(), x: selectedElement.x + 3, y: selectedElement.y + 3 };
    setElements((els) => [...els, dupe]);
    setSelectedElementId(dupe.id);
  };

  const arrange = (a: ArrangeAction) => {
    const id = selectedElementId;
    if (!id) return;
    setElements((els) => {
      const i = els.findIndex((e) => e.id === id);
      if (i < 0) return els;
      const copy = [...els];
      const [el] = copy.splice(i, 1);
      const to = a === "front" ? copy.length : a === "back" ? 0 : a === "forward" ? Math.min(copy.length, i + 1) : Math.max(0, i - 1);
      copy.splice(to, 0, el);
      return copy;
    });
  };

  const align = (a: AlignAction) => {
    const el = selectedElement;
    if (!el) return;
    const patch: Partial<SlideElement> =
      a === "left" ? { x: 0 } : a === "hcenter" ? { x: (100 - el.width) / 2 } : a === "right" ? { x: 100 - el.width }
      : a === "top" ? { y: 0 } : a === "vcenter" ? { y: (100 - el.height) / 2 } : { y: 100 - el.height };
    updateSelected(patch);
  };

  const setBackground = (bg: string) => {
    const slide = presentationRef.current.slides[activeRef.current];
    if (!slide) return;
    pushHistory(snapshot(), `bg:${slide.id}`);
    updateSlide(slide.id, (s) => ({ ...s, background: bg }));
  };

  const applyTheme = (t: SlideTheme) => {
    pushHistory();
    const current = presentationRef.current;
    const nextSlides = current.slides.map((s) => applyThemeToSlide(s, t));
    commit({ ...current, theme: t.id, slides: nextSlides });
    nextSlides.forEach(saveSlide);
    setThemeId(t.id);
    fetch(`/api/present/${presentation.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme: t.id }),
    }).catch(() => {});
    toast.success(`${t.name} theme applied`, { action: { label: "Undo", onClick: undo } });
  };

  // ─── Slide list ──────────────────────────────────────────────────────
  // Reorders are persisted in sequence so the last move always wins on the server
  const reorderChain = useRef<Promise<void>>(Promise.resolve());
  const persistOrder = (list: SlideData[]) => {
    const slideIds = list.map((s) => s.id);
    reorderChain.current = reorderChain.current.then(async () => {
      try {
        const res = await fetch(`/api/present/${presentation.id}/slides`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slideIds }),
        });
        if (!res.ok) throw new Error();
      } catch {
        toast.error("Failed to save slide order");
      }
    });
  };

  const moveSlide = (from: number, to: number) => {
    const current = presentationRef.current;
    if (to < 0 || to >= current.slides.length || from === to) return;
    const list = [...current.slides];
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    commit({ ...current, slides: list });
    setActiveSlideIndex(to);
    persistOrder(list);
  };

  /** Creates a slide on the server and puts it at `at` (default: after the open slide). */
  const createSlide = async (data: Partial<SlideData>, at?: number): Promise<SlideData | null> => {
    const res = await fetch(`/api/present/${presentation.id}/slides`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: data.content ?? { elements: [] },
        background: data.background ?? theme.background,
        notes: data.notes ?? "",
        layout: data.layout ?? "blank",
      }),
    }).catch(() => null);
    if (!res?.ok) {
      toast.error("Failed to add slide");
      return null;
    }
    const created: SlideData = await res.json();
    const current = presentationRef.current;
    const index = Math.min(at ?? activeRef.current + 1, current.slides.length);
    const list = [...current.slides];
    list.splice(index, 0, created);
    commit({ ...current, slides: list });
    setActiveSlideIndex(index);
    setSelectedElementId(null);
    setEditingId(null);
    // New slides are appended on the server; move it if it belongs elsewhere
    if (index !== list.length - 1) persistOrder(list);
    return created;
  };

  const addSlide = (layoutId: string) => createSlide({ layout: layoutId, background: theme.background, content: { elements: buildLayout(layoutId, theme) } });

  const duplicateSlide = (index: number) => {
    const s = presentationRef.current.slides[index];
    if (!s) return;
    void createSlide(
      { layout: s.layout, background: s.background, notes: s.notes, content: { elements: (s.content?.elements ?? []).map((el) => ({ ...el, id: newId() })) } },
      index + 1,
    );
  };

  const deleteSlide = async (index: number) => {
    const current = presentationRef.current;
    const slide = current.slides[index];
    if (!slide || current.slides.length <= 1) return;
    const res = await fetch(`/api/present/${presentation.id}/slides?slideId=${encodeURIComponent(slide.id)}`, { method: "DELETE" }).catch(() => null);
    if (!res || (!res.ok && res.status !== 404)) {
      toast.error("Failed to delete slide");
      return;
    }
    pendingSlides.current.delete(slide.id);
    const latest = presentationRef.current;
    const list = latest.slides.filter((s) => s.id !== slide.id);
    commit({ ...latest, slides: list });
    setSelectedElementId(null);
    setEditingId(null);
    setActiveSlideIndex((prev) => Math.min(index < prev ? prev - 1 : prev, Math.max(0, list.length - 1)));
    toast(`Slide ${index + 1} deleted`, {
      action: { label: "Undo", onClick: () => void createSlide({ layout: slide.layout, background: slide.background, notes: slide.notes, content: slide.content }, index) },
    });
  };

  // ─── Clipboard (elements) ────────────────────────────────────────────
  const clipboard = useRef<SlideElement | null>(null);

  // ─── Keyboard ────────────────────────────────────────────────────────
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    if (presenting !== null || helpOpen) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();

    if (e.key === "F5" || (mod && e.key === "Enter")) {
      e.preventDefault();
      setPresenting(e.shiftKey || mod ? activeRef.current : 0);
      return;
    }
    if (mod && k === "/") {
      e.preventDefault();
      setHelpOpen(true);
      return;
    }
    if (isTyping(e.target)) return;

    if (mod && k === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && k === "y") {
      e.preventDefault();
      redo();
      return;
    }
    if (mod && k === "m") {
      e.preventDefault();
      void addSlide("content");
      return;
    }
    if (mod && k === "d") {
      e.preventDefault();
      if (selectedElement) duplicateSelected();
      else duplicateSlide(activeRef.current);
      return;
    }
    if (mod && k === "c" && selectedElement) {
      clipboard.current = selectedElement;
      return;
    }
    if (mod && k === "x" && selectedElement) {
      clipboard.current = selectedElement;
      deleteSelected();
      return;
    }
    if (mod && k === "v" && clipboard.current) {
      e.preventDefault();
      const src = clipboard.current;
      const el = { ...src, id: newId(), x: src.x + 2, y: src.y + 2 };
      clipboard.current = el;
      setElements((els) => [...els, el]);
      setSelectedElementId(el.id);
      return;
    }
    if (mod && (e.key === "]" || e.key === "[")) {
      e.preventDefault();
      arrange(e.key === "]" ? (e.shiftKey ? "front" : "forward") : e.shiftKey ? "back" : "backward");
      return;
    }

    if (selectedElement) {
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteSelected();
      } else if (e.key === "Escape") {
        setSelectedElementId(null);
      } else if (e.key === "Enter" && selectedElement.type === "text") {
        e.preventDefault();
        setEditingId(selectedElement.id);
      } else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 0.5;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        updateSelected({ x: Math.round((selectedElement.x + dx) * 100) / 100, y: Math.round((selectedElement.y + dy) * 100) / 100 }, "nudge");
      }
      return;
    }

    // Nothing selected: move between slides
    if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === "ArrowRight") {
      e.preventDefault();
      setActiveSlideIndex((i) => Math.min(i + 1, presentationRef.current.slides.length - 1));
    } else if (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveSlideIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Home") {
      setActiveSlideIndex(0);
    } else if (e.key === "End") {
      setActiveSlideIndex(presentationRef.current.slides.length - 1);
    } else if ((e.key === "Delete" || e.key === "Backspace") && (e.target as HTMLElement)?.closest?.("[aria-label='Slides']")) {
      e.preventDefault();
      void deleteSlide(activeRef.current);
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ─── Export / import ─────────────────────────────────────────────────
  const handleExport = (format: "sppt" | "pptx") => {
    const a = document.createElement("a");
    a.href = `/api/present/${presentation.id}/export?format=${format}`;
    a.download = `${title}.${format}`;
    a.click();
    toast.success(`Downloading .${format}`);
  };

  const handleImport = async (file: File) => {
    const id = toast.loading(`Importing ${file.name}`);
    try {
      const data = JSON.parse(await file.text());
      if (data?.format !== "sppt" || !Array.isArray(data.slides)) {
        toast.error("Invalid .sppt file", { id });
        return;
      }
      let made = 0;
      for (const imported of data.slides) {
        const ok = await createSlide(
          { content: imported.content, background: imported.background || "#000000", notes: imported.notes || "", layout: imported.layout || "blank" },
          presentationRef.current.slides.length,
        );
        if (ok) made++;
      }
      if (made === data.slides.length) toast.success(`Imported ${made} slides`, { id });
      else toast.error(`Imported ${made} of ${data.slides.length} slides`, { id });
    } catch {
      toast.error("Failed to import file", { id });
    }
  };

  const saveState: SaveState = saveFailed ? "error" : savingCount > 0 ? "saving" : "saved";
  const notes = activeSlide?.notes ?? "";

  // Handlers for the memoised canvas, sorter and format panel keep one identity, so
  // typing in the title or the notes doesn't redraw them.
  const wide = useMediaQuery("(min-width: 768px)");
  const stable = {
    selectSlide: useStableCallback((i: number) => {
      setActiveSlideIndex(i);
      setSelectedElementId(null);
      setEditingId(null);
    }),
    moveSlide: useStableCallback(moveSlide),
    duplicateSlide: useStableCallback(duplicateSlide),
    deleteSlide: useStableCallback((i: number) => void deleteSlide(i)),
    addSlide: useStableCallback((l: string) => void addSlide(l)),
    selectElement: useStableCallback((id: string | null) => {
      setSelectedElementId(id);
      if (id !== editingId) setEditingId(null);
    }),
    commit: useStableCallback(onCanvasCommit),
    pickImage: useStableCallback((id: string) => void replaceImage(id)),
    element: useStableCallback(updateSelected),
    deleteElement: useStableCallback(deleteSelected),
    duplicateElement: useStableCallback(duplicateSelected),
    arrange: useStableCallback(arrange),
    align: useStableCallback(align),
    background: useStableCallback(setBackground),
    theme: useStableCallback(applyTheme),
    replaceImage: useStableCallback(() => selectedElement && void replaceImage(selectedElement.id)),
    importFile: useStableCallback((file: File) => void handleImport(file)),
    exportFile: useStableCallback(handleExport),
    help: useStableCallback(() => setHelpOpen(true)),
    present: useStableCallback((from: "start" | "here") => setPresenting(from === "start" ? 0 : activeRef.current)),
    undo: useStableCallback(undo),
    redo: useStableCallback(redo),
    addElement: useStableCallback(addElement),
    insertImage: useStableCallback(() => void insertImage()),
    toggleNotes: useStableCallback(() => setNotesOpen((o) => !o)),
    toggleInspector: useStableCallback(() => setInspectorOpen((o) => !o)),
  };

  // Notes are saved a moment after typing stops (and on blur)
  const notesTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saveNotesSoon = (slideId: string) => {
    clearTimeout(notesTimer.current);
    notesTimer.current = setTimeout(() => {
      const latest = presentationRef.current.slides.find((s) => s.id === slideId);
      if (latest) saveSlide(latest);
    }, 700);
  };
  useEffect(() => () => clearTimeout(notesTimer.current), []);

  const sorter = (orientation: "vertical" | "horizontal") => (
    <SlideSorter
      slides={slides}
      activeIndex={activeSlideIndex}
      theme={theme}
      orientation={orientation}
      onSelect={stable.selectSlide}
      onMove={stable.moveSlide}
      onDuplicate={stable.duplicateSlide}
      onDelete={stable.deleteSlide}
      onAdd={stable.addSlide}
    />
  );

  if (presenting !== null) {
    return (
      <PresentMode
        slides={slides}
        startIndex={presenting}
        onExit={(last) => {
          setPresenting(null);
          setActiveSlideIndex(last);
        }}
      />
    );
  }

  return (
    <TooltipProvider delay={350}>
      <div className="flex flex-1 flex-col overflow-hidden">
        <SuiteTopBar
          app="present"
          title={
            <input
              value={title}
              onChange={(e) => saveTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              placeholder="Untitled Presentation"
              aria-label="Presentation title"
              className="h-9 w-full min-w-0 truncate rounded-md border border-transparent bg-transparent px-2 text-[15px] font-semibold outline-none transition-colors placeholder:text-muted-foreground hover:border-white/[0.08] focus:border-ring focus:bg-white/[0.03]"
            />
          }
          status={<SaveStatus state={saveState} />}
        >
          <TopActions
            presentationId={presentation.id}
            shareId={shareId}
            onShareChange={setShareId}
            onImport={stable.importFile}
            onExport={stable.exportFile}
            onHelp={stable.help}
            onPresent={stable.present}
          />
        </SuiteTopBar>

        <SlideToolbar
          canUndo={historyLen.undo > 0}
          canRedo={historyLen.redo > 0}
          theme={theme}
          notesOpen={notesOpen}
          inspectorOpen={inspectorOpen}
          onUndo={stable.undo}
          onRedo={stable.redo}
          onAddSlide={stable.addSlide}
          onAddElement={stable.addElement}
          onPicture={stable.insertImage}
          onTheme={stable.theme}
          onToggleNotes={stable.toggleNotes}
          onToggleInspector={stable.toggleInspector}
        />

        <div className="relative flex min-h-0 flex-1">
          {/* Slides, beside the canvas on wide screens */}
          {wide && <aside className="w-52 shrink-0 border-e border-white/[0.06] xl:w-60">{sorter("vertical")}</aside>}

          <section className="flex min-w-0 flex-1 flex-col bg-[#070708]">
            <div className="relative min-h-0 flex-1">
              {activeSlide ? (
                <SlideCanvas
                  key={activeSlide.id}
                  slideId={activeSlide.id}
                  background={activeSlide.background}
                  elements={activeSlide.content?.elements ?? NO_ELEMENTS}
                  selectedId={selectedElementId}
                  onSelect={stable.selectElement}
                  onCommit={stable.commit}
                  editingId={editingId}
                  onEditingChange={setEditingId}
                  onPickImage={stable.pickImage}
                />
              ) : (
                <div className="grid h-full place-items-center">
                  <Button onClick={() => void addSlide("title")} className="rounded-full">
                    <LayoutTemplate className="size-4" /> Add a slide
                  </Button>
                </div>
              )}
              <p className="pointer-events-none absolute bottom-2 left-1/2 hidden -translate-x-1/2 text-xs text-muted-foreground tabular-nums md:block">
                Slide {activeSlideIndex + 1} of {slides.length}
              </p>
            </div>

            {/* Slides as a strip on small screens */}
            {!wide && <div className="h-20 shrink-0 border-t border-white/[0.06] bg-background">{sorter("horizontal")}</div>}

            {notesOpen && activeSlide && (
              <div className="shrink-0 border-t border-white/[0.06] bg-background">
                <textarea
                  value={notes}
                  onChange={(e) => {
                    const value = e.target.value;
                    updateSlide(activeSlide.id, (s) => ({ ...s, notes: value }), false);
                    saveNotesSoon(activeSlide.id);
                  }}
                  onBlur={() => {
                    clearTimeout(notesTimer.current);
                    const latest = presentationRef.current.slides.find((s) => s.id === activeSlide.id);
                    if (latest) saveSlide(latest);
                  }}
                  placeholder="Speaker notes. Only you see these, in present mode (N)."
                  aria-label="Speaker notes"
                  className="block h-24 w-full resize-none bg-transparent px-5 py-3 text-sm leading-relaxed outline-none placeholder:text-muted-foreground"
                />
              </div>
            )}
          </section>

          {/* Format panel */}
          {inspectorOpen && activeSlide && (
            <aside className="absolute inset-y-0 right-0 z-30 w-72 shrink-0 border-s border-white/[0.06] bg-background shadow-2xl shadow-black/60 xl:static xl:shadow-none">
              <Inspector
                background={activeSlide.background}
                element={selectedElement}
                theme={theme}
                onElement={stable.element}
                onDelete={stable.deleteElement}
                onDuplicate={stable.duplicateElement}
                onArrange={stable.arrange}
                onAlign={stable.align}
                onBackground={stable.background}
                onTheme={stable.theme}
                onReplaceImage={stable.replaceImage}
              />
            </aside>
          )}
        </div>

        <PresentShortcuts open={helpOpen} onOpenChange={setHelpOpen} />
      </div>
    </TooltipProvider>
  );
}

const SHORTCUTS: { title: string; items: [string, string][] }[] = [
  {
    title: "Editing",
    items: [
      ["Undo / redo", "Mod+Z"],
      ["Duplicate", "Mod+D"],
      ["Copy / paste element", "Mod+C"],
      ["Delete element", "Delete"],
      ["Nudge (Shift: further)", "Arrow"],
      ["Type in a text box", "Enter"],
      ["Forward / backward", "Mod+]"],
      ["Deselect", "Esc"],
    ],
  },
  {
    title: "Slides",
    items: [
      ["New slide", "Mod+M"],
      ["Next / previous slide", "Arrow"],
      ["Present from start", "F5"],
      ["Present from here", "Shift+F5"],
      ["Snap off while dragging", "Alt"],
      ["Keep shape while resizing", "Shift"],
    ],
  },
  {
    title: "Presenting",
    items: [
      ["Next / previous", "Space"],
      ["All slides", "G"],
      ["Speaker notes", "N"],
      ["Black / white screen", "B"],
      ["Go to slide 3", "3+Enter"],
      ["Full screen", "F"],
      ["End show", "Esc"],
    ],
  },
];

function PresentShortcuts({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto p-6 sm:max-w-3xl">
        <DialogTitle className="text-2xl font-black uppercase italic tracking-tighter">Shortcuts</DialogTitle>
        <div className="grid gap-8 md:grid-cols-3">
          {SHORTCUTS.map((g) => (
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
      </DialogContent>
    </Dialog>
  );
}

const roundBtn =
  "grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground disabled:opacity-30 data-popup-open:bg-white/[0.06] data-popup-open:text-foreground";

/** Share, file menu and Present, on the end of the top bar. Memoised: typing elsewhere doesn't redraw it. */
const TopActions = memo(function TopActions({
  presentationId,
  shareId,
  onShareChange,
  onImport,
  onExport,
  onHelp,
  onPresent,
}: {
  presentationId: string;
  shareId: string | null;
  onShareChange: (id: string | null) => void;
  onImport: (file: File) => void;
  onExport: (format: "sppt" | "pptx") => void;
  onHelp: () => void;
  onPresent: (from: "start" | "here") => void;
}) {
  const importRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <SharePopover endpoint={`/api/present/${presentationId}/share`} viewPath="/view/slides/" shareId={shareId} onChange={onShareChange} noun="presentation" />
      <input
        ref={importRef}
        type="file"
        accept=".sppt"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onImport(file);
          e.target.value = "";
        }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger aria-label="More" className={roundBtn}>
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} className="w-64 p-1.5">
          <DropdownMenuLabel>File</DropdownMenuLabel>
          <DropdownMenuItem onClick={() => importRef.current?.click()} className="py-1.5">
            <Upload className="text-muted-foreground" /> Import slides (.sppt)…
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onExport("pptx")} className="py-1.5">
            <FileDown className="text-muted-foreground" /> Download as PowerPoint (.pptx)
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onExport("sppt")} className="py-1.5">
            <Download className="text-muted-foreground" /> Download as .sppt
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onHelp} className="py-1.5">
            <Keyboard className="text-muted-foreground" /> Keyboard shortcuts
            <Shortcut keys="Mod+/" className="ms-auto opacity-70" />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <div className="flex items-center">
        <Hint label="Present from this slide" keys="Shift+F5">
          <Button onClick={() => onPresent("here")} className="h-8 rounded-s-full rounded-e-none ps-3 pe-2.5">
            <Play className="size-3.5 fill-current" />
            <span className="hidden sm:inline">Present</span>
          </Button>
        </Hint>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label="Present options"
            render={<Button className="h-8 rounded-s-none rounded-e-full border-s border-black/20 px-1.5" />}
          >
            <ChevronDown className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8} className="w-56 p-1.5">
            <DropdownMenuItem onClick={() => onPresent("start")} className="py-1.5">
              <Play className="text-muted-foreground" /> From the beginning
              <Shortcut keys="F5" className="ms-auto opacity-70" />
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onPresent("here")} className="py-1.5">
              <Play className="text-muted-foreground" /> From this slide
              <Shortcut keys="Shift+F5" className="ms-auto opacity-70" />
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  );
});

type ElementKind = "text" | "title" | "rect" | "rounded" | "circle" | "line" | "image";

/** Undo/redo, new slide, insert, theme and panel toggles. Memoised like TopActions. */
const SlideToolbar = memo(function SlideToolbar({
  canUndo,
  canRedo,
  theme,
  notesOpen,
  inspectorOpen,
  onUndo,
  onRedo,
  onAddSlide,
  onAddElement,
  onPicture,
  onTheme,
  onToggleNotes,
  onToggleInspector,
}: {
  canUndo: boolean;
  canRedo: boolean;
  theme: SlideTheme;
  notesOpen: boolean;
  inspectorOpen: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onAddSlide: (layoutId: string) => void;
  onAddElement: (kind: ElementKind) => void;
  onPicture: () => void;
  onTheme: (t: SlideTheme) => void;
  onToggleNotes: () => void;
  onToggleInspector: () => void;
}) {
  return (
            <div role="toolbar" aria-label="Slide tools" className="flex h-11 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-white/[0.06] px-2 scrollbar-none sm:px-3">
      <Hint label="Undo" keys="Mod+Z">
        <button type="button" aria-label="Undo" disabled={!canUndo} onClick={onUndo} className={toolClass()}>
          <Undo2 />
        </button>
      </Hint>
      <Hint label="Redo" keys="Mod+Shift+Z">
        <button type="button" aria-label="Redo" disabled={!canRedo} onClick={onRedo} className={toolClass()}>
          <Redo2 />
        </button>
      </Hint>
      <ToolDivider />
      <LayoutPicker theme={theme} onPick={onAddSlide} side="bottom" align="start">
        <button type="button" className={cn(toolClass(), "gap-1.5 px-2 data-popup-open:bg-white/[0.06]")}>
          <Plus />
          <span className="text-sm">Slide</span>
        </button>
      </LayoutPicker>
      <ToolDivider />
      <Hint label="Text box">
        <button type="button" aria-label="Text box" onClick={() => onAddElement("text")} className={cn(toolClass(), "gap-1.5 px-2")}>
          <Type />
          <span className="hidden text-sm md:inline">Text</span>
        </button>
      </Hint>
      <DropdownMenu>
        <Hint label="Shape">
          <DropdownMenuTrigger className={cn(toolClass(), "gap-1 px-2 data-popup-open:bg-white/[0.06]")}>
            <Square />
            <span className="hidden text-sm md:inline">Shape</span>
            <ChevronDown className="!size-3 opacity-50" />
          </DropdownMenuTrigger>
        </Hint>
        <DropdownMenuContent className="w-48 p-1.5">
          <DropdownMenuItem onClick={() => onAddElement("rect")}>
            <Square className="text-muted-foreground" /> Rectangle
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onAddElement("rounded")}>
            <Square className="rounded text-muted-foreground" /> Rounded rectangle
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onAddElement("circle")}>
            <Circle className="text-muted-foreground" /> Circle
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onAddElement("line")}>
            <Minus className="text-muted-foreground" /> Line
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Hint label="Picture">
        <button type="button" aria-label="Picture" onClick={onPicture} className={cn(toolClass(), "gap-1.5 px-2")}>
          <ImagePlus />
          <span className="hidden text-sm md:inline">Picture</span>
        </button>
      </Hint>
      <ToolDivider />
      <Popover>
        <Hint label="Theme">
          <PopoverTrigger className={cn(toolClass(), "gap-1.5 px-2 data-popup-open:bg-white/[0.06]")}>
            <Palette />
            <span className="hidden text-sm md:inline">{theme.name}</span>
          </PopoverTrigger>
        </Hint>
        <PopoverContent align="start" className="w-[22rem] gap-3 p-3">
          <div>
            <p className="text-sm font-semibold">Theme</p>
            <p className="text-xs text-muted-foreground">Recolours every slide. Undo puts it back.</p>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {THEMES.map((t) => (
              <button key={t.id} type="button" onClick={() => onTheme(t)} className="group text-left">
                <div className={cn("overflow-hidden rounded border transition-colors", t.id === theme.id ? "border-violet" : "border-white/10 group-hover:border-white/30")}>
                  <ThemeSwatch theme={t} />
                </div>
                <p className={cn("mt-1 truncate text-[11px]", t.id === theme.id ? "text-foreground" : "text-muted-foreground")}>{t.name}</p>
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      <div className="ms-auto flex items-center gap-0.5 ps-2">
        <Hint label="Speaker notes">
          <button type="button" aria-label="Speaker notes" aria-pressed={notesOpen} onClick={onToggleNotes} className={toolClass(notesOpen)}>
            <NotebookText />
          </button>
        </Hint>
        <Hint label="Format panel">
          <button type="button" aria-label="Format panel" aria-pressed={inspectorOpen} onClick={onToggleInspector} className={toolClass(inspectorOpen)}>
            <PanelRight />
          </button>
        </Hint>
      </div>
    </div>
  );
});
