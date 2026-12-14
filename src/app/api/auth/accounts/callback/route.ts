import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { AuthError, CredentialsSignin } from "next-auth";
import { signIn } from "@/lib/auth";
import { HANDOFF_COOKIE, HANDOFF_COOKIE_PATH, decodeHandoffCookie, requestOrigin } from "@/lib/accounts";

/**
 * Serika Accounts sends the browser back here with `?code=&state=`. The code is
 * redeemed server-side (the "serika-accounts" provider in src/lib/auth.ts), and
 * the hand-off cookie is spent either way.
 */
export async function GET(request: NextRequest) {
  const origin = requestOrigin(request.headers, request.url);
  const code = request.nextUrl.searchParams.get("code") || "";
  const state = request.nextUrl.searchParams.get("state") || "";
  const jar = await cookies();
  const handoff = decodeHandoffCookie(jar.get(HANDOFF_COOKIE)?.value);

  const fail = (reason: string) => {
    const res = NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(reason)}`);
    res.cookies.set(HANDOFF_COOKIE, "", { path: HANDOFF_COOKIE_PATH, maxAge: 0 });
    return res;
  };

  // Cancelled on accounts, or the hand-off cookie expired.
  if (request.nextUrl.searchParams.get("error")) return fail("cancelled");
  if (!code || !state || !handoff) return fail("expired");

  try {
    await signIn("serika-accounts", { code, state, redirect: false });
  } catch (error) {
    if (error instanceof CredentialsSignin) return fail(error.code || "invalid");
    if (error instanceof AuthError) {
      const cause = (error.cause as { err?: unknown } | undefined)?.err;
      return fail(cause instanceof CredentialsSignin ? cause.code : "unavailable");
    }
    console.error("[accounts] Sign-in callback failed:", error);
    return fail("unavailable");
  }

  jar.set(HANDOFF_COOKIE, "", { path: HANDOFF_COOKIE_PATH, maxAge: 0 });
  return NextResponse.redirect(`${origin}${handoff.returnTo}`, { headers: { "Referrer-Policy": "no-referrer" } });
}
