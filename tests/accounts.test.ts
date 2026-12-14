// @ts-expect-error bun:test is supplied by the Bun test runtime.
import { afterEach, describe, expect, test } from "bun:test";
import {
  AccountsError,
  bootstrapAdminEmails,
  decodeHandoffCookie,
  encodeHandoffCookie,
  exchangeHandoffCode,
  handoffStartUrl,
  pkceChallenge,
  requestOrigin,
  safeReturnPath,
  toAccountsUser,
  verifyAccountsToken,
} from "../src/lib/accounts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.SERIKA_ACCOUNTS_SERVICE_KEY;
  delete process.env.ADMIN_EMAILS;
  delete process.env.ADMIN_USER;
});

describe("safeReturnPath", () => {
  test("keeps same-origin paths", () => {
    expect(safeReturnPath("/folder/abc?x=1")).toBe("/folder/abc?x=1");
    expect(safeReturnPath("/mail")).toBe("/mail");
  });
  test("refuses anything that could leave the site or loop", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "evil", "/a\nb", "/login?x", "/api/auth/x", undefined, 5]) {
      expect(safeReturnPath(bad)).toBe("/");
    }
  });
});

describe("hand-off cookie", () => {
  test("round-trips and sanitises returnTo", () => {
    const raw = encodeHandoffCookie({ state: "s".repeat(32), verifier: "v".repeat(64), redirectUri: "https://cloud.serika.dev/api/auth/accounts/callback", returnTo: "//evil.com" });
    const back = decodeHandoffCookie(raw);
    expect(back?.state).toBe("s".repeat(32));
    expect(back?.returnTo).toBe("/");
  });
  test("garbage decodes to null", () => {
    expect(decodeHandoffCookie("not-base64-json")).toBeNull();
    expect(decodeHandoffCookie(undefined)).toBeNull();
  });
});

describe("start URL", () => {
  test("carries product, exact callback, state and an S256 challenge", () => {
    const verifier = "a".repeat(64);
    const url = new URL(handoffStartUrl({ redirectUri: "https://mail.serika.dev/api/auth/accounts/callback", state: "st".repeat(8), verifier, via: "discord" }));
    expect(url.origin).toBe("https://accounts.serika.dev");
    expect(url.pathname).toBe("/api/auth/handoff/start");
    expect(url.searchParams.get("product")).toBe("serika-cloud");
    expect(url.searchParams.get("return")).toBe("https://mail.serika.dev/api/auth/accounts/callback");
    expect(url.searchParams.get("code_challenge")).toBe(pkceChallenge(verifier));
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("via")).toBe("discord");
  });
  test("unknown providers are dropped", () => {
    const url = new URL(handoffStartUrl({ redirectUri: "https://x/cb", state: "s".repeat(16), verifier: "v".repeat(64), via: "evil" }));
    expect(url.searchParams.has("via")).toBe(false);
  });
  test("RFC 7636 test vector", () => {
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});

describe("requestOrigin", () => {
  test("prefers the forwarded host and proto", () => {
    const h = new Headers({ "x-forwarded-host": "write.serika.dev", "x-forwarded-proto": "https", host: "localhost:3000" });
    expect(requestOrigin(h, "http://localhost:3000/x")).toBe("https://write.serika.dev");
  });
  test("ignores malformed hosts", () => {
    const h = new Headers({ host: "evil.com/path" });
    expect(requestOrigin(h, "http://localhost:3000/x")).toBe("http://localhost:3000");
  });
});

describe("accounts API", () => {
  test("toAccountsUser normalises id and email", () => {
    expect(toAccountsUser({ _id: "u1", email: "A@B.com", username: "a", isVerified: true })).toMatchObject({ id: "u1", email: "a@b.com", isVerified: true });
    expect(toAccountsUser({ id: "u1" })).toBeNull();
  });

  test("exchange sends the service key, product, verifier and callback", async () => {
    process.env.SERIKA_ACCOUNTS_SERVICE_KEY = "k".repeat(32);
    let seen: { url: string; headers: Headers; body: Record<string, string> } | null = null;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      seen = { url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) };
      return Response.json({ success: true, token: "jwt", user: { id: "u1", email: "u@x.com", username: "u" } });
    }) as unknown as typeof fetch;
    const out = await exchangeHandoffCode({ code: "c".repeat(20), state: "s".repeat(16), verifier: "v".repeat(64), redirectUri: "https://cloud.serika.dev/api/auth/accounts/callback" });
    expect(out.token).toBe("jwt");
    expect(seen!.url).toBe("https://accounts.serika.dev/internal/auth/exchange-code");
    expect(seen!.headers.get("x-service-key")).toBe("k".repeat(32));
    expect(seen!.body).toMatchObject({ productId: "serika-cloud", code_verifier: "v".repeat(64), redirect_uri: "https://cloud.serika.dev/api/auth/accounts/callback" });
  });

  test("banned accounts and bad codes are refused", async () => {
    process.env.SERIKA_ACCOUNTS_SERVICE_KEY = "k".repeat(32);
    globalThis.fetch = (async () => Response.json({ success: true, token: "t", banned: true, user: { id: "u", email: "u@x" } })) as unknown as typeof fetch;
    await expect(exchangeHandoffCode({ code: "c", state: "s", verifier: "v", redirectUri: "r" })).rejects.toMatchObject({ code: "banned" });
    globalThis.fetch = (async () => Response.json({ success: false, error: "Invalid or expired code" })) as unknown as typeof fetch;
    await expect(exchangeHandoffCode({ code: "c", state: "s", verifier: "v", redirectUri: "r" })).rejects.toMatchObject({ code: "invalid" });
  });

  test("verify: invalid means signed out, a 5xx means unavailable", async () => {
    process.env.SERIKA_ACCOUNTS_SERVICE_KEY = "k".repeat(32);
    globalThis.fetch = (async () => Response.json({ valid: false })) as unknown as typeof fetch;
    expect(await verifyAccountsToken("t")).toBeNull();
    globalThis.fetch = (async () => new Response("down", { status: 502 })) as unknown as typeof fetch;
    await expect(verifyAccountsToken("t")).rejects.toBeInstanceOf(AccountsError);
  });

  test("no service key is a configuration error", async () => {
    await expect(verifyAccountsToken("t")).rejects.toMatchObject({ code: "config" });
  });

  test("bootstrap admins come from ADMIN_EMAILS and ADMIN_USER", () => {
    process.env.ADMIN_EMAILS = "A@x.com, b@x.com";
    process.env.ADMIN_USER = "root@x.com";
    expect([...bootstrapAdminEmails()].sort()).toEqual(["a@x.com", "b@x.com", "root@x.com"]);
  });
});
