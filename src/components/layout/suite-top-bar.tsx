"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { signOut, useSession } from "next-auth/react";
import { ArrowLeft, LogOut } from "lucide-react";
import { AppSwitcher } from "@/components/shared/app-switcher";
import { Wordmark, type SuiteApp } from "@/components/brand";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const HOME: Record<SuiteApp, string> = { cloud: "/", write: "/write", mail: "/mail", present: "/present" };

/**
 * The slim bar across the top of Docs, Mail and Present: apps, wordmark, actions, you.
 *
 * On a home page it shows the wordmark. In an editor pass `title` (the document's name,
 * usually an input) and `status`: the wordmark then reads as a breadcrumb back home,
 * and on small screens a back arrow takes its place.
 */
export function SuiteTopBar({
  app,
  title,
  status,
  children,
  className,
}: {
  app: SuiteApp;
  title?: ReactNode;
  status?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const editor = title !== undefined;

  return (
    <header
      className={cn(
        "flex h-14 shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] bg-background px-2 sm:px-4",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
        <AppSwitcher current={app} />
        {editor ? (
          <>
            <Link
              href={HOME[app]}
              aria-label="Back"
              className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.04] hover:text-foreground md:hidden"
            >
              <ArrowLeft className="size-4" />
            </Link>
            <Link href={HOME[app]} className="hidden shrink-0 rounded-md px-1 py-0.5 transition-opacity hover:opacity-80 md:block">
              <Wordmark app={app} className="text-base" />
            </Link>
            <span aria-hidden className="hidden text-lg font-light text-white/15 md:block">
              /
            </span>
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="min-w-0 max-w-md flex-1">{title}</div>
              {status && <div className="hidden shrink-0 sm:block">{status}</div>}
            </div>
          </>
        ) : (
          <Link href={HOME[app]} className="truncate">
            <Wordmark app={app} className="text-lg" />
          </Link>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {children}
        <UserMenu />
      </div>
    </header>
  );
}

/** The signed-in user's avatar, opening their name, email and sign out. */
function UserMenu() {
  const { data } = useSession();
  const user = data?.user;
  if (!user) return null;
  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Your account"
        className="ms-1 grid size-9 place-items-center rounded-full transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {user.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.image} alt="" className="size-8 rounded-full object-cover" />
        ) : (
          <span className="grid size-8 place-items-center rounded-full bg-primary/20 text-sm font-bold text-violet">{initial}</span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-60 p-1.5">
        <div className="px-2 py-2">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          {user.email && <p className="truncate text-xs text-muted-foreground">{user.email}</p>}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/login" })} className="gap-2 py-1.5">
          <LogOut className="size-4 text-muted-foreground" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
