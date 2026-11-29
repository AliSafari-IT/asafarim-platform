/**
 * How Testora signs people in (#784, ADR 0002 Phase B).
 *
 * - `oidc` (production, on testora.cloud): Testora is an OIDC client of the
 *   ASafariM identity service (id.asafarim.site). It keeps its OWN session in a
 *   host-only `__Host-` cookie on testora.cloud and never needs the platform's
 *   `.asafarim.com` cookie, which a browser won't send to another domain.
 * - `platform` (local development, and any deploy without the OIDC settings):
 *   the shared platform session through Hub, exactly as before.
 *
 * Chosen by TESTORA_OIDC_ISSUER: set means `oidc`. This file is pure (env in,
 * settings out) so the choice is unit-tested.
 */

/** The client id registered for Testora at the identity service. */
export const TESTORA_CLIENT_ID = "testora";

/**
 * Testora's own session cookie. `__Host-` makes the browser refuse it unless it
 * is Secure, Path=/ and has no Domain, so it can't leak to, or be planted by,
 * another (sub)domain. Browsers accept Secure cookies on http://localhost.
 */
export const OIDC_SESSION_COOKIE = "__Host-testora.session-token";

/**
 * The longest a Testora session lasts, counted from sign-in however active the
 * person is: identity's own session (12 h), so Testora never shows someone as
 * signed in after identity has forgotten them.
 */
export const OIDC_SESSION_MAX_AGE_SECONDS = 12 * 3600;

export interface OidcSettings {
  kind: "oidc";
  /** e.g. https://id.asafarim.site, no trailing slash. */
  issuer: string;
  clientId: string;
  clientSecret: string;
  /** Signs and encrypts the session cookie. */
  secret: string;
}

export type AuthMode = { kind: "platform" } | OidcSettings;

type Env = Record<string, string | undefined>;

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/**
 * Reads the auth mode from the environment. Throws when TESTORA_OIDC_ISSUER is
 * set but the rest is missing or unsafe: a half-configured deploy must fail at
 * start-up, not sign people in to the wrong place.
 */
export function resolveAuthMode(env: Env): AuthMode {
  const rawIssuer = env.TESTORA_OIDC_ISSUER?.trim();
  if (!rawIssuer) return { kind: "platform" };

  let issuerUrl: URL;
  try {
    issuerUrl = new URL(rawIssuer);
  } catch {
    throw new Error("TESTORA_OIDC_ISSUER is not a URL");
  }
  const local = LOCAL_HOST.test(issuerUrl.hostname);
  if (issuerUrl.protocol !== "https:" && !(local && issuerUrl.protocol === "http:")) {
    throw new Error("TESTORA_OIDC_ISSUER must be https (http only for localhost)");
  }
  if (issuerUrl.search || issuerUrl.hash || issuerUrl.username || issuerUrl.password) {
    throw new Error("TESTORA_OIDC_ISSUER must be a plain origin or path, without query, hash or credentials");
  }
  const issuer = issuerUrl.href.replace(/\/$/, "");

  const clientSecret = env.TESTORA_OIDC_CLIENT_SECRET?.trim();
  if (!clientSecret) throw new Error("TESTORA_OIDC_CLIENT_SECRET is required when TESTORA_OIDC_ISSUER is set");

  const secret = (env.TESTORA_AUTH_SECRET ?? env.AUTH_SECRET)?.trim();
  if (!secret || secret.length < 32) {
    throw new Error("TESTORA_AUTH_SECRET (or AUTH_SECRET) of at least 32 characters is required for OIDC sign-in");
  }

  return {
    kind: "oidc",
    issuer,
    clientId: env.TESTORA_OIDC_CLIENT_ID?.trim() || TESTORA_CLIENT_ID,
    clientSecret,
    secret,
  };
}

/** Where identity's end-session page sends the browser back to. */
export function endSessionUrl(settings: Pick<OidcSettings, "issuer" | "clientId">, origin: string | null): string {
  const url = new URL(`${settings.issuer}/session/end`);
  url.searchParams.set("client_id", settings.clientId);
  if (origin) url.searchParams.set("post_logout_redirect_uri", `${origin}/`);
  return url.href;
}

/**
 * Only a path on this site (`/runs?x=1`), never `//host`, a backslash or a URL,
 * so the sign-in route can't be turned into an open redirect. Anything else is `/`.
 */
export function safeCallbackPath(value: string | null | undefined): string {
  const s = value ?? "";
  if (s.length > 2048) return "/";
  // eslint-disable-next-line no-control-regex
  if (!/^\/(?![/\\])[^\s\\\u0000-\u001f\u007f]*$/.test(s)) return "/";
  if (s === "/sign-in" || s.startsWith("/sign-in?") || s.startsWith("/sign-in/")) return "/";
  return s;
}
