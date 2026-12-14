/**
 * Brings the database up to date before the app starts (`bun run start` runs this).
 *
 * 1. Every prisma/sql/*.sql, in name order. These are hand-written, idempotent
 *    changes (IF NOT EXISTS ...) for steps `prisma db push` won't take on its own
 *    without --accept-data-loss, such as a new unique index.
 * 2. `prisma db push`: anything else the schema adds (new tables, columns,
 *    indexes). Never with --accept-data-loss: a change that would drop data
 *    stops here and has to be applied by hand.
 *
 * A failed step is logged and the app starts anyway (the previous schema keeps
 * working), unless MIGRATE_STRICT=1. SKIP_DB_MIGRATE=1 skips everything.
 */
import { spawnSync } from "child_process";
import { readdirSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const strict = process.env.MIGRATE_STRICT === "1";

function prisma(args: string[]): boolean {
  const proc = spawnSync("bun", ["x", "prisma", ...args], { cwd: root, stdio: "inherit", env: process.env });
  return proc.status === 0;
}

function fail(step: string): never | void {
  console.error(`[migrate] ${step} failed.${strict ? "" : " Starting anyway (set MIGRATE_STRICT=1 to stop instead)."}`);
  if (strict) process.exit(1);
}

if (process.env.SKIP_DB_MIGRATE === "1") {
  console.log("[migrate] SKIP_DB_MIGRATE=1, skipping.");
  process.exit(0);
}
if (!process.env.DATABASE_URL) {
  console.log("[migrate] DATABASE_URL is not set, skipping.");
  process.exit(0);
}

const dir = join(root, "prisma", "sql");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
for (const file of files) {
  console.log(`[migrate] Applying prisma/sql/${file}`);
  if (!prisma(["db", "execute", "--file", join(dir, file)])) fail(file);
}

console.log("[migrate] prisma db push");
if (!prisma(["db", "push"])) fail("prisma db push");
