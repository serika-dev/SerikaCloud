import { NextResponse, type NextRequest } from "next/server";
import {
  HANDOFF_COOKIE,
  HANDOFF_COOKIE_PATH,
  HANDOFF_TTL_SECONDS,
  encodeHandoffCookie,
  handoffStartUrl,
  randomToken,
  requestOrigin,
  safeReturnPath,
} from "@/lib/accounts";

/**
 * Sends the browser to Serika Accounts to sign in (src/lib/accounts.ts).
 * `?returnTo=/path` is where to land afterwards, `?via=discord|github` skips
 * straight to that provider, `?passkey=1` offers a passkey first.
 */
export async function GET(request: NextRequest) {
  const origin = requestOrigin(request.headers, request.url);
  const redirectUri = `${origin}/api/auth/accounts/callback`;
  const state = randomToken(24);
  const verifier = randomToken(48);
  const returnTo = safeReturnPath(request.nextUrl.searchParams.get("returnTo"));

  const response = NextResponse.redirect(
    handoffStartUrl({
      redirectUri,
      state,
      verifier,
      via: request.nextUrl.searchParams.get("via"),
      passkey: request.nextUrl.searchParams.get("passkey") === "1",
    }),
  );
  response.cookies.set(HANDOFF_COOKIE, encodeHandoffCookie({ state, verifier, redirectUri, returnTo }), {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: HANDOFF_COOKIE_PATH,
    maxAge: HANDOFF_TTL_SECONDS,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
