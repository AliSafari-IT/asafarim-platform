import { postgresStores } from "@asafarim/access-control/postgres";
import { createAdmin } from "@asafarim/app-auth/admin";

/**
 * Gives the people who already have data in ResuMatch an account in ResuMatch
 * itself. Their workspace gets the id of the new account next to the platform id
 * it already has, so either sign-in finds it. Somebody who registered here
 * before the move has a second, empty workspace; its records go to the first.
 *
 * Can run again at any time. The workspace is linked last, so a run that
 * stopped halfway is finished by the next one.
 */

/** Tables about a workspace that are not something the person made. */
const NOT_CONTENT = ["audit_events", "ai_usage_ledger", "ai_cost_events", "ai_call_outcomes", "ai_budget_holds"];

/** The ids of the workspaces with content, or of this one. Reads the list of tables from the database, so a new table counts too. */
async function withContent(db, only = null) {
  const { rows } = await db.query(
    `SELECT c.table_name FROM information_schema.columns c
       JOIN information_schema.tables t USING (table_schema, table_name)
      WHERE c.table_schema = 'public' AND c.column_name = 'workspaceId' AND t.table_type = 'BASE TABLE'
        AND c.table_name <> ALL($1) ORDER BY 1`,
    [NOT_CONTENT],
  );
  const union = rows.map((r) => `SELECT "workspaceId" FROM public."${r.table_name}"`).join(" UNION ");
  const found = await db.query(
    `SELECT "workspaceId" AS id FROM (${union}) x WHERE "workspaceId" IS NOT NULL AND ($1::text IS NULL OR "workspaceId" = $1)`,
    [only],
  );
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
      const free = !content.has(rows[0]?.id) && (!apply || (await move(platformId, email, person.active === true)));
      result[free ? "moved" : "alreadyHasData"].push(platformId);
    }
  }
  return result;

  /** False: this account has data of its own by now, and nothing was changed. */
  async function move(platformId, email, active) {
    const { id, created } = await users.createUser({ email, disabled: !active });
    const tx = await pool.connect();
    try {
      await tx.query("BEGIN");
      // Locked, so nothing can be saved in it between the check and the delete.
      const other = (await tx.query('SELECT id FROM public.workspaces WHERE "accountId" = $1 FOR UPDATE', [id])).rows[0]?.id;
      if (other && (await withContent(tx, other)).size > 0) {
        await tx.query("ROLLBACK");
        return false;
      }
      // Who was switched off on the platform may not get to the data through an account made here before.
      if (!active && !created) await users.setDisabled(id, true);
      const status = (await activation.get(id))?.status ?? "none";
      if (active && ["none", "pending"].includes(status)) {
        // `expected`: a decision somebody makes at this moment wins.
        await activation.change({
          userId: id,
          to: "approved",
          actorId: "move",
          reason: "Already used ResuMatch",
          expected: status,
          now: new Date(),
        });
      }
      if (other) await mergeEmpty(tx, other, platformId);
      await tx.query('UPDATE public.workspaces SET "accountId" = $2 WHERE "platformUserId" = $1', [platformId, id]);
      await tx.query("COMMIT");
      return true;
    } catch (error) {
      await tx.query("ROLLBACK");
      throw error;
    } finally {
      tx.release();
    }
  }
}

/** Costs, usage and audit events count on in the person's own workspace; of two AI budgets the lower one stays. */
async function mergeEmpty(tx, from, platformId) {
  const { rows } = await tx.query(
    `UPDATE public.workspaces w SET "aiMonthlyBudgetUsd" = LEAST(w."aiMonthlyBudgetUsd", o."aiMonthlyBudgetUsd")
       FROM public.workspaces o WHERE o.id = $1 AND w."platformUserId" = $2 RETURNING w.id`,
    [from, platformId],
  );
  for (const table of NOT_CONTENT) {
    await tx.query(`UPDATE public."${table}" SET "workspaceId" = $2 WHERE "workspaceId" = $1`, [from, rows[0].id]);
  }
  await tx.query("DELETE FROM public.workspaces WHERE id = $1", [from]);
}
