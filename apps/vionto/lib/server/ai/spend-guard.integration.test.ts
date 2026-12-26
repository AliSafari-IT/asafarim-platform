import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Vionto's spend and render limits against a real platform database, because
 * the guarantee is about concurrent transactions. Same guard as
 * cost-ledger.integration.test.ts:
 *
 *   VIONTO_TEST_DATABASE_URL=postgresql://…/asafarim_vionto_test \
 *     pnpm --filter vionto exec vitest run lib/server/ai/spend-guard.integration.test.ts
 */

const TEST_DB = process.env.VIONTO_TEST_DATABASE_URL;
if (TEST_DB) process.env.DATABASE_URL = TEST_DB;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/server/auth", async (original) => ({
  ...(await original<typeof import("@/lib/server/auth")>()),
  getAuthedUser: async () => ({ id: session.userId, email: "t@example.test", roles: [] }),
}));
const queue = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock("@/lib/server/queue", async (original) => ({
  ...(await original<typeof import("@/lib/server/queue")>()),
  getRenderQueue: () => queue,
}));
vi.mock("@asafarim/auth", () => ({ auth: async () => null, parseUserAgent: () => ({}) }));

describe.skipIf(!TEST_DB)("Vionto limits", () => {
  let prisma: typeof import("@asafarim/db").prisma;
  let guard: typeof import("./spend-guard");
  let ledger: typeof import("./cost-ledger");
  let userId: string;
  let projectId: string;
  // A month of its own, so rows from other suites can't count.
  const now = new Date("2031-05-20T12:00:00Z");
  const reserve = (amountMicros: number, id?: string) =>
    guard.reserveAiSpend({ userId, operation: "story", amountMicros, id, now });

  async function set(key: string, value: unknown) {
    await prisma.platformSetting.upsert({
      where: { key },
      create: { key, value: value as never },
      update: { value: value as never },
    });
  }
  const event = (over: Partial<Parameters<typeof ledger.recordViontoCost>[0]> = {}) =>
    ledger.recordViontoCost({
      userId, operation: "tts", subjectType: "user", subjectId: userId, provider: "openai", responseModel: "tts-1-hd",
      usage: [{ bucket: "tts_output", unit: "characters", quantity: 100_000 }], // $3
      credentialSource: "platform", occurredAt: now, ...over,
    });

  beforeAll(async () => {
    ({ prisma } = await import("@asafarim/db"));
    guard = await import("./spend-guard");
    ledger = await import("./cost-ledger");
  });

  beforeEach(async () => {
    const user = await prisma.user.create({ data: { email: `limits-${crypto.randomUUID()}@example.test` } });
    await prisma.user.deleteMany({ where: { email: { startsWith: "limits-" }, id: { not: user.id } } });
    userId = session.userId = user.id;
    projectId = (await prisma.viontoProject.create({ data: { userId, title: "Limits" } })).id;
    await prisma.viontoAiSpendHold.deleteMany();
    await set(guard.VIONTO_AI_ENABLED_KEY, true);
    await set(guard.VIONTO_AI_MONTHLY_BUDGET_KEY, 10);
    await set(guard.VIONTO_AI_USER_BUDGET_KEY, 10);
    await set(guard.VIONTO_MAX_ACTIVE_RENDERS_KEY, 2);
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.user.deleteMany({ where: { email: { startsWith: "limits-" } } });
    await prisma.viontoAiSpendHold.deleteMany();
    await prisma.platformSetting.deleteMany({ where: { key: { startsWith: "vionto." } } });
  });

  it("lets exactly one of twenty parallel requests take the last of the budget", async () => {
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => reserve(6_000_000)));
    const refused = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(results.length - refused.length).toBe(1);
    expect(new Set(refused.map((r) => r.reason.reason))).toEqual(new Set(["budget"]));
  }, 30_000);

  it("counts recorded spend, but not a person's own key or another month", async () => {
    await event(); // $3
    await event({ credentialSource: "user_byok" });
    await event({ occurredAt: new Date("2031-04-30T23:59:59Z") });
    await expect(reserve(7_000_001)).rejects.toMatchObject({ reason: "budget" });
    await reserve(7_000_000);
  });

  it("lets one person use only their own share", async () => {
    await set(guard.VIONTO_AI_USER_BUDGET_KEY, 5);
    await event(); // $3
    await expect(reserve(2_000_001)).rejects.toMatchObject({ reason: "user_budget" });
    await reserve(2_000_000);
    await expect(guard.assertAiSpendAvailable({ userId, amountMicros: 1 }, now)).rejects.toMatchObject({ reason: "user_budget" });
    await guard.reserveAiSpend({ userId: "somebody-else", operation: "story", amountMicros: 5_000_000, now });
    await expect(guard.reserveAiSpend({ userId: "a-third", operation: "story", amountMicros: 1, now }))
      .rejects.toMatchObject({ reason: "budget" });
  });

  it("counts a call without a known price instead of treating it as free", async () => {
    const { written } = await event({ provider: "elevenlabs", responseModel: "eleven_multilingual_v2" });
    expect(written).toBe(true);
    await expect(reserve(1)).rejects.toMatchObject({ reason: "budget" });
  });

  it("stops at budget 0 and when switched off", async () => {
    await set(guard.VIONTO_AI_MONTHLY_BUDGET_KEY, 0);
    await expect(reserve(1)).rejects.toMatchObject({ reason: "budget" });
    await set(guard.VIONTO_AI_MONTHLY_BUDGET_KEY, 10);
    await set(guard.VIONTO_AI_ENABLED_KEY, false);
    await expect(reserve(1)).rejects.toMatchObject({ reason: "disabled" });
  });

  it("releases after success or a failed call, and keeps the hold when the ledger write failed", async () => {
    const input = { userId, operation: "tts", amountMicros: 1_000 };
    const holds = () => prisma.viontoAiSpendHold.count();
    await guard.withAiSpend(input, async (recorded) => recorded({ written: true }));
    await expect(guard.withAiSpend(input, async () => { throw new Error("provider down"); })).rejects.toThrow("provider down");
    expect(await holds()).toBe(0);
    await guard.withAiSpend(input, async (recorded) => recorded({ written: false }));
    expect(await holds()).toBe(1);
  });

  it("keeps a clip's money counted when the clip is deleted before it finishes", async () => {
    await reserve(6_000_000, guard.clipHoldId("deleted-clip"));
    await guard.settleClipSpend("deleted-clip", "vionto:ai_motion_clip:deleted-clip");
    await expect(reserve(6_000_000)).rejects.toMatchObject({ reason: "budget" });
  });

  it("makes no provider call over budget, on any route that pays for one", async () => {
    await set(guard.VIONTO_AI_MONTHLY_BUDGET_KEY, 0);
    vi.stubEnv("OPENAI_API_KEY", "test");
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    vi.stubEnv("FAL_KEY", "test");
    const provider = vi.fn(async () => { throw new Error("a provider was called"); });
    vi.stubGlobal("fetch", provider);
    try {
      const asset = await prisma.viontoAsset.create({
        data: { projectId, userId, type: "source_image", storageKey: "k.jpg", orderIndex: 0 } as never,
      });
      const script = await prisma.viontoScript.create({
        data: { projectId, userId, narrationText: "Hello", promptVersion: "t", provider: "openai", model: "m" },
      });
      await prisma.viontoAudioTrack.create({ data: { projectId, userId, type: "narration", voiceId: "alloy" } as never });
      const post = (body: unknown) => new Request("http://test/", { method: "POST", body: JSON.stringify(body) });

      const responses = {
        story: await (await import("@/app/api/story/generate/route")).POST(post({ projectId })),
        regenerate: await (await import("@/app/api/story/[scriptId]/regenerate/route")).POST(post({}), {
          params: Promise.resolve({ scriptId: script.id }),
        }),
        preview: await (await import("@/app/api/audio/preview/route")).POST(post({ text: "Hi", voiceId: "alloy" })),
        clips: await (await import("@/app/api/projects/[projectId]/ai-clips/route")).POST(
          post({ items: [{ assetId: asset.id }], prompt: "move" }),
          { params: Promise.resolve({ projectId }) },
        ),
        render: await (await import("@/app/api/render/route")).POST(post({ projectId })),
      };
      for (const [route, res] of Object.entries(responses)) {
        expect({ route, status: res.status, ...(await res.json()) }).toMatchObject({ route, status: 503, code: "budget" });
      }
      expect(provider).not.toHaveBeenCalled();
      expect(await prisma.viontoAiSpendHold.count()).toBe(0);
      expect(await prisma.viontoAiClip.count({ where: { projectId } })).toBe(0);
      expect(await prisma.viontoRenderJob.count({ where: { userId } })).toBe(0);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  }, 30_000);

  it("refuses when the settings can't be read, instead of assuming AI is on", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const read = vi.spyOn(prisma.platformSetting, "findUnique").mockRejectedValue(new Error("db hiccup"));
    try {
      await expect(reserve(1)).rejects.toMatchObject({ reason: "unavailable" });
    } finally {
      read.mockRestore();
      log.mockRestore();
    }
  });

  describe("clip submission", () => {
    const submit = async (provider: "fal" | "kling", images = 1) => {
      const items = [];
      for (let orderIndex = 0; orderIndex < images; orderIndex++) {
        const asset = await prisma.viontoAsset.create({
          data: { projectId, userId, type: "source_image", storageKey: "k.jpg", orderIndex } as never,
        });
        items.push({ assetId: asset.id });
      }
      return (await import("@/app/api/projects/[projectId]/ai-clips/route")).POST(
        new Request("http://test/", { method: "POST", body: JSON.stringify({ provider, items, prompt: "move" }) }),
        { params: Promise.resolve({ projectId }) },
      );
    };
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });

    it("counts Kling against the budget even for someone who saved their own key", async () => {
      const credentials = await import("@/lib/server/ai/credentials");
      vi.spyOn(credentials, "resolveProviderCredential").mockResolvedValue({ source: "user", apiKey: "own" } as never);
      const provider = vi.fn();
      vi.stubGlobal("fetch", provider);
      await set(guard.VIONTO_AI_MONTHLY_BUDGET_KEY, 0);
      const res = await submit("kling");
      expect(await res.json()).toMatchObject({ code: "budget" });
      expect(provider).not.toHaveBeenCalled();
    });

    it("gives the whole batch's money back when nothing could be submitted", async () => {
      vi.stubEnv("FAL_KEY", "test");
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(prisma.viontoAiClip, "create").mockRejectedValue(new Error("project was deleted"));
      expect((await submit("fal", 2)).status).toBe(500);
      expect(await prisma.viontoAiSpendHold.count()).toBe(0);
    });

    it("keeps a clip's hold and charge in one month when the month ends in between", async () => {
      vi.stubEnv("FAL_KEY", "test");
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-05-31T23:59:59.900Z") });
      const reserveSpend = guard.reserveAiSpend;
      vi.spyOn(guard, "reserveAiSpend").mockImplementation(async (input) => {
        const id = await reserveSpend(input);
        vi.setSystemTime(new Date("2031-06-01T00:00:00.100Z"));
        return id;
      });
      let holds: Date[] = [];
      const create = vi.spyOn(prisma.viontoAiClip, "create").mockImplementation((async () => {
        holds = (await prisma.viontoAiSpendHold.findMany()).map((hold) => hold.createdAt);
        throw new Error("far enough");
      }) as never);
      await submit("fal", 2);
      const { createdAt } = create.mock.calls[0][0].data;
      expect(createdAt).toEqual(new Date("2031-05-31T23:59:59.900Z"));
      expect(holds).toEqual([createdAt, createdAt]);
    });
  });

  it("does not count a retry that never reached the queue as an active render", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = await prisma.viontoRenderJob.create({ data: { projectId, userId, state: "failed" } });
    queue.add.mockRejectedValueOnce(new Error("no Redis"));
    const { POST } = await import("@/app/api/render/[jobId]/retry/route");
    const res = await POST(new Request("http://test/", { method: "POST" }), { params: Promise.resolve({ jobId: failed.id }) });
    expect(res.status).toBe(500);
    expect(await prisma.viontoRenderJob.count({ where: { userId, state: "queued" } })).toBe(0);
    log.mockRestore();
  });

  it("limits one person's unfinished renders, even in parallel, and ignores finished and stuck ones", async () => {
    const data = { projectId, userId, state: "queued" };
    const old = new Date(Date.now() - guard.STALE_RENDER_MS - 60_000);
    await prisma.viontoRenderJob.createMany({
      data: [{ ...data, state: "completed" }, { ...data, state: "running", updatedAt: old }],
    });
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => guard.createRenderJobWithinLimit(data)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.reason).toBe("active_renders");
  }, 30_000);
});
