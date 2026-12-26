// Creates and updates the tables of ResuMatch's own accounts and approval
// (@asafarim/app-auth, @asafarim/access-control) in ResuMatch's own database,
// in the `accounts` schema (lib/accounts). Run by the migrator image after
// `prisma migrate deploy`, whichever sign-in is in use: the tables have to be
// there before anybody is moved. Safe to run again.
import { migrate as migrateAccess } from "@asafarim/access-control/postgres";
import { migrate as migrateAccounts } from "@asafarim/app-auth/migrations";
import { accountsPool, SCHEMA } from "./lib/accounts-pool.mjs";

const pool = accountsPool();
try {
  await pool.query(`CREATE SCHEMA IF NOT EXISTS ${SCHEMA}`);
  await migrateAccounts(pool);
  await migrateAccess(pool);
  console.log("accounts migrations: up to date.");
} finally {
  await pool.end();
}
