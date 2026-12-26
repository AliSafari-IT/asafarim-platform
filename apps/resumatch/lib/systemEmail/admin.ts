import "server-only";
import type { EmailActor } from "@asafarim/email-templates/server";
import { authMode } from "../accounts";
import { currentAdmin } from "../accounts/session";
import { getPlatformAccountStatus } from "../platform-account";
import { emailAdminActor } from "./adminAccess";

export { EMAIL_ADMIN_API_BASE, emailAdminActor } from "./adminAccess";

export async function currentEmailAdmin(): Promise<EmailActor | null> {
  if (authMode().kind !== "platform") {
    const admin = await currentAdmin();
    return admin && { type: "account", id: admin.id };
  }
  const { getSession } = await import("@asafarim/auth");
  return emailAdminActor(await getSession(), getPlatformAccountStatus);
}
