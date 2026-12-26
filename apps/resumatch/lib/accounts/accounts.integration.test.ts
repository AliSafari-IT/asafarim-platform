import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ResuMatch with its own accounts, through the real proxy, sign-in routes and
 * data-rights routes. Hub, Admin and Redis are not there: any request to
 * another address fails the test.
 *
 * Guarded behind RESUMATCH_TEST_DATABASE_URL (a throwaway database, migrated
 * with `prisma migrate deploy` and scripts/migrate-accounts.mjs).
 */
const TEST_DB = process.env.RESUMATCH_TEST_DATABASE_URL;
const ORIGIN = "http://localhost:3012";
if (TEST_DB) {
  Object.assign(process.env, {
    RESUMATCH_DATABASE_URL: TEST_DB,
    NEXT_PUBLIC_RESUMATCH_URL: ORIGIN,
    RESUMATCH_AUTH_MODE: "app-auth",
    RESUMATCH_APP_AUTH_SECRET: "test-secret-".repeat(4),
    RESUMATCH_EMAIL_TRANSPORT: "fixture",
    RESUMATCH_EMAIL_FROM_ADDRESS: "resumatch@example.test",
    RESUMATCH_AI_MONTHLY_BUDGET_USD: "20",
  });
}

let jar = "";
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: jar }),
  cookies: async () => ({
    get: (name: string) => {
      const pair = jar.split("; ").find((c) => c.startsWith(`${name}=`));
      return pair ? { name, value: pair.slice(name.length + 1) } : undefined;
    },
  }),
}));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: () => undefined }));

