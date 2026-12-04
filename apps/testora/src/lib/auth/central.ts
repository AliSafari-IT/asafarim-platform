/**
 * Testora on the shared ASafariM session runtime (@asafarim/auth-runtime).
 *
 * Auth.js still runs the OIDC code flow (PKCE, state, nonce) against the identity
 * service, but from then on the runtime owns the session: it is kept server-side in
 * Testora's own Redis (records encrypted with a key derived from Testora's auth
 * secret, prefix `central-auth:testora`), refreshed under a lock, re-checked with
 * identity at most every `revalidateMs`, and ended by a signed back-channel logout.
 * The browser cookie only names that session.
 *
 * Roles are NOT a snapshot from sign-in: `refreshAuthorization` reads the `roles`
 * claim from identity's userinfo on every revalidation, so a role removed at identity
 * stops working here within `revalidateMs` (60 s), and a suspended account loses its
 * session on the next check.
 *
 * What did not change: `session.user.id` is the identity `sub`, exactly as before.
 * Linking subjects to older platform user ids is a separate, reviewed change.
 */
import { createHash } from "node:crypto";
import { Redis } from "ioredis";
import { rolesClaim } from "@asafarim/auth-runtime";
import { centralAuthConfig, centralBackchannelLogoutHandler } from "@asafarim/auth-runtime/authjs-central";
import { createOidcClient } from "@asafarim/auth-runtime/oidc";
import { createSessionRuntime, type SessionRuntime } from "@asafarim/auth-runtime/session";
import { createRedisStore } from "@asafarim/auth-runtime/stores/redis";
import { OIDC_SESSION_MAX_AGE_SECONDS, type OidcSettings } from "./mode";

/** How stale a session's validity and roles may be before identity is asked again. */
export const REVALIDATE_MS = 60_000;

/** What Testora keeps from identity's current claims: its roles, nothing else. */
export interface TestoraAuthz {
  roles: string[];
}

/** The roles a session currently has; none when there is no fresh runtime read. */
export function rolesOf(authz: unknown): string[] {
  const roles = (authz as Partial<TestoraAuthz> | undefined)?.roles;
  return Array.isArray(roles) ? roles.map(String) : [];
}

/** The redirect URI registered for the `testora` client. */
export function callbackUrl(origin: string): string {
  return `${origin}/api/auth/callback/asafarim`;
}

/** Testora's runtime, created on first use (Redis is only connected when a session is needed). */
export function createTestoraRuntime(settings: OidcSettings, deps: { redis?: Redis } = {}): () => SessionRuntime {
  let instance: SessionRuntime | undefined;
  return () => {
    if (instance) return instance;
    const redis = deps.redis ?? new Redis(settings.sessionRedisUrl, { maxRetriesPerRequest: 1, connectTimeout: 3000 });
    // Connection details stay out of the logs; the runtime turns store failures into typed errors.
    if (!deps.redis) redis.on("error", () => {});
    const store = createRedisStore({
      redis,
      secret: createHash("sha256").update(settings.secret).digest(),
      prefix: `central-auth:${settings.clientId}`,
    });
    const oidc = createOidcClient({
      issuer: settings.issuer,
      clientId: settings.clientId,
      clientSecret: settings.clientSecret,
      redirectUri: callbackUrl(settings.origin),
      allowInsecureHttp: new URL(settings.issuer).protocol === "http:",
    });
    instance = createSessionRuntime({
      origin: settings.origin,
      oidc,
      store,
      flows: store,
      bounds: {
        absoluteMs: OIDC_SESSION_MAX_AGE_SECONDS * 1000,
        idleMs: null,
        freshMs: 300_000,
        revalidateMs: REVALIDATE_MS,
      },
      hooks: {
        async refreshAuthorization({ claims }): Promise<TestoraAuthz> {
          return { roles: rolesClaim(claims) };
        },
      },
    });
    return instance;
  };
}

/**
 * The Auth.js config and the back-channel logout handler over ONE runtime, so a logout notice is written to the same
 * store and prefix the sessions live in.
 */
export function testoraCentralAuth(settings: OidcSettings, runtime: () => SessionRuntime) {
  const base = centralAuthConfig(
    {
      issuer: settings.issuer,
      clientId: settings.clientId,
      clientSecret: settings.clientSecret,
      secret: settings.secret,
      sessionMaxAgeSeconds: OIDC_SESSION_MAX_AGE_SECONDS,
    },
    runtime,
    { exposeAuthorization: (authz) => ({ roles: rolesOf(authz) }) },
  );
  return {
    config: {
      ...base,
      callbacks: {
        ...base.callbacks,
        // The fields the rest of Testora reads from the platform session, so callers don't change. `isActive` is true
        // only because the runtime just accepted the session; an unavailable or ended session has no `user` at all.
        session<S extends { user?: object | null }>(args: { session: S; token: Record<string, unknown> }): S {
          const out = base.callbacks.session(args);
          if (out.user) Object.assign(out.user, { username: null, emailVerified: null, isActive: true });
          return out;
        },
      },
    },
    backchannelLogout: centralBackchannelLogoutHandler(runtime),
  };
}
