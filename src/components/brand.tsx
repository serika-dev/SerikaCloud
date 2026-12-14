/**
 * SerikaCloud's brand pieces, after SerikaMoe (components/kit.tsx and docs/design.md there):
 * a text wordmark, page headers with big tight uppercase italic titles and one muted
 * line under them, and plain empty states. Dark only, serika.moe's violet, Outfit.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type SuiteApp = "cloud" | "write" | "mail" | "present";

const APP_WORD: Record<SuiteApp, string> = {
  cloud: "Cloud",
  write: "Docs",
  mail: "Mail",
  present: "Present",
};

/** "Serika" + the app's name in violet. Text, not an image, so it never gets cut off. */
export function Wordmark({ app = "cloud", className }: { app?: SuiteApp; className?: string }) {
  return (
    <span className={cn("text-xl font-extrabold tracking-tight text-foreground", className)}>
      Serika<span className="text-violet">{APP_WORD[app]}</span>
    </span>
  );
}

/** A page title, one muted line under it, and the page's actions on the end side. */
export function PageHeader({
  title,
  meta,
  actions,
  className,
}: {
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="truncate pe-[0.15em] text-4xl font-black uppercase italic leading-[0.95] tracking-tighter md:text-6xl">
          {title}
        </h1>
        {meta && <p className="mt-2 text-sm text-muted-foreground tabular-nums">{meta}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A row or section title. */
export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={cn("text-lg font-black uppercase italic tracking-tighter md:text-2xl", className)}>{children}</h2>
  );
}

/** What's missing, how it gets filled, and the action. A dashed box inside a page. */
export function EmptyState({
  icon,
  title,
  hint,
  action,
  children,
  className,
}: {
  icon?: ReactNode;
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  /** Anything under the action, such as a row of starting points. */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 px-6 py-16 text-center",
        className,
      )}
    >
      {icon && (
        <div className="mb-5 grid size-14 place-items-center rounded-full border border-white/[0.08] bg-white/[0.03] text-violet [&_svg]:size-6">
          {icon}
        </div>
      )}
      <p className="text-lg font-bold tracking-tight">{title}</p>
      {hint && <p className="mt-1.5 max-w-[52ch] text-sm text-muted-foreground">{hint}</p>}
      {action && <div className="mt-6 flex flex-wrap items-center justify-center gap-2">{action}</div>}
      {children && <div className="mt-8 w-full">{children}</div>}
    </div>
  );
}

/** A keyboard key, for shortcut hints in menus, tooltips and help. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded border border-white/10 bg-white/[0.04] px-1 font-sans text-[11px] font-medium leading-none text-muted-foreground",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export type SaveState = "saved" | "saving" | "unsaved" | "error";

const SAVE_DOT: Record<SaveState, string> = {
  saved: "bg-ok",
  saving: "bg-warn",
  unsaved: "bg-faint",
  error: "bg-danger",
};

const SAVE_WORD: Record<SaveState, string> = {
  saved: "Saved",
  saving: "Saving",
  unsaved: "Edited",
  error: "Not saved",
};

/** Where an editor's changes are: a coloured dot and a word (no badges). */
export function SaveStatus({ state, className }: { state: SaveState; className?: string }) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums", className)}
    >
      <span className={cn("size-1.5 rounded-full transition-colors", SAVE_DOT[state])} />
      {SAVE_WORD[state]}
    </span>
  );
}

/** One quiet container of rows split by thin lines (SerikaMoe's Panel). */
export function Panel({
  title,
  description,
  children,
  className,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={className}>
      {title && <h2 className="text-lg font-bold tracking-tight">{title}</h2>}
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <div
        className={cn(
          "divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.02]",
          title && "mt-4",
        )}
      >
        {children}
      </div>
    </section>
  );
}

/** Headline numbers: one container split into cells (SerikaMoe's StatStrip). */
export function StatStrip({ stats }: { stats: Array<{ label: string; value: ReactNode }> }) {
  return (
    <div className="grid grid-cols-2 divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.02] md:grid-cols-4 md:divide-x">
      {stats.map((s) => (
        <div key={s.label} className="px-5 py-4">
          <p className="text-sm text-muted-foreground">{s.label}</p>
          <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums">{s.value}</p>
        </div>
      ))}
    </div>
  );
}
