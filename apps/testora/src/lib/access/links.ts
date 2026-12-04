/**
 * Legacy ownership (P3b § 6–7). Rows written before Testora moved to OIDC (#987) carry Hub-era platform user ids
 * (`runs.owner_id`, `projects.created_by_user_id`, `target_changes.user_id`). They are NEVER rewritten. Instead a
 * person who proves, in a live Hub session, that they control a platform account gets an active `legacy_links` row for
 * their `(iss, sub)`, and ownership is resolved at read time over `{sub} ∪ {linked legacy id}`.
 *
 * Nothing here looks anything up by e-mail address. A link is created only by `commitLink`, after the bound,
 * PKCE-protected exchange with Hub (./hub-link.ts) returned the platform id for THIS session's challenge.
 */
import type { Pool, PoolClient } from "pg";
import { hashSecret, newSecret, pkceChallenge } from "./codes";
import { writeAudit } from "./audit";
import { inAccessTx, type IdentityKey, type Outcome } from "./store";

export const LINK_CHALLENGE_TTL_MS = 10 * 60_000;

type Q = Pick<Pool, "query"> | PoolClient;

/** The active legacy platform id linked to `key`, or null. Read per request (indexed, uncached): unlinking is immediate. */
export async function legacyIdFor(q: Q, key: IdentityKey): Promise<string | null> {
  const { rows } = await q.query<{ legacy_platform_id: string }>(
    "SELECT legacy_platform_id FROM legacy_links WHERE iss = $1 AND sub = $2 AND revoked_at IS NULL",
    [key.iss, key.sub],
  );
  return rows[0]?.legacy_platform_id ?? null;
}

/** Every id this person's rows may carry: their `sub`, plus their linked legacy id. Server-side only. */
export async function ownerIdsFor(q: Q, key: IdentityKey): Promise<string[]> {
  const legacy = await legacyIdFor(q, key);
  return legacy && legacy !== key.sub ? [key.sub, legacy] : [key.sub];
}

/** The subject(s) actively linked to a legacy platform id (at most one by the unique index). */
export async function subjectsForLegacyId(q: Q, legacyId: string): Promise<string[]> {
  const { rows } = await q.query<{ sub: string }>(
    "SELECT sub FROM legacy_links WHERE legacy_platform_id = $1 AND revoked_at IS NULL",
    [legacyId],
  );
  return rows.map((r) => r.sub);
}

export interface LinkStatus {
  linked: boolean;
  linkId: string | null;
  since: Date | null;
}

export async function linkStatus(q: Q, key: IdentityKey): Promise<LinkStatus> {
  const { rows } = await q.query<{ id: string; created_at: Date }>(
    "SELECT id, created_at FROM legacy_links WHERE iss = $1 AND sub = $2 AND revoked_at IS NULL",
    [key.iss, key.sub],
  );
  return { linked: Boolean(rows[0]), linkId: rows[0]?.id ?? null, since: rows[0]?.created_at ?? null };
}

/**
 * Step 1 (Testora): a challenge bound to `(iss, sub)` and to THIS Testora session (hash of its runtime session id),
 * single use, 10 min. Returns the `state` and the S256 `code_challenge` for the Hub redirect; the verifier stays here.
 */
export async function startLink(
  pool: Pool,
  key: IdentityKey,
  sessionId: string,
  ttlMs = LINK_CHALLENGE_TTL_MS,
): Promise<{ state: string; codeChallenge: string }> {
  const state = newSecret();
  const verifier = newSecret();
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query(
      `INSERT INTO link_challenges (state_hash, code_verifier, iss, sub, sid_hash, expires_at)
        VALUES ($1, $2, $3, $4, $5, now() + make_interval(secs => $6))`,
      [hashSecret(state), verifier, key.iss, key.sub, hashSecret(sessionId), ttlMs / 1000],
    );
    // Housekeeping: challenges that can no longer be used carry nothing worth keeping.
    await c.query("DELETE FROM link_challenges WHERE expires_at < now() - interval '1 day'");
    await writeAudit(c, "link.started", {});
    await c.query("COMMIT");
  } catch (err) {
    await c.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    c.release();
  }
  return { state, codeChallenge: pkceChallenge(verifier) };
}

/**
 * Step 3 (Testora callback): the challenge for this `state`, only if unexpired, unused, and bound to the CURRENT
 * session (same `iss`, `sub` and session). A code delivered to any other browser session finds nothing. Does not
 * consume: `commitLink` does, after Hub's redemption and a fresh session check.
 */
export async function findChallenge(
  q: Q,
  state: string,
  key: IdentityKey,
  sessionId: string,
): Promise<Outcome<{ challengeId: string; codeVerifier: string }>> {
  const { rows } = await q.query<{ id: string; code_verifier: string }>(
    `SELECT id, code_verifier FROM link_challenges
      WHERE state_hash = $1 AND iss = $2 AND sub = $3 AND sid_hash = $4 AND used_at IS NULL AND expires_at > now()`,
    [hashSecret(state), key.iss, key.sub, hashSecret(sessionId)],
  );
  if (!rows[0]) return { ok: false, reason: "challenge_not_found" };
  return { ok: true, challengeId: rows[0].id, codeVerifier: rows[0].code_verifier };
}

