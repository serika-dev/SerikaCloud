import { NextRequest, NextResponse } from "next/server";
import { createVerify } from "node:crypto";
import { S3Client, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { simpleParser } from "mailparser";
import { prisma } from "@/lib/db";
import { resolvePersonalMessageId } from "@/lib/org";

// SNS webhook handler for SES notifications
// SES can notify via SNS when emails arrive in S3

const s3 = new S3Client({
  region: process.env.AWS_SES_REGION || "us-east-1",
  credentials: {
    accessKeyId: process.env.AWS_SES_ACCESS_KEY_ID || "",
    secretAccessKey: process.env.AWS_SES_SECRET_ACCESS_KEY || "",
  },
});

interface SNSMessage {
  Type?: string;
  Message?: string;
  MessageId?: string;
  TopicArn?: string;
  Subject?: string;
  Timestamp?: string;
  SignatureVersion?: string;
  Signature?: string;
  SigningCertURL?: string;
  SubscribeURL?: string;
  UnsubscribeURL?: string;
  Token?: string;
}

// ─── SNS signature verification ─────────────────────────────────────────────
// https://docs.aws.amazon.com/sns/latest/dg/sns-verify-signature-of-message.html

// Comma-separated list of SNS topic ARNs allowed to call this endpoint.
const ALLOWED_TOPIC_ARNS = (process.env.SES_SNS_TOPIC_ARN || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const certCache = new Map<string, string>();

/** Only https://sns.<region>.amazonaws.com(.cn)/…pem may be fetched (no SSRF). */
function isTrustedSnsUrl(raw: string | undefined, pemOnly: boolean): boolean {
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (url.port === "" || url.port === "443") &&
      /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/.test(url.hostname) &&
      (!pemOnly || url.pathname.endsWith(".pem"))
    );
  } catch {
    return false;
  }
}

function stringToSign(msg: SNSMessage): string | null {
  const keys =
    msg.Type === "Notification"
      ? ["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"]
      : msg.Type === "SubscriptionConfirmation" || msg.Type === "UnsubscribeConfirmation"
        ? ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"]
        : null;
  if (!keys) return null;
  let out = "";
  for (const key of keys) {
    const value = msg[key as keyof SNSMessage];
    if (value === undefined || value === null) {
      if (key === "Subject") continue; // Subject is optional for notifications
      return null;
    }
    if (typeof value !== "string") return null;
    out += `${key}\n${value}\n`;
  }
  return out;
}

async function verifySnsSignature(msg: SNSMessage): Promise<boolean> {
  if (!msg.Signature || !isTrustedSnsUrl(msg.SigningCertURL, true)) return false;
  const algorithm =
    msg.SignatureVersion === "1" ? "RSA-SHA1" : msg.SignatureVersion === "2" ? "RSA-SHA256" : null;
  if (!algorithm) return false;
  const payload = stringToSign(msg);
  if (!payload) return false;

  const certUrl = msg.SigningCertURL!;
  let cert = certCache.get(certUrl);
  if (!cert) {
    const res = await fetch(certUrl, { redirect: "error", signal: AbortSignal.timeout(5000) });
    if (!res.ok) return false;
    cert = await res.text();
    if (!cert.includes("BEGIN CERTIFICATE")) return false;
    if (certCache.size > 20) certCache.clear();
    certCache.set(certUrl, cert);
  }

  try {
    return createVerify(algorithm).update(payload, "utf8").verify(cert, msg.Signature, "base64");
  } catch {
    return false;
  }
}

