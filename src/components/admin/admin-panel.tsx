import Link from "next/link";
import { PageHeader, Panel, StatStrip } from "@/components/brand";
import { formatBytes } from "@/lib/utils";

interface AdminStats {
  userCount: number;
  linkedCount: number;
  fileCount: number;
  shareLinkCount: number;
  totalBytes: number;
}

export function AdminPanel({ initialStats: s }: { initialStats: AdminStats }) {
  return (
    <div className="space-y-10">
      <PageHeader
        title="Overview"
        meta={`${s.userCount.toLocaleString()} ${s.userCount === 1 ? "account" : "accounts"} · ${s.linkedCount.toLocaleString()} signed in with Serika`}
        actions={
          <Link
            href="/admin/users"
            className="inline-flex h-10 items-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Manage users
          </Link>
        }
      />

      <StatStrip
        stats={[
          { label: "Accounts", value: s.userCount.toLocaleString() },
          { label: "Storage in use", value: formatBytes(s.totalBytes) },
          { label: "Files", value: s.fileCount.toLocaleString() },
          { label: "Share links", value: s.shareLinkCount.toLocaleString() },
        ]}
      />

      <Panel title="Sign-in" description="Everyone signs in with their Serika account (accounts.serika.dev).">
        <div className="flex items-center justify-between gap-4 px-5 py-4 text-sm">
          <span className="text-muted-foreground">Database</span>
          <span className="inline-flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-ok" /> Connected
          </span>
        </div>
      </Panel>
    </div>
  );
}
