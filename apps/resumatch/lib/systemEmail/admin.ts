import "server-only";
import { getSession } from "@asafarim/auth";
import type { EmailActor } from "@asafarim/email-templates/server";
import { getPlatformAccountStatus } from "../platform-account";
import { emailAdminActor } from "./adminAccess";

export { EMAIL_ADMIN_API_BASE, emailAdminActor } from "./adminAccess";

export async function currentEmailAdmin(): Promise<EmailActor | null> {
  return emailAdminActor(await getSession(), getPlatformAccountStatus);
}
