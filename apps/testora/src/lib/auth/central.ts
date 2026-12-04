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
 * Roles are Testora's own (P3b, asafarim-os#339): `refreshAuthorization` reads the
 * ACTIVE grants for the session's validated `(iss, sub)` from Testora's database
 * (src/lib/access/store.ts). The identity `roles` claim is ignored: `identity.admin`, or
 * any claim, gives no Testora role. The runtime calls it before the first protected
 * request and whenever the value is older than `revalidateMs` (60 s), so a grant or a
 * revocation takes effect within 60 s; a suspended account still loses its session on
 * the next check. A database error throws: the runtime answers 503 and keeps the
 * session, never serving an earlier or empty-but-successful value.
 *
 * `session.user.id` is the identity `sub`, as before. Older platform user ids are
 * resolved at read time through an authenticated link (src/lib/access/links.ts).
 */
import { createHash } from "node:crypto";
import { Redis } from "ioredis";
import type { IdentityKey } from "@/lib/access/store";
import { centralAuthConfig, centralBackchannelLogoutHandler } from "@asafarim/auth-runtime/authjs-central";
import { createOidcClient } from "@asafarim/auth-runtime/oidc";
import { createSessionRuntime, type SessionRuntime } from "@asafarim/auth-runtime/session";
import { createRedisStore } from "@asafarim/auth-runtime/stores/redis";
import { OIDC_SESSION_MAX_AGE_SECONDS, type OidcSettings } from "./mode";

/** How stale a session's validity and roles may be before identity is asked again. */
export const REVALIDATE_MS = 60_000;

/** Testora's current authorization for a session: its granted roles, nothing else. */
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
/** The default grant read: Testora's own database (loaded on first use, so importing this file opens no pool). */
async function grantRolesFromDb(key: IdentityKey): Promise<string[]> {
  const [{ pool }, { activeRoles }] = await Promise.all([import("@/db/client"), import("@/lib/access/store")]);
  return activeRoles(pool, key);
}

/**
 * The runtime's `refreshAuthorization` hook: the session's roles are its ACTIVE grants for `(iss, sub)`. The provider's
 * claims (`roles` included) are deliberately not read. A failed read throws (fail closed: 503, session kept).
 */
export function testoraAuthorization(grantRoles: (key: IdentityKey) => Promise<string[]>) {
  return async function refreshAuthorization({
    session,
  }: {
    claims?: unknown;
    session: { identityKey: IdentityKey };
  }): Promise<TestoraAuthz> {
    try {
      const { iss, sub } = session.identityKey;
      return { roles: await grantRoles({ iss, sub }) };
    } catch (err) {
      console.info(JSON.stringify({ scope: "testora.access", event: "authz.unavailable" }));
      throw err;
    }
  };
}

export function createTestoraRuntime(
  settings: OidcSettings,
  deps: { redis?: Redis; grantRoles?: (key: IdentityKey) => Promise<string[]> } = {},
): () => SessionRuntime {
  const grantRoles = deps.grantRoles ?? grantRolesFromDb;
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
        refreshAuthorization: testoraAuthorization(grantRoles),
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
