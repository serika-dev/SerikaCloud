"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { signOut, useSession } from "next-auth/react";
import { LogOut } from "lucide-react";
import { AppSwitcher } from "@/components/shared/app-switcher";
import { Wordmark, type SuiteApp } from "@/components/brand";

const HOME: Record<SuiteApp, string> = { cloud: "/", write: "/write", mail: "/mail", present: "/present" };

/** The slim bar across the top of Docs, Mail and Present: apps, wordmark, actions, you. */
export function SuiteTopBar({ app, children }: { app: SuiteApp; children?: ReactNode }) {
  const { data } = useSession();
  const user = data?.user;
  const initial = (user?.name || user?.email || "?").trim().charAt(0).toUpperCase();

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-2">
        <AppSwitcher current={app} />
        <Link href={HOME[app]} className="truncate">
          <Wordmark app={app} className="text-lg" />
        </Link>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {children}
        {user && (
          <div className="flex items-center gap-1 ps-1">
            {user.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.image} alt="" title={user.name ?? undefined} className="size-8 rounded-full object-cover" />
            ) : (
              <span title={user.name ?? undefined} className="grid size-8 place-items-center rounded-full bg-primary/20 text-sm font-bold text-violet">
                {initial}
              </span>
            )}
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/login" })}
              aria-label="Sign out"
              title="Sign out"
              className="grid size-9 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.04] hover:text-foreground"
            >
              <LogOut className="size-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
