/**
 * Testora's own role grants (P3b, asafarim-os#339): who holds `tester`, `admin` or `superadmin`, keyed by the validated
 * identity `(iss, sub)`. The identity `roles` claim is never read for this: `identity.admin`, or any other claim, gives
 * no Testora role, and nothing is ever granted automatically (sign-in, registration and linking grant nothing).
 *
 * Grants come only from people with authority:
 *   - the owner-run bootstrap (a code printed by the CLI on the server, redeemed in a live session), possible only
 *     while no active admin/superadmin grant exists;
 *   - an invite created by an admin (`tester`) or a superadmin (any role), redeemed by someone else;
 *   - a signed-in person's own request for `tester`, approved by an admin or superadmin (the request alone grants
 *     nothing).
 *
 * Every grant-mutating path runs in ONE transaction that takes the same transaction-scoped advisory lock, re-reads the
 * actor's CURRENT grants under it (the session's cached roles are never the authority for a write), checks its rule,
 * writes, and commits. So two concurrent bootstraps cannot both see "no admin", two superadmins revoking each other
 * cannot both leave "one other remains", and an actor revoked a few seconds ago (whose session still shows the role
 * until its next 60 s authorization refresh) cannot grant, invite or revoke.
 *
 * Audit rows reference grants by row id only; logs carry an event name and a reason code only.
 */
import type { Pool, PoolClient } from "pg";
import { hashSecret, newSecret, normalizeCode } from "./codes";
import { logAccess, writeAudit } from "./audit";

export const ROLES = ["tester", "admin", "superadmin"] as const;
export type Role = (typeof ROLES)[number];

export interface IdentityKey {
  readonly iss: string;
  readonly sub: string;
}

export const BOOTSTRAP_TTL_MS = 15 * 60_000;
export const INVITE_TTL_MS = 72 * 3600_000;
/** After a denial the same person can ask again only after this long, so a request can't be used to nag. */
export const REQUEST_COOLDOWN_MS = 24 * 3600_000;
/** At most this many open requests at once (all people together), so the admin list can't be flooded. */
export const MAX_OPEN_REQUESTS = 200;

/** Roles a person may request for themselves. Admin roles are never requested, only invited. */
export const REQUESTABLE_ROLES = ["tester"] as const satisfies readonly Role[];
export type RequestDecision = "approve" | "deny";

/** Revocation reasons are codes, never free text (free text could carry personal data). */
export const REVOKE_REASONS = ["role_change", "left", "compromised", "other"] as const;
export type RevokeReason = (typeof REVOKE_REASONS)[number];

/** One fixed key for `pg_advisory_xact_lock`: every grant mutation is serialized (volume is tiny). */
export const ACCESS_LOCK_KEY = 0x7e57_0a11;

export type Refusal = { ok: false; reason: string };
export type Outcome<T> = ({ ok: true } & T) | Refusal;

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

const RANK: Record<Role, number> = { tester: 1, admin: 2, superadmin: 3 };

/** Whether these roles may invite someone to `role`: admin → tester; superadmin → any. */
export function canInvite(actorRoles: readonly string[], role: Role): boolean {
  if (actorRoles.includes("superadmin")) return true;
  return actorRoles.includes("admin") && role === "tester";
}

/** Whether these roles may revoke a grant of `role`: admin → tester; superadmin → any. */
export function canRevoke(actorRoles: readonly string[], role: Role): boolean {
  return canInvite(actorRoles, role);
}

/** Whether these roles may manage access at all (see grants, invites, audit). */
export function canManageAccess(roles: readonly string[]): boolean {
  return roles.includes("admin") || roles.includes("superadmin");
}

interface GrantRow {
  id: string;
  role: Role;
}

/** The roles `key` holds right now (active grants only), strongest first. Throws on a database error (fail closed). */
export async function activeRoles(q: Pick<Pool, "query"> | PoolClient, key: IdentityKey): Promise<Role[]> {
  const { rows } = await q.query<{ role: Role }>(
    "SELECT DISTINCT role FROM access_grants WHERE iss = $1 AND sub = $2 AND revoked_at IS NULL",
    [key.iss, key.sub],
  );
  return rows.map((r) => r.role).sort((a, b) => RANK[b] - RANK[a]);
}

