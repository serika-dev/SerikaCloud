"use client";

import { Cloud, FileText, LayoutGrid, Mail, Presentation } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const apps = [
  { name: "Cloud", description: "Files", icon: Cloud, subdomain: "cloud" },
  { name: "Docs", description: "Documents", icon: FileText, subdomain: "write" },
  { name: "Mail", description: "Email", icon: Mail, subdomain: "mail" },
  { name: "Present", description: "Slides", icon: Presentation, subdomain: "present" },
] as const;

/** Each app has its own host (cloud/write/mail/present.<domain>); locally, its own path. */
function getAppUrl(subdomain: string): string {
  if (typeof window === "undefined") return "/";
  const { hostname, protocol, port } = window.location;
  const local = hostname === "localhost" || hostname === "127.0.0.1" || /^\d+\.\d+\.\d+\.\d+$/.test(hostname);
  if (local) return subdomain === "cloud" ? "/" : `/${subdomain}`;

  const parts = hostname.split(".");
  const known = ["cloud", "write", "mail", "present", "www", "app"];
  const base = parts.length >= 3 && known.includes(parts[0]) ? parts.slice(1).join(".") : hostname;
  return `${protocol}//${subdomain}.${base}${port ? `:${port}` : ""}`;
}

export function AppSwitcher({ current }: { current?: string }) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label="Serika apps"
        className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.04] hover:text-foreground"
      >
        <LayoutGrid className="size-4" />
      </PopoverTrigger>
      <PopoverContent className="w-64 border-white/10 bg-popover p-2 shadow-2xl shadow-black/60" align="start" sideOffset={8}>
        <div className="grid grid-cols-2 gap-1">
          {apps.map((app) => {
            const active = current === app.subdomain;
            return (
              <a
                key={app.subdomain}
                href={getAppUrl(app.subdomain)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-start gap-2 rounded-md p-3 transition-colors",
                  active ? "bg-primary/10 text-violet" : "text-foreground hover:bg-white/[0.04]",
                )}
              >
                <app.icon className={cn("size-5", active ? "text-violet" : "text-muted-foreground")} />
                <span>
                  <span className="block text-sm font-semibold">{app.name}</span>
                  <span className="block text-xs text-muted-foreground">{app.description}</span>
                </span>
              </a>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
