/**
 * Testora's session, whichever way it signs people in (see ./mode.ts):
 *
 *   import { auth } from "@/lib/auth";
 *
 * In `platform` mode (local development) this is `@asafarim/auth` exactly as
 * before (the shared Hub session). In `oidc` mode Auth.js signs people in
 * through id.asafarim.site and the shared @asafarim/auth-runtime keeps the
 * session (./central.ts). Both give the same session shape (`user.id`,
 * `user.roles`, …), so callers don't change.
 */
import NextAuth, { type NextAuthConfig, type Session } from "next-auth";
import * as platform from "@asafarim/auth";
import { centralAuth } from "@asafarim/auth-runtime/authjs-central";
import { endSessionUrl } from "@asafarim/auth-runtime/authjs";
import type { SessionRuntime } from "@asafarim/auth-runtime/session";
import { resolveAuthMode, type OidcSettings } from "./mode";
import { createTestoraRuntime, testoraCentralAuth } from "./central";

export const authMode = resolveAuthMode(process.env);

function createOidc(settings: OidcSettings) {
  const runtime = createTestoraRuntime(settings);
  const { config, backchannelLogout } = testoraCentralAuth(settings, runtime);
  // Auth.js's own types are stricter than the plain config object; the shape is the documented one.
  const next = NextAuth(config as unknown as NextAuthConfig);
  return { ...next, runtime, backchannelLogout, auth: centralAuth(next.auth as () => Promise<Session | null>) };
}

let oidcInstance: ReturnType<typeof createOidc> | null = null;

/** Testora's own Auth.js instance and session runtime; only in `oidc` mode. */
export function oidc() {
  if (authMode.kind !== "oidc") throw new Error("OIDC sign-in is not configured (TESTORA_OIDC_ISSUER)");
  oidcInstance ??= createOidc(authMode);
  return oidcInstance;
}

/** The runtime getter for the proxy and the back-channel route (oidc mode only). */
export function testoraRuntime(): SessionRuntime {
  return oidc().runtime();
}

/**
 * The current session, or null when signed out. In `oidc` mode an identity or
 * session-store outage throws a typed runtime error (never an anonymous session),
 * so a guard cannot mistake "can't check right now" for "not signed in".
 */
export async function auth(): Promise<Session | null> {
  if (authMode.kind === "oidc") return oidc().auth();
  return platform.auth();
}

/**
 * Sign out (a server action's body). `oidc`: ends Testora's session (the runtime
 * deletes it from the store), then sends the browser to identity's end-session
 * page, which ends the ASafariM session too (so the next "Sign in" asks who you
 * are) and back-channel logs out the other apps, then returns to testora.cloud.
 * `platform`: the shared sign-out.
 */
export async function signOutEverywhere(): Promise<void> {
  if (authMode.kind === "oidc") {
    const { redirect } = await import("next/navigation");
    await oidc().signOut({ redirect: false });
    redirect(
      endSessionUrl({
        issuer: authMode.issuer,
        clientId: authMode.clientId,
        postLogoutRedirectUri: `${authMode.origin}/`,
      }),
    );
  }
  await platform.signOut({ redirectTo: "/" });
}

/** The link every "Sign in" button uses: Testora's own /sign-in route, back to `path` afterwards. */
export function signInHref(path = "/"): string {
  return `/sign-in?callbackUrl=${encodeURIComponent(path)}`;
}
