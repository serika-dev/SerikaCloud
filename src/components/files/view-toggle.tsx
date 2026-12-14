"use client";

import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/utils";

interface ViewToggleProps {
  view: "grid" | "list";
  onViewChange: (view: "grid" | "list") => void;
}

export function ViewToggle({ view, onViewChange }: ViewToggleProps) {
  const item = (value: "grid" | "list", label: string, Icon: typeof List) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={view === value}
      onClick={() => onViewChange(value)}
      className={cn(
        "grid size-9 place-items-center transition-colors",
        view === value ? "bg-white/[0.08] text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="size-4" />
    </button>
  );
  return (
    <div className="flex shrink-0 overflow-hidden rounded-md border border-white/10">
      {item("grid", "Grid view", LayoutGrid)}
      {item("list", "List view", List)}
    </div>
  );
}
