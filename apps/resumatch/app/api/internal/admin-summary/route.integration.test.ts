import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AdminSummarySchema } from "@asafarim/admin-summary";

/** Runs against a real, throwaway database (RESUMATCH_TEST_DATABASE_URL), like the other integration tests here. */
const TEST_DB = process.env.RESUMATCH_TEST_DATABASE_URL;
if (TEST_DB) process.env.RESUMATCH_DATABASE_URL = TEST_DB;

const KEY = "summary-key-".repeat(4);
const DAY_MS = 86_400_000;

describe.skipIf(!TEST_DB)("GET /api/internal/admin-summary", () => {
  let db: import("../../../../lib/db/generated").PrismaClient;
  let GET: typeof import("./route").GET;
  const ids: string[] = [];
  const read = async (authorization = `Bearer ${KEY}`) =>
    GET(
      new Request("http://localhost/api/internal/admin-summary", {
        headers: { authorization },
      })
    );
  const summary = async () =>
    AdminSummarySchema.parse(await (await read()).json());

  beforeAll(async () => {
    vi.stubEnv("RESUMATCH_ADMIN_SUMMARY_KEY", KEY);
    ({ GET } = await import("./route"));
    db = (await import("../../../../lib/db/client")).getJobmatchDb();
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await db.aiCallOutcome.deleteMany({ where: { workspaceId: { in: ids } } });
    await db.workspace.deleteMany({ where: { id: { in: ids } } });
  });

  it("is 404 without the key", async () => {
    expect((await read("Bearer wrong")).status).toBe(404);
    vi.stubEnv("RESUMATCH_ADMIN_SUMMARY_KEY", "");
    expect((await read("Bearer ")).status).toBe(404);
    vi.stubEnv("RESUMATCH_ADMIN_SUMMARY_KEY", KEY);
  });

  it("counts people, activity and failures", async () => {
    const before = await summary();
    const old = new Date(Date.now() - 30 * DAY_MS);
    for (const [name, createdAt] of [
      ["new", new Date()],
      ["old", old],
      ["idle", old],
    ] as const) {
      const { id } = await db.workspace.create({
        data: { platformUserId: `summary-${name}-${Date.now()}`, createdAt },
        select: { id: true },
      });
      ids.push(id);
    }
    const [fresh, returning, idle] = ids as [string, string, string];
    await db.auditEvent.createMany({
      data: [
        { workspaceId: fresh, action: "workspace.created" },
        { workspaceId: fresh, action: "document.uploaded" },
        { workspaceId: returning, action: "tailoring.created" },
        // Written by ResuMatch itself or by an operator.
        { workspaceId: idle, action: "document.retention.expired" },
        { workspaceId: idle, action: "workspace.ai_budget.set" },
      ],
    });
    await db.aiCallOutcome.createMany({
      data: ["success", "exhausted", "budget_refused"].map((outcome) => ({
        workspaceId: fresh,
        kind: "tailor",
        outcome,
        attempts: 1,
        degraded: false,
      })),
    });

    const after = await summary();
    expect(after.users.total - before.users.total).toBe(3);
    expect(after.users.newLast7Days - before.users.newLast7Days).toBe(1);
    expect(after.users.activeLast7Days! - before.users.activeLast7Days!).toBe(
      2
    );
    const count = (s: typeof after, key: string) =>
      s.attention.find((a) => a.key === key)?.count ?? 0;
    expect(
      count(after, "ai_calls.failed") - count(before, "ai_calls.failed")
    ).toBe(1);
    expect(
      count(after, "ai_calls.refused") - count(before, "ai_calls.refused")
    ).toBe(1);
    // Nothing that points at a person.
    const text = JSON.stringify(after);
    for (const id of ids) expect(text).not.toContain(id);
  });
});
