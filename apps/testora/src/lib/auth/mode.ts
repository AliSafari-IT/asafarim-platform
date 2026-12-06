import { createHmac } from "node:crypto";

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

/**
 * `app-auth` (QA first, then production when the owner switches): Testora's own accounts through
 * @asafarim/app-auth. Registration, e-mail codes, passkeys and sessions all run on Testora's origin, in Testora's
 * database; no identity service, no redirect to another domain. Chosen only by TESTORA_AUTH_MODE=app-auth.
 */
export interface AppAuthSettings {
  kind: "app-auth";
  /** Testora's public origin (https://qa.testora.cloud): the passkey origin and RP ID, and the CSRF check. */
  origin: string;
  /** ≥ 32 characters: hashes codes and rate-limit keys. */
  secret: string;
  smtp: {
    host: string;
    port: number;
    security: "tls" | "starttls";
    user?: string;
    password?: string;
    /** `Testora <no-reply@testora.cloud>` */
    from: string;
    /** A PEM file with the CA to trust for the mail server (QA's Mailpit); the system CAs otherwise. */
    caFile?: string;
  };
  /** Design D1: anyone may register (no role comes with an account). TESTORA_ALLOW_SIGNUP=false closes it. */
  allowSignup: boolean;
  /** Behind Caddy: the client IP is the right-most X-Forwarded-For entry. TESTORA_TRUST_PROXY=false turns it off. */
  trustProxy: boolean;
}

export type AuthMode = { kind: "platform" } | OidcSettings | AppAuthSettings;

type Env = Record<string, string | undefined>;

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/**
 * Reads the auth mode from the environment. Throws when TESTORA_OIDC_ISSUER is
 * set but the rest is missing or unsafe: a half-configured deploy must fail at
 * start-up, not sign people in to the wrong place.
 */
export function resolveAuthMode(env: Env): AuthMode {
  const switchValue = env.TESTORA_AUTH_MODE?.trim();
  if (switchValue === "app-auth") return resolveAppAuth(env);
  if (switchValue && switchValue !== "oidc") {
    throw new Error('TESTORA_AUTH_MODE must be "oidc" (the default) or "app-auth"');
  }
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

function httpsOrigin(raw: string | undefined, name: string): string {
  if (!raw) throw new Error(`${name} is required`);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name} is not a URL`);
  }
  if (url.protocol !== "https:" && !(LOCAL_HOST.test(url.hostname) && url.protocol === "http:")) {
    throw new Error(`${name} must be https (http only for localhost)`);
  }
  if (url.origin !== raw.replace(/\/$/, "")) throw new Error(`${name} must be a bare origin (no path, query or credentials)`);
  return url.origin;
}

const flag = (value: string | undefined, fallback: boolean) => {
  const v = value?.trim().toLowerCase();
  if (!v) return fallback;
  if (v === "true" || v === "1") return true;
  if (v === "false" || v === "0") return false;
  throw new Error(`expected true or false, got "${value}"`);
};

function resolveAppAuth(env: Env): AppAuthSettings {
  const origin = httpsOrigin(env.TESTORA_ORIGIN?.trim(), "TESTORA_ORIGIN (app-auth)");
  // Its own secret when set; otherwise one derived (HMAC, one-way) from Testora's auth secret, so production needs no
  // new encrypted value. Changing either only voids pending codes and rate-limit windows, never accounts or sessions.
  let secret = env.TESTORA_APP_AUTH_SECRET?.trim();
  const base = (env.TESTORA_AUTH_SECRET ?? env.AUTH_SECRET)?.trim();
  if (!secret && base && base.length >= 32) {
    secret = createHmac("sha256", base).update("testora:app-auth:v1").digest("hex");
  }
  if (!secret || secret.length < 32) {
    throw new Error(
      "TESTORA_APP_AUTH_SECRET (or TESTORA_AUTH_SECRET / AUTH_SECRET) of at least 32 characters is required for app-auth sign-in",
    );
  }
  // Testora's own mail settings (TESTORA_SMTP_*), or, when TESTORA_SMTP_HOST is unset, the platform's (SMTP_*, as in
  // .env.production): one mail server for the platform's codes and Testora's.
  const own = Boolean(env.TESTORA_SMTP_HOST?.trim());
  const pick = (name: string) => (own ? env[`TESTORA_SMTP_${name}`] : env[`SMTP_${name}`]);
  const host = pick("HOST")?.trim();
  const from = pick("FROM")?.trim();
  if (!host || !from) {
    throw new Error("TESTORA_SMTP_HOST and TESTORA_SMTP_FROM (or SMTP_HOST and SMTP_FROM) are required for app-auth sign-in");
  }
  // Unset: implicit TLS on port 465 (or SMTP_SECURE=true), STARTTLS otherwise.
  const rawPort = pick("PORT")?.trim();
  const secureFlag = !own && env.SMTP_SECURE?.trim().toLowerCase() === "true";
  const security = (env.TESTORA_SMTP_SECURITY?.trim() || (rawPort === "465" || secureFlag ? "tls" : "starttls")) as string;
  if (security !== "tls" && security !== "starttls") {
    // Plain SMTP is never accepted here: the codes are sign-in credentials.
    throw new Error('TESTORA_SMTP_SECURITY must be "starttls" (default) or "tls"');
  }
  const port = Number(rawPort || (security === "tls" ? 465 : 587));
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("TESTORA_SMTP_PORT is not a port");
  const user = pick("USER")?.trim() || undefined;
  const password = pick("PASSWORD") || undefined;
  if (Boolean(user) !== Boolean(password)) throw new Error("TESTORA_SMTP_USER and TESTORA_SMTP_PASSWORD go together");
  let allowSignup: boolean;
  let trustProxy: boolean;
  try {
    allowSignup = flag(env.TESTORA_ALLOW_SIGNUP, true);
    trustProxy = flag(env.TESTORA_TRUST_PROXY, true);
  } catch (err) {
    throw new Error(`TESTORA_ALLOW_SIGNUP / TESTORA_TRUST_PROXY: ${(err as Error).message}`);
  }
  return {
    kind: "app-auth",
    origin,
    secret,
    smtp: { host, port, security, user, password, from, caFile: env.TESTORA_SMTP_CA_FILE?.trim() || undefined },
    allowSignup,
    trustProxy,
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
