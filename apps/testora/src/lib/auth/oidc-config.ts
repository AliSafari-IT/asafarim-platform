/**
 * Testora's Auth.js configuration for OIDC sign-in through the ASafariM identity
 * service (#784). Mirrors asafarim-os `asafarimAuthConfig` (packages/auth-runtime,
 * private, so not importable here): authorization code + PKCE + state + nonce,
 * a confidential client, and a stateless JWT session in Testora's own host-only
 * cookie.
 *
 * The session carries what the rest of Testora already reads from the platform
 * session, so the access policy is unchanged: `user.id` is the identity `sub`
 * (the platform user id: identity reads accounts from the platform database's
 * `identity_accounts_v` view) and `user.roles` is the `roles` claim (the same
 * platform role names: tester, admin, superadmin, …).
 *
 * Pure apart from the `isRevoked` hook, so the callbacks are unit-tested.
 */
import {
  OIDC_SESSION_COOKIE,
  OIDC_SESSION_MAX_AGE_SECONDS,
  type OidcSettings,
} from "./mode";

/** What a back-channel logout check needs from a session token. */
export interface SessionRef {
  sub: string;
  sid: string | null;
  /** Unix seconds. */
  signedInAt: number;
}

export interface OidcConfigDeps {
  /** True when a back-channel logout notice covers this session. */
  isRevoked: (session: SessionRef) => Promise<boolean>;
  /** Unix seconds; injectable for tests. */
  now?: () => number;
}

interface Profile {
  sub?: string | null;
  sid?: unknown;
  roles?: unknown;
}

type Token = Record<string, unknown>;

/** The checks shared by the Auth.js jwt callback and the proxy: null = not signed in. */
export async function checkSessionToken(
  token: Token | null,
  deps: OidcConfigDeps,
): Promise<Token | null> {
  if (!token) return null;
  const now = deps.now?.() ?? Math.floor(Date.now() / 1000);
  const { sub, signedInAt } = token;
  if (typeof sub !== "string" || !sub) return null;
  // A token without the stamp is not one this config issued.
  if (typeof signedInAt !== "number" || now - signedInAt >= OIDC_SESSION_MAX_AGE_SECONDS) return null;
  const sid = typeof token.sid === "string" ? token.sid : null;
  if (await deps.isRevoked({ sub, sid, signedInAt })) return null;
  return token;
}

export function oidcAuthConfig(settings: OidcSettings, deps: OidcConfigDeps) {
  return {
    secret: settings.secret,
    // Behind Caddy the Host header is the visitor's (testora.cloud).
    trustHost: true,
    session: { strategy: "jwt" as const, maxAge: OIDC_SESSION_MAX_AGE_SECONDS },
    providers: [
      {
        id: "asafarim",
        name: "ASafariM",
        type: "oidc" as const,
        issuer: settings.issuer,
        clientId: settings.clientId,
        clientSecret: settings.clientSecret,
        client: { token_endpoint_auth_method: "client_secret_basic" as const },
        checks: ["pkce", "state", "nonce"] as ("pkce" | "state" | "nonce")[],
        authorization: { params: { scope: "openid email profile roles" } },
      },
    ],
    cookies: {
      sessionToken: {
        name: OIDC_SESSION_COOKIE,
        options: { httpOnly: true, sameSite: "lax" as const, path: "/", secure: true },
      },
    },
    callbacks: {
      async jwt({
        token,
        profile,
        account,
      }: {
        token: Token;
        profile?: Profile;
        account?: unknown;
      }): Promise<Token | null> {
        if (account) {
          // Sign-in: only now is there a verified ID token (`profile`).
          if (!profile?.sub) return null;
          token.sub = String(profile.sub);
          token.signedInAt = deps.now?.() ?? Math.floor(Date.now() / 1000);
          token.sid = typeof profile.sid === "string" ? profile.sid : null;
          token.roles = Array.isArray(profile.roles) ? profile.roles.map(String) : [];
        }
        return checkSessionToken(token, deps);
      },
      session({ session, token }: { session: { user?: object | null }; token: Token }) {
        if (session.user && typeof token.sub === "string") {
          Object.assign(session.user, {
            id: token.sub,
            roles: Array.isArray(token.roles) ? token.roles.map(String) : [],
            username: null,
            emailVerified: null,
            isActive: true,
          });
        }
        return session;
      },
    },
  };
}
