import { describe, expect, it, vi } from "vitest";

import {
  ADMIN_SUMMARY_SCHEMA,
  type AdminSummary,
} from "@asafarim/admin-summary";
import { stationApps, type StationApp } from "./catalog";
import { fetchSummary, probeHealth } from "./probe";
import {
  attentionFor,
  attentionList,
  budgetPercent,
  totals,
  type AppStatus,
} from "./view";

const app: StationApp = {
  key: "rffm",
  name: "RFFM",
  glyph: "RF",
  url: "https://rffm.example",
  healthPath: "/api/health",
  summaryKeyVar: "KEY",
  costKey: "rffm",
};
const summary: AdminSummary = {
  schema: ADMIN_SUMMARY_SCHEMA,
  app: "rffm",
  version: "0.1.0",
  generatedAt: "2026-12-26T12:00:00Z",
  users: { total: 10, newLast7Days: 2, activeLast7Days: 3 },
  ai: null,
  attention: [
    {
      key: "jobs.failed",
      label: "Failed runs, 24 hours",
      count: 2,
      severity: "warning",
    },
  ],
  metrics: [],
};
const status = (over: Partial<AppStatus> = {}): AppStatus => ({
  app,
  health: { state: "up", latencyMs: 5 },
  summary: { state: "ok", summary },
  users: summary.users,
  ai: "none",
  ...over,
});
const answers = (body: unknown, init?: ResponseInit) =>
  vi.fn(async () => Response.json(body, init));
const usd = (n: number) => BigInt(n * 1_000_000);

describe("stationApps", () => {
  it("has the platform apps and those on their own domain, but no planned or Android ones", () => {
    const keys = stationApps().map((a) => a.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        "web",
        "hub",
        "resumatch",
        "testora",
        "rffm",
        "os",
        "devtools",
      ])
    );
    expect(keys).not.toContain("content-generator");
    expect(keys).not.toContain("breinhap");
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("probeHealth", () => {
  it("reads the answers the apps give", async () => {
    expect((await probeHealth(app, answers({ status: "ok" }))).state).toBe(
      "up"
    );
    expect((await probeHealth(app, answers({ ok: true }))).state).toBe("up");
    expect(
      (await probeHealth(app, answers({ status: "degraded" }))).state
    ).toBe("degraded");
    expect(
      (await probeHealth(app, answers({ ok: false }, { status: 503 }))).state
    ).toBe("degraded");
    expect((await probeHealth(app, answers({}, { status: 502 }))).state).toBe(
      "down"
    );
    expect(
      (
        await probeHealth(
          app,
          vi.fn(async () => new Response("<html>"))
        )
      ).state
    ).toBe("up");
  });

  it("reports an app that can't be reached", async () => {
    const health = await probeHealth(
      app,
      vi.fn().mockRejectedValue(new TypeError("fetch failed"))
    );
    expect(health).toMatchObject({
      state: "down",
      problem: "can't be reached",
    });
  });
});

describe("fetchSummary", () => {
  it("sends the app's own key and follows no redirect", async () => {
    const fetchImpl = answers(summary);
    expect(await fetchSummary(app, { KEY: "secret" }, fetchImpl)).toEqual({
      state: "ok",
      summary,
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      URL,
      RequestInit,
    ];
    expect(url.href).toBe("https://rffm.example/api/internal/admin-summary");
    expect(init).toMatchObject({
      headers: { authorization: "Bearer secret" },
      redirect: "error",
    });
  });

  it("asks nothing without a key or an endpoint", async () => {
    const fetchImpl = answers(summary);
    expect(await fetchSummary(app, {}, fetchImpl)).toEqual({
      state: "no_key",
      variable: "KEY",
    });
    expect(
      await fetchSummary({ ...app, summaryKeyVar: undefined }, {}, fetchImpl)
    ).toEqual({ state: "not_built" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses personal data, another app's totals and errors", async () => {
    const env = { KEY: "secret" };
    for (const response of [
      answers({ ...summary, emails: ["a@example.com"] }),
      answers({ ...summary, app: "resumatch" }),
      answers({}, { status: 404 }),
      answers({}, { status: 503 }),
      vi.fn(async () => new Response("<html>")),
    ])
      expect((await fetchSummary(app, env, response)).state).toBe("failed");
  });
});

describe("attention", () => {
  it("shows what the app reports", () => {
    expect(attentionFor(status()).map((i) => i.text)).toEqual([
      "Failed runs, 24 hours: 2",
    ]);
  });

  it("doesn't report missing totals of an app that is down, or that isn't connected", () => {
    const failed = { state: "failed", problem: "no answer in time" } as const;
    const down = status({
      summary: failed,
      health: { state: "down", problem: "x", latencyMs: null },
    });
    expect(attentionFor(down).map((i) => i.id)).toEqual(["rffm:health"]);
    expect(attentionFor(status({ summary: failed })).map((i) => i.id)).toEqual([
      "rffm:summary",
    ]);
    expect(attentionFor(status({ summary: { state: "not_built" } }))).toEqual(
      []
    );
  });

  it("warns from 80% of a budget and is urgent when it is spent", () => {
    const spent = (n: number) =>
      attentionFor(
        status({
          summary: { state: "not_built" },
          ai: { micros: usd(n), unpricedCalls: 0, budgetMicros: usd(10) },
        })
      ).map((i) => i.severity);
    expect(spent(7)).toEqual([]);
    expect(spent(8)).toEqual(["warning"]);
    expect(spent(10)).toEqual(["danger"]);
    expect(
      budgetPercent({
        micros: usd(0),
        unpricedCalls: 0,
        budgetMicros: BigInt(0),
      })
    ).toBe(100);
    expect(
      budgetPercent({ micros: usd(5), unpricedCalls: 0, budgetMicros: null })
    ).toBeNull();
  });

  it("puts urgent items first", () => {
    const down = status({
      health: { state: "down", problem: "x", latencyMs: null },
    });
    expect(attentionList([status(), down]).map((i) => i.severity)).toEqual([
      "danger",
      "warning",
      "warning",
    ]);
  });
});

it("adds up only what is reported", () => {
  const ai = { micros: usd(3), unpricedCalls: 0, budgetMicros: null };
  expect(
    totals([status({ ai }), status({ users: null, ai: "unknown" })])
  ).toEqual({
    up: 2,
    watched: 2,
    accounts: 10,
    newLast7Days: 2,
    reportingUsers: 1,
    aiMicros: usd(3),
    reportingAi: 1,
  });
});
