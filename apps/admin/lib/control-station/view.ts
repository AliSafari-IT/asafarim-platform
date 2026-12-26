import type { AdminSummary } from "@asafarim/admin-summary";
import { formatMicros } from "@asafarim/ai-cost-ledger";
import type { StationApp } from "./catalog";
import type { Health, SummaryResult } from "./probe";

/** What the control station knows about one app, and what follows from it. Pure, so it is tested without a network. */

export interface AiMonth {
  micros: bigint;
  unpricedCalls: number;
  budgetMicros: bigint | null;
}

export interface AppStatus {
  app: StationApp;
  health: Health;
  summary: SummaryResult;
  users: AdminSummary["users"] | null;
  /** "none": it makes no paid AI calls. "unknown": nothing reports its cost, or the source failed. */
  ai: AiMonth | "none" | "unknown";
}

export interface AttentionItem {
  id: string;
  app: string;
  appKey: string;
  text: string;
  severity: "warning" | "danger";
}

/** From this share of a monthly budget on, it is worth a look. */
const BUDGET_WARNING_PERCENT = 80;

export function aiFromSummary(ai: AdminSummary["ai"]): AiMonth | "none" {
  if (!ai) return "none";
  return {
    micros: BigInt(ai.monthMicros),
    unpricedCalls: ai.unpricedCalls,
    budgetMicros: ai.budgetMicros === null ? null : BigInt(ai.budgetMicros),
  };
}

/** Whole percent of the budget that is spent, rounded down; null without a budget. */
export function budgetPercent(ai: AiMonth): number | null {
  if (ai.budgetMicros === null) return null;
  if (ai.budgetMicros === BigInt(0)) return 100;
  return Number((ai.micros * BigInt(100)) / ai.budgetMicros);
}

export function attentionFor(status: AppStatus): AttentionItem[] {
  const { app, health, summary, ai } = status;
  const items: AttentionItem[] = [];
  const add = (
    key: string,
    text: string,
    severity: AttentionItem["severity"]
  ) =>
    items.push({
      id: `${app.key}:${key}`,
      app: app.name,
      appKey: app.key,
      text,
      severity,
    });

  if (health.state === "down")
    add("health", `Down: ${health.problem}`, "danger");
  if (health.state === "degraded")
    add("health", `Runs, but ${health.problem}`, "warning");
  // When the app is down, that already explains a missing summary.
  if (summary.state === "failed" && health.state !== "down")
    add("summary", `No totals: ${summary.problem}`, "warning");
  if (typeof ai === "object") {
    const percent = budgetPercent(ai);
    if (percent !== null && percent >= BUDGET_WARNING_PERCENT)
      add(
        "budget",
        `AI budget ${percent}% used: ${formatMicros(ai.micros)} of ${formatMicros(ai.budgetMicros!)}`,
        percent >= 100 ? "danger" : "warning"
      );
  }
  if (summary.state === "ok")
    for (const item of summary.summary.attention)
      add(item.key, `${item.label}: ${item.count}`, item.severity);
  return items;
}

export function attentionList(statuses: AppStatus[]): AttentionItem[] {
  const all = statuses.flatMap(attentionFor);
  return [
    ...all.filter((i) => i.severity === "danger"),
    ...all.filter((i) => i.severity === "warning"),
  ];
}

export interface StationTotals {
  up: number;
  watched: number;
  /** Accounts in all reporting apps. One person with accounts in two apps counts twice. */
  accounts: number;
  newLast7Days: number;
  reportingUsers: number;
  aiMicros: bigint;
  reportingAi: number;
}

export function totals(statuses: AppStatus[]): StationTotals {
  const users = statuses.flatMap((s) => (s.users ? [s.users] : []));
  const ai = statuses.flatMap((s) => (typeof s.ai === "object" ? [s.ai] : []));
  return {
    up: statuses.filter((s) => s.health.state === "up").length,
    watched: statuses.length,
    accounts: users.reduce((sum, u) => sum + u.total, 0),
    newLast7Days: users.reduce((sum, u) => sum + u.newLast7Days, 0),
    reportingUsers: users.length,
    aiMicros: ai.reduce((sum, a) => sum + a.micros, BigInt(0)),
    reportingAi: ai.length,
  };
}
