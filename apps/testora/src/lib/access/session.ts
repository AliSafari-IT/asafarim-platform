/**
 * The identity behind the current request, for the access routes (grants, invites, links). Resolved through the
 * runtime's `require()` on EVERY call, so the session is checked live (active, not logged out, same subject) right
 * before a write, never taken from the Auth.js cookie's fields. Only in `oidc` mode: in `platform` mode (local
 * development) Testora keeps the Hub session's roles and the grant store does not apply. In `app-auth` mode the key is
 * (Testora's origin, the app-auth account id), checked by the package on every call.
 */
import { AuthRuntimeError } from "@asafarim/auth-runtime";
import type { SessionRuntime } from "@asafarim/auth-runtime/session";
import type { IdentityKey } from "./store";

export interface AccessSession {
  key: IdentityKey;
  /** The runtime's id for THIS Testora session (a link challenge is bound to its hash; never logged or stored raw). */
  sessionId: string;
}

/** Thrown when identity or the session store can't answer: the route answers 503, never "signed out". */
export class AccessUnavailableError extends Error {
  constructor() {
    super("Session check unavailable");
  }
}

/**
 * Pure core: the live session named by a decoded Auth.js token, or null when there is none (signed out, ended,
 * another subject). Outages throw `AccessUnavailableError`.
 */
export async function resolveAccessSession(
  runtime: () => Pick<SessionRuntime, "require">,
  token: Record<string, unknown> | null | undefined,
): Promise<AccessSession | null> {
  const sessionId = token?.centralSessionId;
  if (typeof sessionId !== "string" || typeof token?.sub !== "string") return null;
  let handle;
  try {
    handle = await runtime().require(sessionId);
  } catch (err) {
    if (err instanceof AuthRuntimeError && err.status < 500) return null;
    throw new AccessUnavailableError();
  }
  const { iss, sub } = handle.view.identityKey;
  if (sub !== token.sub) return null;
  return { key: { iss, sub }, sessionId };
}

/** The live session of the current request (route handlers and server components). */
export async function currentAccessSession(): Promise<AccessSession | null> {
  const { authMode, testoraRuntime, appAuthCookie } = await import("@/lib/auth");
  if (authMode.kind === "app-auth") {
    // The package re-checks the session row on this call; the key is (Testora's origin, the account id).
    const token = await appAuthCookie();
    const { appAuthSessionFor, sessionRef } = await import("@/lib/auth/app-auth");
    let current;
    try {
      current = await appAuthSessionFor(authMode, token, { roles: async () => [] });
    } catch {
      throw new AccessUnavailableError();
    }
    return current && token ? { key: current.key, sessionId: sessionRef(token) } : null;
  }
  if (authMode.kind !== "oidc") return null;
  const [{ headers }, { getToken }, { centralSessionCookieName }] = await Promise.all([
    import("next/headers"),
    import("next-auth/jwt"),
    import("@asafarim/auth-runtime/authjs-central"),
  ]);
  const cookieName = centralSessionCookieName(authMode.clientId);
  const token = await getToken({
    req: { headers: new Headers(await headers()) },
    secret: authMode.secret,
    cookieName,
    salt: cookieName,
    secureCookie: true,
  });
  return resolveAccessSession(testoraRuntime, token as Record<string, unknown> | null);
}