describe.skipIf(!TEST_DB)("ResuMatch's own accounts", () => {
  let accounts: typeof import("./index");
  let proxy: typeof import("../../proxy").proxy;
  let db: import("../db/generated").PrismaClient;
  let mails: typeof import("../systemEmail/service").fixtureSystemMail;
  const made: string[] = [];
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    throw new Error(`no other service may be called: ${String(input)}`);
  });

  beforeAll(async () => {
    accounts = await import("./index");
    ({ proxy } = await import("../../proxy"));
    db = (await import("../db/client")).getJobmatchDb();
    mails = (await import("../systemEmail/service")).fixtureSystemMail;
    await accounts.accounts().pool.query("TRUNCATE app_auth_limits");
  });
  beforeEach(() => {
    jar = "";
    mails.length = 0;
  });
  afterAll(async () => {
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    await db.workspace.deleteMany({ where: { accountId: { in: made } } });
    for (const id of made) await accounts.deleteAccount(id);
    await accounts.accounts().pool.end();
  });

  const post = (path: string, body: unknown) =>
    new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: { origin: ORIGIN, cookie: jar, "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
      body: JSON.stringify(body),
    });
  const keepCookies = (response: Response) => {
    const all = new Map(jar.split("; ").filter(Boolean).map((c) => c.split("=") as [string, string]));
    for (const line of response.headers.getSetCookie()) {
      const [name, value] = line.split(";")[0]!.split("=") as [string, string];
      if (value) all.set(name, value);
      else all.delete(name);
    }
    jar = [...all].map((c) => c.join("=")).join("; ");
  };

  /** Registers with a code from the mail, and stays signed in. */
  async function register(email = `${randomUUID()}@example.test`) {
    const { auth, pool } = accounts.accounts();
    keepCookies(await auth.handle(post("/api/auth/email/start", { email, intent: "register" })));
    await vi.waitFor(() => expect(mails).toHaveLength(1));
    const code = /\b\d{6}\b/.exec(mails[0]!.text)![0];
    const verified = await auth.handle(post("/api/auth/email/verify", { code }));
    expect(verified.status).toBe(200);
    keepCookies(verified);
    const id = (await pool.query("SELECT id::text AS id FROM app_auth_users WHERE email = $1", [email])).rows[0].id as string;
    made.push(id);
    return { id, email };
  }
  async function setStatus(userId: string, to: "approved" | "rejected" | "suspended" | "revoked") {
    const { postgresStores } = await import("@asafarim/access-control/postgres");
    await postgresStores(accounts.accounts().pool).activation.change({ userId, to, actorId: "test", reason: null, now: new Date() });
  }
  async function makeAdmin(email: string) {
    const { createGrants } = await import("@asafarim/app-auth/grants");
    await createGrants({ db: accounts.accounts().pool, roles: ["admin"] }).grant({ email, role: "admin", by: "test" });
  }
  const visit = (path: string) => proxy(new NextRequest(`${ORIGIN}${path}`, { headers: { cookie: jar } }));
  const goesOn = (response: Response) => response.headers.get("x-middleware-next") === "1";
  const location = (response: Response) => new URL(response.headers.get("location")!, ORIGIN);
  const workspace = async () => (await import("../workspace")).getCurrentWorkspace();

  it("sends a visitor to its own sign-in page, never to Hub", async () => {
    const page = location(await visit("/profile"));
    expect(page.origin).toBe(ORIGIN);
    expect(page.pathname).toBe("/login");
    expect((await visit("/api/tailor/drafts")).status).toBe(401);
    for (const path of ["/", "/login", "/register", "/api/health"]) expect(goesOn(await visit(path)), path).toBe(true);
    expect(await workspace()).toBeNull();
  });

  it("does not accept a platform session", async () => {
    const { encode } = await import("next-auth/jwt");
    const name = "authjs.session-token";
    jar = `${name}=${await encode({ token: { sub: "someone", isActive: true, roles: ["admin"] }, secret: process.env.AUTH_SECRET ?? "s", salt: name })}`;
    expect(location(await visit("/profile")).pathname).toBe("/login");
  });

  it("opens the app only to approved accounts, for every other status", async () => {
    const { id } = await register();
    const closed = async (label: string) => {
      expect(location(await visit("/profile")).pathname, label).toBe("/access");
      expect((await visit("/api/tailor/drafts")).status, label).toBe(403);
      expect(await workspace(), label).toBeNull();
      for (const path of ["/access", "/account", "/api/account", "/api/data-rights"]) {
        expect(goesOn(await visit(path)), `${label} ${path}`).toBe(true);
      }
    };
    await closed("new");
    expect((await accounts.accounts().handleAccess(post("/api/access/request", { note: "Hello" }))).status).toBeLessThan(300);
    await closed("pending");
    await setStatus(id, "rejected");
    await closed("rejected");
    await setStatus(id, "approved");
    expect(goesOn(await visit("/profile"))).toBe(true);
    expect(await workspace()).not.toBeNull();
    await setStatus(id, "suspended");
    await closed("suspended");
    await setStatus(id, "approved");
    await setStatus(id, "revoked");
    await closed("revoked");
  });

  it("tells the administrators about a request, and lets only them decide", async () => {
    const admin = await register();
    await setStatus(admin.id, "approved");
    await makeAdmin(admin.email);
    const adminJar = jar;
    jar = "";
    mails.length = 0;
    const person = await register();
    mails.length = 0;
    await accounts.accounts().handleAccess(post("/api/access/request", {}));
    await vi.waitFor(() => expect(mails.map((m) => m.to)).toContain(admin.email));
    expect(mails[0]!.text).not.toContain(person.email);

    const approve = () => accounts.accounts().handleAccess(post("/api/access/admin/status", { userId: person.id, to: "approved", expected: "pending" }));
    expect((await approve()).status).toBe(403);
    expect(await accounts.accountMay(person.id, "workspace.use")).toBe(false);
    jar = adminJar;
    expect((await approve()).status).toBe(200);
    expect(await accounts.accountMay(person.id, "workspace.use")).toBe(true);
    expect(await accounts.accountMay(person.id, "app.manage")).toBe(false);
  });

  it("answers 404 for what only the platform's Admin asked, but keeps the totals", async () => {
    for (const path of ["/api/internal/user-activity", "/api/internal/user-activity/browse", "/api/internal/audit-events", "/api/internal/workspace-ai-budget"]) {
      expect((await visit(path)).status, path).toBe(404);
    }
    expect(goesOn(await visit("/api/internal/admin-summary"))).toBe(true);
  });

  it("gives an unapproved person their data, and deletes the account with everything in it", async () => {
    const { id, email } = await register();
    await setStatus(id, "approved");
    const ws = (await workspace())!;
    await db.targetJob.create({ data: { workspaceId: ws.id, sourceUrl: "https://jobs.example.test/1", title: "Baker", status: "FETCHED" } });
    await setStatus(id, "suspended");

    const rights = await import("../../app/api/data-rights/route");
    const exported = await rights.GET();
    expect(exported.status).toBe(200);
    const text = await exported.text();
    expect(text).toContain("Baker");
    expect(text).toContain(email);
    expect(text).not.toMatch(/token_hash|public_key/);

    const { DELETE } = await import("../../app/api/account/route");
    expect((await DELETE()).status).toBe(200);
    const left = await db.workspace.findUniqueOrThrow({ where: { id: ws.id }, include: { targetJobs: true } });
    expect(left).toMatchObject({ accountId: null, platformUserId: null, targetJobs: [] });
    const { pool } = accounts.accounts();
    expect((await pool.query("SELECT 1 FROM app_auth_users WHERE id = $1", [id])).rows).toEqual([]);
    expect((await pool.query("SELECT 1 FROM access_control_activations WHERE user_id = $1", [id])).rows).toEqual([]);
    expect(location(await visit("/profile")).pathname).toBe("/login");
    expect((await DELETE()).status).toBe(401);
    await db.workspace.delete({ where: { id: ws.id } });
  });

  it("keeps settings in its own database", async () => {
    const { setSetting } = await import("../settings");
    const { getPlatformSetting } = await import("../platform-settings");
    const key = "resumatch.aiMonthlyBudgetUsd";
    const by = randomUUID();
    await setSetting(key, null, by);
    expect(await getPlatformSetting(key, 20)).toBe(20);
    expect(await setSetting(key, 7.5, by)).toBe(true);
    expect(await getPlatformSetting(key, 20)).toBe(7.5);
    expect(await setSetting(key, -1, by)).toBe(false);
    expect(await setSetting(key, Number.NaN, by)).toBe(false);
    expect(await getPlatformSetting(key, 20)).toBe(7.5);
    await setSetting(key, null, by);
  });

  it("with room for one more call, lets exactly one of 20 parallel calls start", async () => {
    const { assertCanRunProviderCall, QuotaExceededError } = await import("../tailoring/ai/quota");
    const { releaseBudgetHold } = await import("../ai/budgetHold");
    const ws = await db.workspace.create({ data: { accountId: randomUUID() } });
    try {
      await db.aiUsageLedger.create({ data: { workspaceId: ws.id, kind: "tailor", provider: "fixture", model: "fixture-1", costUsd: 19.97 } });
      const ids = Array.from({ length: 20 }, () => randomUUID());
      const results = await Promise.allSettled(ids.map((id) => assertCanRunProviderCall(ws.id, "tailor", id)));
      const passed = ids.filter((_, i) => results[i]!.status === "fulfilled");
      expect(passed).toHaveLength(1);
      for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(QuotaExceededError);
      // A retry of the same call keeps its own hold; another call gets in once it is released.
      await assertCanRunProviderCall(ws.id, "tailor", passed[0]);
      await expect(assertCanRunProviderCall(ws.id, "tailor", randomUUID())).rejects.toBeInstanceOf(QuotaExceededError);
      await releaseBudgetHold(passed[0]!);
      await assertCanRunProviderCall(ws.id, "tailor", randomUUID());
    } finally {
      await db.workspace.delete({ where: { id: ws.id } });
    }
  });

  // Last: from here on, imports are new copies.
  it("gives the same answer from a second copy of the code, as Next.js makes for routes", async () => {
    const { id } = await register();
    await setStatus(id, "approved");
    vi.resetModules();
    const copy = await import("./index");
    expect(copy.accountMay).not.toBe(accounts.accountMay);
    expect(await copy.accountMay(id, "workspace.use")).toBe(true);
  });
});
