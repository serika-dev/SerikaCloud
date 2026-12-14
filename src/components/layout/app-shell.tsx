"use client";

import { useCallback, useEffect, useState } from "react";
import { SessionProvider } from "next-auth/react";
import { Sidebar, type ShellUser } from "./sidebar";

interface AppShellProps {
  children: React.ReactNode;
  accountUrl: string;
  initialUser: Pick<ShellUser, "name" | "email" | "image" | "isAdmin">;
}

export function AppShell({ children, accountUrl, initialUser }: AppShellProps) {
  const [user, setUser] = useState<ShellUser | null>(null);

  const fetchUser = useCallback(async () => {
    try {
      const res = await fetch("/api/user", { cache: "no-store" });
      if (res.ok) setUser(await res.json());
    } catch (e) {
      console.error("Failed to fetch user", e);
    }
  }, []);

  useEffect(() => {
    void fetchUser();
    // Keep storage usage fresh, but only while the tab is visible.
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") void fetchUser();
    }, 60_000);
    const onFocus = () => void fetchUser();
    window.addEventListener("focus", onFocus);
    window.addEventListener("serika:storage-changed", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("serika:storage-changed", onFocus);
    };
  }, [fetchUser]);

  const shown: ShellUser | null = user
    ? { ...user, image: initialUser.image }
    : null;

  return (
    <SessionProvider>
      <div className="flex h-dvh overflow-hidden bg-background text-foreground">
        <Sidebar user={shown} accountUrl={accountUrl} />
        <main className="flex-1 overflow-auto pt-14 md:pt-0">
          <div className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-10">{children}</div>
        </main>
      </div>
    </SessionProvider>
  );
}
