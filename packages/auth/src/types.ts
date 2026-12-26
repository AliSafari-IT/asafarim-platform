import type { DefaultSession } from "next-auth";
import type { DefaultJWT } from "next-auth/jwt";

/**
 * Extend Auth.js types to include RBAC roles and platform user fields.
 * Importing "@asafarim/auth" anywhere in an app pulls these augmentations in.
 */
declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      roles: string[];
      username: string | null;
      emailVerified: string | null;
      isActive: boolean;
    } & DefaultSession["user"];
    /**
     * Seconds since the epoch when the person last proved a Hub-verified credential (password or email code).
     * Absent after an OAuth sign-in and on older sessions. Never renewed by refresh or update.
     */
    credentialAuthTime?: number;
  }

  interface User {
    roles?: string[];
    username?: string | null;
    emailVerified?: Date | null;
    isActive?: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT extends DefaultJWT {
    roles?: string[];
    username?: string | null;
    emailVerified?: string | null;
    isActive?: boolean;
    /** The account's `sessionVersion` when this session began. */
    sessionVersion?: number;
    /** See Session.credentialAuthTime. */
    credentialAuthTime?: number;
  }
}
