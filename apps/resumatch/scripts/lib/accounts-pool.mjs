import pg from "pg";

/** The Postgres schema of the accounts tables, as in lib/accounts/index.ts. */
export const SCHEMA = "accounts";

export function accountsPool(connectionString = process.env.RESUMATCH_DATABASE_URL) {
  if (!connectionString) throw new Error("RESUMATCH_DATABASE_URL is not set.");
  return new pg.Pool({ connectionString, max: 3, options: `-c search_path=${SCHEMA}` });
}
