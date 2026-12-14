import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { UserManagement } from "@/components/admin/user-management";
import { PageHeader } from "@/components/brand";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Users" };

export default async function AdminUsersPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { isAdmin: true } });
  if (!user?.isAdmin) redirect("/");

  return (
    <div className="space-y-8">
      <PageHeader title="Users" meta="Storage, admin access and everything each account owns" />
      <UserManagement />
    </div>
  );
}