interface SESNotification {
  notificationType?: string; // "Received" for SES receipt-rule notifications
  eventType?: string;
  mail?: {
    timestamp?: string;
    source?: string;
    messageId?: string;
    destination?: string[];
    headersTruncated?: boolean;
    headers?: { name: string; value: string }[];
    commonHeaders?: {
      from?: string[];
      to?: string[];
      messageId?: string;
      subject?: string;
      date?: string;
    };
  };
  receipt?: {
    timestamp?: string;
    processingTimeMillis?: number;
    recipients?: string[];
    spamVerdict?: { status?: string };
    virusVerdict?: { status?: string };
    spfVerdict?: { status?: string };
    dkimVerdict?: { status?: string };
    dmarcVerdict?: { status?: string };
    action?: {
      type?: string;
      topicArn?: string;
      bucketName?: string;
      objectKey?: string;
      objectKeyPrefix?: string;
    };
  };
}

async function processS3Email(bucketName: string, objectKey: string) {
  // Download the raw email from S3
  const getCmd = new GetObjectCommand({
    Bucket: bucketName,
    Key: objectKey,
  });
  const obj = await s3.send(getCmd);
  const body = await obj.Body?.transformToByteArray();
  if (!body) throw new Error("Empty S3 object");

  // Parse the email
  const parsed = await simpleParser(Buffer.from(body));

  const fromValue = parsed.from as any;
  const fromAddress: string = fromValue?.value?.[0]?.address || fromValue?.text || "unknown";
  const fromName = fromValue?.value?.[0]?.name || null;
  const toValue = parsed.to;
  const toAddresses = toValue && 'value' in toValue && Array.isArray(toValue.value)
    ? toValue.value.map((v: { address?: string }) => v.address).filter((a): a is string => !!a)
    : [];
  const ccValue = parsed.cc;
  const ccAddresses = ccValue && 'value' in ccValue && Array.isArray(ccValue.value)
    ? ccValue.value.map((v: { address?: string }) => v.address).filter((a): a is string => !!a)
    : [];
  const subject = parsed.subject || "(No Subject)";
  const text = parsed.text || null;
  const html = parsed.html || null;
  const messageId = parsed.messageId || null;
  const inReplyTo = parsed.inReplyTo || null;
  const references = Array.isArray(parsed.references)
    ? parsed.references.join(", ")
    : parsed.references || null;

  let delivered = 0;
  const deliveries = [];

  // Try to deliver to each recipient
  for (const recipient of new Set(toAddresses.map((a) => a.toLowerCase()))) {
    const lowerRecipient = recipient.toLowerCase();

    // Find mailbox by primary address or alias
    let mailbox = await prisma.mailbox.findUnique({
      where: { address: lowerRecipient },
      include: { folders: true },
    });

    if (!mailbox) {
      const alias = await prisma.emailAlias.findUnique({
        where: { address: lowerRecipient },
        include: { mailbox: { include: { folders: true } } },
      });
      if (alias) mailbox = alias.mailbox;
    }

    if (!mailbox) {
      deliveries.push({ recipient, status: "no_mailbox" });
      continue;
    }

    const inboxFolder = mailbox.folders.find((f) => f.type === "inbox");
    if (!inboxFolder) {
      deliveries.push({ recipient, status: "no_inbox" });
      continue;
    }

    // Check if email already exists (by messageId); Email.messageId is globally unique
    const dedupe = await resolvePersonalMessageId(messageId, mailbox.id);
    if (dedupe.skip) {
      deliveries.push({ recipient, status: "duplicate" });
      continue;
    }

    await prisma.email.create({
      data: {
        messageId: dedupe.messageId,
        fromAddress: fromAddress || "unknown",
        fromName,
        toAddresses,
        ccAddresses,
        subject: subject || "(No Subject)",
        bodyText: text,
        bodyHtml: html,
        mailboxId: mailbox.id,
        folderId: inboxFolder.id,
        inReplyTo: inReplyTo || undefined,
        references: references || undefined,
        headers: undefined,
      } as any,
    });

    delivered++;
    deliveries.push({ recipient, status: "delivered", mailbox: mailbox.address });
  }

  return { delivered, deliveries, parsed };
}

