"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { MoreHorizontal, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState, PageHeader, type SuiteApp } from "@/components/brand";
import { SuiteTopBar } from "@/components/layout/suite-top-bar";

export interface LibraryItem {
  id: string;
  title: string;
  updatedAt: string;
}

/**
 * The home page of Docs and Present: a big title, search, and a grid of cards.
 * `preview` draws a card's artwork, `detail` adds to its meta line.
 */
export function ItemLibrary<T extends LibraryItem>({
  app,
  title,
  noun,
  apiBase,
  routeBase,
  newTitle,
  emptyHint,
  icon,
  preview,
  detail,
  aspect = "aspect-[4/3]",
}: {
  app: SuiteApp;
  title: string;
  noun: { one: string; many: string };
  apiBase: string;
  routeBase: string;
  newTitle: string;
  emptyHint: string;
  icon: ReactNode;
  preview: (item: T) => ReactNode;
  detail?: (item: T) => string | null;
  aspect?: string;
}) {
  const router = useRouter();
  const [items, setItems] = useState<T[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(apiBase, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []);
    } catch {
      toast.error(`Couldn't load your ${noun.many}`);
    } finally {
      setLoading(false);
    }
  }, [apiBase, noun.many]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    setCreating(true);
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle }),
      });
      if (!res.ok) throw new Error();
      const item = await res.json();
      router.push(`${routeBase}/${item.id}`);
    } catch {
      toast.error(`Couldn't create a ${noun.one}`);
      setCreating(false);
    }
  };

  const remove = async (item: T) => {
    if (!window.confirm(`Delete “${item.title}”? This can't be undone.`)) return;
    const res = await fetch(`${apiBase}/${item.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      toast.error(`Couldn't delete that ${noun.one}`);
      return;
    }
    setItems((prev) => prev.filter((d) => d.id !== item.id));
    toast.success("Deleted");
  };

  const filtered = useMemo(
    () => items.filter((d) => d.title.toLowerCase().includes(search.trim().toLowerCase())),
    [items, search],
  );

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <SuiteTopBar app={app} />
      <main className="flex-1 overflow-auto">
        <div className="mx-auto max-w-7xl space-y-8 px-4 py-6 md:px-8 md:py-10">
          <PageHeader
            title={title}
            meta={loading ? " " : `${items.length} ${items.length === 1 ? noun.one : noun.many}`}
            actions={
              <Button size="lg" onClick={create} disabled={creating}>
                <Plus className="size-4" />
                New {noun.one}
              </Button>
            }
          />

          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={`Search ${noun.many}`}
              aria-label={`Search ${noun.many}`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 border-white/10 bg-white/[0.04] pl-9"
            />
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className={`${aspect} animate-pulse rounded-lg bg-white/[0.04]`} />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={icon}
              title={search ? `No ${noun.many} match “${search}”` : `No ${noun.many} yet`}
              hint={search ? "Try another name." : emptyHint}
              action={
                !search && (
                  <Button onClick={create} disabled={creating}>
                    <Plus className="size-4" /> New {noun.one}
                  </Button>
                )
              }
            />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
              {filtered.map((item) => {
                const extra = detail?.(item);
                return (
                  <div
                    key={item.id}
                    role="link"
                    tabIndex={0}
                    onClick={() => router.push(`${routeBase}/${item.id}`)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && e.key === "Enter") router.push(`${routeBase}/${item.id}`);
                    }}
                    className="group relative flex cursor-pointer flex-col overflow-hidden rounded-lg border border-white/[0.06] bg-white/[0.03] transition-colors hover:border-white/15 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className={`${aspect} overflow-hidden`}>
                      <div className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]">{preview(item)}</div>
                    </div>
                    <div className="border-t border-white/[0.06] px-3 py-2.5">
                      <p className="truncate pe-7 text-sm font-semibold">{item.title}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {[formatDistanceToNow(new Date(item.updatedAt), { addSuffix: true }), extra].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="absolute bottom-2 right-1.5" onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          aria-label={`More for ${item.title}`}
                          className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
                        >
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => remove(item)} className="text-danger">
                            <Trash2 className="mr-2 size-4" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