async function activeGrants(c: PoolClient, key: IdentityKey): Promise<GrantRow[]> {
  const { rows } = await c.query<GrantRow>(
    "SELECT id, role FROM access_grants WHERE iss = $1 AND sub = $2 AND revoked_at IS NULL",
    [key.iss, key.sub],
  );
  return rows.sort((a, b) => RANK[b.role] - RANK[a.role]);
}

/** Runs `fn` in one transaction holding the access lock. Rolls back and rethrows on any error. */
export async function inAccessTx<T>(pool: Pool, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock($1)", [ACCESS_LOCK_KEY]);
    const out = await fn(c);
    await c.query("COMMIT");
    return out;
  } catch (err) {
    await c.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    c.release();
  }
}

async function deny(c: PoolClient, reason: string, ids: { actorGrantId?: string | null; grantId?: string | null } = {}) {
  await writeAudit(c, "grant.denied", { code: reason, ...ids });
  return { ok: false as const, reason };
}

async function countActive(c: PoolClient, roles: Role[]): Promise<number> {
  const { rows } = await c.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM access_grants WHERE revoked_at IS NULL AND role = ANY($1)",
    [roles],
  );
  return rows[0]!.n;
}

// --- bootstrap -----------------------------------------------------------------------------------------------------

/**
 * Owner-run (CLI on the server): a one-time bootstrap code, valid 15 min, only while no active admin/superadmin grant
 * exists. Any earlier unused code stops working, so at most one is valid at a time. The code is returned once, to be
 * printed on the owner's terminal; only its hash is stored.
 */
export async function issueBootstrapCode(pool: Pool, ttlMs = BOOTSTRAP_TTL_MS): Promise<Outcome<{ code: string }>> {
  return inAccessTx(pool, async (c) => {
    if ((await countActive(c, ["admin", "superadmin"])) > 0) return deny(c, "admin_exists");
    await c.query(
      "UPDATE bootstrap_codes SET expires_at = now() WHERE used_at IS NULL AND expires_at > now()",
    );
    const code = newSecret();
    await c.query("INSERT INTO bootstrap_codes (code_hash, expires_at) VALUES ($1, now() + make_interval(secs => $2))", [
      hashSecret(code),
      ttlMs / 1000,
    ]);
    await writeAudit(c, "grant.bootstrap_code_issued", {});
    return { ok: true as const, code };
  });
}

/**
 * Redeems a bootstrap code for the CURRENT session's `(iss, sub)`: grants `superadmin`. Re-counts admins under the lock,
 * so two concurrent redemptions cannot both succeed; the code is consumed conditionally (`used_at IS NULL`).
 */
