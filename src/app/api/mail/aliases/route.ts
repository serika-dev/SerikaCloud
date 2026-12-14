import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  MAIL_LOCAL_PART_RE,
  RESERVED_MAIL_LOCAL_PARTS,
  isUniqueConstraintError,
  readJsonBody,
  sanitizeHeaderValue,
} from "@/lib/org";

const MAIL_DOMAIN = process.env.MAIL_DOMAIN || "serika.pro";
const MAX_ALIASES = 10;

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const mailbox = await prisma.mailbox.findFirst({
    where: { userId: session.user.id, isPrimary: true },
    include: { aliases: true },
  });

  if (!mailbox) {
    return NextResponse.json({ aliases: [] });
  }

  return NextResponse.json({ aliases: mailbox.aliases, mailbox: mailbox.address });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await readJsonBody(req);
  const rawAddress = body?.address;

  if (!rawAddress || typeof rawAddress !== "string" || !rawAddress.includes("@")) {
    return NextResponse.json({ error: "Invalid email address" }, { status: 400 });
  }

  // Aliases may only live on the platform domain — otherwise a user could claim
  // e.g. support@<some org's domain> and both intercept its mail and send as it.
  const address = rawAddress.toLowerCase().trim();
  const [localPart, domain] = address.split("@");
  if (domain !== MAIL_DOMAIN || address.split("@").length !== 2) {
    return NextResponse.json(
      { error: `Aliases must be @${MAIL_DOMAIN} addresses` },
      { status: 400 }
    );
  }
  if (!MAIL_LOCAL_PART_RE.test(localPart)) {
    return NextResponse.json(
      { error: "Invalid alias. Use 3-30 characters: lowercase letters, numbers, dots, hyphens." },
      { status: 400 }
    );
  }
  if (RESERVED_MAIL_LOCAL_PARTS.includes(localPart)) {
    return NextResponse.json({ error: "This address is reserved" }, { status: 409 });
  }

  const mailbox = await prisma.mailbox.findFirst({
    where: { userId: session.user.id, isPrimary: true },
  });

  if (!mailbox) {
    return NextResponse.json({ error: "No mailbox found" }, { status: 400 });
  }

  const aliasCount = await prisma.emailAlias.count({ where: { mailboxId: mailbox.id } });
  if (aliasCount >= MAX_ALIASES) {
    return NextResponse.json(
      { error: `Maximum ${MAX_ALIASES} aliases allowed` },
      { status: 400 }
    );
  }

  // Check if the address is already used as an alias, mailbox or group mailbox
  const existing =
    (await prisma.emailAlias.findUnique({ where: { address } })) ||
    (await prisma.mailbox.findUnique({ where: { address } })) ||
    (await prisma.groupMailbox.findUnique({ where: { address } }));

  if (existing) {
    return NextResponse.json({ error: "Alias already in use" }, { status: 409 });
  }

  try {
    const alias = await prisma.emailAlias.create({
      data: {
        address,
        mailboxId: mailbox.id,
      },
    });

    return NextResponse.json(alias);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return NextResponse.json({ error: "Alias already in use" }, { status: 409 });
    }
    throw error;
  }
}

export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await readJsonBody(req);
  const id = body?.id;
  const displayName = body?.displayName;

  if (!id || typeof id !== "string") {
    return NextResponse.json({ error: "Alias ID required" }, { status: 400 });
  }

  const alias = await prisma.emailAlias.findFirst({
    where: { id, mailbox: { userId: session.user.id } },
  });

  if (!alias) {
    return NextResponse.json({ error: "Alias not found" }, { status: 404 });
  }

  const updated = await prisma.emailAlias.update({
    where: { id },
    data: {
      displayName:
        typeof displayName === "string" && displayName
          ? sanitizeHeaderValue(displayName, 100) || null
          : null,
    },
  });

  return NextResponse.json(updated);
}

export async function DELETE(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const aliasId = searchParams.get("id");

  if (!aliasId) {
    return NextResponse.json({ error: "Alias ID required" }, { status: 400 });
  }

  const alias = await prisma.emailAlias.findFirst({
    where: {
      id: aliasId,
      mailbox: { userId: session.user.id },
    },
  });

  if (!alias) {
    return NextResponse.json({ error: "Alias not found" }, { status: 404 });
  }

  await prisma.emailAlias.delete({ where: { id: aliasId } });

  return NextResponse.json({ success: true });
}
