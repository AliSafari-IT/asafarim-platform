import { redirect } from "next/navigation";
import { auth } from "@asafarim/auth";
import { normalizeCallbackUrl } from "@/lib/callback-url";
import { SignInPageContent } from "./_components/SignInPageContent";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  const params = await searchParams;
  const callbackUrlParam =
    typeof params.callbackUrl === "string" ? params.callbackUrl : null;

  // `reauth=1`: an action that needs fresh credentials (the account-link consent, P3b) asks the signed-in person to
  // sign in again with a password or an email code; only those sign-ins set a new credentialAuthTime.
  if (session?.user && params.reauth !== "1") {
    redirect(normalizeCallbackUrl(callbackUrlParam));
  }

  return <SignInPageContent />;
}
