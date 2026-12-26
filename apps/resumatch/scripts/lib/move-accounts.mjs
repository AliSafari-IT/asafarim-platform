import { postgresStores } from "@asafarim/access-control/postgres";
import { createAdmin } from "@asafarim/app-auth/admin";

/**
 * Gives the people who already have data in ResuMatch an account in ResuMatch
 * itself. Nothing is copied or deleted: their workspace gets the id of the new
 * account next to the platform id it already has, so either sign-in finds it.
 *
 * Can run again at any time. The workspace is linked last, so a run that
 * stopped halfway is finished by the next one.
 */

/** Tables about a workspace that are not something the person made. */
const NOT_CONTENT = ["audit_events", "ai_usage_ledger", "ai_cost_events", "ai_call_outcomes", "ai_budget_holds"];

/** For every workspace with content: its id. Reads the list of tables from the database, so a new table counts too. */
async function withContent(pool) {
  const { rows } = await pool.query(
    `SELECT c.table_name FROM information_schema.columns c
       JOIN information_schema.tables t USING (table_schema, table_name)
      WHERE c.table_schema = 'public' AND c.column_name = 'workspaceId' AND t.table_type = 'BASE TABLE'
        AND c.table_name <> ALL($1) ORDER BY 1`,
    [NOT_CONTENT],
  );
  const union = rows.map((r) => `SELECT "workspaceId" FROM public."${r.table_name}"`).join(" UNION ");
  const found = await pool.query(`SELECT "workspaceId" AS id FROM (${union}) x WHERE "workspaceId" IS NOT NULL`);
  return new Set(found.rows.map((r) => r.id));
}

/** The platform ids of the people who still have to be moved. */
export async function idsToMove(pool) {
  const content = await withContent(pool);
  const { rows } = await pool.query(
    `SELECT id, "platformUserId" FROM public.workspaces
      WHERE "platformUserId" IS NOT NULL AND "accountId" IS NULL ORDER BY "createdAt"`,
  );
  return rows.filter((w) => content.has(w.id)).map((w) => w.platformUserId);
}

const address = (value) => (typeof value === "string" ? value.trim().toLowerCase() : "");

/**
 * `people`: `{ id, email, verified, active }` for the ids of `idsToMove`, from
 * the platform's own export. Without `apply` it only says what it would do.
 * Returns platform ids by outcome; everything but `moved` needs a person to
 * look at it.
 */
export async function moveAccounts(pool, people, { apply = false } = {}) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const times = new Map();
  for (const p of people) times.set(address(p.email), (times.get(address(p.email)) ?? 0) + 1);

  const users = createAdmin(pool);
  const { activation } = postgresStores(pool);
  const content = await withContent(pool);
  const result = { moved: [], notOnPlatform: [], addressNotVerified: [], addressTwice: [], alreadyHasData: [] };

  for (const platformId of await idsToMove(pool)) {
    const person = byId.get(platformId);
    const email = address(person?.email);
    if (!person || !email) result.notOnPlatform.push(platformId);
    else if (person.verified !== true) result.addressNotVerified.push(platformId);
    else if (times.get(email) > 1) result.addressTwice.push(platformId);
    else {
      // This person may have registered in ResuMatch already, with this same address.
      const { rows } = await pool.query(
        `SELECT w.id FROM app_auth_users u JOIN public.workspaces w ON w."accountId" = u.id WHERE u.email = $1`,
        [email],
      );
      const other = rows[0]?.id;
      if (other && content.has(other)) {
        result.alreadyHasData.push(platformId);
        continue;
      }
      if (apply) await move(platformId, email, person.active === true, other);
      result.moved.push(platformId);
    }
  }
  return result;

  async function move(platformId, email, active, emptyWorkspace) {
    const { id } = await users.createUser({ email, disabled: !active });
    if (active && ["none", "pending"].includes((await activation.get(id))?.status ?? "none")) {
      await activation.change({
        userId: id,
        to: "approved",
        actorId: "move",
        reason: "Already used ResuMatch",
        now: new Date(),
      });
    }
    const tx = await pool.connect();
    try {
      await tx.query("BEGIN");
      if (emptyWorkspace) await tx.query("DELETE FROM public.workspaces WHERE id = $1", [emptyWorkspace]);
      await tx.query('UPDATE public.workspaces SET "accountId" = $2 WHERE "platformUserId" = $1', [platformId, id]);
      await tx.query("COMMIT");
    } catch (error) {
      await tx.query("ROLLBACK");
      throw error;
    } finally {
      tx.release();
    }
  }
}
