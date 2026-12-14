import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isUniqueConstraintError, readJsonBody } from "@/lib/org";

// POST — Accept an invite by token
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await readJsonBody(req);
  const token = body?.token;
  if (!token || typeof token !== "string") {
    return NextResponse.json({ error: "Token required" }, { status: 400 });
  }

  const invite = await prisma.orgInvite.findUnique({
    where: { token },
    include: { org: { select: { id: true, name: true, slug: true } } },
  });

  if (!invite) {
    return NextResponse.json({ error: "Invalid invite" }, { status: 404 });
  }

  if (invite.acceptedAt) {
    return NextResponse.json({ error: "Invite already used" }, { status: 409 });
  }

  if (invite.expiresAt < new Date()) {
    return NextResponse.json({ error: "Invite expired" }, { status: 410 });
  }

  // Check user email matches invite email
  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (!user || user.email.trim().toLowerCase() !== invite.email.trim().toLowerCase()) {
    return NextResponse.json(
      { error: "This invite was sent to a different email address" },
      { status: 403 }
    );
  }

  // Check if already a member
  const existing = await prisma.orgMember.findUnique({
    where: { orgId_userId: { orgId: invite.orgId, userId: session.user.id } },
  });
  if (existing) {
    // Mark invite as accepted anyway
    await prisma.orgInvite.updateMany({
      where: { id: invite.id, acceptedAt: null },
      data: { acceptedAt: new Date() },
    });
    return NextResponse.json({ organization: invite.org, alreadyMember: true });
  }

  // Atomically claim the invite (single use, still unexpired) and create membership
  try {
    const claimed = await prisma.$transaction(async (tx) => {
      const claim = await tx.orgInvite.updateMany({
        where: { id: invite.id, acceptedAt: null, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() },
      });
      if (claim.count !== 1) return false;
      await tx.orgMember.create({
        data: {
          orgId: invite.orgId,
          userId: session.user.id,
          role: invite.role,
        },
      });
      return true;
    });
    if (!claimed) {
      return NextResponse.json({ error: "Invite already used" }, { status: 409 });
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return NextResponse.json({ organization: invite.org, alreadyMember: true });
    }
    throw error;
  }

  return NextResponse.json({ organization: invite.org, joined: true });
}
