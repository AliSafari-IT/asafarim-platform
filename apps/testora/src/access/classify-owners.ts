/**
 * Read-only, counts-only review of the ownership columns (P3b § 7). Nothing is updated, deleted or relinked; no id,
 * subject or e-mail address is printed. For each column it reports distinct ids by class:
 *
 *   linked        an active legacy link resolves it to a subject
 *   subject       it is the `sub` of someone with a grant or a link (written since OIDC sign-in, #987)
 *   uuid_other    UUID-shaped (identity-principal shape) but no grant or link here
 *   platform_like cuid-shaped (Hub-era platform id) with no active link: resolvable only if its owner links
 *   other         any other shape (system/service actor, seeded or test data, unknown)
 *
 * Plus `seeded` for projects marked seeded. Deciding "deleted account" vs "will return" needs the platform side and
 * is for the operator's E5 review; unresolved ids are left untouched either way.
 *
 *   pnpm --filter testora access:classify-owners     (TESTORA_DATABASE_URL; in production, run it in the migrator
 *   image exactly as in src/lib/access/README.md "Owner steps": --env-file .env.production and --no-deps, #1001)
 */
import { Pool } from "pg";

const connectionString =
  process.env.TESTORA_DATABASE_URL ?? "postgres://e2e_testora:e2e_testora@127.0.0.1:55434/e2e-testing-db";

export const COLUMNS = [
  { table: "runs", column: "owner_id" },
  { table: "projects", column: "created_by_user_id" },
  { table: "target_changes", column: "user_id" },
] as const;

const UUID = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const CUID = "^c[a-z0-9]{20,32}$";

export interface ColumnCounts {
  column: string;
  distinct: number;
  linked: number;
  subject: number;
  uuid_other: number;
  platform_like: number;
  other: number;
}

export async function classify(pool: Pick<Pool, "query">): Promise<ColumnCounts[]> {
  const out: ColumnCounts[] = [];
  for (const { table, column } of COLUMNS) {
    const { rows } = await pool.query(
      `WITH ids AS (SELECT DISTINCT ${column} AS id FROM ${table} WHERE ${column} IS NOT NULL),
            subjects AS (SELECT sub FROM access_grants UNION SELECT sub FROM legacy_links),
            linked AS (SELECT legacy_platform_id AS id FROM legacy_links WHERE revoked_at IS NULL),
            c AS (
              SELECT CASE
                WHEN id IN (SELECT id FROM linked) THEN 'linked'
                WHEN id IN (SELECT sub FROM subjects) THEN 'subject'
                WHEN id ~* $1 THEN 'uuid_other'
                WHEN id ~ $2 THEN 'platform_like'
                ELSE 'other' END AS k FROM ids)
       SELECT count(*)::int AS distinct,
              count(*) FILTER (WHERE k = 'linked')::int AS linked,
              count(*) FILTER (WHERE k = 'subject')::int AS subject,
              count(*) FILTER (WHERE k = 'uuid_other')::int AS uuid_other,
              count(*) FILTER (WHERE k = 'platform_like')::int AS platform_like,
              count(*) FILTER (WHERE k = 'other')::int AS other
         FROM c`,
      [UUID, CUID],
    );
    out.push({ column: `${table}.${column}`, ...rows[0] });
  }
  return out;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const pool = new Pool({ connectionString });
  (async () => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN READ ONLY");
      for (const row of await classify(c)) console.log(JSON.stringify(row));
      const seeded = await c.query("SELECT count(*)::int AS n FROM projects WHERE seeded");
      console.log(JSON.stringify({ column: "projects.seeded", count: seeded.rows[0].n }));
      await c.query("ROLLBACK");
    } finally {
      c.release();
    }
  })()
    .catch((err: unknown) => {
      console.error(err instanceof Error ? `Failed: ${err.message}` : "Failed");
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