/**
 * Step 5 (Testora): in one transaction, consume the challenge (still bound to this session) and insert the link.
 * Refused when this `(iss, sub)` already has an active link or that legacy id is actively linked to someone: a
 * re-link needs the old link revoked first. Refusals are audited with a reason code only.
 */
export async function commitLink(
  pool: Pool,
  challengeId: string,
  key: IdentityKey,
  sessionId: string,
  legacyPlatformId: string,
): Promise<Outcome<{ linkId: string }>> {
  return inAccessTx(pool, async (c) => {
    const consumed = await c.query(
      `UPDATE link_challenges SET used_at = now()
        WHERE id = $1 AND iss = $2 AND sub = $3 AND sid_hash = $4 AND used_at IS NULL AND expires_at > now()`,
      [challengeId, key.iss, key.sub, hashSecret(sessionId)],
    );
    const refuse = async (reason: string) => {
      await writeAudit(c, "link.refused", { code: reason });
      return { ok: false as const, reason };
    };
    if (consumed.rowCount !== 1) return refuse("challenge_not_found");
    if (typeof legacyPlatformId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(legacyPlatformId)) {
      return refuse("invalid_legacy_id");
    }
    const taken = await c.query<{ subject: boolean }>(
      `SELECT (iss = $1 AND sub = $2) AS subject FROM legacy_links
        WHERE revoked_at IS NULL AND ((iss = $1 AND sub = $2) OR legacy_platform_id = $3)`,
      [key.iss, key.sub, legacyPlatformId],
    );
    if (taken.rows.length > 0) return refuse(taken.rows.some((r) => r.subject) ? "already_linked" : "legacy_id_taken");
    const { rows } = await c.query<{ id: string }>(
      "INSERT INTO legacy_links (iss, sub, legacy_platform_id) VALUES ($1, $2, $3) RETURNING id",
      [key.iss, key.sub, legacyPlatformId],
    );
    await writeAudit(c, "link.completed", { linkId: rows[0]!.id });
    return { ok: true as const, linkId: rows[0]!.id };
  });
}

/** Refuse a callback whose exchange failed, so the challenge can't be retried (single use) and the refusal is audited. */
export async function refuseChallenge(pool: Pool, challengeId: string, reason: string): Promise<void> {
  await inAccessTx(pool, async (c) => {
    await c.query("UPDATE link_challenges SET used_at = now() WHERE id = $1 AND used_at IS NULL", [challengeId]);
    await writeAudit(c, "link.refused", { code: reason });
  });
}

/** The person unlinks their own legacy id. Effective on the next request. */
export async function revokeOwnLink(pool: Pool, key: IdentityKey): Promise<Outcome<object>> {
  return inAccessTx(pool, async (c) => {
    const { rows } = await c.query<{ id: string }>(
      "UPDATE legacy_links SET revoked_at = now() WHERE iss = $1 AND sub = $2 AND revoked_at IS NULL RETURNING id",
      [key.iss, key.sub],
    );
    if (!rows[0]) return { ok: false as const, reason: "not_linked" };
    await writeAudit(c, "link.revoked", { linkId: rows[0].id, code: "self" });
    return { ok: true as const };
  });
}

/** A superadmin revokes any link by id (authority re-read under the lock). */
export async function revokeLinkById(pool: Pool, actor: IdentityKey, linkId: string): Promise<Outcome<object>> {
  return inAccessTx(pool, async (c) => {
    const { rows: grants } = await c.query<{ id: string }>(
      "SELECT id FROM access_grants WHERE iss = $1 AND sub = $2 AND role = 'superadmin' AND revoked_at IS NULL",
      [actor.iss, actor.sub],
    );
    if (!grants[0]) {
      await writeAudit(c, "grant.denied", { code: "actor_without_authority", linkId });
      return { ok: false as const, reason: "actor_without_authority" };
    }
    const r = await c.query(
      "UPDATE legacy_links SET revoked_at = now(), revoked_by_grant_id = $2 WHERE id = $1 AND revoked_at IS NULL",
      [linkId, grants[0].id],
    );
    if (r.rowCount !== 1) return { ok: false as const, reason: "not_found" };
    await writeAudit(c, "link.revoked", { linkId, actorGrantId: grants[0].id, code: "superadmin" });
    return { ok: true as const };
  });
}

export interface LinkListing {
  id: string;
  createdAt: Date;
  revokedAt: Date | null;
}

/** Links for the superadmin page: row ids and dates only (no subject, no platform id). */
export async function listLinks(q: Q, limit = 200): Promise<LinkListing[]> {
  const { rows } = await q.query(
    "SELECT id, created_at, revoked_at FROM legacy_links ORDER BY revoked_at IS NOT NULL, created_at DESC LIMIT $1",
    [limit],
  );
  return rows.map((r) => ({ id: r.id, createdAt: r.created_at, revokedAt: r.revoked_at }));
}
