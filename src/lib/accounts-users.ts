import { Prisma, type User } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AccountsError, displayNameOf, type AccountsUser } from "@/lib/accounts";
import { resolveIsAdmin } from "@/lib/staff";

/**
 * The SerikaCloud user for a Serika account: the one already linked to it, or
 * an existing SerikaCloud user with the same (verified) email, which gets
 * linked, or a new one. Name, avatar and email follow the Serika account.
 */
export async function upsertAccountsUser(account: AccountsUser): Promise<User> {
  // Admin comes from serika.moe's staff directory (src/lib/staff.ts), both ways.
  const isAdmin = await resolveIsAdmin(account);

  let user = await prisma.user.findUnique({ where: { accountsId: account.id } });

  if (!user) {
    const byEmail = await prisma.user.findUnique({ where: { email: account.email } });
    if (byEmail) {
      if (byEmail.accountsId && byEmail.accountsId !== account.id) {
        throw new AccountsError("This email already belongs to another SerikaCloud account.", "invalid");
      }
      // Linking hands over someone's files: only when accounts has verified the address.
      if (!account.isVerified) {
        throw new AccountsError("Verify your email on Serika Accounts to open your existing SerikaCloud files.", "invalid");
      }
      user = await prisma.user.update({ where: { id: byEmail.id }, data: { accountsId: account.id } });
    } else {
      try {
        user = await prisma.user.create({
          data: {
            email: account.email,
            name: displayNameOf(account),
            accountsId: account.id,
            avatarUrl: account.avatar ?? null,
            emailVerified: account.isVerified === true,
            isAdmin,
          },
        });
      } catch (error) {
        // Two first sign-ins at once: the other one created it.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const existing = await prisma.user.findUnique({ where: { accountsId: account.id } });
          if (existing) return existing;
        }
        throw error;
      }
      return user;
    }
  }

  return syncProfile(user, account, isAdmin);
}

/**
 * Copies name, avatar, email, verification and admin access (serika.moe staff) from the
 * Serika account when they changed. Admin is granted and taken away here.
 */
export async function syncProfile(user: User, account: AccountsUser, isAdmin?: boolean): Promise<User> {
  const admin = isAdmin ?? (await resolveIsAdmin(account));
  const data: Prisma.UserUpdateInput = {};
  const name = displayNameOf(account);
  if (name && name !== user.name) data.name = name;
  if ((account.avatar ?? null) !== user.avatarUrl) data.avatarUrl = account.avatar ?? null;
  if (account.isVerified && !user.emailVerified) data.emailVerified = true;
  if (admin !== user.isAdmin) data.isAdmin = admin;
  if (account.email !== user.email) {
    const taken = await prisma.user.findUnique({ where: { email: account.email }, select: { id: true } });
    if (!taken) data.email = account.email;
  }
  if (Object.keys(data).length === 0) return user;
  return prisma.user.update({ where: { id: user.id }, data });
}
