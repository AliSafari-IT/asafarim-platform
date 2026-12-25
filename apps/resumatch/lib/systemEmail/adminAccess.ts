import { hasCurrentRole, type AccountStatusLookup } from "@asafarim/auth/account-status";
import { ROLES } from "@asafarim/auth/roles";
import type { EmailActor } from "@asafarim/email-templates/server";
import type { Session } from "next-auth";

/** Where the editor's API is mounted (app/api/admin/emails/[...path]/route.ts). */
export const EMAIL_ADMIN_API_BASE = "/api/admin/emails";

/**
 * Who may edit ResuMatch's e-mails: platform admins (and superadmins), by
 * the account's current roles and active status, not the ones frozen into
 * the Hub session at sign-in. A demoted or deactivated admin loses access
 * within the lookup's cache TTL. If the platform can't say (Admin's API is
 * down or misconfigured), access is refused.
 */
export async function emailAdminActor(
  session: Session | null,
  lookup: AccountStatusLookup,
): Promise<EmailActor | null> {
  const allowed = await hasCurrentRole(session, ROLES.ADMIN, lookup, {
    onError: (error) =>
      console.warn(
        "[resumatch] could not confirm e-mail admin access, refusing:",
        error instanceof Error ? error.message : error,
      ),
  });
  return allowed && session?.user?.id ? { type: "platform_user", id: session.user.id } : null;
}