export async function redeemBootstrap(pool: Pool, key: IdentityKey, rawCode: unknown): Promise<Outcome<{ grantId: string }>> {
  const code = normalizeCode(rawCode);
  return inAccessTx(pool, async (c) => {
    if (!code) return deny(c, "invalid_code");
    if ((await countActive(c, ["admin", "superadmin"])) > 0) return deny(c, "admin_exists");
    const used = await c.query(
      `UPDATE bootstrap_codes SET used_at = now()
        WHERE code_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING id`,
      [hashSecret(code)],
    );
    if (used.rowCount !== 1) return deny(c, "invalid_code");
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO access_grants (iss, sub, role, via, label) VALUES ($1, $2, 'superadmin', 'bootstrap', 'bootstrap')
        RETURNING id`,
      [key.iss, key.sub],
    );
    const grantId = rows[0]!.id;
    await writeAudit(c, "grant.bootstrap", { grantId });
    return { ok: true as const, grantId };
  });
}

// --- invites -------------------------------------------------------------------------------------------------------

/** A label shown to admins next to the grant. Short, and must not look like an e-mail address. */
export function validLabel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const label = raw.trim().replace(/\s+/g, " ");
  if (label.length < 1 || label.length > 60) return null;
  if (/@/.test(label)) return null;
  return label;
}

/** An admin creates a single-use invite (72 h). The actor's authority is re-read under the lock. */
export async function createInvite(
  pool: Pool,
  actor: IdentityKey,
  role: Role,
  rawLabel: unknown,
  ttlMs = INVITE_TTL_MS,
): Promise<Outcome<{ id: string; code: string; expiresAt: Date }>> {
  const label = validLabel(rawLabel);
  return inAccessTx(pool, async (c) => {
    const grants = await activeGrants(c, actor);
    const actorGrant = grants[0];
    if (!actorGrant || !canInvite(grants.map((g) => g.role), role)) {
      return deny(c, "actor_without_authority", { actorGrantId: actorGrant?.id });
    }
    if (!label) return deny(c, "invalid_label", { actorGrantId: actorGrant.id });
    const code = newSecret();
    const { rows } = await c.query<{ id: string; expires_at: Date }>(
      `INSERT INTO access_invites (role, code_hash, label, created_by_grant_id, expires_at)
        VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5)) RETURNING id, expires_at`,
      [role, hashSecret(code), label, actorGrant.id, ttlMs / 1000],
    );
    await writeAudit(c, "grant.invite_created", { actorGrantId: actorGrant.id });
    return { ok: true as const, id: rows[0]!.id, code, expiresAt: rows[0]!.expires_at };
  });
}

/**
 * The recipient redeems an invite in their own session. Locks the invite row, requires it unexpired, unredeemed and
 * unrevoked, refuses the inviter themselves, and re-checks that the inviter STILL holds a grant that authorizes the
 * invited role; if not, the invite is refused and made unusable. Consuming it and inserting the grant are one
 * transaction. Redeeming never removes or lowers another grant.
 */
export async function redeemInvite(pool: Pool, key: IdentityKey, rawCode: unknown): Promise<Outcome<{ grantId: string; role: Role }>> {
  const code = normalizeCode(rawCode);
  return inAccessTx(pool, async (c) => {
    if (!code) return deny(c, "invalid_code");
    const { rows } = await c.query<{
      id: string;
      role: Role;
      label: string;
      created_by_grant_id: string;
      live: boolean;
    }>(
      `SELECT id, role, label, created_by_grant_id,
              (redeemed_grant_id IS NULL AND revoked_at IS NULL AND expires_at > now()) AS live
         FROM access_invites WHERE code_hash = $1 FOR UPDATE`,
      [hashSecret(code)],
    );
    const invite = rows[0];
    if (!invite || !invite.live) return deny(c, "invalid_code");
    const creator = await c.query<{ iss: string; sub: string }>("SELECT iss, sub FROM access_grants WHERE id = $1", [
      invite.created_by_grant_id,
    ]);
    const inviter = creator.rows[0];
    if (inviter && inviter.iss === key.iss && inviter.sub === key.sub) return deny(c, "self_redeem");
    const inviterRoles = inviter ? (await activeGrants(c, inviter)).map((g) => g.role) : [];
    if (!canInvite(inviterRoles, invite.role)) {
      await c.query("UPDATE access_invites SET revoked_at = now() WHERE id = $1", [invite.id]);
      return deny(c, "inviter_without_authority", { actorGrantId: invite.created_by_grant_id });
    }
    if ((await activeRoles(c, key)).includes(invite.role)) return deny(c, "already_granted");
    const granted = await c.query<{ id: string }>(
      `INSERT INTO access_grants (iss, sub, role, granted_by_grant_id, via, label)
        VALUES ($1, $2, $3, $4, 'invite', $5) RETURNING id`,
      [key.iss, key.sub, invite.role, invite.created_by_grant_id, invite.label],
    );
    const grantId = granted.rows[0]!.id;
    await c.query("UPDATE access_invites SET redeemed_grant_id = $1 WHERE id = $2", [grantId, invite.id]);
    await writeAudit(c, "grant.redeemed", { grantId, actorGrantId: invite.created_by_grant_id });
    return { ok: true as const, grantId, role: invite.role };
  });
}

/** Withdraw an unredeemed invite: needs the authority to issue that role now. */
export async function revokeInvite(pool: Pool, actor: IdentityKey, inviteId: string): Promise<Outcome<object>> {
  return inAccessTx(pool, async (c) => {
    const grants = await activeGrants(c, actor);
    const actorGrant = grants[0];
    const { rows } = await c.query<{ role: Role }>(
      "SELECT role FROM access_invites WHERE id = $1 AND redeemed_grant_id IS NULL AND revoked_at IS NULL FOR UPDATE",
      [inviteId],
    );
    if (!actorGrant) return deny(c, "actor_without_authority");
    if (!rows[0]) return deny(c, "not_found", { actorGrantId: actorGrant.id });
    if (!canInvite(grants.map((g) => g.role), rows[0].role)) {
      return deny(c, "actor_without_authority", { actorGrantId: actorGrant.id });
    }
    await c.query("UPDATE access_invites SET revoked_at = now() WHERE id = $1", [inviteId]);
    await writeAudit(c, "grant.invite_revoked", { actorGrantId: actorGrant.id });
    return { ok: true as const };
  });
}

// --- role requests -------------------------------------------------------------------------------------------------

/**
 * A signed-in person asks for the Tester role. Grants nothing by itself: it waits for an admin. Refused when they
 * already have the role (admins and superadmins can already run tests), when one of theirs is still open, within
 * `cooldownMs` of a denial, when there is no admin to decide it yet, and when too many requests are open.
 */
export async function requestRole(
  pool: Pool,
  key: IdentityKey,
  rawLabel: unknown,
  cooldownMs = REQUEST_COOLDOWN_MS,
): Promise<Outcome<{ id: string }>> {
  const label = validLabel(rawLabel);
  return inAccessTx(pool, async (c) => {
    const roles = await activeRoles(c, key);
    if (roles.length > 0) return deny(c, "already_granted");
    if (!label) return deny(c, "invalid_label");
    if ((await countActive(c, ["admin", "superadmin"])) === 0) return deny(c, "no_admin");
    const mine = await c.query<{ status: string; recent: boolean }>(
      `SELECT status, (decided_at > now() - make_interval(secs => $3)) AS recent
         FROM access_requests WHERE iss = $1 AND sub = $2 AND (status = 'open' OR status = 'denied')`,
      [key.iss, key.sub, cooldownMs / 1000],
    );
    if (mine.rows.some((r) => r.status === "open")) return deny(c, "request_open");
    if (mine.rows.some((r) => r.status === "denied" && r.recent)) return deny(c, "request_cooldown");
    const open = await c.query<{ n: number }>("SELECT count(*)::int AS n FROM access_requests WHERE status = 'open'");
    if (open.rows[0]!.n >= MAX_OPEN_REQUESTS) return deny(c, "requests_full");
    const { rows } = await c.query<{ id: string }>(
      "INSERT INTO access_requests (iss, sub, role, label) VALUES ($1, $2, 'tester', $3) RETURNING id",
      [key.iss, key.sub, label],
    );
    await writeAudit(c, "request.created", {});
    return { ok: true as const, id: rows[0]!.id };
  });
}

/** The requester withdraws their own open request. */
export async function withdrawRequest(pool: Pool, key: IdentityKey): Promise<Outcome<object>> {
  return inAccessTx(pool, async (c) => {
    const r = await c.query(
      `UPDATE access_requests SET status = 'withdrawn', decided_at = now()
        WHERE iss = $1 AND sub = $2 AND status = 'open'`,
      [key.iss, key.sub],
    );
    if (r.rowCount === 0) return deny(c, "not_found");
    await writeAudit(c, "request.withdrawn", {});
    return { ok: true as const };
  });
}

/**
 * An admin approves or denies an open request. The actor's authority to grant that role is re-read under the lock
 * (admin → tester; superadmin → any), and nobody decides their own request. Approving inserts the grant
 * (`via = 'request'`, the request's label) in the same transaction; if the person meanwhile got the role another way,
 * the request is closed as approved without a second grant.
 */
export async function decideRequest(
  pool: Pool,
  actor: IdentityKey,
  requestId: string,
  decision: RequestDecision,
): Promise<Outcome<{ grantId: string | null; requester: IdentityKey; role: Role }>> {
  return inAccessTx(pool, async (c) => {
    const grants = await activeGrants(c, actor);
    const actorGrant = grants[0];
    if (!actorGrant) return deny(c, "actor_without_authority");
    const { rows } = await c.query<{ iss: string; sub: string; role: Role; label: string }>(
      "SELECT iss, sub, role, label FROM access_requests WHERE id = $1 AND status = 'open' FOR UPDATE",
      [requestId],
    );
    const req = rows[0];
    if (!req) return deny(c, "not_found", { actorGrantId: actorGrant.id });
    if (!canInvite(grants.map((g) => g.role), req.role)) {
      return deny(c, "actor_without_authority", { actorGrantId: actorGrant.id });
    }
    if (req.iss === actor.iss && req.sub === actor.sub) return deny(c, "self_decide", { actorGrantId: actorGrant.id });
    if (decision === "deny") {
      await c.query(
        "UPDATE access_requests SET status = 'denied', decided_at = now(), decided_by_grant_id = $2 WHERE id = $1",
        [requestId, actorGrant.id],
      );
      await writeAudit(c, "request.denied", { actorGrantId: actorGrant.id });
      return { ok: true as const, grantId: null, requester: { iss: req.iss, sub: req.sub }, role: req.role };
    }
    let grantId: string | null = null;
    if (!(await activeRoles(c, { iss: req.iss, sub: req.sub })).includes(req.role)) {
      const granted = await c.query<{ id: string }>(
        `INSERT INTO access_grants (iss, sub, role, granted_by_grant_id, via, label)
          VALUES ($1, $2, $3, $4, 'request', $5) RETURNING id`,
        [req.iss, req.sub, req.role, actorGrant.id, req.label],
      );
      grantId = granted.rows[0]!.id;
    }
    await c.query(
      `UPDATE access_requests SET status = 'approved', decided_at = now(), decided_by_grant_id = $2, grant_id = $3
        WHERE id = $1`,
      [requestId, actorGrant.id, grantId],
    );
    await writeAudit(c, "request.approved", { grantId, actorGrantId: actorGrant.id });
    return { ok: true as const, grantId, requester: { iss: req.iss, sub: req.sub }, role: req.role };
  });
}

export interface RequestListing {
  id: string;
  role: Role;
  label: string;
  status: "open" | "approved" | "denied" | "withdrawn";
  createdAt: Date;
  decidedAt: Date | null;
}

const toRequest = (r: Record<string, unknown>): RequestListing => ({
  id: r.id as string,
  role: r.role as Role,
  label: r.label as string,
  status: r.status as RequestListing["status"],
  createdAt: r.created_at as Date,
  decidedAt: (r.decided_at as Date | null) ?? null,
});

/** For admins: open requests first (oldest first, so nobody waits longest), then recent decisions. No `sub`, no `iss`. */
export async function listRequests(q: Pick<Pool, "query">, limit = 100): Promise<RequestListing[]> {
  const { rows } = await q.query(
    `SELECT id, role, label, status, created_at, decided_at FROM access_requests
      ORDER BY status <> 'open', CASE WHEN status = 'open' THEN created_at END ASC, decided_at DESC NULLS LAST
      LIMIT $1`,
    [limit],
  );
  return rows.map(toRequest);
}

/** The viewer's own latest request, if any (so the page can say "pending" or "denied"). */
export async function myLatestRequest(q: Pick<Pool, "query">, key: IdentityKey): Promise<RequestListing | null> {
  const { rows } = await q.query(
    `SELECT id, role, label, status, created_at, decided_at FROM access_requests
      WHERE iss = $1 AND sub = $2 ORDER BY created_at DESC LIMIT 1`,
    [key.iss, key.sub],
  );
  return rows[0] ? toRequest(rows[0]) : null;
}

// --- revocation ----------------------------------------------------------------------------------------------------

/**
 * Revoke a grant: admins revoke `tester`, superadmins any grant. The last active superadmin cannot be revoked here
 * (re-counted under the lock); the owner's break-glass CLI is the way out. Takes effect at the holder's next
 * authorization refresh (≤ 60 s) and immediately for every write path, which re-reads grants.
 */
export async function revokeGrant(
  pool: Pool,
  actor: IdentityKey,
  grantId: string,
  reason: RevokeReason,
): Promise<Outcome<object>> {
  return inAccessTx(pool, async (c) => {
    const grants = await activeGrants(c, actor);
    const actorGrant = grants[0];
    if (!actorGrant) return deny(c, "actor_without_authority");
    const { rows } = await c.query<{ role: Role }>(
      "SELECT role FROM access_grants WHERE id = $1 AND revoked_at IS NULL FOR UPDATE",
      [grantId],
    );
    const target = rows[0];
    if (!target) return deny(c, "not_found", { actorGrantId: actorGrant.id });
    if (!canRevoke(grants.map((g) => g.role), target.role)) {
      return deny(c, "actor_without_authority", { actorGrantId: actorGrant.id, grantId });
    }
    if (target.role === "superadmin" && (await countActive(c, ["superadmin"])) <= 1) {
      return deny(c, "last_superadmin", { actorGrantId: actorGrant.id, grantId });
    }
    await c.query(
      "UPDATE access_grants SET revoked_at = now(), revoked_by_grant_id = $2, revoke_reason = $3 WHERE id = $1",
      [grantId, actorGrant.id, reason],
    );
    await writeAudit(c, "grant.revoked", { grantId, actorGrantId: actorGrant.id, code: reason });
    return { ok: true as const };
  });
}

/**
 * Owner-run break-glass (CLI on the server): revoke any grant by id, the last superadmin included. Audited with no
 * actor grant and the code `break_glass`. If no admin remains, bootstrap is possible again.
 */
export async function breakGlassRevoke(pool: Pool, grantId: string): Promise<Outcome<object>> {
  return inAccessTx(pool, async (c) => {
    const r = await c.query(
      `UPDATE access_grants SET revoked_at = now(), revoked_by_grant_id = NULL, revoke_reason = 'break_glass'
        WHERE id = $1 AND revoked_at IS NULL`,
      [grantId],
    );
    if (r.rowCount !== 1) return deny(c, "not_found");
    await writeAudit(c, "grant.revoked", { grantId, code: "break_glass" });
    return { ok: true as const };
  });
}

/**
 * Owner-run (CLI on the server), when Testora changes how people sign in: revokes every active grant of one issuer
 * (e.g. https://id.asafarim.site after the switch to Testora's own accounts). Those identities can no longer sign in,
 * so their grants would only block the first-admin bootstrap and count as "another superadmin". Rows are kept
 * (revoked, `issuer_retired`), each audited. Refuses the issuer Testora signs in with now.
 */
export async function retireIssuer(
  pool: Pool,
  iss: string,
  currentIssuer: string,
): Promise<Outcome<{ revoked: number }>> {
  return inAccessTx(pool, async (c) => {
    if (iss === currentIssuer) return deny(c, "current_issuer");
    const { rows } = await c.query<{ id: string }>(
      `UPDATE access_grants SET revoked_at = now(), revoked_by_grant_id = NULL, revoke_reason = 'issuer_retired'
        WHERE iss = $1 AND revoked_at IS NULL RETURNING id`,
      [iss],
    );
    for (const r of rows) await writeAudit(c, "grant.revoked", { grantId: r.id, code: "issuer_retired" });
    return { ok: true as const, revoked: rows.length };
  });
}

// --- reads for the admin page and the CLI (no `sub`, no `iss`) ---------------------------------------------------

export interface GrantListing {
  id: string;
  role: Role;
  via: string;
  label: string | null;
  createdAt: Date;
  revokedAt: Date | null;
  revokeReason: string | null;
  /** Whether it is the viewer's own grant. */
  mine: boolean;
}

export async function listGrants(q: Pick<Pool, "query">, viewer: IdentityKey | null, limit = 200): Promise<GrantListing[]> {
  const { rows } = await q.query(
    `SELECT id, role, via, label, created_at, revoked_at, revoke_reason,
            (iss = $1 AND sub = $2) AS mine
       FROM access_grants ORDER BY revoked_at IS NOT NULL, created_at DESC LIMIT $3`,
    [viewer?.iss ?? null, viewer?.sub ?? null, limit],
  );
  return rows.map((r) => ({
    id: r.id,
    role: r.role,
    via: r.via,
    label: r.label,
    createdAt: r.created_at,
    revokedAt: r.revoked_at,
    revokeReason: r.revoke_reason,
    mine: Boolean(r.mine),
  }));
}

export interface InviteListing {
  id: string;
  role: Role;
  label: string;
  createdAt: Date;
  expiresAt: Date;
  status: "open" | "redeemed" | "revoked" | "expired";
}

export async function listInvites(q: Pick<Pool, "query">, limit = 100): Promise<InviteListing[]> {
  const { rows } = await q.query(
    `SELECT id, role, label, created_at, expires_at,
            CASE WHEN redeemed_grant_id IS NOT NULL THEN 'redeemed'
                 WHEN revoked_at IS NOT NULL THEN 'revoked'
                 WHEN expires_at <= now() THEN 'expired'
                 ELSE 'open' END AS status
       FROM access_invites ORDER BY created_at DESC LIMIT $1`,
    [limit],
  );
  return rows.map((r) => ({
    id: r.id,
    role: r.role,
    label: r.label,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    status: r.status,
  }));
}

/** Whether any active admin/superadmin grant exists (the bootstrap page says so instead of showing a form). */
export async function adminExists(q: Pick<Pool, "query">): Promise<boolean> {
  const { rows } = await q.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM access_grants WHERE revoked_at IS NULL AND role IN ('admin', 'superadmin')",
  );
  return rows[0]!.n > 0;
}

export { logAccess };
