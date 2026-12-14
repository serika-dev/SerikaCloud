import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isUniqueConstraintError, readJsonBody, requireOrgRole } from "@/lib/org";

/**
 * Keep only ids of users who are members of this org. Otherwise an admin could
 * add any user id to a group and read that user's name/email back via GET.
 */
async function filterOrgMemberIds(orgId: string, ids: unknown): Promise<string[] | null> {
  if (ids === undefined || ids === null) return [];
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) return null;
  if (ids.length === 0) return [];
  const members = await prisma.orgMember.findMany({
    where: { orgId, userId: { in: ids as string[] } },
    select: { userId: true },
  });
  return members.map((m) => m.userId);
}

// GET — List groups in org
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;
  const membership = await requireOrgRole(session.user.id, orgId, "MEMBER");
  if (!membership) {
    return NextResponse.json({ error: "Not a member" }, { status: 403 });
  }

  const groups = await prisma.userGroup.findMany({
    where: { orgId },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      mailbox: { select: { id: true, address: true, displayName: true } },
      _count: { select: { members: true } },
    },
    orderBy: { name: "asc" },
    take: 200,
  });

  return NextResponse.json({ groups });
}

// POST — Create a group (admin+)
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;
  const membership = await requireOrgRole(session.user.id, orgId, "ADMIN");
  if (!membership) {
    return NextResponse.json({ error: "Insufficient permissions" }, { status: 403 });
  }

  const body = await readJsonBody(req);
  const { name, description, color } = body || {};
  if (!name || typeof name !== "string" || !name.trim()) {
    return NextResponse.json({ error: "Group name required" }, { status: 400 });
  }
  if (description != null && typeof description !== "string") {
    return NextResponse.json({ error: "Invalid description" }, { status: 400 });
  }
  if (color != null && typeof color !== "string") {
    return NextResponse.json({ error: "Invalid color" }, { status: 400 });
  }
  const memberIds = await filterOrgMemberIds(orgId, body?.memberIds);
  if (!memberIds) {
    return NextResponse.json({ error: "memberIds must be an array of user ids" }, { status: 400 });
  }

  // Check for duplicate name
  const existing = await prisma.userGroup.findUnique({
    where: { orgId_name: { orgId, name: name.trim() } },
  });
  if (existing) {
    return NextResponse.json({ error: "Group name already exists" }, { status: 409 });
  }

  let group;
  try {
    group = await prisma.userGroup.create({
      data: {
        orgId,
        name: name.trim(),
        description: description?.trim() || null,
        color: color || "#6366f1",
        ...(memberIds.length > 0 && {
          members: {
            create: memberIds.map((userId: string) => ({ userId })),
          },
        }),
      },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, email: true } } },
        },
        _count: { select: { members: true } },
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return NextResponse.json({ error: "Group name already exists" }, { status: 409 });
    }
    throw error;
  }

  return NextResponse.json({ group }, { status: 201 });
}

// PATCH — Update group (admin+)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;
  const membership = await requireOrgRole(session.user.id, orgId, "ADMIN");
  if (!membership) {
    return NextResponse.json({ error: "Insufficient permissions" }, { status: 403 });
  }

  const body = await readJsonBody(req);
  const { groupId, name, description, color, removeMemberIds } = body || {};
  if (!groupId || typeof groupId !== "string") {
    return NextResponse.json({ error: "groupId required" }, { status: 400 });
  }

  const group = await prisma.userGroup.findUnique({ where: { id: groupId } });
  if (!group || group.orgId !== orgId) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }

  if (name !== undefined && (typeof name !== "string" || !name.trim())) {
    return NextResponse.json({ error: "Invalid group name" }, { status: 400 });
  }
  if (description !== undefined && description !== null && typeof description !== "string") {
    return NextResponse.json({ error: "Invalid description" }, { status: 400 });
  }
  if (color !== undefined && color !== null && typeof color !== "string") {
    return NextResponse.json({ error: "Invalid color" }, { status: 400 });
  }
  const addMemberIds = await filterOrgMemberIds(orgId, body?.addMemberIds);
  if (!addMemberIds) {
    return NextResponse.json({ error: "addMemberIds must be an array of user ids" }, { status: 400 });
  }
  if (
    removeMemberIds !== undefined &&
    removeMemberIds !== null &&
    (!Array.isArray(removeMemberIds) || !removeMemberIds.every((id) => typeof id === "string"))
  ) {
    return NextResponse.json({ error: "removeMemberIds must be an array of user ids" }, { status: 400 });
  }

  // Update group info
  try {
    await prisma.userGroup.update({
      where: { id: groupId },
      data: {
        ...(name && { name: name.trim() }),
        ...(description !== undefined && { description: description?.trim() || null }),
        ...(color && { color }),
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return NextResponse.json({ error: "Group name already exists" }, { status: 409 });
    }
    throw error;
  }

  // Add members
  if (addMemberIds.length) {
    for (const userId of addMemberIds) {
      await prisma.groupMember.upsert({
        where: { groupId_userId: { groupId, userId } },
        create: { groupId, userId },
        update: {},
      });
    }
  }

  // Remove members
  if (removeMemberIds?.length) {
    await prisma.groupMember.deleteMany({
      where: { groupId, userId: { in: removeMemberIds } },
    });
  }

  const updated = await prisma.userGroup.findUnique({
    where: { id: groupId },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      mailbox: { select: { id: true, address: true } },
      _count: { select: { members: true } },
    },
  });

  return NextResponse.json({ group: updated });
}

// DELETE — Delete group (admin+)
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;
  const membership = await requireOrgRole(session.user.id, orgId, "ADMIN");
  if (!membership) {
    return NextResponse.json({ error: "Insufficient permissions" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const groupId = searchParams.get("groupId");
  if (!groupId) {
    return NextResponse.json({ error: "groupId required" }, { status: 400 });
  }

  const group = await prisma.userGroup.findUnique({ where: { id: groupId } });
  if (!group || group.orgId !== orgId) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }

  await prisma.userGroup.delete({ where: { id: groupId } });
  return NextResponse.json({ success: true });
}
