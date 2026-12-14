import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { nanoid } from "nanoid";
import {
  formatMailbox,
  isValidEmailAddress,
  readJsonBody,
  sanitizeHeaderValue,
} from "@/lib/org";

// SES rejects more than 50 recipients per message.
const MAX_RECIPIENTS = 50;

function toAddressList(value: unknown): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return null;
  const list = value.map((v) => (typeof v === "string" ? v.trim() : v));
  return list.every(isValidEmailAddress) ? (list as string[]) : null;
}

const ses = new SESv2Client({
  region: process.env.AWS_SES_REGION || "eu-west-1",
  credentials: {
    accessKeyId: process.env.AWS_SES_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.AWS_SES_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY || "",
  },
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await readJsonBody(req);
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const { fromAddress, displayName } = body;

  const to = toAddressList(body.to);
  const cc = toAddressList(body.cc);
  const bcc = toAddressList(body.bcc);
  if (!to || to.length === 0) {
    return NextResponse.json({ error: "Recipients required" }, { status: 400 });
  }
  if (!cc || !bcc) {
    return NextResponse.json({ error: "Invalid recipient address" }, { status: 400 });
  }
  if (to.length + cc.length + bcc.length > MAX_RECIPIENTS) {
    return NextResponse.json(
      { error: `At most ${MAX_RECIPIENTS} recipients per message` },
      { status: 400 }
    );
  }

  const subject =
    typeof body.subject === "string" ? sanitizeHeaderValue(body.subject) : "";
  const bodyHtml = typeof body.bodyHtml === "string" ? body.bodyHtml : "";
  const bodyText = typeof body.bodyText === "string" ? body.bodyText : "";
  // In-Reply-To goes into a raw header: only accept a single message id (no whitespace/CRLF).
  const inReplyTo =
    typeof body.inReplyTo === "string" &&
    body.inReplyTo.trim().length <= 998 &&
    /^<?[^<>\s]+>?$/.test(body.inReplyTo.trim())
      ? body.inReplyTo.trim()
      : null;

  const mailbox = await prisma.mailbox.findFirst({
    where: { userId: session.user.id, isPrimary: true },
    include: { folders: true, aliases: true },
  });

  if (!mailbox) {
    return NextResponse.json(
      { error: "No mailbox configured. Please set up your email address first." },
      { status: 400 }
    );
  }

  const sentFolder = mailbox.folders.find((f) => f.type === "sent");
  if (!sentFolder) {
    return NextResponse.json({ error: "Sent folder not found" }, { status: 500 });
  }

  // Resolve sender: allow primary address or any platform-domain alias, default to primary
  const mailDomain = process.env.MAIL_DOMAIN || "serika.pro";
  const validAddresses = [
    mailbox.address,
    ...mailbox.aliases
      .map((a) => a.address.toLowerCase())
      .filter((a) => a.endsWith(`@${mailDomain}`)),
  ];
  const senderAddress =
    typeof fromAddress === "string" && validAddresses.includes(fromAddress.toLowerCase())
      ? fromAddress.toLowerCase()
      : mailbox.address;

  // Get default displayName for the selected address
  let defaultDisplayName = mailbox.displayName || session.user.name || senderAddress.split("@")[0];
  if (senderAddress !== mailbox.address) {
    const alias = mailbox.aliases.find((a) => a.address === senderAddress);
    if (alias?.displayName) defaultDisplayName = alias.displayName;
  }

  // Use provided displayName or default
  const senderName =
    (typeof displayName === "string" && displayName.trim()) || defaultDisplayName;

  try {
    const command = new SendEmailCommand({
      FromEmailAddress: formatMailbox(senderName, senderAddress),
      Destination: {
        ToAddresses: to,
        CcAddresses: cc.length ? cc : undefined,
        BccAddresses: bcc.length ? bcc : undefined,
      },
      Content: {
        Simple: {
          Subject: { Data: subject || "(No Subject)", Charset: "UTF-8" },
          Body: {
            ...(bodyHtml
              ? { Html: { Data: bodyHtml, Charset: "UTF-8" } }
              : {}),
            ...(bodyText
              ? { Text: { Data: bodyText, Charset: "UTF-8" } }
              : {}),
          },
          Headers: inReplyTo
            ? [{ Name: "In-Reply-To", Value: inReplyTo }]
            : undefined,
        },
      },
    });

    const result = await ses.send(command);

    // Generate fallback message ID if needed
    const messageId = result.MessageId || `<${nanoid()}@serika.pro>`;

    // Save to sent folder
    const email = await prisma.email.create({
      data: {
        messageId: messageId,
        fromAddress: senderAddress,
        fromName: sanitizeHeaderValue(senderName, 100),
        toAddresses: to,
        ccAddresses: cc,
        bccAddresses: bcc,
        subject: subject || "(No Subject)",
        bodyText: bodyText || "",
        bodyHtml: bodyHtml || "",
        mailboxId: mailbox.id,
        folderId: sentFolder.id,
        isRead: true,
        inReplyTo: inReplyTo || null,
      },
    });

    return NextResponse.json({
      success: true,
      emailId: email.id,
      messageId: result.MessageId,
    });
  } catch (error: any) {
    console.error("Failed to send email via SES:", error);
    return NextResponse.json(
      { error: "Failed to send email", details: error.message },
      { status: 500 }
    );
  }
}
