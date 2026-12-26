import { AsyncLocalStorage } from "node:async_hooks";
import { postgresStores, exportPerson, erasePerson } from "@asafarim/access-control/postgres";
import { createAccessAdmin } from "@asafarim/access-control/admin";
import { createAccessHandler, createGuard, trustedUser, type Guard } from "@asafarim/access-control/server";
import { createAdmin } from "@asafarim/app-auth/admin";
import { createGrants } from "@asafarim/app-auth/grants";
import { createAppAuth, type AppAuth } from "@asafarim/app-auth/server";
import { Pool } from "pg";
import { getApplicationEmailConfig } from "../applicationEmail/config";
import { getEnv } from "../env";
import { log, logError } from "../observability/logger";
import { resolveAuthMode, type AuthMode, type OwnAccountsMode } from "./mode";
import { ROLES, policy } from "./policy";

/**
 * ResuMatch's own accounts and approval: @asafarim/app-auth and
 * @asafarim/access-control on ResuMatch's own database. Everything is made on
 * first use, so with RESUMATCH_AUTH_MODE off nothing here opens a connection.
 */

/**
 * The packages' tables live in their own Postgres schema, so Prisma's `public`
 * schema and its drift check never see them. Created by
 * scripts/migrate-accounts.mjs.
 */
const SCHEMA = "accounts";

let mode: AuthMode | undefined;
export function authMode(): AuthMode {
  mode ??= resolveAuthMode(process.env, () => ({
    appUrl: getEnv().appUrl,
    mailUnavailable: getApplicationEmailConfig().unavailableReason,
  }));
  return mode;
}

export const COOKIE_PREFIX = "resumatch-auth";

export interface Accounts {
  mode: OwnAccountsMode;
  pool: Pool;
  auth: AppAuth;
  guard: Guard<"workspace.use" | "app.manage">;
  /**
   * May this account do this, right now? Next.js bundles pages and routes
   * separately, so there can be two copies of access-control, and a guard
   * only accepts a `trustedUser` from its own copy. Hence made here, next to
   * the guard, and not where it is used.
   */
  may(accountId: string, action: "workspace.use" | "app.manage"): Promise<boolean>;
  /** The routes under /api/access. */
  handleAccess(request: Request): Promise<Response>;
}

function create(own: OwnAccountsMode): Accounts {
  const pool = new Pool({ connectionString: getEnv().databaseUrl, max: 5, options: `-c search_path=${SCHEMA}` });
  // An idle connection that the server closes must not stop the process.
  pool.on("error", (error) => logError("accounts.pool", error));

  /** Of the request being handled: could the session not be looked up? */
  const lookup = new AsyncLocalStorage<{ failed: boolean }>();
  const appAuth = createAppAuth({
    origin: own.origin,
    appName: "ResuMatch",
    db: pool,
    secret: own.secret,
    mailer: {
      async send(message) {
        const { deliverMail } = await import("../systemEmail/service");
        await deliverMail({ to: message.to, subject: message.subject, text: message.text });
      },
    },
    trustProxy: own.trustProxy,
    allowSignup: own.allowSignup,
    cookiePrefix: COOKIE_PREFIX,
    log: {
      // The package never passes an address, a code or a token here.
      info: (event, fields) => log.info(`accounts.${event}`, fields),
      warn: (event, fields) => log.warn(`accounts.${event}`, fields),
      error: (event, fields) => {
        const current = lookup.getStore();
        if (current && event === "app_auth.store_unavailable") current.failed = true;
        log.error(`accounts.${event}`, fields);
      },
    },
  });

  const auth: AppAuth = {
    ...appAuth,
    // The package also answers 401 "signed out" when it could not look the
    // session up. That session may still be open, so nobody may be told that
    // it ended: 503, as for its other failures.
    async handle(request) {
      const current = { failed: false };
      const response = await lookup.run(current, () => appAuth.handle(request));
      return current.failed && response.status === 401 ? Response.json({ error: "unavailable" }, { status: 503, headers: { "cache-control": "no-store" } }) : response;
    },
  };

  const users = createAdmin(pool);
  const grants = createGrants({ db: pool, roles: ROLES });
  const { activation } = postgresStores(pool);
  const onError = (error: unknown, context: string) => logError("accounts.access", error, { reasonCode: context });
  /** Whom the guard found for a request, for `handleAccess`. */
  const authenticated = new WeakMap<Request, string>();
  const guard = createGuard({
    policy,
    async authenticate(request) {
      const user = await auth.userFromRequest(request);
      if (user) authenticated.set(request, user.id);
      return user;
    },
    accountActive: (id) => users.isActive(id),
    rolesOf: (id) => grants.rolesOf(id),
    activation,
    onError,
  });

  const handleAccess = createAccessHandler({
    origin: own.origin,
    guard,
    policy,
    activation,
    admin: createAccessAdmin({ guard, policy, activation, manage: "app.manage", onError }),
    describeUsers: async (ids) => Object.fromEntries((await users.usersById(ids)).map((u) => [u.id, u.email])),
    onRequest: () => tellAdministrators(pool, own.origin),
    onError,
  });

  return {
    mode: own,
    pool,
    auth,
    guard,
    may: async (accountId, action) => (await guard.check(trustedUser(accountId), action)).allowed,
    async handleAccess(request) {
      const response = await handleAccess(request);
      // The person the handler itself acted for: a second lookup could fail.
      const id = request.method === "GET" ? undefined : authenticated.get(request);
      // The account may have been deleted while this request ran. What it
      // wrote after that has no owner left to delete it (see deleteAccount).
      if (id && (await users.usersById([id])).length === 0) await erasePerson(pool, id);
      return response;
    },
  };
}

