/**
 * How Testora signs people in (#784, ADR 0002 Phase B).
 *
 * - `oidc` (production, on testora.cloud): Testora is an OIDC client of the
 *   ASafariM identity service (id.asafarim.site). It keeps its OWN session in a
 *   host-only `__Host-` cookie on testora.cloud and never needs the platform's
 *   `.asafarim.com` cookie, which a browser won't send to another domain.
 * - `platform` (local development only): the shared platform session through
 *   Hub, exactly as before. A production start (NODE_ENV=production) without
 *   TESTORA_OIDC_ISSUER fails instead of silently falling back to it.
 *
 * Chosen by TESTORA_OIDC_ISSUER: set means `oidc`. In `oidc` mode the session
 * itself is kept by the shared @asafarim/auth-runtime (./central.ts), in Redis.
 * This file is pure (env in, settings out) so the choice is unit-tested.
 */

/** The client id registered for Testora at the identity service. */
export const TESTORA_CLIENT_ID = "testora";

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
  /** Signs and encrypts the session cookie; also derives the key that encrypts the Redis session records. */
  secret: string;
  /** Testora's public origin (https://testora.cloud): the callback and return targets are built from it. */
  origin: string;
  /** Testora's own session store (never identity's Redis). */
  sessionRedisUrl: string;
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
  if (!rawIssuer) {
    // The platform session is for local development: a production deploy that lost the OIDC settings must not
    // quietly start accepting the shared .asafarim.com cookie instead.
    // `next build` also runs with NODE_ENV=production and evaluates route modules; the image is configured at start.
    if (env.NODE_ENV === "production" && env.NEXT_PHASE !== "phase-production-build") {
      throw new Error("TESTORA_OIDC_ISSUER is required in production (the platform session is for local development)");
    }
    return { kind: "platform" };
  }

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

  const rawOrigin = (env.TESTORA_ORIGIN ?? env.AUTH_URL)?.trim();
  if (!rawOrigin) throw new Error("TESTORA_ORIGIN (or AUTH_URL) is required when TESTORA_OIDC_ISSUER is set");
  let originUrl: URL;
  try {
    originUrl = new URL(rawOrigin);
  } catch {
    throw new Error("TESTORA_ORIGIN is not a URL");
  }
  const localOrigin = LOCAL_HOST.test(originUrl.hostname);
  if (originUrl.protocol !== "https:" && !(localOrigin && originUrl.protocol === "http:")) {
    throw new Error("TESTORA_ORIGIN must be https (http only for localhost)");
  }

  const sessionRedisUrl = env.TESTORA_SESSION_REDIS_URL?.trim();
  if (!sessionRedisUrl) throw new Error("TESTORA_SESSION_REDIS_URL is required when TESTORA_OIDC_ISSUER is set");

  return {
    kind: "oidc",
    issuer,
    clientId: env.TESTORA_OIDC_CLIENT_ID?.trim() || TESTORA_CLIENT_ID,
    clientSecret,
    secret,
    origin: originUrl.origin,
    sessionRedisUrl,
  };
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
