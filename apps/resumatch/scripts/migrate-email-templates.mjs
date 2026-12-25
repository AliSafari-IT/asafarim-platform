// Creates and updates @asafarim/email-templates' tables in ResuMatch's own
// database, in the `email_templates` schema (lib/systemEmail/service.ts).
// Run by the migrator image right after `prisma migrate deploy`; idempotent
// and safe to run again (the package takes an advisory lock and records what
// it applied in email_templates.email_tpl_migrations).
//
// Plain .mjs on purpose: the migrator installs production dependencies only,
// so there is no tsx here.
import { migrate } from "@asafarim/email-templates/migrations";
import pg from "pg";

const url = process.env.RESUMATCH_DATABASE_URL;
if (!url) {
  console.error("RESUMATCH_DATABASE_URL is not set.");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  const applied = await migrate(pool, { schema: "email_templates" });
  console.log(`email-templates migrations applied: ${applied.length ? applied.join(", ") : "none (up to date)"}.`);
} finally {
  await pool.end();
}
