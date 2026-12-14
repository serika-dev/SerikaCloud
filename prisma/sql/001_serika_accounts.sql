-- Applied automatically on every start by scripts/migrate.ts (idempotent: safe to run again).
-- SerikaCloud signs in through Serika Accounts (src/lib/accounts.ts).
-- Existing users are linked to their Serika account by verified email on first sign-in.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "accountsId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "avatarUrl" TEXT;
ALTER TABLE "User" ALTER COLUMN "password" DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "User_accountsId_key" ON "User"("accountsId");
