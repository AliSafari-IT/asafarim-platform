/**
 * Testora's own accounts through @asafarim/app-auth (TESTORA_AUTH_MODE=app-auth, design asafarim-docs
 * ventures/asafarim-os/specs/reusable-auth-same-origin-correction-design.md).
 *
 * Everything runs on Testora's origin: the e-mail code and passkey handlers under /api/auth, the accounts and sessions
 * in Testora's own database (the package's `app_auth_*` tables), the code e-mails through Testora's own mail server.
 * No identity service and no other domain is involved.
 *
 * Authorization stays Testora's (P3b): roles are the ACTIVE grants for `(iss, sub)` = (Testora's origin, the app-auth
 * user id), read fresh on every check. Registering or signing in grants nothing; the first admin is bootstrapped with
 * the existing `access:bootstrap` CLI, the rest by invite. Grants of the OIDC identities (iss id.asafarim.site) stay in
 * the table and never match these keys.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Session } from "next-auth";
import type { AppAuth, AuthUser } from "@asafarim/app-auth/server";
import type { IdentityKey } from "@/lib/access/store";
import type { AppAuthSettings } from "./mode";

/** Cookie names: `__Host-testora-auth.sid` etc. (host-only, Secure). */
export const APP_AUTH_COOKIE_PREFIX = "testora-auth";

/** The grant-store key of an app-auth account: issuer = Testora's own origin, subject = the account id. */
export function appAuthIdentity(settings: Pick<AppAuthSettings, "origin">, userId: string): IdentityKey {
  return { iss: settings.origin, sub: userId };
}

/** A stable, non-reversible id for THIS browser session (link challenges bind to it; never the cookie itself). */
export function sessionRef(token: string): string {
  return createHash("sha256").update(`testora-app-auth-session:${token}`).digest("hex");
}

/** The session shape the rest of Testora reads (the same fields as the platform and OIDC sessions). */
export function toSession(user: AuthUser, roles: readonly string[]): Session {
  return {
    user: {
      id: user.id,
      email: user.email,
      name: null,
      image: null,
      roles: [...roles],
      username: null,
      emailVerified: null,
      isActive: true,
    },
    // The package enforces the real bounds server-side on every request; this field is informational.
    expires: new Date(Date.now() + 3600_000).toISOString(),
  } as unknown as Session;
}

let instance: Promise<AppAuth> | null = null;

/** Testora's app-auth installation, created on first use (the pool and the mailer are only touched then). */
export function testoraAppAuth(settings: AppAuthSettings): Promise<AppAuth> {
  instance ??= (async () => {
    const [{ createAppAuth, smtpMailer }, { pool }] = await Promise.all([
      import("@asafarim/app-auth/server"),
      import("@/db/client"),
    ]);
    const host = new URL(settings.origin).hostname;
    return createAppAuth({
      origin: settings.origin,
      appName: "Testora",
      db: pool,
      secret: settings.secret,
      mailer: smtpMailer({
        host: settings.smtp.host,
        port: settings.smtp.port,
        security: settings.smtp.security,
        user: settings.smtp.user,
        password: settings.smtp.password,
        from: settings.smtp.from,
        heloName: host,
        ca: settings.smtp.caFile ? readFileSync(settings.smtp.caFile) : undefined,
      }),
      trustProxy: settings.trustProxy,
      allowSignup: settings.allowSignup,
      cookiePrefix: APP_AUTH_COOKIE_PREFIX,
      log: {
        // Event names and error class names only: the package never passes an address, code or token here.
        info: (event, fields) => console.info(JSON.stringify({ scope: "testora.app-auth", event, ...fields })),
        warn: (event, fields) => console.warn(JSON.stringify({ scope: "testora.app-auth", event, ...fields })),
        error: (event, fields) => console.error(JSON.stringify({ scope: "testora.app-auth", event, ...fields })),
      },
    });
  })().catch((err) => {
    instance = null; // a failed start (bad CA file, …) is retried on the next request
    throw err;
  });
  return instance;
}

/** The roles an app-auth account holds right now: its active grants. A database error throws (fail closed). */
async function grantRoles(key: IdentityKey): Promise<string[]> {
  const [{ pool }, { activeRoles }] = await Promise.all([import("@/db/client"), import("@/lib/access/store")]);
  return activeRoles(pool, key);
}

/** The signed-in account and its CURRENT roles for a session cookie value, or null. */
export async function appAuthSessionFor(
  settings: AppAuthSettings,
  token: string | undefined,
  deps: { auth?: Pick<AppAuth, "userFromToken">; roles?: (key: IdentityKey) => Promise<string[]> } = {},
): Promise<{ user: AuthUser; roles: string[]; key: IdentityKey } | null> {
  if (!token) return null;
  const auth = deps.auth ?? (await testoraAppAuth(settings));
  const user = await auth.userFromToken(token);
  if (!user) return null;
  const key = appAuthIdentity(settings, user.id);
  return { user, roles: await (deps.roles ?? grantRoles)(key), key };
}
