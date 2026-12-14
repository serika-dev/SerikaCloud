import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { isUniqueConstraintError, readJsonBody } from "@/lib/org";

// POST — Transfer personal mailbox to org group mailbox
// RESTRICTION: Org members CANNOT do this. Only individuals (non-org members) can.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ orgId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orgId } = await params;

  // Check if user is a member of ANY organization
  // If they are, they cannot transfer their personal mailbox
  const userOrgMemberships = await prisma.orgMember.findMany({
    where: { userId: session.user.id },
    select: { id: true, orgId: true },
  });

  if (userOrgMemberships.length > 0) {
    return NextResponse.json(
      { error: "Org members cannot transfer their personal mailbox. This feature is only available to individual users without organization memberships." },
      { status: 403 }
    );
  }

  // The user must have been invited to the target org (pending, unexpired invite
  // for their email) — otherwise anyone could push group mailboxes into any org.
  const targetOrg = await prisma.organization.findUnique({
    where: { id: orgId },
    select: { id: true, name: true },
  });

  if (!targetOrg) {
    return NextResponse.json({ error: "Organization not found" }, { status: 404 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { email: true },
  });
  const pendingInvite = user
    ? await prisma.orgInvite.findFirst({
        where: {
          orgId,
          email: { equals: user.email.trim(), mode: "insensitive" },
          acceptedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: { id: true },
      })
    : null;
  if (!pendingInvite) {
    return NextResponse.json(
      { error: "You need a pending invite to this organization to transfer a mailbox" },
      { status: 403 }
    );
  }

  const body = await readJsonBody(req);
  const { displayName, groupId, autoReply } = body || {};

  // Must provide the address to transfer
  if (!body?.address || typeof body.address !== "string") {
    return NextResponse.json({ error: "Address required" }, { status: 400 });
  }
  if (
    (displayName != null && typeof displayName !== "string") ||
    (autoReply != null && typeof autoReply !== "string") ||
    (groupId != null && typeof groupId !== "string")
  ) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const address = body.address.trim().toLowerCase();

  // A target group must belong to this org and not already have a mailbox
  if (groupId) {
    const group = await prisma.userGroup.findUnique({
      where: { id: groupId },
      include: { mailbox: { select: { id: true } } },
    });
    if (!group || group.orgId !== orgId) {
      return NextResponse.json({ error: "Group not found" }, { status: 404 });
    }
    if (group.mailbox) {
      return NextResponse.json({ error: "Group already has a mailbox" }, { status: 409 });
    }
  }

  // Get user's personal mailbox
  const personalMailbox = await prisma.mailbox.findFirst({
    where: { userId: session.user.id, isPrimary: true },
    include: { aliases: true, folders: true },
  });

  if (!personalMailbox) {
    return NextResponse.json({ error: "No personal mailbox found" }, { status: 404 });
  }

  // Check if the address matches their personal mailbox or one of their aliases
  const isPrimaryAddress = personalMailbox.address.toLowerCase() === address;
  const isAlias = personalMailbox.aliases.some((a) => a.address.toLowerCase() === address);

  if (!isPrimaryAddress && !isAlias) {
    return NextResponse.json(
      { error: "You can only transfer your own mailbox or aliases" },
      { status: 403 }
    );
  }

  // Check target org has permission to use the domain
  const domain = address.split("@")[1];
  const MAIL_DOMAIN = process.env.MAIL_DOMAIN || "serika.pro";

  if (domain !== MAIL_DOMAIN) {
    const orgDomain = await prisma.orgDomain.findFirst({
      where: { orgId, domain, status: "ACTIVE" },
    });
    if (!orgDomain) {
      return NextResponse.json(
        { error: "Domain not verified for this organization" },
        { status: 400 }
      );
    }
  }

  // Check address isn't already a group mailbox
  const existingGroup = await prisma.groupMailbox.findUnique({ where: { address } });
  if (existingGroup) {
    return NextResponse.json({ error: "Address already in use as group mailbox" }, { status: 409 });
  }

  // If it's a primary address, we need to handle this carefully
  // We'll create the group mailbox and then remove the personal mailbox
  // But we should probably keep the personal mailbox for login purposes

  // Create the group mailbox
  let groupMailbox;
  try {
    groupMailbox = await prisma.groupMailbox.create({
      data: {
        orgId,
        address,
        displayName: displayName?.trim().slice(0, 100) || personalMailbox.displayName || null,
        groupId: groupId || null,
        autoReply: autoReply?.trim() || null,
        folders: {
          create: [
            { name: "Inbox", type: "inbox" },
            { name: "Sent", type: "sent" },
            { name: "Archive", type: "archive" },
            { name: "Spam", type: "spam" },
            { name: "Trash", type: "trash" },
          ],
        },
      },
      include: { folders: true },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return NextResponse.json({ error: "Address already in use as group mailbox" }, { status: 409 });
    }
    throw error;
  }

  // Move emails from personal inbox to group inbox if it's the primary address
  if (isPrimaryAddress) {
    const personalInbox = personalMailbox.folders.find((f) => f.type === "inbox");
    const groupInbox = groupMailbox.folders.find((f) => f.type === "inbox");

    if (personalInbox && groupInbox) {
      // Get all emails from personal inbox
      const emails = await prisma.email.findMany({
        where: { mailboxId: personalMailbox.id, folderId: personalInbox.id },
      });

      // Move them to group mailbox
      await Promise.all(
        emails.map((email) => {
          const toAddresses = Array.isArray(email.toAddresses) ? email.toAddresses : [];
          const ccAddresses = Array.isArray(email.ccAddresses) ? email.ccAddresses : [];

          return prisma.groupEmail.create({
            data: {
              messageId: email.messageId,
              fromAddress: email.fromAddress,
              fromName: email.fromName,
              toAddresses: toAddresses as Prisma.InputJsonValue,
              ccAddresses: ccAddresses as Prisma.InputJsonValue,
              subject: email.subject,
              bodyText: email.bodyText,
              bodyHtml: email.bodyHtml,
              isRead: email.isRead,
              receivedAt: email.receivedAt,
              groupMailboxId: groupMailbox.id,
              folderId: groupInbox.id,
            },
          });
        })
      );

      // Delete moved emails from personal mailbox
      await prisma.email.deleteMany({
        where: { mailboxId: personalMailbox.id, folderId: personalInbox.id },
      });
    }

    // If there's an alias being transferred that's the primary, we need to update the user's primary
    // Actually, we should probably keep the user's primary mailbox but change its address
    // For now, let's just mark the mailbox as transferred
  }

  // If it's an alias, delete it from personal
  if (isAlias) {
    await prisma.emailAlias.deleteMany({
      where: { mailboxId: personalMailbox.id, address: { equals: address, mode: "insensitive" } },
    });
  }

  return NextResponse.json({
    success: true,
    message: `Successfully transferred ${address} to ${targetOrg.name}`,
    groupMailbox: {
      id: groupMailbox.id,
      address: groupMailbox.address,
      displayName: groupMailbox.displayName,
    },
  });
}
