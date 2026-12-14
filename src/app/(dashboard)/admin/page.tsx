import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AdminPanel } from "@/components/admin/admin-panel";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const me = await prisma.user.findUnique({ where: { id: session.user.id }, select: { isAdmin: true } });
  if (!me?.isAdmin) redirect("/");

  const [userCount, linkedCount, fileCount, shareLinkCount, storage] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { accountsId: { not: null } } }),
    prisma.file.count(),
    prisma.shareLink.count(),
    prisma.file.aggregate({ _sum: { size: true } }),
  ]);

  return (
    <AdminPanel
      initialStats={{ userCount, linkedCount, fileCount, shareLinkCount, totalBytes: Number(storage._sum.size || 0) }}
    />
  );
}
