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
/** Storage keys whose delete fails, to test the retry. */
const stuck = new Set<string>();
/** Runs once, just before the bytes of an upload are stored. */
let beforeStoring: ((key: string) => Promise<void>) | null = null;
vi.mock("../documents/storage", async (original) => {
  const real = await original<typeof import("../documents/storage")>();
  return { ...real, deleteDocumentBytes: async (key: string) => (stuck.has(key) ? false : real.deleteDocumentBytes(key)),
    putDocumentBytes: async (...args: Parameters<typeof real.putDocumentBytes>) => {
      const hook = beforeStoring;
      beforeStoring = null;
      await hook?.(args[0]);
      return real.putDocumentBytes(...args);
    },
  };
});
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
    expect(await db.workspace.findUnique({ where: { id: ws.id } })).toBeNull();
    expect(await db.targetJob.count({ where: { workspaceId: ws.id } })).toBe(0);
    const { pool } = accounts.accounts();
    expect((await pool.query("SELECT 1 FROM app_auth_users WHERE id = $1", [id])).rows).toEqual([]);
    expect((await pool.query("SELECT 1 FROM access_control_activations WHERE user_id = $1", [id])).rows).toEqual([]);
    expect(location(await visit("/profile")).pathname).toBe("/login");
    expect((await DELETE()).status).toBe(401);
  });

  it("deletes the account only once every stored file is gone, and keeps the record and the costs", async () => {
    const { id } = await register();
    await setStatus(id, "approved");
    const ws = (await workspace())!;
    const key = `test/${ws.id}`;
    const subject = `cost-${ws.id}`;
    await db.aiUsageLedger.create({ data: { workspaceId: ws.id, kind: "tailor", provider: "fixture", model: subject, costUsd: 0.4 } });
    const job = await db.targetJob.create({ data: { workspaceId: ws.id, sourceUrl: "https://jobs.example.test/1", title: "Baker", status: "FETCHED" } });
    const application = await db.application.create({ data: { workspaceId: ws.id, targetJobId: job.id } });
    const event = await db.applicationEvent.create({ data: { workspaceId: ws.id, applicationId: application.id, kind: "NOTE", occurredAt: new Date(), timeZone: "UTC", idempotencyKey: ws.id } });
    await db.applicationEventAttachment.create({
      data: { workspaceId: ws.id, eventId: event.id, kind: "PDF", contentType: "application/pdf", filename: "a.pdf", byteSize: 1, contentHash: "h", storageKey: key },
    });
    const { DELETE } = await import("../../app/api/account/route");
    stuck.add(key);
    for (let i = 0; i < 2; i += 1) {
      expect((await DELETE()).status).toBe(207);
      expect(await db.pendingObjectDeletion.findMany({ where: { workspaceId: ws.id }, select: { storageKey: true } })).toEqual([{ storageKey: key }]);
    }
    stuck.clear();
    expect((await DELETE()).status).toBe(200);
    expect(await db.pendingObjectDeletion.count({ where: { storageKey: key } })).toBe(0);

    const { workspaceId } = await db.aiUsageLedger.findFirstOrThrow({ where: { model: subject } });
    expect(workspaceId).not.toBe(ws.id);
    const record = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, include: { auditEvents: true } });
    expect(record).toMatchObject({ accountId: null, platformUserId: null });
    expect(record.auditEvents.map((e) => e.action)).toContain("datarights.erased");
    await db.workspace.delete({ where: { id: workspaceId } });
  });

  it("does not close a workspace that got a file meanwhile, and refuses later writes to a closed one", async () => {
    const { closeErasedWorkspace } = await import("../profile/dataRights");
    const ws = await db.workspace.create({ data: { accountId: randomUUID() } });
    const upload = () =>
      db.candidateDocument.create({
        data: { workspaceId: ws.id, storageKey: randomUUID(), originalFilename: "cv.pdf", contentType: "application/pdf", byteSize: 1, contentHash: "h", status: "UPLOADED", retainUntil: new Date() },
      });
    const { id } = await upload();
    expect(await closeErasedWorkspace(ws.id)).toBe(false);
    await db.candidateDocument.delete({ where: { id } });
    // At the same moment: either the file is seen, or it is refused. Never both gone and saved.
    const [closed, uploaded] = await Promise.allSettled([closeErasedWorkspace(ws.id), upload()]);
    const kept = await db.candidateDocument.count({ where: { workspaceId: ws.id } });
    expect(closed).toEqual({ status: "fulfilled", value: uploaded.status === "rejected" });
    expect(kept).toBe(uploaded.status === "fulfilled" ? 1 : 0);
    await db.candidateDocument.deleteMany({ where: { workspaceId: ws.id } });
    if (kept) expect(await closeErasedWorkspace(ws.id)).toBe(true);
    await expect(upload()).rejects.toThrow();
  });

  it("never loses a file that was uploaded while its account was deleted, not even when deleting it fails", async () => {
    const { id } = await register();
    await setStatus(id, "approved");
    const ws = (await workspace())!;
    const { DELETE } = await import("../../app/api/account/route");
    const { uploadDocument } = await import("../documents/service");
    const { maybeSweepPersonalization, resetOpportunisticSweepForTests } = await import("../privacy/retention");
    /** The hourly sweep: the one that really runs in production. */
    const sweep = async () => {
      resetOpportunisticSweepForTests();
      await maybeSweepPersonalization();
    };
    const { readDocumentBytes } = await import("../documents/storage");
    let key = "";
    beforeStoring = async (storageKey) => {
      key = storageKey;
      expect((await DELETE()).status).toBe(200);
      stuck.add(key);
    };
    const pdf = new TextEncoder().encode("%PDF-1.4\n%%EOF\n");
    const upload = () => uploadDocument(ws.id, pdf, "application/pdf", "cv.pdf");
    const noted = () => db.pendingObjectDeletion.count({ where: { storageKey: key } });
    const due = () => db.pendingObjectDeletion.updateMany({ where: { storageKey: key }, data: { dueAt: new Date(0) } });
    expect(await upload()).toMatchObject({ ok: false });
    expect(await readDocumentBytes(key)).not.toBeNull();
    await due();
    await sweep();
    expect(await noted()).toBe(1);
    stuck.clear();
    // Not before its time: an upload may still be saving its row.
    await sweep();
    expect(await readDocumentBytes(key)).not.toBeNull();
    await due();
    await sweep();
    expect(await noted()).toBe(0);
    expect(await readDocumentBytes(key)).toBeNull();
  });

  it("knows about a file before storing it, and never sweeps away one that is in use", async () => {
    const { uploadDocument } = await import("../documents/service");
    const { sweepPendingDeletes } = await import("../documents/pendingDeletes");
    const { readDocumentBytes } = await import("../documents/storage");
    const ws = await db.workspace.create({ data: { accountId: randomUUID() } });
    let key = "";
    beforeStoring = async (storageKey) => {
      key = storageKey;
      // Whatever goes wrong from here on, the file can be found.
      expect(await db.pendingObjectDeletion.count({ where: { storageKey } })).toBe(1);
    };
    expect(await uploadDocument(ws.id, new TextEncoder().encode("%PDF-1.4\n%%EOF\n"), "application/pdf", "cv.pdf")).toMatchObject({ ok: true });
    await db.pendingObjectDeletion.updateMany({ where: { storageKey: key }, data: { dueAt: new Date(0) } });
    await sweepPendingDeletes();
    expect(await db.pendingObjectDeletion.count({ where: { storageKey: key } })).toBe(0);
    expect(await readDocumentBytes(key)).not.toBeNull();
    const { eraseWorkspaceData } = await import("../profile/dataRights");
    await eraseWorkspaceData(ws.id);
    expect(await readDocumentBytes(key)).toBeNull();
    await db.workspace.delete({ where: { id: ws.id } });
  });

  it("refuses to store an access request whose account was deleted meanwhile", async () => {
    const { id } = await register();
    const { auth, pool, handleAccess } = accounts.accounts();
    // The request knows who asks; then the account goes, before it writes.
    const known = await auth.userFromRequest(post("/api/access/request", {}));
    const who = vi.spyOn(auth, "userFromRequest").mockResolvedValue(known);
    let deleted = false;
    const late = vi.spyOn(pool, "connect").mockImplementation((async () => {
      late.mockRestore();
      deleted = true;
      await accounts.deleteAccount(id);
      return pool.connect();
    }) as never);
    const response = await handleAccess(post("/api/access/request", { message: "please" }));
    who.mockRestore();
    expect(deleted).toBe(true);
    expect(response.ok).toBe(false);
    for (const table of ["access_control_activations", "access_control_history"]) {
      expect((await pool.query(`SELECT 1 FROM ${table} WHERE user_id = $1`, [id])).rows, table).toEqual([]);
    }
  });

  it("keeps no access record without its account, nor the id of a deleted administrator", async () => {
    const { postgresStores } = await import("@asafarim/access-control/postgres");
    const { pool } = accounts.accounts();
    const person = await register();
    jar = "";
    mails.length = 0;
    const admin = await register();
    await postgresStores(pool).activation.change({ userId: person.id, to: "approved", actorId: admin.id, reason: null, now: new Date() });
    // Not even when the code that erases them did not run.
    await expect(pool.query("DELETE FROM app_auth_users WHERE id = $1", [admin.id])).rejects.toThrow(/foreign key/);
    await accounts.deleteAccount(admin.id);
    const history = () => pool.query("SELECT actor_id FROM access_control_history WHERE user_id = $1", [person.id]);
    expect((await history()).rows).toEqual([{ actor_id: "erased" }]);
    await pool.query("DELETE FROM app_auth_users WHERE id = $1", [person.id]);
    expect((await history()).rows).toEqual([]);
    expect((await pool.query("SELECT 1 FROM access_control_activations WHERE user_id = $1", [person.id])).rows).toEqual([]);
  });

  it("does not say somebody is signed out when the server could not do it", async () => {
    await register();
    const { signOutHere } = await import("./session");
    const spy = vi.spyOn(accounts.accounts().auth, "handle").mockResolvedValue(Response.json({}, { status: 503 }));
    await expect(signOutHere()).rejects.toThrow("Signing out failed (503)");
    spy.mockRestore();
  });

  it("does not call a session ended when it could not be looked up", async () => {
    await register();
    const { auth, pool } = accounts.accounts();
    const { signOutHere } = await import("./session");
    // As after a restart: nothing remembered about this session.
    const query = vi.spyOn(pool, "query").mockRejectedValue(new Error("database down") as never);
    for (const everywhere of [false, true]) {
      expect((await auth.handle(post("/api/auth/logout", { everywhere }))).status).toBe(503);
    }
    await expect(signOutHere()).rejects.toThrow("Signing out failed (503)");
    query.mockRestore();
    expect(await auth.userFromRequest(post("/", {}))).not.toBeNull();
    expect((await auth.handle(post("/api/auth/logout", {}))).status).toBe(200);
    // Really ended now, and only that is a 401.
    expect((await auth.handle(post("/api/auth/logout", {}))).status).toBe(401);
  });

  it("keeps settings in its own database", async () => {
    const { saveSettings } = await import("../settings");
    const { getPlatformSetting } = await import("../platform-settings");
    const key = "resumatch.aiMonthlyBudgetUsd";
    const by = randomUUID();
    await saveSettings({ [key]: null }, by);
    expect(await getPlatformSetting(key, 20)).toBe(20);
    expect(await saveSettings({ [key]: 7.5 }, by)).toBe(true);
    expect(await getPlatformSetting(key, 20)).toBe(7.5);
    for (const wrong of [{ [key]: -1 }, { [key]: Number.NaN }, { [key]: 9, "resumatch.ai.openaiModel": "gpt 4" }]) {
      expect(await saveSettings(wrong, by)).toBe(false);
    }
    expect(await getPlatformSetting(key, 20)).toBe(7.5);
    await saveSettings({ [key]: null }, by);
  });

  it("with room for one more call, lets exactly one of 20 parallel calls start", async () => {
    const { assertCanRunProviderCall, QuotaExceededError } = await import("../tailoring/ai/quota");
    const { releaseBudgetHold } = await import("../ai/budgetHold");
    const hold = (id: string = randomUUID()) => ({ id, amountMicros: 50_000n });
    const ws = await db.workspace.create({ data: { accountId: randomUUID() } });
    try {
      await db.aiUsageLedger.create({ data: { workspaceId: ws.id, kind: "tailor", provider: "fixture", model: "fixture-1", costUsd: 19.97 } });
      const ids = Array.from({ length: 20 }, () => randomUUID());
      const results = await Promise.allSettled(ids.map((id) => assertCanRunProviderCall(ws.id, "tailor", hold(id))));
      const passed = ids.filter((_, i) => results[i]!.status === "fulfilled");
      expect(passed).toHaveLength(1);
      for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(QuotaExceededError);
      // A retry of the same call keeps its own hold; another call gets in once it is released.
      await assertCanRunProviderCall(ws.id, "tailor", hold(passed[0]));
      await expect(assertCanRunProviderCall(ws.id, "tailor", hold())).rejects.toBeInstanceOf(QuotaExceededError);
      await releaseBudgetHold(passed[0]!);
      await assertCanRunProviderCall(ws.id, "tailor", hold());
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