// POST /api/mail/ses-sns - Handle SES SNS notifications
export async function POST(req: NextRequest) {
  let snsMessage: SNSMessage;
  try {
    snsMessage = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!snsMessage || typeof snsMessage !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Every message must be signed by SNS and come from an allowed topic,
  // otherwise anyone could make us fetch/delete arbitrary S3 objects.
  if (ALLOWED_TOPIC_ARNS.length === 0) {
    console.error("SES_SNS_TOPIC_ARN is not set — rejecting SNS message");
    return NextResponse.json({ error: "SNS endpoint not configured" }, { status: 503 });
  }
  if (!snsMessage.TopicArn || !ALLOWED_TOPIC_ARNS.includes(snsMessage.TopicArn)) {
    return NextResponse.json({ error: "Unknown topic" }, { status: 403 });
  }
  if (!(await verifySnsSignature(snsMessage).catch(() => false))) {
    return NextResponse.json({ error: "Invalid SNS signature" }, { status: 403 });
  }

  try {
    // Handle SNS subscription confirmation
    if (snsMessage.Type === "SubscriptionConfirmation") {
      // Signed by SNS for an allowed topic — log it for the operator to confirm.
      // Never fetch SubscribeURL automatically unless it points at SNS itself.
      const trusted = isTrustedSnsUrl(snsMessage.SubscribeURL, false);
      console.log(
        "SNS Subscription Confirmation received:",
        trusted ? snsMessage.SubscribeURL : "(untrusted SubscribeURL ignored)"
      );
      return NextResponse.json({
        success: true,
        message: "Subscription confirmation received. Confirm manually for security.",
      });
    }

    // Handle unsubscribe (shouldn't happen for SES)
    if (snsMessage.Type === "UnsubscribeConfirmation") {
      return NextResponse.json({ success: true, message: "Unsubscribe received" });
    }

    // Process SES notification
    if (snsMessage.Type === "Notification" && snsMessage.Message) {
      let sesNotification: SESNotification;
      try {
        sesNotification = JSON.parse(snsMessage.Message);
      } catch {
        return NextResponse.json({ error: "Invalid SES notification" }, { status: 400 });
      }

      // Only process receive events (receipt rules send notificationType "Received")
      if (
        sesNotification.notificationType !== "Received" &&
        sesNotification.eventType !== "Receive"
      ) {
        return NextResponse.json({
          success: true,
          message: `Ignored event type: ${sesNotification.notificationType || sesNotification.eventType}`,
        });
      }

      const action = sesNotification.receipt?.action;
      if (!action || action.type !== "S3") {
        return NextResponse.json({
          error: "No S3 action in notification",
        }, { status: 400 });
      }

      const bucketName = action.bucketName;
      const objectKey = action.objectKey;

      if (!bucketName || !objectKey) {
        return NextResponse.json({
          error: "Missing S3 bucket or object key",
        }, { status: 400 });
      }

      // Only ever read (and possibly delete) objects from the configured inbound bucket.
      const allowedBucket = process.env.SES_S3_BUCKET_NAME;
      if (!allowedBucket || bucketName !== allowedBucket) {
        return NextResponse.json({ error: "Unexpected S3 bucket" }, { status: 400 });
      }

      // Process the email
      const { delivered, deliveries } = await processS3Email(bucketName, objectKey);

      // Optionally delete from S3 after processing
      const deleteAfter = process.env.SES_S3_DELETE_AFTER_PROCESS === "true";
      if (deleteAfter && delivered > 0) {
        try {
          const delCmd = new DeleteObjectCommand({
            Bucket: bucketName,
            Key: objectKey,
          });
          await s3.send(delCmd);
        } catch (err) {
          console.error("Failed to delete S3 object:", err);
        }
      }

      return NextResponse.json({
        success: true,
        delivered,
        deliveries,
        bucket: bucketName,
        key: objectKey,
      });
    }

    return NextResponse.json({
      success: true,
      message: "Unknown message type",
      type: snsMessage.Type,
    });
  } catch (error: any) {
    console.error("SES SNS handler error:", error);
    return NextResponse.json(
      { error: "Failed to process notification", details: error.message },
      { status: 500 }
    );
  }
}
