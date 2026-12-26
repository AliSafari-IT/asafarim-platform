import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { idsToMove, moveAccounts } from "../../scripts/lib/move-accounts.mjs";

/** scripts/accounts.mjs move, on a throwaway database (RESUMATCH_TEST_DATABASE_URL). */
const TEST_DB = process.env.RESUMATCH_TEST_DATABASE_URL;
if (TEST_DB) process.env.RESUMATCH_DATABASE_URL = TEST_DB;

describe.skipIf(!TEST_DB)("moving people to ResuMatch's own accounts", () => {
  let pool: Pool;
  let db: import("../db/generated").PrismaClient;
  const run = randomUUID().slice(0, 8);
  const pid = (name: string) => `${run}-${name}`;
  const mail = (name: string) => `${run}-${name}@example.test`;
  const person = (name: string, patch: object = {}) => ({ id: pid(name), email: mail(name), verified: true, active: true, ...patch });
  /** Other suites' leftovers are none of this one's business. */
  const mine = (ids: string[]) => ids.filter((id) => id.startsWith(run)).map((id) => id.slice(run.length + 1)).sort();

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DB, max: 3, options: "-c search_path=accounts" });
    db = (await import("../db/client")).getJobmatchDb();
  });
  afterEach(async () => {
    await db.workspace.deleteMany({ where: { platformUserId: { startsWith: run } } });
    const { rows } = await pool.query("DELETE FROM app_auth_users WHERE email LIKE $1 RETURNING id::text AS id", [`${run}%`]);
    await db.workspace.deleteMany({ where: { accountId: { in: rows.map((r) => r.id as string) } } });
    await pool.query("DELETE FROM access_control_activations WHERE user_id = ANY($1)", [rows.map((r) => r.id)]);
  });
  afterAll(() => pool?.end());

  const job = (title: string) => ({ create: { sourceUrl: "https://jobs.example.test/1", title, status: "FETCHED" as const } });
  const seed = (name: string, content = true) =>
    db.workspace.create({ data: { platformUserId: pid(name), ...(content ? { targetJobs: job(name) } : {}) } });
  const account = async (name: string) =>
    (
      await pool.query(
        `SELECT u.id::text AS id, u.disabled_at IS NOT NULL AS disabled, a.status FROM app_auth_users u
           LEFT JOIN access_control_activations a ON a.user_id = u.id::text WHERE u.email = $1`,
        [mail(name)],
      )
    ).rows[0] as { id: string; disabled: boolean; status: string | null } | undefined;

  it("changes nothing without apply; with it links everybody once, and again does nothing", async () => {
    const ws = await seed("ann");
    await seed("empty", false);
    const people = [person("ann", { email: ` ${mail("ann").toUpperCase()} ` })];
    expect(mine(await idsToMove(pool))).toEqual(["ann"]);

    expect(mine((await moveAccounts(pool, people)).moved)).toEqual(["ann"]);
    expect(await account("ann")).toBeUndefined();

    expect(mine((await moveAccounts(pool, people, { apply: true })).moved)).toEqual(["ann"]);
    const ann = (await account("ann"))!;
    expect(ann).toMatchObject({ disabled: false, status: "approved" });
    // Same workspace, same data, and the platform id stays: the old sign-in finds it too.
    expect(await db.workspace.findUniqueOrThrow({ where: { accountId: ann.id }, include: { targetJobs: true } })).toMatchObject({
      id: ws.id,
      platformUserId: pid("ann"),
      targetJobs: [{ title: "ann" }],
    });

    expect(mine((await moveAccounts(pool, people, { apply: true })).moved)).toEqual([]);
    expect(mine(await idsToMove(pool))).toEqual([]);
  });

  it("links nobody whose address is unknown, unverified or shared, and touches none of their data", async () => {
    for (const name of ["unknown", "unverified", "twin1", "twin2"]) await seed(name);
    const result = await moveAccounts(
      pool,
      [person("unverified", { verified: false }), person("twin1", { email: mail("twin") }), person("twin2", { email: mail("twin").toUpperCase() })],
      { apply: true },
    );
    expect(mine(result.notOnPlatform)).toEqual(["unknown"]);
    expect(mine(result.addressNotVerified)).toEqual(["unverified"]);
    expect(mine(result.addressTwice)).toEqual(["twin1", "twin2"]);
    expect(mine(result.moved)).toEqual([]);
    expect(await db.workspace.count({ where: { platformUserId: { startsWith: run }, accountId: null, targetJobs: { some: {} } } })).toBe(4);
  });

  it("moves a disabled person as disabled and unapproved", async () => {
    await seed("off");
    await moveAccounts(pool, [person("off", { active: false })], { apply: true });
    expect(await account("off")).toMatchObject({ disabled: true, status: null });
  });

  it("switches off an account made here before, when the platform's was switched off", async () => {
    await seed("gone");
    await pool.query("INSERT INTO app_auth_users (id, email) VALUES ($1, $2)", [randomUUID(), mail("gone")]);
    const { id } = (await account("gone"))!;
    await pool.query("INSERT INTO access_control_activations (user_id, status, updated_at) VALUES ($1, 'approved', now())", [id]);
    await moveAccounts(pool, [person("gone", { active: false })], { apply: true });
    expect(await account("gone")).toMatchObject({ disabled: true });
  });

  it("keeps the costs, audit events and AI budget of the empty workspace it replaces", async () => {
    const ws = await seed("spent");
    await pool.query("INSERT INTO app_auth_users (id, email) VALUES ($1, $2)", [randomUUID(), mail("spent")]);
    const empty = await db.workspace.create({ data: { accountId: (await account("spent"))!.id, aiMonthlyBudgetUsd: 0 } });
    await db.auditEvent.create({ data: { workspaceId: empty.id, action: "workspace.created" } });
    await db.aiUsageLedger.create({ data: { workspaceId: empty.id, kind: "tailor", provider: "fixture", model: "fixture-1", costUsd: 1 } });
    expect(mine((await moveAccounts(pool, [person("spent")], { apply: true })).moved)).toEqual(["spent"]);
    const kept = await db.workspace.findUniqueOrThrow({ where: { id: ws.id }, include: { auditEvents: true } });
    expect(kept.auditEvents).toHaveLength(1);
    expect(Number(kept.aiMonthlyBudgetUsd)).toBe(0);
    expect(await db.aiUsageLedger.count({ where: { workspaceId: ws.id } })).toBe(1);
    expect(await db.workspace.count({ where: { id: empty.id } })).toBe(0);
  });

  it("somebody who already registered: takes over an empty workspace, never one with data, and keeps a suspension", async () => {
    for (const name of ["early", "both"]) {
      await seed(name);
      const { rows } = await pool.query("INSERT INTO app_auth_users (id, email) VALUES ($1, $2) RETURNING id::text AS id", [randomUUID(), mail(name)]);
      await db.workspace.create({ data: { accountId: rows[0].id, ...(name === "both" ? { targetJobs: job("new data") } : {}) } });
    }
    const early = (await account("early"))!;
    await pool.query("INSERT INTO access_control_activations (user_id, status, updated_at) VALUES ($1, 'suspended', now())", [early.id]);

    const result = await moveAccounts(pool, [person("early"), person("both")], { apply: true });
    expect(mine(result.moved)).toEqual(["early"]);
    expect(mine(result.alreadyHasData)).toEqual(["both"]);
    expect((await account("early"))!.status).toBe("suspended");
    expect(await db.workspace.findUniqueOrThrow({ where: { accountId: early.id } })).toMatchObject({ platformUserId: pid("early") });
    const both = (await account("both"))!;
    expect(await db.targetJob.findMany({ where: { workspace: { accountId: both.id } }, select: { title: true } })).toEqual([{ title: "new data" }]);
  });
});
