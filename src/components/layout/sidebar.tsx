"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { Clock, ExternalLink, Files, Gauge, LogOut, Menu, Share2, Users, X, type LucideIcon } from "lucide-react";
import { AppSwitcher } from "@/components/shared/app-switcher";
import { StorageIndicator } from "@/components/files/storage-indicator";
import { Wordmark } from "@/components/brand";
import { cn } from "@/lib/utils";

export interface ShellUser {
  name: string;
  email: string;
  image?: string | null;
  storageUsed: number;
  storageLimit: number;
  isAdmin?: boolean;
}

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Also current on these path prefixes (e.g. folders under My Files). */
  match?: string[];
}

const FILE_NAV: NavItem[] = [
  { href: "/", label: "My Files", icon: Files, match: ["/folder/"] },
  { href: "/recent", label: "Recent", icon: Clock },
  { href: "/shared", label: "Shared links", icon: Share2 },
];

const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Overview", icon: Gauge },
  { href: "/admin/users", label: "Users", icon: Users },
];

function isCurrent(item: NavItem, pathname: string) {
  return pathname === item.href || (item.match ?? []).some((p) => pathname.startsWith(p));
}

function NavLink({ item, pathname, onNavigate }: { item: NavItem; pathname: string; onNavigate: () => void }) {
  const active = isCurrent(item, pathname);
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active ? "bg-primary/10 text-violet" : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground",
      )}
    >
      <item.icon className="size-4 shrink-0" />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

export function UserBadge({ user }: { user: Pick<ShellUser, "name" | "email" | "image"> }) {
  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();
  return (
    <div className="flex min-w-0 items-center gap-3">
      {user.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.image} alt="" className="size-8 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/20 text-sm font-bold text-violet">
          {initial}
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{user.name}</p>
        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
      </div>
    </div>
  );
}

function SidebarContent({
  user,
  accountUrl,
  pathname,
  onNavigate,
}: {
  user: ShellUser | null;
  accountUrl: string;
  pathname: string;
  onNavigate: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2 px-4">
        <AppSwitcher current="cloud" />
        <Link href="/" onClick={onNavigate} aria-label="SerikaCloud home">
          <Wordmark app="cloud" />
        </Link>
      </div>
      <div className="h-px bg-border" />

      <nav aria-label="Files" className="flex-1 overflow-y-auto px-3 py-4">
        <div className="space-y-0.5">
          {FILE_NAV.map((item) => (
            <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
          ))}
        </div>
        {user?.isAdmin && (
          <div className="pt-6">
            <p className="px-3 pb-1 text-xs font-medium text-muted-foreground/80">Admin</p>
            <div className="space-y-0.5">
              {ADMIN_NAV.map((item) => (
                <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
              ))}
            </div>
          </div>
        )}
      </nav>

      <div className="space-y-4 border-t border-border px-4 py-4">
        {user && <StorageIndicator used={user.storageUsed} limit={user.storageLimit} />}
        {user && (
          <div className="flex items-center justify-between gap-2">
            <UserBadge user={user} />
            <div className="flex shrink-0 items-center">
              <a
                href={accountUrl}
                target="_blank"
                rel="noreferrer"
                title="Serika account"
                aria-label="Manage your Serika account"
                className="grid size-9 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.04] hover:text-foreground"
              >
                <ExternalLink className="size-4" />
              </a>
              <button
                type="button"
                onClick={() => signOut({ callbackUrl: "/login" })}
                title="Sign out"
                aria-label="Sign out"
                className="grid size-9 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.04] hover:text-foreground"
              >
                <LogOut className="size-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function Sidebar({ user, accountUrl }: { user: ShellUser | null; accountUrl: string }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Close the drawer on Escape.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  return (
    <>
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-background/95 px-3 md:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          className="grid size-10 place-items-center rounded-md text-muted-foreground hover:text-foreground"
        >
          <Menu className="size-5" />
        </button>
        <Link href="/">
          <Wordmark app="cloud" className="text-lg" />
        </Link>
      </div>

      {mobileOpen && <div className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={() => setMobileOpen(false)} />}

      <aside
        className={cn(
          "fixed left-0 top-0 z-50 h-dvh w-60 border-r border-sidebar-border bg-sidebar transition-transform duration-200 md:sticky md:z-auto md:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        {mobileOpen && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close menu"
            className="absolute right-2 top-3 grid size-10 place-items-center rounded-md text-muted-foreground hover:text-foreground md:hidden"
          >
            <X className="size-5" />
          </button>
        )}
        <SidebarContent user={user} accountUrl={accountUrl} pathname={pathname} onNavigate={() => setMobileOpen(false)} />
      </aside>
    </>
  );
}
