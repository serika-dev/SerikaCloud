// @ts-expect-error bun:test is supplied by the Bun test runtime.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { isAdminAccess, parseStaffList, resetStaffDirectoryForTests, resolveIsAdmin, staffProduct } from "../src/lib/staff";

const realFetch = globalThis.fetch;
const account = (over: Record<string, unknown> = {}) => ({ id: "ACC1", email: "ada@x.com", username: "ada", isVerified: true, ...over });

beforeEach(() => resetStaffDirectoryForTests());
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const k of ["SERIKA_STAFF_KEY", "SERIKA_STAFF_PRODUCT", "ADMIN_EMAILS", "ADMIN_USER"]) delete process.env[k];
});

function directory(staff: unknown[], seen: string[] = []) {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push(`${url} ${new Headers(init.headers).get("authorization")}`);
    return Response.json({ staff });
  }) as unknown as typeof fetch;
}

describe("serika.moe staff directory", () => {
  test("parses entries by accounts id, case-insensitively", () => {
    const byId = parseStaffList({ staff: [{ accountsId: "AbC", roles: ["admin"], permissions: [] }, { roles: ["admin"] }] });
    expect([...byId.keys()]).toEqual(["abc"]);
    expect(isAdminAccess(byId.get("abc"))).toBe(true);
    expect(isAdminAccess({ roles: [], permissions: ["*"] })).toBe(true);
    expect(isAdminAccess({ roles: ["support"], permissions: [] })).toBe(false);
  });

  test("admin role in the SerikaCloud product makes an admin, reading with the staff key", async () => {
    process.env.SERIKA_STAFF_KEY = "staff-key";
    const seen: string[] = [];
    directory([{ accountsId: "acc1", roles: ["admin"], permissions: [] }], seen);
    expect(await resolveIsAdmin(account())).toBe(true);
    expect(seen[0]).toBe(`https://serika.moe/api/internal/staff/${staffProduct()} Bearer staff-key`);
  });

  test("not in the directory: not an admin, even if accounts says accounts-admin", async () => {
    process.env.SERIKA_STAFF_KEY = "staff-key";
    directory([{ accountsId: "someone-else", roles: ["admin"], permissions: [] }]);
    expect(await resolveIsAdmin(account({ isAdmin: true }))).toBe(false);
  });

  test("no SerikaCloud directory yet: Serika Accounts admins (serika.moe, product accounts)", async () => {
    globalThis.fetch = (async () => new Response("nope", { status: 404 })) as unknown as typeof fetch;
    process.env.SERIKA_STAFF_KEY = "staff-key";
    expect(await resolveIsAdmin(account({ isAdmin: true }))).toBe(true);
    resetStaffDirectoryForTests();
    expect(await resolveIsAdmin(account({ isAdmin: false }))).toBe(false);
  });

  test("ADMIN_EMAILS always grants admin", async () => {
    process.env.ADMIN_EMAILS = "ada@x.com";
    process.env.SERIKA_STAFF_KEY = "staff-key";
    directory([]);
    expect(await resolveIsAdmin(account())).toBe(true);
  });
});
