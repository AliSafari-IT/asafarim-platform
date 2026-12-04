/**
 * Storage for one-time link codes (`link_codes`, platform DB). Written against a tiny SQL interface so the same
 * logic runs on Prisma in Hub and on `pg` in the integration test.
 */
import { CODE_TTL_MS, hashCode, newCode, verifyS256, type LinkClient } from "./link";

export interface SqlTx {
  query<T>(sql: string, params: unknown[]): Promise<T[]>;
  exec(sql: string, params: unknown[]): Promise<number>;
}
export type RunTx = <T>(fn: (tx: SqlTx) => Promise<T>) => Promise<T>;

/** After consent: store a code (hash only) bound to the client, its challenge and the platform user; return the code once. */
export async function issueLinkCode(
  run: RunTx,
  input: { client: LinkClient; codeChallenge: string; platformUserId: string },
  now = Date.now(),
): Promise<string> {
  const code = newCode();
  await run(async (tx) => {
    // Housekeeping: codes that can no longer be redeemed carry nothing worth keeping.
    await tx.exec(`DELETE FROM link_codes WHERE expires_at < $1`, [new Date(now - 86_400_000)]);
    await tx.exec(
      `INSERT INTO link_codes (id, code_hash, client_id, code_challenge, platform_user_id, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        `lc_${newCode().slice(0, 24)}`,
        hashCode(code),
        input.client.id,
        input.codeChallenge,
        input.platformUserId,
        new Date(now + CODE_TTL_MS),
      ],
    );
  });
  return code;
}

export type RedeemOutcome = { ok: true; platformUserId: string } | { ok: false; reason: string };

/**
 * Redeem for an ALREADY AUTHENTICATED client. One transaction: lock the row, check unused / unexpired / same client /
 * S256(verifier) = challenge, and only if all hold consume it conditionally. Any failed check commits nothing, so it
 * never burns the code for the browser it belongs to. A second valid redemption finds the row used.
 */
export async function redeemLinkCode(
  run: RunTx,
  client: LinkClient,
  code: string,
  verifier: string,
  now = Date.now(),
): Promise<RedeemOutcome> {
  if (!code || code.length > 256) return { ok: false, reason: "invalid_code" };
  return run(async (tx) => {
    const rows = await tx.query<{
      id: string;
      client_id: string;
      code_challenge: string;
      platform_user_id: string;
      expires_at: Date;
      used_at: Date | null;
    }>(
      `SELECT id, client_id, code_challenge, platform_user_id, expires_at, used_at
         FROM link_codes WHERE code_hash = $1 FOR UPDATE`,
      [hashCode(code)],
    );
    const row = rows[0];
    if (!row) return { ok: false, reason: "invalid_code" } as const;
    if (row.used_at) return { ok: false, reason: "code_used" } as const;
    if (new Date(row.expires_at).getTime() <= now) return { ok: false, reason: "code_expired" } as const;
    if (row.client_id !== client.id) return { ok: false, reason: "client_mismatch" } as const;
    if (!verifyS256(verifier, row.code_challenge)) return { ok: false, reason: "pkce_mismatch" } as const;
    const n = await tx.exec(`UPDATE link_codes SET used_at = $2 WHERE id = $1 AND used_at IS NULL`, [row.id, new Date(now)]);
    if (n !== 1) return { ok: false, reason: "code_used" } as const;
    return { ok: true, platformUserId: row.platform_user_id } as const;
  });
}
