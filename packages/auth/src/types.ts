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
    /** Seconds since the epoch of the last real sign-in; absent for sessions from before it was recorded. */
    authTime?: number;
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
    /** Seconds since the epoch of the last real sign-in (absent on tokens issued before it existed). */
    authTime?: number;
  }
}
