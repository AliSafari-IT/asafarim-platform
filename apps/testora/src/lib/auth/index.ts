/**
 * Testora's session, whichever way it signs people in (see ./mode.ts):
 *
 *   import { auth } from "@/lib/auth";
 *
 * In `platform` mode this is `@asafarim/auth` exactly as before (the shared
 * Hub session). In `oidc` mode it is Testora's own Auth.js instance, signed in
 * through id.asafarim.site, on testora.cloud's host-only cookie. Both give the
 * same session shape (`user.id`, `user.roles`, …), so callers don't change.
 */
import NextAuth, { type NextAuthConfig, type Session } from "next-auth";
import * as platform from "@asafarim/auth";
import { resolveAuthMode, type OidcSettings } from "./mode";
import { oidcAuthConfig } from "./oidc-config";
import { isSessionRevoked } from "./revocations";

export const authMode = resolveAuthMode(process.env);

function createOidc(settings: OidcSettings) {
  // Auth.js's own types are stricter than the plain config object; the shape is the documented one.
  return NextAuth(oidcAuthConfig(settings, { isRevoked: isSessionRevoked }) as unknown as NextAuthConfig);
}

let oidcInstance: ReturnType<typeof createOidc> | null = null;

/** Testora's own Auth.js instance; only in `oidc` mode. */
export function oidc() {
  if (authMode.kind !== "oidc") throw new Error("OIDC sign-in is not configured (TESTORA_OIDC_ISSUER)");
  oidcInstance ??= createOidc(authMode);
  return oidcInstance;
}

/** The current session, or null. */
export async function auth(): Promise<Session | null> {
  if (authMode.kind === "oidc") return oidc().auth();
  return platform.auth();
}

/**
 * Sign out (a server action's body). `oidc`: ends Testora's session, then sends
 * the browser to identity's end-session page, which ends the ASafariM session
 * too (so the next "Sign in" asks who you are) and back-channel logs out the
 * other apps, then returns to testora.cloud. `platform`: the shared sign-out.
 */
export async function signOutEverywhere(): Promise<void> {
  if (authMode.kind === "oidc") {
    const [{ headers }, { redirect }, { endSessionUrl }, { visitorOrigin }] = await Promise.all([
      import("next/headers"),
      import("next/navigation"),
      import("./mode"),
      import("./origin"),
    ]);
    await oidc().signOut({ redirect: false });
    redirect(endSessionUrl(authMode, visitorOrigin(await headers())));
  }
  await platform.signOut({ redirectTo: "/" });
}

/** The link every "Sign in" button uses: Testora's own /sign-in route, back to `path` afterwards. */
export function signInHref(path = "/"): string {
  return `/sign-in?callbackUrl=${encodeURIComponent(path)}`;
}
