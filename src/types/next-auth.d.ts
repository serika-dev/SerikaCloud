import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface User {
    isAdmin?: boolean;
    /** The Serika Accounts session token (server only; never sent to the browser). */
    accountsToken?: string;
  }

  interface Session {
    user: {
      id: string;
      isAdmin: boolean;
    } & DefaultSession["user"];
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    id?: string;
    isAdmin?: boolean;
    accountsToken?: string;
    /** When the accounts session was last confirmed (ms). */
    checkedAt?: number;
  }
}
