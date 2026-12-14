import { prisma } from "@/lib/db";
import { OrgRole } from "@prisma/client";

/**
 * Check if a user is a member of an org and return their membership.
 * Optionally require a minimum role level.
 */
export async function getOrgMembership(userId: string, orgId: string) {
  return prisma.orgMember.findUnique({
    where: { orgId_userId: { orgId, userId } },
    include: { org: true },
  });
}

/**
 * Check if user has at least the given role in the org.
 * OWNER > ADMIN > MEMBER
 */
const ROLE_HIERARCHY: Record<OrgRole, number> = {
  OWNER: 3,
  ADMIN: 2,
  MEMBER: 1,
};

export function hasMinRole(userRole: OrgRole, requiredRole: OrgRole): boolean {
  return ROLE_HIERARCHY[userRole] >= ROLE_HIERARCHY[requiredRole];
}

/**
 * Require the user to be at least `minRole` in the org.
 * Returns the membership or null if insufficient.
 */
export async function requireOrgRole(
  userId: string,
  orgId: string,
  minRole: OrgRole
) {
  const membership = await getOrgMembership(userId, orgId);
  if (!membership) return null;
  if (!hasMinRole(membership.role, minRole)) return null;
  return membership;
}

/**
 * Get the next ticket number for an org.
 */
export async function getNextTicketNumber(orgId: string): Promise<number> {
  const last = await prisma.ticket.findFirst({
    where: { orgId },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  return (last?.number || 0) + 1;
}

/**
 * Create a ticket with the next per-org number, retrying when a concurrent
 * request grabbed the same number (unique constraint on orgId + number).
 */
export async function createWithNextTicketNumber<T>(
  orgId: string,
  create: (number: number) => Promise<T>,
  attempts = 5
): Promise<T> {
  for (let i = 0; ; i++) {
    const number = await getNextTicketNumber(orgId);
    try {
      return await create(number);
    } catch (error) {
      if (!isUniqueConstraintError(error) || i >= attempts - 1) throw error;
    }
  }
}

// ─── Shared request / mail helpers ──────────────────────────────────────────

/** True for Prisma's unique-constraint violation (P2002). */
export function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/** Parse a JSON object body; returns null for invalid JSON or non-objects. */
export async function readJsonBody(req: Request): Promise<Record<string, any> | null> {
  try {
    const body = await req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

/** Local parts that nobody (user, alias or org) may claim on the platform domain. */
export const RESERVED_MAIL_LOCAL_PARTS = [
  "admin", "administrator", "support", "help", "info", "contact", "noreply", "no-reply",
  "postmaster", "abuse", "security", "root", "webmaster", "hostmaster",
  "mailer-daemon", "mail", "email", "test", "dev", "api", "system", "dmarc",
];

/** 3-30 chars: lowercase letters, numbers, dots, underscores, hyphens. */
export const MAIL_LOCAL_PART_RE = /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/;

/** Strip CR/LF and other control characters so a value is safe in a mail header. */
export function sanitizeHeaderValue(value: string, maxLength = 998): string {
  return value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, maxLength);
}

/** Build a `"Name" <address>` From header without letting the name inject addresses. */
export function formatMailbox(name: string | null | undefined, address: string): string {
  const cleanName = name ? sanitizeHeaderValue(name, 100).replace(/["\\<>]/g, "").trim() : "";
  return cleanName ? `"${cleanName}" <${address}>` : address;
}

/** Simple single-address validator (no display names, no header separators). */
export function isValidEmailAddress(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 254 &&
    /^[^\s@<>,;:"\\()\[\]]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(value)
  );
}

/**
 * Email.messageId is globally unique, so the same message delivered to two local
 * mailboxes needs a per-mailbox id for every copy after the first. `skip` is
 * true when this mailbox already has the message (an MTA retry).
 */
export async function resolvePersonalMessageId(
  messageId: string | null,
  mailboxId: string
): Promise<{ skip: boolean; messageId: string | null }> {
  if (!messageId) return { skip: false, messageId: null };
  const scoped = `${messageId}-mailbox-${mailboxId}`;
  const existing = await prisma.email.findMany({
    where: { messageId: { in: [messageId, scoped] } },
    select: { messageId: true, mailboxId: true },
  });
  if (existing.some((e) => e.mailboxId === mailboxId)) return { skip: true, messageId: null };
  return { skip: false, messageId: existing.length > 0 ? scoped : messageId };
}
