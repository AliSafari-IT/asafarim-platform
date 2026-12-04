/**
 * The OIDC session as the proxy sees it: the Auth.js cookie only names a session
 * of the shared runtime; the decision is made on that session's CURRENT view
 * (`centralSessionView`), never on fields decoded from the cookie. So the proxy
 * and `auth()` agree on the same request after a logout, a suspension or a role
 * change. Used only in `oidc` mode.
 */
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import type { ProxyToken } from "@asafarim/auth/proxy";
import { centralSessionCookieName, centralSessionView } from "@asafarim/auth-runtime/authjs-central";
import type { SessionRuntime } from "@asafarim/auth-runtime/session";
import type { OidcSettings } from "./mode";
import { rolesOf } from "./central";

export function oidcTokenReader(settings: OidcSettings, runtime: () => SessionRuntime) {
  const cookieName = centralSessionCookieName(settings.clientId);
  return async (req: NextRequest): Promise<ProxyToken | null> => {
    const token = await getToken({
      req,
      secret: settings.secret,
      cookieName,
      salt: cookieName,
      secureCookie: true,
    });
    let view;
    try {
      view = await centralSessionView(runtime, token as Record<string, unknown> | null);
    } catch {
      // Identity or the session store can't answer: deny. The session itself is kept for when they can.
      return null;
    }
    if (!view) return null;
    return { sub: view.identityKey.sub, roles: rolesOf(view.authz), isActive: true };
  };
}
