import { createAdminHandler } from "@asafarim/email-templates/handlers";
import { EMAIL_ADMIN_API_BASE, currentEmailAdmin } from "../../../../../lib/systemEmail/admin";
import { getEmailTemplates } from "../../../../../lib/systemEmail/service";
import { getEnv } from "../../../../../lib/env";

/**
 * The e-mail editor's API (@asafarim/email-templates). Platform admins only;
 * every other caller gets 403, and a write from another origin is refused
 * before the session is even read.
 */
export const dynamic = "force-dynamic";

let handler: ((request: Request) => Promise<Response>) | null = null;

function handle(request: Request): Promise<Response> {
  handler ??= createAdminHandler(getEmailTemplates(), {
    authorize: () => currentEmailAdmin(),
    origin: getEnv().appUrl,
    basePath: EMAIL_ADMIN_API_BASE,
  });
  return handler(request);
}

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
