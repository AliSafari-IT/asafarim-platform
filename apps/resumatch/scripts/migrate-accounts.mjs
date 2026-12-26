// Creates and updates the tables of ResuMatch's own accounts and approval
// (@asafarim/app-auth, @asafarim/access-control) in ResuMatch's own database,
// in the `accounts` schema (lib/accounts). Run by the migrator image after
// `prisma migrate deploy`, whichever sign-in is in use: the tables have to be
// there before anybody is moved. Safe to run again.
import { migrate as migrateAccess } from "@asafarim/access-control/postgres";
import { migrate as migrateAccounts } from "@asafarim/app-auth/migrations";
import { accountsPool, SCHEMA } from "./lib/accounts-pool.mjs";

/**
 * Ties the access records to the accounts. The package keeps ids as text and
 * knows no accounts table; here both are in one schema, so the database can
 * see to it that no record outlives its account, not even one written while
 * the account is being deleted. An administrator's id in somebody else's
 * history blocks deleting that administrator until erasePerson has replaced it.
 */
const TIES = `
ALTER TABLE access_control_activations ADD COLUMN IF NOT EXISTS account_id uuid
  GENERATED ALWAYS AS (user_id::uuid) STORED REFERENCES app_auth_users (id) ON DELETE CASCADE;
ALTER TABLE access_control_history ADD COLUMN IF NOT EXISTS account_id uuid
  GENERATED ALWAYS AS (user_id::uuid) STORED REFERENCES app_auth_users (id) ON DELETE CASCADE;
ALTER TABLE access_control_history ADD COLUMN IF NOT EXISTS actor_account_id uuid
  GENERATED ALWAYS AS (CASE WHEN actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN actor_id::uuid END) STORED
  REFERENCES app_auth_users (id);
CREATE INDEX IF NOT EXISTS access_control_activations_account ON access_control_activations (account_id);
CREATE INDEX IF NOT EXISTS access_control_history_account ON access_control_history (account_id);
CREATE INDEX IF NOT EXISTS access_control_history_actor_account ON access_control_history (actor_account_id);
`;

const pool = accountsPool();
try {
  await pool.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`);
  await migrateAccounts(pool);
  await migrateAccess(pool);
  await pool.query(TIES);
  console.log("accounts migrations: up to date.");
} finally {
  await pool.end();
}
