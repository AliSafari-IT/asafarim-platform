import { NextResponse, type NextRequest } from "next/server";
import { getPlatformLinks } from "@asafarim/ui";
import { authMode, oidc } from "@/lib/auth";
import { safeCallbackPath } from "@/lib/auth/mode";
import { visitorOrigin } from "@/lib/auth/origin";

/**
 * Every "Sign in" in Testora comes here: `/sign-in?callbackUrl=/runs`.
 *
 * - `oidc` (testora.cloud, #784): starts the authorization code flow at
 *   id.asafarim.site. Someone already signed in to their ASafariM account comes
 *   straight back signed in, with no prompt, and stays on testora.cloud.
 * - `app-auth` (TESTORA_AUTH_MODE=app-auth): Testora's own /login page, on this
 *   same origin.
 * - `platform`: Hub's sign-in page, back to this page afterwards (as before).
 *
 * `callbackUrl` is a path on this site only (safeCallbackPath), never a URL.
 */
export async function GET(request: NextRequest) {
  const callbackPath = safeCallbackPath(request.nextUrl.searchParams.get("callbackUrl"));

  if (authMode.kind === "oidc") {
    // Throws Next's redirect to the provider after setting the PKCE/state/nonce cookies.
    await oidc().signIn("asafarim", { redirectTo: callbackPath });
    return NextResponse.json({ error: "Sign-in did not start" }, { status: 500 });
  }

  if (authMode.kind === "app-auth") {
    const login = new URL("/login", authMode.origin);
    if (callbackPath !== "/") login.searchParams.set("returnTo", callbackPath);
    return NextResponse.redirect(login);
  }

  const origin = visitorOrigin(request.headers) ?? request.nextUrl.origin;
  const hub = new URL("/sign-in", getPlatformLinks().hub);
  hub.searchParams.set("callbackUrl", new URL(callbackPath, origin).href);
  return NextResponse.redirect(hub);
}
