"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link2, ExternalLink, Trash2, Copy, Check } from "lucide-react";
import { EmptyState, PageHeader, Panel } from "@/components/brand";
import { format } from "date-fns";
import { formatBytes } from "@/lib/utils";
import { toast } from "sonner";

interface ShareLinkData {
  id: string;
  shortId: string;
  expiresAt: string | null;
  createdAt: string;
  hasPassword: boolean;
  maxDownloads: number | null;
  downloadCount: number;
  file: {
    name: string;
    mimeType: string;
    size: string;
  };
}

export default function SharedPage() {
  const [links, setLinks] = useState<ShareLinkData[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchLinks = async () => {
    try {
      const res = await fetch("/api/share");
      if (res.ok) {
        const data = await res.json();
        setLinks(data.shareLinks);
      }
    } catch {
      toast.error("Failed to load shared links");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLinks();
  }, []);

  const copyLink = async (shortId: string, fileName: string) => {
    const url = `${window.location.origin}/share/${shortId}/${encodeURIComponent(fileName)}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      toast.error("Couldn't copy: your browser blocked the clipboard");
      return;
    }
    setCopiedId(shortId);
    toast.success("Link copied");
    setTimeout(() => setCopiedId(null), 2000);
  };

  const deleteLink = async (linkId: string) => {
    try {
      const res = await fetch(`/api/share?id=${linkId}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setLinks((prev) => prev.filter((l) => l.id !== linkId));
      toast.success("Share link removed");
    } catch {
      toast.error("Failed to remove share link");
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Shared links"
        meta={loading ? "\u00a0" : `${links.length} ${links.length === 1 ? "link" : "links"} · anyone with a link can download the file`}
      />

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : links.length === 0 ? (
        <EmptyState
          icon={<Link2 />}
          title="Nothing is shared yet"
          hint="Open a file's menu and choose Share to make a link. Links can have a password, an expiry date and a download limit."
        />
      ) : (
        <Panel>
          {links.map((link) => {
            const isExpired = !!link.expiresAt && new Date(link.expiresAt) < new Date();
            const isLimitReached = link.maxDownloads != null && link.downloadCount >= link.maxDownloads;
            const inactive = isExpired || isLimitReached;
            const details = [
              formatBytes(Number(link.file.size)),
              `shared ${format(new Date(link.createdAt), "MMM d, yyyy")}`,
              link.hasPassword ? "password" : null,
              link.maxDownloads != null ? `${link.downloadCount}/${link.maxDownloads} downloads` : `${link.downloadCount} downloads`,
              link.expiresAt && !isExpired ? `until ${format(new Date(link.expiresAt), "MMM d")}` : null,
            ].filter(Boolean);

            return (
              <div key={link.id} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-white/[0.03] sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className={`truncate font-medium ${inactive ? "text-muted-foreground" : ""}`}>{link.file.name}</p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground tabular-nums">{details.join(" · ")}</p>
                </div>

                <span className="hidden shrink-0 items-center gap-2 text-xs text-muted-foreground sm:inline-flex">
                  <span className={`size-1.5 rounded-full ${inactive ? "bg-danger" : "bg-ok"}`} />
                  {isExpired ? "Expired" : isLimitReached ? "Limit reached" : "Active"}
                </span>

                <div className="flex shrink-0 items-center gap-0.5">
                  <Button variant="ghost" size="icon" aria-label="Copy link" onClick={() => copyLink(link.shortId, link.file.name)}>
                    {copiedId === link.shortId ? <Check className="size-4 text-ok" /> : <Copy className="size-4" />}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Open link"
                    onClick={() => window.open(`/share/${link.shortId}/${encodeURIComponent(link.file.name)}`, "_blank", "noopener")}
                  >
                    <ExternalLink className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remove link"
                    className="text-muted-foreground hover:bg-destructive/15 hover:text-danger"
                    onClick={() => deleteLink(link.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </Panel>
      )}
    </div>
  );
}
