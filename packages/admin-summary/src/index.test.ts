import { describe, expect, it } from "vitest";
import {
  ADMIN_SUMMARY_SCHEMA,
  AdminSummarySchema,
  type AdminSummary,
} from "./index";
import { mayReadSummary } from "./server";

const summary: AdminSummary = {
  schema: ADMIN_SUMMARY_SCHEMA,
  app: "resumatch",
  version: "0.8.0",
  generatedAt: "2026-12-26T12:00:00.000Z",
  users: { total: 12, newLast7Days: 2, activeLast7Days: null },
  ai: { monthMicros: "1250000", unpricedCalls: 0, budgetMicros: null },
  attention: [
    {
      key: "ai_calls.failed",
      label: "Failed AI calls, 24 hours",
      count: 3,
      severity: "warning",
    },
  ],
  metrics: [{ key: "resumes", label: "Tailored CVs, 7 days", value: 5 }],
};
const accepts = (value: unknown) => AdminSummarySchema.safeParse(value).success;

describe("AdminSummarySchema", () => {
  it("accepts totals", () => {
    expect(accepts(summary)).toBe(true);
    expect(
      accepts({
        ...summary,
        version: null,
        ai: null,
        attention: [],
        metrics: [],
      })
    ).toBe(true);
    // Python's timestamps have microseconds.
    expect(
      accepts({ ...summary, generatedAt: "2026-12-26T12:00:00.123456Z" })
    ).toBe(true);
  });

  it("refuses a field it doesn't know, at every level", () => {
    expect(accepts({ ...summary, emails: ["a@example.com"] })).toBe(false);
    expect(
      accepts({ ...summary, users: { ...summary.users, names: ["Ada"] } })
    ).toBe(false);
    expect(
      accepts({
        ...summary,
        metrics: [{ ...summary.metrics[0], userId: "u1" }],
      })
    ).toBe(false);
  });

  it("refuses an e-mail address in a label", () => {
    expect(
      accepts({
        ...summary,
        metrics: [{ key: "x", label: "Runs by a@example.com", value: 1 }],
      })
    ).toBe(false);
  });

  it("refuses wrong amounts and another schema version", () => {
    expect(
      accepts({ ...summary, users: { ...summary.users, total: -1 } })
    ).toBe(false);
    expect(
      accepts({ ...summary, ai: { ...summary.ai, monthMicros: "1.25" } })
    ).toBe(false);
    expect(accepts({ ...summary, schema: "asafarim-admin-summary/2" })).toBe(
      false
    );
  });
});

describe("mayReadSummary", () => {
  const key = "k".repeat(64);
  const request = (authorization?: string) =>
    new Request("http://localhost/", {
      headers: authorization ? { authorization } : {},
    });

  it("lets only the right key in", () => {
    expect(mayReadSummary(request(`Bearer ${key}`), key)).toBe(true);
    expect(mayReadSummary(request(`Bearer ${key}x`), key)).toBe(false);
    expect(mayReadSummary(request(key), key)).toBe(false);
    expect(mayReadSummary(request(), key)).toBe(false);
  });

  it("is closed when the key is missing or too short", () => {
    expect(mayReadSummary(request("Bearer "), undefined)).toBe(false);
    expect(mayReadSummary(request("Bearer "), "")).toBe(false);
    expect(mayReadSummary(request("Bearer short"), "short")).toBe(false);
  });
});
