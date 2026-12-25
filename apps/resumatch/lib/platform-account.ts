import { createAccountStatusClient } from "@asafarim/auth/account-status";

/**
 * The signed-in user's current platform standing (isActive, roles), read
 * over Admin's internal account-status API: ResuMatch runs on its own
 * isolated database and can't read the platform User table, and the roles
 * in its session JWT are the ones the account had at sign-in.
 *
 * Answers are cached for 60 s per user, so a demotion or deactivation in the
 * Admin Console reaches ResuMatch's admin gates within a minute.
 */
export const getPlatformAccountStatus = createAccountStatusClient({
  baseUrl: process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:3003",
  secret: process.env.INTERNAL_API_SECRET,
});
