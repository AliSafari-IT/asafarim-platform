import "server-only";
import type { AdminSummary } from "@asafarim/admin-summary";
import { utcDay } from "@asafarim/ai-cost-ledger";
import { prisma } from "@asafarim/db";
import { stationApps, type StationApp } from "../control-station/catalog";
import { fetchSummary, probeHealth } from "../control-station/probe";
import {
  aiFromSummary,
  type AiMonth,
  type AppStatus,
} from "../control-station/view";
import { getInternalSources } from "./ai-cost-reconciliation/internal-sources";

/** Reads every app for the control station's pages. */

const DAY_MS = 86_400_000;
/** The cost sources wait up to 15 s for an app; a page shouldn't. */
const COST_TIMEOUT_MS = 6_000;

/**
 * Accounts of the platform sign-in, shown under Hub, which owns it. They are in the console's own database.
 * Apps that still use this sign-in have no user count of their own yet.
 */
async function platformUsers(now: Date): Promise<AdminSummary["users"] | null> {
  const week = { gte: new Date(now.getTime() - 7 * DAY_MS) };
  try {
    const [total, newLast7Days, active] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: week } }),
      prisma.auditLog.groupBy({
        by: ["userId"],
        where: { action: "sign_in", createdAt: week, userId: { not: null } },
      }),
    ]);
    return { total, newLast7Days, activeLast7Days: active.length };
  } catch {
    return null;
  }
}

/** AI cost since the first of the month, for one app that doesn't report a summary. */
async function costThisMonth(
  app: StationApp,
  now: Date
): Promise<AiMonth | "unknown"> {
  const source = getInternalSources().find((s) => s.app === app.costKey);
  if (!source) return "unknown";
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), COST_TIMEOUT_MS);
  });
  const endDay = utcDay(now);
  const result = await Promise.race([
    source
      .fetchDaily({ startDay: `${endDay.slice(0, 7)}-01`, endDay })
      .catch(() => null),
    timeout,
  ]);
  clearTimeout(timer);
  if (result?.status !== "ok") return "unknown";
  return {
    micros: result.lines.reduce(
      (sum, line) => sum + line.knownMicros,
      BigInt(0)
    ),
    unpricedCalls: result.lines.reduce(
      (sum, line) => sum + line.unknownCount,
      0
    ),
    budgetMicros: null,
  };
}

async function loadStatus(app: StationApp, now: Date): Promise<AppStatus> {
  const [health, summary, hubUsers] = await Promise.all([
    probeHealth(app),
    fetchSummary(app),
    app.key === "hub" ? platformUsers(now) : null,
  ]);
  if (summary.state === "ok")
    return {
      app,
      health,
      summary,
      users: summary.summary.users,
      ai: aiFromSummary(summary.summary.ai),
    };
  return {
    app,
    health,
    summary,
    users: hubUsers,
    ai: await costThisMonth(app, now),
  };
}

export async function loadStation(now = new Date()): Promise<AppStatus[]> {
  return Promise.all(stationApps().map((app) => loadStatus(app, now)));
}

export async function loadStationApp(
  key: string,
  now = new Date()
): Promise<AppStatus | null> {
  const app = stationApps().find((a) => a.key === key);
  return app ? loadStatus(app, now) : null;
}
