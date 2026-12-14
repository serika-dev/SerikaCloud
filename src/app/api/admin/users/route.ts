import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";

const ITEMS_PER_PAGE = 20;

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isAdmin: true },
  });

  if (!admin?.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const search = searchParams.get("search") || "";
  const linked = searchParams.get("linked");

  const where: Prisma.UserWhereInput = {};

  if (search) {
    where.OR = [
      { email: { contains: search, mode: "insensitive" } },
      { name: { contains: search, mode: "insensitive" } },
    ];
  }

  // Linked = has signed in with their Serika account at least once.
  if (linked === "true") {
    where.accountsId = { not: null };
  } else if (linked === "false") {
    where.accountsId = null;
  }

  const skip = (page - 1) * ITEMS_PER_PAGE;

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        name: true,
        emailVerified: true,
        accountsId: true,
        isAdmin: true,
        createdAt: true,
        updatedAt: true,
        storageUsed: true,
        storageLimit: true,
        _count: {
          select: {
            files: true,
            folders: true,
            documents: true,
            presentations: true,
            mailboxes: true,
            orgMemberships: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: ITEMS_PER_PAGE,
    }),
    prisma.user.count({ where }),
  ]);

  const formattedUsers = users.map(({ accountsId, ...user }) => ({
    ...user,
    accountsLinked: Boolean(accountsId),
    storageUsed: Number(user.storageUsed),
    storageLimit: Number(user.storageLimit),
  }));

  return NextResponse.json({
    users: formattedUsers,
    pagination: {
      page,
      totalPages: Math.ceil(total / ITEMS_PER_PAGE),
      total,
      perPage: ITEMS_PER_PAGE,
    },
  });
}
