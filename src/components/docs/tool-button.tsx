"use client";

import type { ReactElement, ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Kbd } from "@/components/brand";
import { cn } from "@/lib/utils";

/** "Mod" in shortcut hints: ⌘ on Apple devices, Ctrl elsewhere. */
export function modKey(): string {
  if (typeof navigator === "undefined") return "Ctrl";
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl";
}

/** Splits "Mod+Shift+K" into keys and draws each as a Kbd. */
export function Shortcut({ keys, className }: { keys: string; className?: string }) {
  const mod = modKey();
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)}>
      {keys.split("+").map((k, i) => (
        <Kbd key={i} className="border-white/15 bg-white/[0.06] text-foreground/80">
          {k === "Mod" ? mod : k === "Shift" ? "⇧" : k === "Alt" ? (mod === "⌘" ? "⌥" : "Alt") : k}
        </Kbd>
      ))}
    </span>
  );
}

/** A dark tooltip with a label and an optional shortcut. */
export function Hint({ label, keys, children, side = "bottom" }: { label: string; keys?: string; children: ReactElement; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent
        side={side}
        sideOffset={6}
        className="gap-2 bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-lg shadow-black/40 ring-1 ring-white/10 [&>:last-child]:hidden"
      >
        {label}
        {keys && <Shortcut keys={keys} />}
      </TooltipContent>
    </Tooltip>
  );
}

export const toolClass = (active?: boolean) =>
  cn(
    "inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1 rounded-md px-1.5 text-sm transition-colors disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0",
    active ? "bg-primary/20 text-violet" : "text-zinc-300 hover:bg-white/[0.06] hover:text-foreground",
  );

/** One toolbar button: icon, tooltip with shortcut, pressed state. Keeps the editor's selection. */
export function ToolButton({
  label,
  keys,
  active,
  disabled,
  onClick,
  children,
  className,
}: {
  label: string;
  keys?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Hint label={label} keys={keys}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
        className={cn(toolClass(active), className)}
      >
        {children}
      </button>
    </Hint>
  );
}

export function ToolDivider({ className }: { className?: string }) {
  return <span aria-hidden className={cn("mx-1 h-5 w-px shrink-0 bg-white/[0.08]", className)} />;
}
