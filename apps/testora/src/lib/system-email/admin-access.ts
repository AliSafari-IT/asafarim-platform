import type { EmailActor } from "@asafarim/email-templates/server";
import type { Session } from "next-auth";
import { isAdminRole } from "@/lib/access-policy";

/** Where the e-mail editor's API is mounted (app/api/emails/[...path]/route.ts). */
export const EMAIL_ADMIN_API_BASE = "/api/emails";

/**
 * Who may edit Testora's e-mails: admins and superadmins. In app-auth and
 * OIDC mode those roles are Testora's own grants, read fresh (app-auth: on
 * every check; OIDC: at most 60 s old), so a revoked admin loses the editor
 * without signing out. Platform mode (local development) uses the Hub
 * session's roles.
 */
export function emailAdminActor(session: Session | null): EmailActor | null {
  const id = session?.user?.id;
  if (!id || session.user.isActive === false || !isAdminRole(session.user.roles ?? [])) return null;
  return { type: "testora_user", id };
}
