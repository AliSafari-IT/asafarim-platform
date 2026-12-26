import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { parseProfileContent } from "../profile/contract";

/**
 * #929 against a real database: add → confirm → use, revisions that keep
 * their lineage, stale edits, and workspace/job isolation. Guarded behind
 * RESUMATCH_TEST_DATABASE_URL like the other integration suites.
 */

const TEST_DB = process.env.RESUMATCH_TEST_DATABASE_URL;
if (TEST_DB) process.env.RESUMATCH_DATABASE_URL = TEST_DB;

vi.mock("../workspace", () => ({ recordAuditEvent: async () => undefined }));

const profile = parseProfileContent({
  headline: "Backend developer",
  skills: [{ name: "Node.js" }],
  experience: [{ title: "Backend developer", employer: "Acme", startedOn: "2021-03", summary: "Built APIs." }],
});

describe.skipIf(!TEST_DB)("background evidence store (#929)", () => {
  let db: import("../db/generated").PrismaClient;
  let store: typeof import("./store");
  const workspaceIds: string[] = [];
  let ws: string;
  let other: string;
  let job: string;
  let otherJob: string;

  async function workspaceWithJob(): Promise<[string, string]> {
    const w = await db.workspace.create({ data: { platformUserId: `evidence-test-${Date.now()}-${Math.random()}` } });
    workspaceIds.push(w.id);
    const j = await db.targetJob.create({
      data: { workspaceId: w.id, sourceUrl: "https://example.test/job", rawText: "Node.js role", status: "FETCHED" },
    });
    return [w.id, j.id];
  }

  beforeAll(async () => {
    db = (await import("../db/client")).getJobmatchDb();
    store = await import("./store");
    [ws, job] = await workspaceWithJob();
    otherJob = (await db.targetJob.create({ data: { workspaceId: ws, sourceUrl: "https://example.test/2", rawText: "x", status: "FETCHED" } })).id;
    [other] = await workspaceWithJob();
  });

  afterAll(async () => {
    if (db) await db.workspace.deleteMany({ where: { id: { in: workspaceIds } } });
  });

  const input = (detail: string, extra: Partial<import("./contract").EvidenceInput> = {}) => ({
    kind: "ACHIEVEMENT" as const,
    title: "Faster checkout",
    detail,
    experienceRef: null,
    ...extra,
  });

  it("uses only confirmed evidence for this job or background, never drafts, other jobs or other workspaces", async () => {
    const draft = await store.createEvidence(ws, input("Draft text."), { scope: "APPLICATION", targetJobId: job, confirm: false });
    const forJob = await store.createEvidence(ws, input("Cut checkout time by 30%."), { scope: "APPLICATION", targetJobId: job, confirm: true });
    const background = await store.createEvidence(ws, input("Ran the on-call rota.", { kind: "RESPONSIBILITY" }), {
      scope: "BACKGROUND",
      targetJobId: null,
      confirm: true,
    });
    const elsewhere = await store.createEvidence(ws, input("For the other job."), { scope: "APPLICATION", targetJobId: otherJob, confirm: true });
    const foreign = await store.createEvidence(other, input("Someone else's."), { scope: "BACKGROUND", targetJobId: null, confirm: true });
    for (const r of [draft, forJob, background, elsewhere, foreign]) expect(r.ok).toBe(true);

    const used = await store.loadGenerationEvidence(ws, job, profile);
    expect(used.revisionIds).toEqual([(forJob as { revisionId: string }).revisionId, (background as { revisionId: string }).revisionId]);

    // Add → confirm → use.
    const confirmed = await store.confirmEvidence(ws, (draft as { id: string }).id, (draft as { revisionId: string }).revisionId);
    expect(confirmed.ok).toBe(true);
    expect((await store.loadGenerationEvidence(ws, job, profile)).revisionIds).toContain((draft as { revisionId: string }).revisionId);

    // Another workspace cannot see, confirm, edit or delete it.
    expect((await store.listEvidence(other, job, profile)).map((v) => v.title)).toEqual(["Faster checkout"]);
    expect((await store.listEvidence(other, job, profile))[0]!.detail).toBe("Someone else's.");
    expect((await store.confirmEvidence(other, (draft as { id: string }).id, (draft as { revisionId: string }).revisionId)).ok).toBe(false);
    expect(await store.deleteEvidence(other, (forJob as { id: string }).id)).toBeNull();
    // Nor attach it to its job.
    expect(await store.createEvidence(other, input("x"), { scope: "APPLICATION", targetJobId: job, confirm: true })).toEqual({ ok: false, error: "job_not_found" });
  });

  it("an edit adds a revision, keeps the old one for lineage, and refuses a stale base", async () => {
    const created = await store.createEvidence(ws, input("First wording."), { scope: "BACKGROUND", targetJobId: null, confirm: true });
    if (!created.ok) throw new Error("create failed");
    const edited = await store.reviseEvidence(ws, created.id, { revisionId: created.revisionId, status: "CONFIRMED" }, input("Second wording."), {
      scope: "BACKGROUND",
      targetJobId: null,
      confirm: false,
    });
    if (!edited.ok) throw new Error("edit failed");
    expect(edited.revisionId).not.toBe(created.revisionId);

    const revisions = await db.candidateEvidenceRevision.findMany({ where: { evidenceId: created.id }, orderBy: { revisionNumber: "asc" } });
    expect(revisions.map((r) => [r.revisionNumber, r.detail, r.status])).toEqual([
      [1, "First wording.", "CONFIRMED"],
      [2, "Second wording.", "DRAFT"],
    ]);
    // The latest is a draft, so the item is not used until confirmed again.
    expect((await store.loadGenerationEvidence(ws, job, profile)).revisionIds).not.toContain(created.revisionId);
    expect((await store.loadGenerationEvidence(ws, job, profile)).revisionIds).not.toContain(edited.revisionId);

    // A save from a tab that still shows revision 1 is refused.
    const stale = await store.reviseEvidence(ws, created.id, { revisionId: created.revisionId, status: "CONFIRMED" }, input("Third."), { scope: "BACKGROUND", targetJobId: null, confirm: true });
    expect(stale).toEqual({ ok: false, error: "stale" });
    expect(await store.confirmEvidence(ws, created.id, created.revisionId)).toEqual({ ok: false, error: "stale" });
  });

  it("moves an item to background only when asked, and leaves out a role the profile no longer has", async () => {
    const created = await store.createEvidence(
      ws,
      input("Led the API migration.", { kind: "PROJECT", experienceRef: { title: "Backend developer", employer: "Acme", startedOn: "2021-03" } }),
      { scope: "APPLICATION", targetJobId: otherJob, confirm: true },
    );
    if (!created.ok) throw new Error("create failed");
    expect((await store.loadGenerationEvidence(ws, job, profile)).revisionIds).not.toContain(created.revisionId);

    const promoted = await store.reviseEvidence(
      ws,
      created.id,
      { revisionId: created.revisionId, status: "CONFIRMED" },
      input("Led the API migration.", { kind: "PROJECT", experienceRef: { title: "Backend developer", employer: "Acme", startedOn: "2021-03" } }),
      { scope: "BACKGROUND", targetJobId: null, confirm: true },
    );
    // A scope change adds a revision (same text), so a tab still showing the
    // old one is refused rather than silently moving it back.
    if (!promoted.ok) throw new Error("promote failed");
    expect(promoted.revisionId).not.toBe(created.revisionId);
    expect((await store.loadGenerationEvidence(ws, job, profile)).revisionIds).toContain(promoted.revisionId);
    const stale = await store.reviseEvidence(
      ws,
      created.id,
      { revisionId: created.revisionId, status: "CONFIRMED" },
      input("Led the API migration, edited in an old tab.", { kind: "PROJECT" }),
      { scope: "APPLICATION", targetJobId: otherJob, confirm: true },
    );
    expect(stale).toEqual({ ok: false, error: "stale" });

    const otherProfile = parseProfileContent({ headline: "x", experience: [{ title: "Designer", employer: "Elsewhere" }] });
    expect((await store.loadGenerationEvidence(ws, job, otherProfile)).revisionIds).not.toContain(promoted.revisionId);
    const view = (await store.listEvidence(ws, job, otherProfile)).find((v) => v.id === created.id);
    expect(view?.excludedBecause).toBe("experience_missing");
  });

  it("saving as draft always leaves the item unused, even when only the scope changed", async () => {
    const created = await store.createEvidence(ws, input("Only for the other job."), { scope: "APPLICATION", targetJobId: otherJob, confirm: true });
    if (!created.ok) throw new Error("create failed");
    const drafted = await store.reviseEvidence(ws, created.id, { revisionId: created.revisionId, status: "CONFIRMED" }, input("Only for the other job."), {
      scope: "BACKGROUND",
      targetJobId: null,
      confirm: false,
    });
    if (!drafted.ok) throw new Error("draft failed");
    const used = (await store.loadGenerationEvidence(ws, job, profile)).revisionIds;
    expect(used).not.toContain(drafted.revisionId);
    expect(used).not.toContain(created.revisionId);
    const latest = await db.candidateEvidenceRevision.findUniqueOrThrow({ where: { id: drafted.revisionId } });
    expect(latest.status).toBe("DRAFT");
  });

  it("lists items saved for other jobs too, so unfinished applications stay manageable", async () => {
    const created = await store.createEvidence(ws, input("Saved for a job never finished."), { scope: "APPLICATION", targetJobId: otherJob, confirm: false });
    if (!created.ok) throw new Error("create failed");
    const view = (await store.listEvidence(ws, job, profile)).find((v) => v.id === created.id);
    expect(view).toMatchObject({ targetJobId: otherJob, excludedBecause: "other_job" });
    // Never another workspace's.
    expect((await store.listEvidence(other, job, profile)).some((v) => v.id === created.id)).toBe(false);
  });

  /**
   * Runs two writes on one item so that both are waiting before either acts,
   * and `first` commits first: the test holds the item's row lock, starts
   * them one at a time, waits until Postgres reports each as blocked, then
   * lets go. Postgres serves waiters on a row in order.
   */
  async function inOrder<A, B>(evidenceId: string, first: () => Promise<A>, second: () => Promise<B>): Promise<[A, B]> {
    const waiting = async (count: number) => {
      const deadline = Date.now() + 10_000;
      for (;;) {
        const [row] = await db.$queryRaw<{ n: number }[]>`
          SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE 'SELECT id FROM candidate_evidence%FOR UPDATE'`;
        if (row!.n === count) return;
        if (Date.now() > deadline) throw new Error(`expected ${count} blocked writes, saw ${row!.n}`);
        await new Promise((r) => setTimeout(r, 10));
      }
    };
    const started = await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM candidate_evidence WHERE id = ${evidenceId} FOR UPDATE`;
        const a = first();
        a.catch(() => undefined);
        await waiting(1);
        const b = second();
        b.catch(() => undefined);
        await waiting(2);
        // Wrapped, so returning them does not wait for them here.
        return { a, b };
      },
      { timeout: 25_000 },
    );
    return Promise.all([started.a, started.b]);
  }

  // One tab moves a draft to background (a new revision); the other only
  // confirms the same text. Neither may act on a revision the other changed.
  async function draftToRace() {
    const created = await store.createEvidence(ws, input("Racing."), { scope: "APPLICATION", targetJobId: job, confirm: false });
    if (!created.ok) throw new Error("create failed");
    const base = { revisionId: created.revisionId, status: "DRAFT" as const };
    return {
      id: created.id,
      base,
      move: () => store.reviseEvidence(ws, created.id, base, input("Racing."), { scope: "BACKGROUND", targetJobId: null, confirm: false }),
      confirm: () => store.confirmEvidence(ws, created.id, created.revisionId),
      stored: () => db.candidateEvidence.findUniqueOrThrow({ where: { id: created.id }, include: { revisions: { orderBy: { revisionNumber: "asc" } } } }),
    };
  }

  it("edit and confirm racing on one draft, edit first: the confirm is stale", async () => {
    const race = await draftToRace();
    const [moved, confirmed] = await inOrder(race.id, race.move, race.confirm);
    expect(moved.ok).toBe(true);
    expect(confirmed).toEqual({ ok: false, error: "stale" });
    const stored = await race.stored();
    expect(stored.scope).toBe("BACKGROUND");
    expect(stored.revisions.map((r) => r.status)).toEqual(["DRAFT", "DRAFT"]);
  });

  it("edit and confirm racing on one draft, confirm first: the edit is stale", async () => {
    const race = await draftToRace();
    const [confirmed, moved] = await inOrder(race.id, race.confirm, race.move);
    expect(confirmed.ok).toBe(true);
    expect(moved).toEqual({ ok: false, error: "stale" });
    const stored = await race.stored();
    expect(stored.scope).toBe("APPLICATION");
    expect(stored.revisions.map((r) => r.status)).toEqual(["CONFIRMED"]);
  });

  it("an item confirmed first can be edited by someone who saw it confirmed", async () => {
    const race = await draftToRace();
    expect((await race.confirm()).ok).toBe(true);
    const seen = (await store.listEvidence(ws, job, profile)).find((v) => v.id === race.id)!;
    expect(seen).toMatchObject({ revisionId: race.base.revisionId, status: "CONFIRMED" });
    const edited = await store.reviseEvidence(ws, race.id, { revisionId: seen.revisionId, status: seen.status }, input("Edited after confirming."), {
      scope: "APPLICATION",
      targetJobId: job,
      confirm: true,
    });
    expect(edited.ok).toBe(true);
    expect((await race.stored()).revisions.map((r) => [r.detail, r.status])).toEqual([
      ["Racing.", "CONFIRMED"],
      ["Edited after confirming.", "CONFIRMED"],
    ]);
  });

  it("deleting an item removes every revision", async () => {
    const created = await store.createEvidence(ws, input("To delete."), { scope: "BACKGROUND", targetJobId: null, confirm: true });
    if (!created.ok) throw new Error("create failed");
    expect(await store.deleteEvidence(ws, created.id)).not.toBeNull();
    expect(await db.candidateEvidenceRevision.count({ where: { evidenceId: created.id } })).toBe(0);
  });
});
