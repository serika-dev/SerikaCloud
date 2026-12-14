import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import {
  formatMailbox,
  isValidEmailAddress,
  resolvePersonalMessageId,
  sanitizeHeaderValue,
} from "@/lib/org";

const MAX_RECIPIENTS = 100;

/** Constant-time check of `Authorization: Bearer <MAIL_WEBHOOK_SECRET>`. */
function isAuthorized(authHeader: string | null, secret: string): boolean {
  if (!authHeader) return false;
  // Hash both sides so the comparison is constant-time regardless of length.
  const supplied = createHash("sha256").update(authHeader).digest();
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  return timingSafeEqual(supplied, expected);
}

// Webhook endpoint for receiving emails from an external MTA (e.g., Postal, Maddy)
// The MTA should POST to this endpoint with the parsed email data
// Supports: personal mailboxes, aliases, AND group mailboxes (org addresses)
export async function POST(req: NextRequest) {
  const webhookSecret = process.env.MAIL_WEBHOOK_SECRET;
  if (!webhookSecret) {
    // Fail closed: without a secret anyone could inject mail into any mailbox.
    console.error("MAIL_WEBHOOK_SECRET is not set — rejecting incoming mail webhook");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
  }

  if (!isAuthorized(req.headers.get("authorization"), webhookSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const {
      from,
      fromName,
      to,
      cc,
      subject,
      text,
      html,
      messageId,
      inReplyTo,
      references,
      headers,
    } = body;

    if (!to || !Array.isArray(to) || to.length > MAX_RECIPIENTS) {
      return NextResponse.json({ error: "Invalid recipients" }, { status: 400 });
    }

    const addressOf = (v: any): string | null =>
      typeof v === "string" ? v : typeof v?.address === "string" ? v.address : null;

    let delivered = 0;
    const resolvedFrom = addressOf(from) || "unknown";
    const rawFromName = fromName || (typeof from === "object" ? from?.name : null);
    const resolvedFromName = typeof rawFromName === "string" ? rawFromName : null;
    const resolvedTo = to.map(addressOf).filter((a: string | null): a is string => !!a);
    const resolvedCc = Array.isArray(cc)
      ? cc.map(addressOf).filter((a: string | null): a is string => !!a)
      : [];
    const resolvedMessageId = typeof messageId === "string" && messageId ? messageId : null;
    const resolvedSubject = typeof subject === "string" && subject ? subject : "(No Subject)";

    for (const address of new Set(resolvedTo.map((a: string) => a.toLowerCase().trim()))) {
      // 1. Check personal mailbox
      let mailbox = await prisma.mailbox.findUnique({
        where: { address },
        include: { folders: true },
      });

      if (!mailbox) {
        // Check personal aliases
        const alias = await prisma.emailAlias.findUnique({
          where: { address },
          include: {
            mailbox: {
              include: { folders: true },
            },
          },
        });
        if (alias) {
          mailbox = alias.mailbox;
        }
      }

      if (mailbox) {
        const inboxFolder = mailbox.folders.find((f) => f.type === "inbox");
        const dedupe = await resolvePersonalMessageId(resolvedMessageId, mailbox.id);
        if (inboxFolder && !dedupe.skip) {
          await prisma.email.create({
            data: {
              messageId: dedupe.messageId,
              fromAddress: resolvedFrom,
              fromName: resolvedFromName,
              toAddresses: resolvedTo,
              ccAddresses: resolvedCc,
              subject: resolvedSubject,
              bodyText: text || null,
              bodyHtml: html || null,
              mailboxId: mailbox.id,
              folderId: inboxFolder.id,
              inReplyTo: inReplyTo || null,
              references: references || null,
              headers: headers || null,
            },
          });
          delivered++;
        }
        continue;
      }

      // 2. Check group mailboxes (org addresses like support@acme.com)
      const groupMailbox = await prisma.groupMailbox.findUnique({
        where: { address },
        include: { folders: true },
      });

      if (groupMailbox) {
        const inboxFolder = groupMailbox.folders.find((f: any) => f.type === "inbox");
        const groupMessageId = resolvedMessageId
          ? `${resolvedMessageId}-group-${groupMailbox.id}`
          : null;
        const alreadyDelivered = groupMessageId
          ? await prisma.groupEmail.findUnique({ where: { messageId: groupMessageId } })
          : null;
        if (inboxFolder && !alreadyDelivered) {
          await prisma.groupEmail.create({
            data: {
              messageId: groupMessageId,
              fromAddress: resolvedFrom,
              fromName: resolvedFromName,
              toAddresses: resolvedTo,
              ccAddresses: resolvedCc,
              subject: resolvedSubject,
              bodyText: text || null,
              bodyHtml: html || null,
              groupMailboxId: groupMailbox.id,
              folderId: inboxFolder.id,
              inReplyTo: inReplyTo || null,
              references: references || null,
              headers: headers || null,
            },
          });
          delivered++;

          // Send auto-reply if configured (never to automated senders — avoids mail loops)
          if (
            groupMailbox.autoReply &&
            resolvedFrom.toLowerCase() !== address &&
            shouldAutoReply(resolvedFrom, headers)
          ) {
            // Auto-reply is handled asynchronously — fire and forget
            sendAutoReply(groupMailbox.address, groupMailbox.displayName, resolvedFrom, groupMailbox.autoReply, resolvedSubject).catch(() => {});
          }
        }
        continue;
      }

      // 3. Check if the domain belongs to an org — catch-all for verified org domains
      const domain = address.split("@")[1];
      if (domain) {
        const orgDomain = await prisma.orgDomain.findUnique({
          where: { domain },
          include: { org: true },
        });

        if (orgDomain && (orgDomain.status === "ACTIVE" || orgDomain.status === "VERIFIED")) {
          // Find a catch-all group mailbox for this org (one without a group — org-wide)
          const catchAll = await prisma.groupMailbox.findFirst({
            where: { orgId: orgDomain.orgId, groupId: null },
            include: { folders: true },
          });

          if (catchAll) {
            const inboxFolder = catchAll.folders.find((f: any) => f.type === "inbox");
            const catchAllMessageId = resolvedMessageId
              ? `${resolvedMessageId}-catchall-${catchAll.id}`
              : null;
            const alreadyDelivered = catchAllMessageId
              ? await prisma.groupEmail.findUnique({ where: { messageId: catchAllMessageId } })
              : null;
            if (inboxFolder && !alreadyDelivered) {
              await prisma.groupEmail.create({
                data: {
                  messageId: catchAllMessageId,
                  fromAddress: resolvedFrom,
                  fromName: resolvedFromName,
                  toAddresses: resolvedTo,
                  ccAddresses: resolvedCc,
                  subject: resolvedSubject,
                  bodyText: text || null,
                  bodyHtml: html || null,
                  groupMailboxId: catchAll.id,
                  folderId: inboxFolder.id,
                  inReplyTo: inReplyTo || null,
                  references: references || null,
                  headers: headers || null,
                },
              });
              delivered++;
            }
          }
        }
      }
    }

    return NextResponse.json({ success: true, delivered });
  } catch (error: any) {
    console.error("Failed to process incoming email:", error);
    return NextResponse.json(
      { error: "Failed to process email", details: error.message },
      { status: 500 }
    );
  }
}

// Don't auto-reply to bounces, lists or other auto-generated mail (RFC 3834).
function shouldAutoReply(from: string, headers: unknown): boolean {
  if (!isValidEmailAddress(from)) return false;
  const local = from.split("@")[0].toLowerCase();
  if (/^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|bounces?)([+._-]|$)/.test(local)) {
    return false;
  }
  if (headers && typeof headers === "object") {
    const lookup = (name: string): string => {
      for (const [k, v] of Object.entries(headers as Record<string, unknown>)) {
        if (k.toLowerCase() === name) return String(v ?? "").toLowerCase();
      }
      return "";
    };
    const autoSubmitted = lookup("auto-submitted");
    if (autoSubmitted && autoSubmitted !== "no") return false;
    if (/^(bulk|list|junk)$/.test(lookup("precedence").trim())) return false;
    if (lookup("list-id")) return false;
  }
  return true;
}

// Fire-and-forget auto-reply for group mailboxes
async function sendAutoReply(
  fromAddress: string,
  fromName: string | null,
  toAddress: string,
  autoReplyText: string,
  originalSubject: string | null
) {
  try {
    const { SESv2Client, SendEmailCommand } = await import("@aws-sdk/client-sesv2");
    const ses = new SESv2Client({
      region: process.env.AWS_SES_REGION || "eu-west-1",
      credentials: {
        accessKeyId: process.env.AWS_SES_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID || "",
        secretAccessKey: process.env.AWS_SES_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY || "",
      },
    });

    await ses.send(new SendEmailCommand({
      FromEmailAddress: formatMailbox(fromName, fromAddress),
      Destination: { ToAddresses: [toAddress] },
      Content: {
        Simple: {
          Subject: {
            Data: sanitizeHeaderValue(`Re: ${originalSubject || "(No Subject)"}`),
            Charset: "UTF-8",
          },
          Body: { Text: { Data: autoReplyText, Charset: "UTF-8" } },
        },
      },
    }));
  } catch (error) {
    console.error("Auto-reply failed:", error);
  }
}
