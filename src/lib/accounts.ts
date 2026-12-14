/**
 * Serika Accounts (accounts.serika.dev) for SerikaCloud.
 *
 * Every Serika product signs in through Serika Accounts with the sign-in
 * hand-off: the browser goes to accounts (`/api/auth/handoff/start`), signs in
 * there with any method (password, passkey, Discord, GitHub, email link, 2FA),
 * and comes back to `/api/auth/accounts/callback` with a one-time code. Only
 * this server can redeem it (`POST /internal/auth/exchange-code`, service key +
 * the PKCE verifier kept in an httpOnly cookie). No tokens ever travel in URLs.
 *
 * The accounts session token we get back is kept inside SerikaCloud's own
 * (encrypted) Auth.js session and re-checked with `POST /internal/verify` every
 * few minutes, so signing out everywhere, a ban or a suspension on accounts
 * also ends the SerikaCloud session.
 *
 * Env:
 *   SERIKA_ACCOUNTS_URL           public URL of accounts (default https://accounts.serika.dev)
 *   SERIKA_ACCOUNTS_INTERNAL_URL  server-to-server URL, if different (default: the public one)
 *   SERIKA_ACCOUNTS_SERVICE_KEY   SerikaCloud's service key (falls back to AUTH_SERVICE_INTERNAL_KEY)
 *   SERIKA_ACCOUNTS_PRODUCT       product id registered on accounts (default serika-cloud)
 *   SERIKA_ACCOUNTS_RECHECK_SECONDS  how often a session is re-verified (default 300)
 */
import crypto from "crypto";

export const HANDOFF_COOKIE = "serika_cloud_handoff";
export const HANDOFF_COOKIE_PATH = "/api/auth/accounts";
export const HANDOFF_TTL_SECONDS = 10 * 60;

function trimSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

export function accountsPublicUrl(): string {
  return trimSlash(process.env.SERIKA_ACCOUNTS_URL || "https://accounts.serika.dev");
}

export function accountsInternalUrl(): string {
  return trimSlash(process.env.SERIKA_ACCOUNTS_INTERNAL_URL || accountsPublicUrl());
}

export function accountsProduct(): string {
  return process.env.SERIKA_ACCOUNTS_PRODUCT || "serika-cloud";
}

export function recheckIntervalMs(): number {
  const seconds = Number(process.env.SERIKA_ACCOUNTS_RECHECK_SECONDS);
  return (Number.isFinite(seconds) && seconds >= 30 ? seconds : 300) * 1000;
}

function serviceKey(): string | null {
  return process.env.SERIKA_ACCOUNTS_SERVICE_KEY || process.env.AUTH_SERVICE_INTERNAL_KEY || null;
}

/** Where the Serika account itself is managed (profile, security, sessions). */
export function accountSettingsUrl(): string {
  return `${accountsPublicUrl()}/account`;
}

// ─── PKCE / state ───────────────────────────────────────────────────────────

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

/** RFC 7636 S256. */
export function pkceChallenge(verifier: string): string {
  return crypto.createHash("sha256").update(verifier, "utf8").digest("base64url");
}

export interface HandoffCookie {
  state: string;
  verifier: string;
  redirectUri: string;
  returnTo: string;
}

export function encodeHandoffCookie(value: HandoffCookie): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function decodeHandoffCookie(raw: string | undefined | null): HandoffCookie | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (
      typeof parsed?.state === "string" &&
      typeof parsed?.verifier === "string" &&
      typeof parsed?.redirectUri === "string" &&
      typeof parsed?.returnTo === "string"
    ) {
      return { ...parsed, returnTo: safeReturnPath(parsed.returnTo) };
    }
  } catch {
    // fall through
  }
  return null;
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/**
 * A same-origin path to land on after sign-in. Anything that could leave the
 * site (`//evil.com`, `/\evil.com`, `https://…`, control characters) becomes `/`.
 */
export function safeReturnPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return "/";
  if (value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f\u007f]/.test(value)) return "/";
  if (value.startsWith("/api/") || value.startsWith("/login") || value.startsWith("/register")) return "/";
  return value.slice(0, 2048);
}

/**
 * The origin the browser is on, behind Coolify/Traefik/Cloudflare. The callback
 * URL built from it must be registered exactly on accounts, so a forged Host
 * header can't send a code anywhere else.
 */
export function requestOrigin(headers: Headers, fallbackUrl: string): string {
  const host = (headers.get("x-forwarded-host") || headers.get("host") || "").split(",")[0].trim();
  const fallback = new URL(fallbackUrl);
  if (!host || !/^[a-z0-9.-]+(?::\d+)?$/i.test(host)) return fallback.origin;
  const forwardedProto = (headers.get("x-forwarded-proto") || "").split(",")[0].trim();
  const proto = forwardedProto === "http" || forwardedProto === "https" ? forwardedProto : fallback.protocol.replace(":", "");
  return `${proto}://${host.toLowerCase()}`;
}

