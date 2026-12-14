"use client";

import { formatBytes } from "@/lib/utils";

interface StorageIndicatorProps {
  used: number;
  limit: number;
}

export function StorageIndicator({ used, limit }: StorageIndicatorProps) {
  const percentage = limit > 0 ? Math.min((used / limit) * 100, 100) : 100;
  const isNearFull = percentage > 80;
  const isFull = percentage > 95;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-semibold">Storage</span>
        <span className="text-muted-foreground tabular-nums">{Math.round(percentage)}%</span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-raised"
        role="progressbar"
        aria-label="Storage used"
        aria-valuenow={Math.round(percentage)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${isFull ? "bg-danger" : isNearFull ? "bg-warn" : "bg-primary"}`}
          style={{ width: `${percentage}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        <span className={isFull ? "font-medium text-danger" : ""}>{formatBytes(used)}</span> of {formatBytes(limit)}
      </p>
    </div>
  );
}
