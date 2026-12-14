import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { accountSettingsUrl } from "@/lib/accounts";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  return (
    <AppShell
      accountUrl={accountSettingsUrl()}
      initialUser={{
        name: session.user.name ?? "",
        email: session.user.email ?? "",
        image: session.user.image ?? null,
        isAdmin: session.user.isAdmin,
      }}
    >
      {children}
    </AppShell>
  );
}
