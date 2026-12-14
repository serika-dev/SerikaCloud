/**
 * SerikaCloud's admins come from serika.moe's staff directory (serika.moe → Admin → Staff),
 * the same directory every Serika product uses.
 *
 *   GET https://serika.moe/api/internal/staff/<SERIKA_STAFF_PRODUCT, default "cloud">
 *   Authorization: Bearer <SERIKA_STAFF_KEY>
 *   → { staff: [{ accountsId, roles, permissions }] }
 *
 * Admin = role `admin` (or permission `*`) in that product. Until the directory has a
 * SerikaCloud product (or while SERIKA_STAFF_KEY is unset, or serika.moe has never
 * answered), admins are the Serika Accounts admins: role `admin` in product `accounts` in
 * the same directory, which Serika Accounts reports with every session check. ADMIN_EMAILS
 * always grants admin on top (a way in if the directory is ever wrong).
 *
 * Same caching as Serika Accounts (src/services/serikaStaff.ts there): 60 s fresh, refreshed
 * in the background, the last good list kept for 24 h, then nobody is staff until it loads.
 */
import { bootstrapAdminEmails, type AccountsUser } from "@/lib/accounts";

const FRESH_MS = 60_000;
const STALE_MAX_MS = 24 * 60 * 60_000;
const RETRY_MS = 30_000;
const TIMEOUT_MS = 5_000;

export interface StaffAccess {
  roles: string[];
  permissions: string[];
}

export type StaffLookup = { loaded: true; access: StaffAccess | null } | { loaded: false };

let list: { at: number; byId: Map<string, StaffAccess> } | null = null;
let refreshing: Promise<void> | null = null;
let lastFailureAt = 0;
const warned = new Set<string>();

function warnOnce(key: string, message: string) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`[staff] ${message}`);
}

export function staffProduct(): string {
  return process.env.SERIKA_STAFF_PRODUCT || "cloud";
}

function staffUrl(): string {
  return process.env.SERIKA_STAFF_URL || `https://serika.moe/api/internal/staff/${encodeURIComponent(staffProduct())}`;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function parseStaffList(body: unknown): Map<string, StaffAccess> {
  const staff = (body as { staff?: unknown })?.staff;
  if (!Array.isArray(staff)) throw new Error("response has no staff list");
  const byId = new Map<string, StaffAccess>();
  for (const entry of staff as Array<Record<string, unknown>>) {
    const id = entry?.accountsId;
    if (typeof id !== "string" || !id) continue;
    byId.set(id.toLowerCase(), { roles: strings(entry.roles), permissions: strings(entry.permissions) });
  }
  return byId;
}

async function refresh(): Promise<void> {
  const key = process.env.SERIKA_STAFF_KEY;
  if (!key) {
    warnOnce("no-key", "SERIKA_STAFF_KEY is not set; admins are the Serika Accounts admins (serika.moe staff, product accounts).");
    lastFailureAt = Date.now();
    return;
  }
  try {
    const res = await fetch(staffUrl(), {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    list = { at: Date.now(), byId: parseStaffList(await res.json()) };
    lastFailureAt = 0;
  } catch (error) {
    lastFailureAt = Date.now();
    const reason = error instanceof Error ? error.message : "unknown error";
    if (list) console.warn(`[staff] Refreshing the staff directory failed (${reason}); keeping the last list.`);
    else warnOnce("never-loaded", `The ${staffProduct()} staff directory could not be loaded (${reason}); admins are the Serika Accounts admins until it loads.`);
  }
}

/** Read through a function: TypeScript would keep `list` narrowed to null across the await. */
function loadedList() {
  return list;
}

function startRefresh(): Promise<void> {
  refreshing ??= refresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function currentList(): Promise<Map<string, StaffAccess> | null> {
  const now = Date.now();
  if (list) {
    if (now - list.at >= FRESH_MS && now - lastFailureAt >= RETRY_MS) void startRefresh();
    if (now - list.at > STALE_MAX_MS) {
      warnOnce("expired", "The staff directory has not refreshed for 24 hours; nobody is staff until it does.");
      return new Map();
    }
    warned.delete("expired");
    return list.byId;
  }
  if (now - lastFailureAt < RETRY_MS) return null;
  await startRefresh();
  return loadedList()?.byId ?? null;
}

export async function getStaffAccess(accountsId: string): Promise<StaffLookup> {
  const byId = await currentList();
  if (!byId) return { loaded: false };
  return { loaded: true, access: byId.get(accountsId.toLowerCase()) ?? null };
}

export function isAdminAccess(access: StaffAccess | null | undefined): boolean {
  return !!access && (access.roles.includes("admin") || access.permissions.includes("*"));
}

/** Whether this Serika account is a SerikaCloud admin right now (see the top of this file). */
export async function resolveIsAdmin(account: AccountsUser): Promise<boolean> {
  if (bootstrapAdminEmails().has(account.email)) return true;
  const lookup = await getStaffAccess(account.id);
  if (lookup.loaded) return isAdminAccess(lookup.access);
  return account.isAdmin === true;
}

/** Tests only. */
export function resetStaffDirectoryForTests() {
  list = null;
  refreshing = null;
  lastFailureAt = 0;
  warned.clear();
}
