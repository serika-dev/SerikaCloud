import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { SessionProvider } from "next-auth/react";

export const metadata = {
  title: "Mail",
  description: "Your Serika Mail",
};

export default async function MailLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  return (
    <SessionProvider>
      <div className="flex h-dvh overflow-hidden bg-background text-foreground">{children}</div>
    </SessionProvider>
  );
}
