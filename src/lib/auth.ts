import NextAuth, { CredentialsSignin } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { authConfig } from "./auth.config";
import {
  AccountsError,
  HANDOFF_COOKIE,
  decodeHandoffCookie,
  exchangeHandoffCode,
  recheckIntervalMs,
  safeEqual,
  verifyAccountsToken,
  type AccountsUser,
} from "@/lib/accounts";
import { syncProfile, upsertAccountsUser } from "@/lib/accounts-users";

/** Sign-in failures, shown on /login as `?error=<code>`. */
class HandoffError extends CredentialsSignin {
  constructor(code: string, message?: string) {
    super(message);
    this.code = code;
  }
}

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return null;
}

/**
 * Re-verification results per accounts token. Server components can't rewrite
 * the session cookie, so without this a page render would ask accounts on
 * every request once the interval has passed.
 */
const recheckCache = new Map<string, { at: number; user: AccountsUser | null }>();

async function recheck(accountsToken: string): Promise<AccountsUser | null | "unavailable"> {
  const key = crypto.createHash("sha256").update(accountsToken).digest("base64url");
  const cached = recheckCache.get(key);
  if (cached && Date.now() - cached.at < recheckIntervalMs()) return cached.user;
  try {
    const user = await verifyAccountsToken(accountsToken);
    if (recheckCache.size > 5000) recheckCache.clear();
    recheckCache.set(key, { at: Date.now(), user });
    return user;
  } catch (error) {
    // Accounts down or misconfigured: keep the session, ask again next time.
    console.error("[accounts] Session re-check failed:", (error as Error).message);
    return "unavailable";
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  trustHost: true,
  providers: [
    CredentialsProvider({
      id: "serika-accounts",
      name: "Serika Account",
      credentials: {
        code: { type: "text" },
        state: { type: "text" },
      },
      async authorize(credentials, request) {
        const code = typeof credentials?.code === "string" ? credentials.code : "";
        const state = typeof credentials?.state === "string" ? credentials.state : "";
        const handoff = decodeHandoffCookie(readCookie(request.headers.get("cookie"), HANDOFF_COOKIE));
        if (!code || !state || !handoff || !safeEqual(state, handoff.state)) {
          throw new HandoffError("state");
        }

        try {
          const { token, user: exchanged } = await exchangeHandoffCode({
            code,
            state,
            verifier: handoff.verifier,
            redirectUri: handoff.redirectUri,
          });
          // The session check also carries serika.moe staff status (isAdmin), which the
          // exchange doesn't; ask once now so admins are admins from their first page.
          const account = (await verifyAccountsToken(token).catch(() => null)) ?? exchanged;
          const user = await upsertAccountsUser(account);
          return {
            id: user.id,
            email: user.email,
            name: user.name,
            image: user.avatarUrl,
            isAdmin: user.isAdmin,
            accountsToken: token,
          };
        } catch (error) {
          if (error instanceof AccountsError) {
            console.error(`[accounts] Sign-in failed (${error.code}):`, error.message);
            throw new HandoffError(error.code === "invalid" && /verify your email/i.test(error.message) ? "unverified" : error.code);
          }
          throw error;
        }
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt(params) {
      const token = await authConfig.callbacks.jwt(params);
      const { user } = params;

      if (user) {
        token.accountsToken = user.accountsToken;
        token.checkedAt = Date.now();
        token.picture = user.image ?? null;
        return token;
      }

      // Sessions from before Serika Accounts (local passwords) sign in again.
      if (!token.accountsToken || !token.id) return null;
      if (Date.now() - (token.checkedAt ?? 0) < recheckIntervalMs()) return token;

      const account = await recheck(token.accountsToken);
      if (account === "unavailable") return token;
      if (!account) return null; // signed out, revoked or banned on accounts

      const local = await prisma.user.findUnique({ where: { id: token.id } });
      if (!local || (local.accountsId && local.accountsId !== account.id)) return null;
      const synced = await syncProfile(local, account);
      token.name = synced.name;
      token.email = synced.email;
      token.picture = synced.avatarUrl;
      token.isAdmin = synced.isAdmin;
      token.checkedAt = Date.now();
      return token;
    },
  },
  session: {
    strategy: "jwt",
  },
});