export function handoffStartUrl(opts: {
  redirectUri: string;
  state: string;
  verifier: string;
  via?: string | null;
  passkey?: boolean;
}): string {
  const url = new URL(`${accountsPublicUrl()}/api/auth/handoff/start`);
  url.searchParams.set("product", accountsProduct());
  url.searchParams.set("return", opts.redirectUri);
  url.searchParams.set("state", opts.state);
  url.searchParams.set("code_challenge", pkceChallenge(opts.verifier));
  url.searchParams.set("code_challenge_method", "S256");
  if (opts.via && ["discord", "github"].includes(opts.via)) url.searchParams.set("via", opts.via);
  if (opts.passkey) url.searchParams.set("passkey", "1");
  return url.toString();
}

// ─── Server-to-server calls ─────────────────────────────────────────────────

export interface AccountsUser {
  id: string;
  username: string;
  email: string;
  displayName?: string;
  avatar?: string;
  isVerified?: boolean;
  isAdmin?: boolean;
}

export class AccountsError extends Error {
  constructor(message: string, public code: "unavailable" | "invalid" | "banned" | "config") {
    super(message);
  }
}

async function callInternal<T>(path: string, body: unknown): Promise<T> {
  const key = serviceKey();
  if (!key) throw new AccountsError("SERIKA_ACCOUNTS_SERVICE_KEY is not set", "config");
  let res: Response;
  try {
    res = await fetch(`${accountsInternalUrl()}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-key": key,
        "x-serika-product": accountsProduct(),
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new AccountsError(`Serika Accounts is unreachable: ${(error as Error).message}`, "unavailable");
  }
  if (res.status === 401 || res.status === 403) {
    throw new AccountsError(`Serika Accounts refused SerikaCloud's service key (${res.status})`, "config");
  }
  if (res.status >= 500 || res.status === 429) {
    throw new AccountsError(`Serika Accounts answered ${res.status}`, "unavailable");
  }
  return (await res.json().catch(() => ({}))) as T;
}

/** Normalises the `user` object of /internal/verify and /internal/auth/exchange-code. */
export function toAccountsUser(raw: unknown): AccountsUser | null {
  const u = raw as Record<string, unknown> | null;
  const id = u && (typeof u.id === "string" ? u.id : typeof u._id === "string" ? u._id : null);
  if (!u || !id || typeof u.email !== "string" || !u.email) return null;
  return {
    id,
    email: u.email.toLowerCase(),
    username: typeof u.username === "string" ? u.username : u.email.split("@")[0],
    displayName: typeof u.displayName === "string" && u.displayName ? u.displayName : undefined,
    avatar: typeof u.avatar === "string" && u.avatar ? u.avatar : undefined,
    isVerified: u.isVerified === true,
    isAdmin: u.isAdmin === true,
  };
}

/** Redeems a hand-off code. Returns the accounts session token and user. */
export async function exchangeHandoffCode(input: {
  code: string;
  state: string;
  verifier: string;
  redirectUri: string;
}): Promise<{ token: string; user: AccountsUser }> {
  const data = await callInternal<{
    success?: boolean;
    token?: string;
    user?: unknown;
    banned?: boolean;
    banInfo?: { reason?: string };
    error?: string;
    code?: string;
  }>("/internal/auth/exchange-code", {
    code: input.code,
    productId: accountsProduct(),
    redirect_uri: input.redirectUri,
    code_verifier: input.verifier,
    state: input.state,
  });
  if (data.banned || data.code === "AGE_RESTRICTION") {
    throw new AccountsError(data.banInfo?.reason || data.error || "This account is suspended", "banned");
  }
  const user = toAccountsUser(data.user);
  if (!data.success || !data.token || !user) {
    throw new AccountsError(data.error || "Invalid or expired sign-in code", "invalid");
  }
  return { token: data.token, user };
}

/**
 * Re-checks an accounts session. `null` means accounts said no (signed out,
 * revoked, banned); a thrown AccountsError("unavailable") means we couldn't ask.
 */
export async function verifyAccountsToken(token: string): Promise<AccountsUser | null> {
  const data = await callInternal<{ valid?: boolean; user?: unknown }>("/internal/verify", { token });
  if (!data.valid) return null;
  return toAccountsUser(data.user);
}

/** The display name SerikaCloud shows for an accounts user. */
export function displayNameOf(user: AccountsUser): string {
  return user.displayName || user.username || user.email.split("@")[0];
}

/** Emails granted SerikaCloud admin on sign-in (ADMIN_EMAILS, plus the legacy ADMIN_USER). */
export function bootstrapAdminEmails(): Set<string> {
  const list = [process.env.ADMIN_EMAILS || "", process.env.ADMIN_USER || ""]
    .join(",")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set(list);
}
