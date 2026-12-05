import { migrate } from "drizzle-orm/node-postgres/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

const connectionString =
  process.env.TESTORA_DATABASE_URL ?? "postgres://e2e_testora:e2e_testora@127.0.0.1:55434/e2e-testing-db";

async function main() {
  const pool = new Pool({ connectionString });
  const db = drizzle(pool);
  await migrate(db, { migrationsFolder: "./src/db/migrations" });
  // @asafarim/app-auth's own tables (app_auth_*, tracked in app_auth_migrations), only where it is switched on:
  // the OIDC deploy never creates them. Turning app-auth off later leaves them unused (design § 8 rollback).
  if (process.env.TESTORA_AUTH_MODE?.trim() === "app-auth") {
    const { migrate: migrateAppAuth } = await import("@asafarim/app-auth/migrations");
    const applied = await migrateAppAuth(pool);
    console.log(`app-auth migrations applied: ${applied.length ? applied.join(", ") : "none (up to date)"}.`);
  }
  await pool.end();
  console.log("Migrations applied.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
