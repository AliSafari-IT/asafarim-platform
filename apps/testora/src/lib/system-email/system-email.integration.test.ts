import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { migrate as migrateAppAuth } from "@asafarim/app-auth/migrations";
import { migrate as migrateEmailTemplates } from "@asafarim/email-templates/migrations";
import { decideRequest, requestRole, type IdentityKey } from "../access/store";
import { appAuthAddress, claimWelcome, identityAddress } from "./recipients";

/**
 * Testora's system e-mails against a REAL Postgres: the migrations src/db/migrate.ts runs (Drizzle, app-auth,
 * email-templates in their own schema), the once-only welcome claim, and the address lookup. Needs
 * TESTORA_TEST_DATABASE_URL pointing at a THROWAWAY database; refuses the dev database; skipped when unset.
 */
const url = process.env.TESTORA_TEST_DATABASE_URL;
const devUrl = process.env.TESTORA_DATABASE_URL ?? "postgres://e2e_testora:e2e_testora@127.0.0.1:55434/e2e-testing-db";
const skip = !url ? "TESTORA_TEST_DATABASE_URL is not set" : url === devUrl ? "refusing to run against the dev database" : false;

const ORIGIN = "https://testora.test";
let pool: Pool;

before(async () => {
  if (skip) return;
  pool = new Pool({ connectionString: url, max: 4 });
  await migrate(drizzle(pool), { migrationsFolder: fileURLToPath(new URL("../../db/migrations", import.meta.url)) });
  await migrateAppAuth(pool);
  await migrateEmailTemplates(pool, { schema: "email_templates" });
  await pool.query("TRUNCATE system_email_sends, access_grants, access_requests CASCADE");
  await pool.query("DELETE FROM app_auth_users WHERE email LIKE '%@system-email.test'");
});
after(async () => {
  await pool?.end();
});

async function account(email: string, createdHoursAgo = 0, disabled = false): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO app_auth_users (email, created_at, disabled_at)
       VALUES ($1, now() - make_interval(hours => $2), CASE WHEN $3 THEN now() END) RETURNING id`,
    [email, createdHoursAgo, disabled],
  );
  return rows[0]!.id;
}

test("the template tables live in their own schema, and a re-run applies nothing", { skip }, async () => {
  const { rows } = await pool.query<{ table_schema: string }>(
    "SELECT DISTINCT table_schema FROM information_schema.tables WHERE table_name LIKE 'email_tpl_%'",
  );
  assert.deepEqual(rows.map((r) => r.table_schema), ["email_templates"]);
  assert.deepEqual(await migrateEmailTemplates(pool, { schema: "email_templates" }), []);
});

test("the welcome mail is claimed once, only for a new, enabled account", { skip }, async () => {
  const fresh = await account("fresh@system-email.test");
  const old = await account("old@system-email.test", 48);
  const off = await account("off@system-email.test", 0, true);
  const claims = await Promise.all([claimWelcome(pool, fresh, 24), claimWelcome(pool, fresh, 24), claimWelcome(pool, fresh, 24)]);
  assert.deepEqual(claims.filter(Boolean).length, 1);
  assert.equal(await claimWelcome(pool, fresh, 24), false);
  assert.equal(await claimWelcome(pool, old, 24), false);
  assert.equal(await claimWelcome(pool, off, 24), false);
  const { rows } = await pool.query("SELECT recipient FROM system_email_sends WHERE kind = 'welcome'");
  assert.deepEqual(rows, [{ recipient: fresh }]);
});

test("addresses come from enabled app-auth accounts only", { skip }, async () => {
  const ada = await account("ada@system-email.test");
  const gone = await account("gone@system-email.test", 0, true);
  assert.equal(await appAuthAddress(pool, ada), "ada@system-email.test");
  assert.equal(await appAuthAddress(pool, gone), null);
  assert.equal(await identityAddress(pool, { iss: ORIGIN, sub: ada }, ORIGIN), "ada@system-email.test");
  assert.equal(await identityAddress(pool, { iss: "https://id.example.test", sub: ada }, ORIGIN), null);
});

test("a decided request names who asked and for which role", { skip }, async () => {
  const admin: IdentityKey = { iss: ORIGIN, sub: await account("admin@system-email.test") };
  const asker: IdentityKey = { iss: ORIGIN, sub: await account("asker@system-email.test") };
  await pool.query("INSERT INTO access_grants (iss, sub, role, via, label) VALUES ($1, $2, 'admin', 'bootstrap', 'owner')", [
    admin.iss,
    admin.sub,
  ]);
  const asked = await requestRole(pool, asker, "please");
  assert.ok(asked.ok);
  const decided = await decideRequest(pool, admin, asked.id, "approve");
  assert.ok(decided.ok);
  assert.deepEqual(decided.requester, asker);
  assert.equal(decided.role, "tester");
});