/** Somebody asks for access. The mail names nobody: the page does, after sign-in. */
async function tellAdministrators(pool: Pool, origin: string): Promise<void> {
  const { rows } = await pool.query<{ email: string }>(
    `SELECT u.email FROM app_auth_users u JOIN app_auth_grants g ON g.user_id = u.id
      WHERE g.role = 'admin' AND u.disabled_at IS NULL`
  );
  const { deliverMail } = await import("../systemEmail/service");
  // Not awaited: the person who asks never waits for the mail server.
  for (const { email } of rows) {
    void deliverMail({
      to: email,
      subject: "Somebody asks for access to ResuMatch",
      text: `Approve or reject the request:\n${origin}/admin/people\n`,
    }).catch((error: unknown) => logError("accounts.request_mail.failed", error));
  }
}

const shared = globalThis as unknown as { resumatchAccounts?: Accounts };

/** Only with RESUMATCH_AUTH_MODE=app-auth; throws otherwise. */
export function accounts(): Accounts {
  const current = authMode();
  if (current.kind !== "app-auth") throw new Error("ResuMatch's own accounts are off (RESUMATCH_AUTH_MODE)");
  shared.resumatchAccounts ??= create(current);
  return shared.resumatchAccounts;
}

/** May this account use ResuMatch / administer it, right now? */
export function accountMay(accountId: string, action: "workspace.use" | "app.manage"): Promise<boolean> {
  return accounts().may(accountId, action);
}

/** What the account tables hold about one person, for their data export. */
export async function exportAccount(accountId: string): Promise<Record<string, unknown>> {
  const { pool } = accounts();
  const rows = async (sql: string) => (await pool.query(sql, [accountId])).rows as unknown[];
  const [account, passkeys, sessions, roles, events, access] = await Promise.all([
    rows("SELECT id, email, created_at, disabled_at FROM app_auth_users WHERE id = $1"),
    rows("SELECT name, created_at, last_used_at FROM app_auth_passkeys WHERE user_id = $1 ORDER BY created_at"),
    rows("SELECT method, created_at, last_seen_at, expires_at, revoked_at FROM app_auth_sessions WHERE user_id = $1 ORDER BY created_at"),
    rows("SELECT role, created_at FROM app_auth_grants WHERE user_id = $1 ORDER BY role"),
    rows("SELECT event, outcome, at FROM app_auth_audit WHERE user_id = $1 ORDER BY at"),
    exportPerson(pool, accountId),
  ]);
  return { ...(account[0] as object | undefined), passkeys, sessions, roles, events, access };
}

/** Removes the account itself, after its workspace was erased. The account row goes last, so a failure can be retried. */
export async function deleteAccount(accountId: string): Promise<void> {
  const { pool } = accounts();
  await erasePerson(pool, accountId);
  await pool.query("UPDATE app_auth_audit SET user_id = NULL WHERE user_id = $1", [accountId]);
  await pool.query("DELETE FROM app_auth_codes WHERE email = (SELECT email FROM app_auth_users WHERE id = $1)", [accountId]);
  await pool.query("DELETE FROM app_auth_users WHERE id = $1", [accountId]);
  // A request that was already running may have written in between. One that
  // writes after this line finds no account any more and cleans up itself.
  await erasePerson(pool, accountId);
}
