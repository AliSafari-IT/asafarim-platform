import { isAdmin } from "@asafarim/auth/roles";
import type { EmailActor } from "@asafarim/email-templates/server";
import type { Session } from "next-auth";

/** Where the editor's API is mounted (app/api/admin/emails/[...path]/route.ts). */
export const EMAIL_ADMIN_API_BASE = "/api/admin/emails";

/**
 * Who may edit ResuMatch's e-mails: platform admins (and superadmins), by
 * the roles on their Hub session. A deactivated account is refused even
 * while its JWT is still valid, as at the workspace boundary.
 */
export function emailAdminActor(session: Session | null): EmailActor | null {
  const id = session?.user?.id;
  if (!id || session.user.isActive === false || !isAdmin(session)) return null;
  return { type: "platform_user", id };
}
