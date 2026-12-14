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
  className,
}: {
  icon?: ReactNode;
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 px-6 py-16 text-center",
        className,
      )}
    >
      {icon && <div className="mb-4 text-muted-foreground [&_svg]:size-8">{icon}</div>}
      <p className="text-base font-semibold">{title}</p>
      {hint && <p className="mt-1 max-w-[52ch] text-sm text-muted-foreground">{hint}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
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
