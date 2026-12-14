"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, LayoutGrid, Maximize, Minimize, NotebookText, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SlideView } from "./slide-view";
import type { SlideData } from "./types";

interface PresentModeProps {
  slides: SlideData[];
  startIndex: number;
  onExit: (lastIndex: number) => void;
}

const IDLE_MS = 2500;

function formatTime(ms: number) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m % 60)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`;
}

/**
 * Full screen slides. Arrow keys, Space, Page Up/Down and clicks move; G shows every
 * slide, N the speaker notes, B and W blank the screen, a number then Enter jumps,
 * F toggles full screen and Esc leaves. Slides cross-fade, letterboxed at 16:9.
 */
export function PresentMode({ slides, startIndex, onExit }: PresentModeProps) {
  const last = slides.length - 1;
  // slides.length is the "end of presentation" screen
  const [index, setIndex] = useState(() => Math.min(Math.max(0, startIndex), Math.max(0, last)));
  const [prev, setPrev] = useState<number | null>(null);
  const [idle, setIdle] = useState(false);
  const [overview, setOverview] = useState(false);
  const [notes, setNotes] = useState(false);
  const [blank, setBlank] = useState<"black" | "white" | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [startedAt] = useState(() => Date.now());
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fadeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const digits = useRef("");
  const touch = useRef<{ x: number; y: number } | null>(null);
  const indexRef = useRef(index);
  indexRef.current = index;
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;

  const exit = useCallback(() => onExitRef.current(Math.min(indexRef.current, last)), [last]);

  const go = useCallback(
    (to: number) => {
      const next = Math.max(0, Math.min(to, slides.length));
      setIndex((cur) => {
        if (cur === next) return cur;
        setPrev(cur);
        clearTimeout(fadeTimer.current);
        fadeTimer.current = setTimeout(() => setPrev(null), 420);
        return next;
      });
      setBlank(null);
    },
    [slides.length],
  );
  const next = useCallback(() => {
    if (indexRef.current >= slides.length) exit();
    else go(indexRef.current + 1);
  }, [go, exit, slides.length]);
  const back = useCallback(() => go(indexRef.current - 1), [go]);

  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), IDLE_MS);
  }, []);

  useEffect(() => {
    wake();
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(t);
      clearTimeout(idleTimer.current);
      clearTimeout(fadeTimer.current);
    };
  }, [wake]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (/^[0-9]$/.test(k)) {
        digits.current = (digits.current + k).slice(-4);
        return;
      }
      if (k === "Enter" && digits.current) {
        e.preventDefault();
        go(parseInt(digits.current, 10) - 1);
        digits.current = "";
        return;
      }
      digits.current = "";
      switch (k) {
        case "ArrowRight":
        case "ArrowDown":
        case "PageDown":
        case " ":
        case "Enter":
          e.preventDefault();
          if (overview) return;
          next();
          break;
        case "ArrowLeft":
        case "ArrowUp":
        case "PageUp":
        case "Backspace":
          e.preventDefault();
          if (overview) return;
          back();
          break;
        case "Home":
          e.preventDefault();
          go(0);
          break;
        case "End":
          e.preventDefault();
          go(last);
          break;
        case "Escape":
          e.preventDefault();
          if (overview) setOverview(false);
          else if (blank) setBlank(null);
          else exit();
          break;
        case "g":
        case "G":
          setOverview((o) => !o);
          break;
        case "n":
        case "N":
          setNotes((o) => !o);
          break;
        case "b":
        case "B":
        case ".":
          setBlank((b) => (b === "black" ? null : "black"));
          break;
        case "w":
        case "W":
        case ",":
          setBlank((b) => (b === "white" ? null : "white"));
          break;
        case "f":
        case "F":
          if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
          else document.documentElement.requestFullscreen?.().catch(() => {});
          break;
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [go, next, back, exit, last, overview, blank]);

  // Full screen on the way in; leaving full screen with the browser's own Esc ends the show
  useEffect(() => {
    let was = false;
    const onChange = () => {
      const fs = !!document.fullscreenElement;
      setFullscreen(fs);
      if (fs) was = true;
      else if (was) onExitRef.current(Math.min(indexRef.current, last));
    };
    document.addEventListener("fullscreenchange", onChange);
    document.documentElement.requestFullscreen?.().catch(() => {});
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
  }, [last]);

  const atEnd = index >= slides.length;
  const slide = slides[Math.min(index, last)];
  const prevSlide = prev !== null && prev < slides.length ? slides[prev] : null;
  const upNext = slides[index + 1];
  const showChrome = !idle || overview || notes;

  if (!slide) return null;

  const btn = "grid size-9 place-items-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30 [&_svg]:size-[18px]";

  return (
    <div
      className={cn("fixed inset-0 z-[100] flex select-none flex-col bg-black text-white", !showChrome && "cursor-none")}
      onMouseMove={wake}
      onTouchStart={(e) => {
        touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        wake();
      }}
      onTouchEnd={(e) => {
        const t = touch.current;
        touch.current = null;
        if (!t) return;
        const dx = e.changedTouches[0].clientX - t.x;
        const dy = e.changedTouches[0].clientY - t.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) (dx < 0 ? next : back)();
      }}
    >
      {/* Stage */}
      <div
        className="relative grid min-h-0 flex-1 place-items-center"
        onClick={(e) => {
          if (overview) return;
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX - r.left < r.width / 3) back();
          else next();
        }}
      >
        <div className="relative aspect-video w-[min(100vw,calc(var(--stage-h)*16/9))]" style={{ ["--stage-h" as string]: notes ? "calc(100dvh - 11rem)" : "100dvh" }}>
          {prevSlide && (
            <div className="absolute inset-0">
              <SlideView background={prevSlide.background} elements={prevSlide.content?.elements ?? []} className="h-full" />
            </div>
          )}
          {atEnd ? (
            <div key="end" className="absolute inset-0 grid place-items-center bg-black animate-in fade-in-0 duration-300 motion-reduce:animate-none">
              <div className="text-center">
                <p className="text-2xl font-black uppercase italic tracking-tighter md:text-4xl">End of presentation</p>
                <p className="mt-2 text-sm text-white/50">Click or press → to leave · Esc</p>
              </div>
            </div>
          ) : (
            <div key={slide.id} className="absolute inset-0 animate-in fade-in-0 duration-[400ms] ease-out motion-reduce:animate-none">
              <SlideView background={slide.background} elements={slide.content?.elements ?? []} className="h-full" />
            </div>
          )}
        </div>

        {blank && (
          <div
            className={cn("absolute inset-0 z-10 grid place-items-center", blank === "black" ? "bg-black" : "bg-white")}
            onClick={(e) => {
              e.stopPropagation();
              setBlank(null);
            }}
          />
        )}
      </div>

      {/* Speaker notes and what's next */}
      {notes && (
        <div className="flex h-44 shrink-0 gap-6 border-t border-white/10 bg-[#0b0b0d] px-6 py-4" onClick={(e) => e.stopPropagation()}>
          <div className="min-w-0 flex-1 overflow-y-auto">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/40">Notes · slide {Math.min(index, last) + 1}</p>
            <p className="whitespace-pre-wrap text-lg leading-relaxed text-white/90">{slide.notes?.trim() || <span className="text-white/35">No notes for this slide.</span>}</p>
          </div>
          <div className="hidden w-56 shrink-0 sm:block">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-white/40">Up next</p>
            {upNext ? (
              <div className="overflow-hidden rounded border border-white/10">
                <SlideView background={upNext.background} elements={upNext.content?.elements ?? []} />
              </div>
            ) : (
              <p className="text-sm text-white/40">End of presentation</p>
            )}
          </div>
        </div>
      )}

      {/* Progress */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[3px] bg-white/[0.06]">
        <div className="h-full bg-primary transition-[width] duration-300 ease-out" style={{ width: `${(Math.min(index + 1, slides.length) / slides.length) * 100}%` }} />
      </div>

      {/* Controls */}
      <div
        className={cn(
          "absolute bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/10 bg-[#111114] px-2 py-1.5 shadow-2xl shadow-black transition-opacity duration-300",
          showChrome ? "opacity-100" : "pointer-events-none opacity-0",
          notes && "bottom-[11.75rem]",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" onClick={back} disabled={index === 0} aria-label="Previous slide" className={btn}>
          <ChevronLeft />
        </button>
        <span className="min-w-16 px-1 text-center text-sm font-medium tabular-nums text-white/80">
          {Math.min(index + 1, slides.length)} / {slides.length}
        </span>
        <button type="button" onClick={next} aria-label="Next slide" className={btn}>
          <ChevronRight />
        </button>
        <span className="mx-1 h-5 w-px bg-white/10" />
        <span className="px-2 text-sm tabular-nums text-white/50" title="Time presenting">
          {formatTime(now - startedAt)}
        </span>
        <button type="button" onClick={() => setOverview(true)} aria-label="All slides (G)" title="All slides (G)" className={btn}>
          <LayoutGrid />
        </button>
        <button type="button" onClick={() => setNotes((o) => !o)} aria-label="Speaker notes (N)" title="Speaker notes (N)" aria-pressed={notes} className={cn(btn, notes && "bg-white/10 text-white")}>
          <NotebookText />
        </button>
        <button
          type="button"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.())?.catch?.(() => {})}
          aria-label={fullscreen ? "Leave full screen (F)" : "Full screen (F)"}
          title={fullscreen ? "Leave full screen (F)" : "Full screen (F)"}
          className={btn}
        >
          {fullscreen ? <Minimize /> : <Maximize />}
        </button>
        <button type="button" onClick={exit} aria-label="End show (Esc)" title="End show (Esc)" className={btn}>
          <X />
        </button>
      </div>

      {/* Every slide */}
      {overview && (
        <div className="absolute inset-0 z-40 overflow-y-auto bg-black p-6 animate-in fade-in-0 duration-200 md:p-10" onClick={(e) => e.stopPropagation()}>
          <div className="mx-auto mb-6 flex max-w-7xl items-center justify-between">
            <p className="text-2xl font-black uppercase italic tracking-tighter">All slides</p>
            <button type="button" onClick={() => setOverview(false)} aria-label="Close" className={btn}>
              <X />
            </button>
          </div>
          <ol className="mx-auto grid max-w-7xl grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
            {slides.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => {
                    go(i);
                    setOverview(false);
                  }}
                  className={cn(
                    "block w-full overflow-hidden rounded-md ring-offset-2 ring-offset-black transition-shadow",
                    i === index ? "ring-2 ring-violet" : "ring-1 ring-white/10 hover:ring-white/40",
                  )}
                >
                  <SlideView background={s.background} elements={s.content?.elements ?? []} />
                </button>
                <p className={cn("mt-1.5 text-xs tabular-nums", i === index ? "text-violet" : "text-white/50")}>{i + 1}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
