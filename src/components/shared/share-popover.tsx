"use client";

import { useState } from "react";
import { Check, Copy, Globe, Loader2, Lock, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Share button for a document or presentation: private, or readable by anyone with the
 * link. Talks to `{endpoint}` (POST makes a link, DELETE removes it).
 */
export function SharePopover({
  endpoint,
  viewPath,
  shareId,
  onChange,
  noun,
}: {
  endpoint: string;
  /** e.g. "/view/doc/" — the share id is appended. */
  viewPath: string;
  shareId: string | null;
  onChange: (id: string | null) => void;
  noun: string;
}) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = shareId && typeof window !== "undefined" ? `${window.location.origin}${viewPath}${shareId}` : "";

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Couldn't copy. Select the link and copy it.");
    }
  };

  const enable = async () => {
    setBusy(true);
    try {
      const res = await fetch(endpoint, { method: "POST" });
      if (!res.ok) throw new Error();
      const { shareId: id } = await res.json();
      onChange(id);
      await copy(`${window.location.origin}${viewPath}${id}`);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't make a share link");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const res = await fetch(endpoint, { method: "DELETE" });
      if (!res.ok) throw new Error();
      onChange(null);
      toast.success("Link turned off");
    } catch {
      toast.error("Couldn't turn the link off");
    } finally {
      setBusy(false);
    }
  };

  const option = (on: boolean) =>
    cn(
      "flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors disabled:opacity-60",
      on ? "border-primary/60 bg-primary/[0.06]" : "border-white/[0.08] hover:border-white/20",
    );

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="outline" className="h-8 gap-1.5 rounded-full border-white/10 bg-transparent px-3 data-popup-open:bg-white/[0.06]" />
        }
      >
        {shareId ? <span className="size-1.5 rounded-full bg-violet" /> : <Share2 className="size-3.5" />}
        <span className="hidden sm:inline">Share</span>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-[22rem] gap-3 p-4">
        <div>
          <p className="text-base font-bold tracking-tight">Share this {noun}</p>
          <p className="text-sm text-muted-foreground">People with the link can read it. Only you can edit.</p>
        </div>
        <div className="space-y-2">
          <button type="button" disabled={busy} onClick={() => shareId && disable()} className={option(!shareId)}>
            <Lock className={cn("mt-0.5 size-4 shrink-0", !shareId ? "text-violet" : "text-muted-foreground")} />
            <span>
              <span className="block text-sm font-semibold">Private</span>
              <span className="block text-xs text-muted-foreground">Only you can open it</span>
            </span>
          </button>
          <button type="button" disabled={busy} onClick={() => !shareId && enable()} className={option(!!shareId)}>
            <Globe className={cn("mt-0.5 size-4 shrink-0", shareId ? "text-violet" : "text-muted-foreground")} />
            <span className="flex-1">
              <span className="block text-sm font-semibold">Anyone with the link</span>
              <span className="block text-xs text-muted-foreground">Can view, without signing in</span>
            </span>
            {busy && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
          </button>
        </div>
        {shareId && (
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={url}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="Share link"
              className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-xs text-muted-foreground outline-none focus:border-ring"
            />
            <Button onClick={() => copy(url)} className="h-9 rounded-lg">
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
