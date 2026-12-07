/**
 * Access audit (P3b § 8). Rows go to the append-only `access_audit` table and name grants and links by row id only.
 * Log lines carry the event name and a reason code only: never a token, code, state, `sub`, platform id, e-mail
 * address or a URL with parameters. Reason codes are fixed identifiers chosen in code, never user input.
 */
import type { PoolClient } from "pg";

export type AccessEvent =
  | "grant.bootstrap_code_issued"
  | "grant.bootstrap"
  | "grant.invite_created"
  | "grant.invite_revoked"
  | "grant.redeemed"
  | "grant.revoked"
  | "grant.denied"
  | "request.created"
  | "request.withdrawn"
  | "request.approved"
  | "request.denied"
  | "link.started"
  | "link.completed"
  | "link.refused"
  | "link.revoked"
  | "authz.unavailable";

export interface AuditIds {
  grantId?: string | null;
  linkId?: string | null;
  actorGrantId?: string | null;
  code?: string | null;
}

const CODE = /^[a-z_]{1,40}$/;

/** A reason code, or `other` when a caller passes something that isn't one (so free text can never reach a log). */
export function reasonCode(code: string | null | undefined): string | null {
  if (code == null) return null;
  return CODE.test(code) ? code : "other";
}

/** The one log line format for access events. */
export function logAccess(event: AccessEvent, code?: string | null, sink: (line: string) => void = console.info): void {
  const c = reasonCode(code);
  sink(JSON.stringify(c ? { scope: "testora.access", event, code: c } : { scope: "testora.access", event }));
}

export async function writeAudit(c: Pick<PoolClient, "query">, event: AccessEvent, ids: AuditIds): Promise<void> {
  const code = reasonCode(ids.code);
  await c.query(
    "INSERT INTO access_audit (event, grant_id, link_id, actor_grant_id, code) VALUES ($1, $2, $3, $4, $5)",
    [event, ids.grantId ?? null, ids.linkId ?? null, ids.actorGrantId ?? null, code],
  );
  logAccess(event, code);
}

export interface AuditListing {
  id: string;
  event: string;
  grantId: string | null;
  linkId: string | null;
  actorGrantId: string | null;
  code: string | null;
  at: Date;
}

export async function listAudit(q: Pick<PoolClient, "query">, limit = 100): Promise<AuditListing[]> {
  const { rows } = await q.query(
    "SELECT id, event, grant_id, link_id, actor_grant_id, code, at FROM access_audit ORDER BY at DESC, id LIMIT $1",
    [limit],
  );
  return rows.map((r) => ({
    id: r.id,
    event: r.event,
    grantId: r.grant_id,
    linkId: r.link_id,
    actorGrantId: r.actor_grant_id,
    code: r.code,
    at: r.at,
  }));
}
