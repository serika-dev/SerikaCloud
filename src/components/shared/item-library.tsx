"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import {
  ArrowUpDown,
  Check,
  Copy,
  ExternalLink,
  LayoutGrid,
  List,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, Kbd, PageHeader, type SuiteApp } from "@/components/brand";
import { SuiteTopBar } from "@/components/layout/suite-top-bar";
import { cn } from "@/lib/utils";

export interface LibraryItem {
  id: string;
  title: string;
  updatedAt: string;
  createdAt?: string;
  shareId?: string | null;
}

/** A way to start: a name, a small picture, and what to create. */
export interface LibraryTemplate {
  id: string;
  label: string;
  hint?: string;
  preview: ReactNode;
  /** Body for POST {apiBase}. */
  body: Record<string, unknown>;
  /** Runs after the item exists, before opening it (e.g. to add slides). */
  after?: (id: string) => Promise<void>;
}

type SortKey = "updated" | "created" | "title";
type View = "grid" | "list";

const SORTS: Record<SortKey, string> = {
  updated: "Last edited",
  created: "Date created",
  title: "Name",
};

/**
 * The home page of Docs and Present: a big title, ways to start, then everything you've
 * made as cards or rows. `preview` draws an item's artwork, `detail` adds to its meta line.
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
  templates,
  duplicate,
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
  templates?: LibraryTemplate[];
  /** Copies an item and returns the copy's id. */
  duplicate?: (item: T) => Promise<string>;
  aspect?: string;
}) {
  const router = useRouter();
  const [items, setItems] = useState<T[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>("updated");
  const [view, setView] = useState<View>("grid");
  const [renaming, setRenaming] = useState<T | null>(null);
  const [deleting, setDeleting] = useState<T | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const prefKey = `serika:${app}:library`;

  // Remember sort and view per app
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(prefKey) || "{}");
      if (saved.sort in SORTS) setSort(saved.sort);
      if (saved.view === "grid" || saved.view === "list") setView(saved.view);
    } catch {}
  }, [prefKey]);
  useEffect(() => {
    try {
      localStorage.setItem(prefKey, JSON.stringify({ sort, view }));
    } catch {}
  }, [prefKey, sort, view]);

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

  // "/" jumps to search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const create = async (picked?: LibraryTemplate) => {
    // The plain "New" button uses the app's blank template when it has one
    const template = picked ?? templates?.find((t) => t.id === "blank");
    const key = template?.id ?? "blank";
    setCreating(key);
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(template?.body ?? { title: newTitle }),
      });
      if (!res.ok) throw new Error();
      const item = await res.json();
      if (template?.after) await template.after(item.id).catch(() => toast.error("Some of the template didn't copy"));
      router.push(`${routeBase}/${item.id}`);
    } catch {
      toast.error(`Couldn't create a ${noun.one}`);
      setCreating(null);
    }
  };

  const remove = async (item: T) => {
    const res = await fetch(`${apiBase}/${item.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      toast.error(`Couldn't delete that ${noun.one}`);
      return;
    }
    setItems((prev) => prev.filter((d) => d.id !== item.id));
    toast.success(`Deleted “${item.title}”`);
  };

  const rename = async (item: T, next: string) => {
    const value = next.trim() || item.title;
    if (value === item.title) return;
    setItems((prev) => prev.map((d) => (d.id === item.id ? { ...d, title: value } : d)));
    const res = await fetch(`${apiBase}/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: value }),
    }).catch(() => null);
    if (!res?.ok) {
      setItems((prev) => prev.map((d) => (d.id === item.id ? { ...d, title: item.title } : d)));
      toast.error("Couldn't rename it");
    }
  };

  const copy = async (item: T) => {
    if (!duplicate) return;
    const id = toast.loading(`Copying “${item.title}”`);
    try {
      await duplicate(item);
      await load();
      toast.success("Copy made", { id });
    } catch {
      toast.error(`Couldn't copy that ${noun.one}`, { id });
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((d) => d.title.toLowerCase().includes(q));
    const time = (s?: string) => (s ? new Date(s).getTime() : 0);
    return [...list].sort((a, b) =>
      sort === "title"
        ? a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true })
        : sort === "created"
          ? time(b.createdAt) - time(a.createdAt)
          : time(b.updatedAt) - time(a.updatedAt),
    );
  }, [items, search, sort]);

  const open = (item: T) => router.push(`${routeBase}/${item.id}`);

  const itemMenu = (item: T) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`More for ${item.title}`}
        onClick={(e) => e.stopPropagation()}
        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground data-popup-open:bg-white/[0.06] data-popup-open:text-foreground"
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onClick={() => open(item)}>
          <ExternalLink className="text-muted-foreground" /> Open
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => window.open(`${routeBase}/${item.id}`, "_blank", "noopener")}>
          <ExternalLink className="text-muted-foreground" /> Open in new tab
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setRenaming(item)}>
          <Pencil className="text-muted-foreground" /> Rename
        </DropdownMenuItem>
        {duplicate && (
          <DropdownMenuItem onClick={() => copy(item)}>
            <Copy className="text-muted-foreground" /> Make a copy
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => setDeleting(item)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const meta = (item: T) =>
    [formatDistanceToNow(new Date(item.updatedAt), { addSuffix: true }), detail?.(item)].filter(Boolean).join(" · ");

  const gridCols = "grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-5 lg:grid-cols-4 xl:grid-cols-5";

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <SuiteTopBar app={app}>
        <Button size="sm" className="h-8 rounded-full px-3 sm:hidden" onClick={() => create()} disabled={!!creating}>
          <Plus className="size-4" />
          New
        </Button>
      </SuiteTopBar>
      <main className="flex-1 overflow-auto">
        <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 md:px-8 md:py-12">
          <PageHeader
            title={title}
            meta={loading ? " " : `${items.length} ${items.length === 1 ? noun.one : noun.many}`}
            actions={
              <Button size="lg" className="hidden h-10 rounded-full px-4 sm:inline-flex" onClick={() => create()} disabled={!!creating}>
                {creating === "blank" ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                New {noun.one}
              </Button>
            }
          />

          {templates && templates.length > 0 && (
            <section aria-labelledby="start-heading">
              <h2 id="start-heading" className="mb-3 text-sm font-semibold text-muted-foreground">
                Start something new
              </h2>
              <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-none md:gap-4">
                {templates.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => create(t)}
                    disabled={!!creating}
                    className="group w-40 shrink-0 text-left disabled:opacity-60 md:w-48"
                  >
                    <div
                      className={cn(
                        "relative overflow-hidden rounded-lg border border-white/[0.08] transition-colors group-hover:border-primary/70 group-focus-visible:border-primary",
                        aspect,
                      )}
                    >
                      {t.preview}
                      {creating === t.id && (
                        <div className="absolute inset-0 grid place-items-center bg-black/60">
                          <Loader2 className="size-5 animate-spin text-violet" />
                        </div>
                      )}
                    </div>
                    <p className="mt-2 truncate text-sm font-semibold">{t.label}</p>
                    {t.hint && <p className="truncate text-xs text-muted-foreground">{t.hint}</p>}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="me-auto text-sm font-semibold text-muted-foreground">
                {search ? `Results for “${search}”` : `Your ${noun.many}`}
              </h2>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={searchRef}
                  placeholder={`Search ${noun.many}`}
                  aria-label={`Search ${noun.many}`}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setSearch("");
                      e.currentTarget.blur();
                    }
                  }}
                  className="h-9 rounded-full border-white/10 bg-white/[0.03] pl-9 pr-9"
                />
                {search ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearch("")}
                    className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : (
                  <Kbd className="absolute right-2.5 top-1/2 -translate-y-1/2">/</Kbd>
                )}
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger className="inline-flex h-9 items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 text-sm text-muted-foreground transition-colors hover:text-foreground">
                  <ArrowUpDown className="size-3.5" />
                  {SORTS[sort]}
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuLabel>Sort by</DropdownMenuLabel>
                  {(Object.keys(SORTS) as SortKey[]).map((k) => (
                    <DropdownMenuItem key={k} onClick={() => setSort(k)}>
                      <Check className={cn("size-4", sort === k ? "text-violet" : "invisible")} />
                      {SORTS[k]}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <div className="flex h-9 items-center rounded-full border border-white/10 bg-white/[0.03] p-0.5" role="group" aria-label="View">
                {(["grid", "list"] as const).map((v) => {
                  const Icon = v === "grid" ? LayoutGrid : List;
                  return (
                    <button
                      key={v}
                      type="button"
                      aria-label={v === "grid" ? "Grid view" : "List view"}
                      aria-pressed={view === v}
                      onClick={() => setView(v)}
                      className={cn(
                        "grid h-full w-9 place-items-center rounded-full transition-colors",
                        view === v ? "bg-white/[0.08] text-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Icon className="size-4" />
                    </button>
                  );
                })}
              </div>
            </div>

            {loading ? (
              <div className={gridCols}>
                {Array.from({ length: 10 }).map((_, i) => (
                  <div key={i}>
                    <div className={cn(aspect, "rounded-lg bg-white/[0.03]")} />
                    <div className="mt-2.5 h-3.5 w-2/3 rounded bg-white/[0.04]" />
                    <div className="mt-1.5 h-3 w-1/3 rounded bg-white/[0.03]" />
                  </div>
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={search ? <Search /> : icon}
                title={search ? `Nothing called “${search}”` : `No ${noun.many} yet`}
                hint={search ? "Check the spelling, or try fewer words." : emptyHint}
                action={
                  search ? (
                    <Button variant="outline" className="rounded-full" onClick={() => setSearch("")}>
                      Clear search
                    </Button>
                  ) : (
                    <Button className="h-10 rounded-full px-4" onClick={() => create()} disabled={!!creating}>
                      <Plus className="size-4" /> New {noun.one}
                    </Button>
                  )
                }
              />
            ) : view === "grid" ? (
              <div className={gridCols}>
                {filtered.map((item) => (
                  <div
                    key={item.id}
                    role="link"
                    tabIndex={0}
                    onClick={() => open(item)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && e.key === "Enter") open(item);
                    }}
                    className="group cursor-pointer rounded-lg outline-none"
                  >
                    <div
                      className={cn(
                        "overflow-hidden rounded-lg border border-white/[0.08] transition-colors group-hover:border-white/25 group-focus-visible:border-primary",
                        aspect,
                      )}
                    >
                      {preview(item)}
                    </div>
                    <div className="mt-2.5 flex items-start gap-1">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{item.title}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                          {item.shareId && <span className="size-1.5 shrink-0 rounded-full bg-violet" title="Shared with a link" />}
                          {meta(item)}
                        </p>
                      </div>
                      <div className="-me-1.5 shrink-0 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 md:has-[[data-popup-open]]:opacity-100">
                        {itemMenu(item)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.02]">
                {filtered.map((item) => (
                  <div
                    key={item.id}
                    role="link"
                    tabIndex={0}
                    onClick={() => open(item)}
                    onKeyDown={(e) => {
                      if (e.target === e.currentTarget && e.key === "Enter") open(item);
                    }}
                    className="group flex cursor-pointer items-center gap-4 px-3 py-2.5 outline-none transition-colors hover:bg-white/[0.03] focus-visible:bg-white/[0.04]"
                  >
                    <div className={cn("w-20 shrink-0 overflow-hidden rounded border border-white/[0.08]", aspect)}>{preview(item)}</div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{item.title}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground sm:hidden">{meta(item)}</p>
                    </div>
                    <p className="hidden w-48 shrink-0 truncate text-sm text-muted-foreground sm:block">{meta(item)}</p>
                    <p className="hidden w-24 shrink-0 items-center gap-1.5 text-sm text-muted-foreground md:flex">
                      {item.shareId ? (
                        <>
                          <span className="size-1.5 rounded-full bg-violet" /> Shared
                        </>
                      ) : (
                        "Private"
                      )}
                    </p>
                    <div className="shrink-0">{itemMenu(item)}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      <RenameDialog
        key={renaming?.id ?? "none"}
        item={renaming}
        noun={noun.one}
        onClose={() => setRenaming(null)}
        onRename={(value) => renaming && rename(renaming, value)}
      />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleting?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This {noun.one} and its share link go away for good. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleting) void remove(deleting);
                setDeleting(null);
              }}
            >
              <Trash2 className="size-4" /> Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function RenameDialog({
  item,
  noun,
  onClose,
  onRename,
}: {
  item: LibraryItem | null;
  noun: string;
  onClose: () => void;
  onRename: (value: string) => void;
}) {
  const [value, setValue] = useState(item?.title ?? "");
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle className="text-base font-bold">Rename {noun}</DialogTitle>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRename(value);
            onClose();
          }}
          className="space-y-4"
        >
          <Input autoFocus value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} className="h-10" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Rename</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
