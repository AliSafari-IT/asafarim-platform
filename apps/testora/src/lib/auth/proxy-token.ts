/**
 * The OIDC session as the proxy sees it (#784): Testora's own host-only cookie,
 * decoded with the same secret and salt Auth.js uses, then the same expiry and
 * back-channel logout checks as `auth()`. Used only in `oidc` mode.
 */
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import type { ProxyToken } from "@asafarim/auth/proxy";
import { OIDC_SESSION_COOKIE, type OidcSettings } from "./mode";
import { checkSessionToken } from "./oidc-config";
import { isSessionRevoked } from "./revocations";

export function oidcTokenReader(settings: OidcSettings) {
  return async (req: NextRequest): Promise<ProxyToken | null> => {
    const token = await getToken({
      req,
      secret: settings.secret,
      cookieName: OIDC_SESSION_COOKIE,
      salt: OIDC_SESSION_COOKIE,
      secureCookie: true,
    });
    const checked = await checkSessionToken(token as Record<string, unknown> | null, {
      isRevoked: isSessionRevoked,
    });
    return checked ? { sub: checked.sub as string, roles: checked.roles, isActive: true } : null;
  };
}
