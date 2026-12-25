import { createAdminHandler } from "@asafarim/email-templates/handlers";
import { auth } from "@/lib/auth";
import { EMAIL_ADMIN_API_BASE, emailAdminActor } from "@/lib/system-email/admin-access";
import { getEmailTemplates, publicOrigin } from "@/lib/system-email/service";

/**
 * The e-mail editor's API (@asafarim/email-templates). The proxy already
 * keeps it to admins (lib/access-policy.ts); the handler checks the viewer
 * again and refuses a write from any other origin.
 */
export const dynamic = "force-dynamic";

let handler: ((request: Request) => Promise<Response>) | null = null;

function handle(request: Request): Promise<Response> {
  handler ??= createAdminHandler(getEmailTemplates(), {
    // An identity or session-store outage refuses (403) rather than answering 500 with details.
    authorize: async () => emailAdminActor(await auth().catch(() => null)),
    origin: publicOrigin(),
    basePath: EMAIL_ADMIN_API_BASE,
  });
  return handler(request);
}

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
