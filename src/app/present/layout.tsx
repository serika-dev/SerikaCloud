import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { SessionProvider } from "next-auth/react";

export const metadata = {
  title: "Present",
  description: "Presentations",
};

export default async function PresentLayout({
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
