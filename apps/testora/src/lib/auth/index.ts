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
import { APP_AUTH_COOKIE_PREFIX, appAuthSessionFor, testoraAppAuth, toSession } from "./app-auth";

export const authMode = resolveAuthMode(process.env);

function createOidc(settings: OidcSettings) {
  const runtime = createTestoraRuntime(settings);
  const { config, backchannelLogout } = testoraCentralAuth(settings, runtime);
  // Auth.js's own types are stricter than the plain config object; the shape is the documented one.
  const next = NextAuth(config as unknown as NextAuthConfig);
  return { ...next, runtime, backchannelLogout, auth: centralAuth(next.auth as () => Promise<Session | null>) };
}

let oidcInstance: ReturnType<typeof createOidc> | null = null;

/** The app-auth session cookie of the current request (server components, route handlers, server actions). */
export async function appAuthCookie(): Promise<string | undefined> {
  if (authMode.kind !== "app-auth") return undefined;
  const { cookies } = await import("next/headers");
  const secure = authMode.origin.startsWith("https:");
  const name = secure ? `__Host-${APP_AUTH_COOKIE_PREFIX}.sid` : `${APP_AUTH_COOKIE_PREFIX}.sid`;
  return (await cookies()).get(name)?.value;
}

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
  if (authMode.kind === "app-auth") {
    const current = await appAuthSessionFor(authMode, await appAuthCookie());
    if (!current) return null;
    // The welcome mail for a brand-new account (lib/system-email): checked once per account and process, sent in
    // the background, never awaited and never able to fail this session read.
    void import("@/lib/system-email/service")
      .then((m) => m.maybeSendWelcome(current.user.id))
      .catch(() => {});
    return toSession(current.user, current.roles);
  }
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
  if (authMode.kind === "app-auth") {
    // Ends THIS session through the package's own logout handler (the same rules as the API), then clears the cookie.
    const [{ cookies, headers }, { redirect }] = await Promise.all([import("next/headers"), import("next/navigation")]);
    const appAuth = await testoraAppAuth(authMode);
    const cookie = (await headers()).get("cookie") ?? "";
    await appAuth.handle(
      new Request(`${authMode.origin}${appAuth.basePath}/logout`, {
        method: "POST",
        headers: { origin: authMode.origin, cookie, "content-type": "application/json" },
        body: "{}",
      }),
    );
    (await cookies()).set(appAuth.cookieNames.session, "", {
      path: "/",
      maxAge: 0,
      httpOnly: true,
      secure: authMode.origin.startsWith("https:"),
      sameSite: "lax",
    });
    redirect("/");
  }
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
  // In app-auth mode /sign-in sends the visitor on to Testora's own /login page.
  return `/sign-in?callbackUrl=${encodeURIComponent(path)}`;
}
