import {
  ADMIN_SUMMARY_PATH,
  AdminSummarySchema,
  type AdminSummary,
} from "@asafarim/admin-summary";
import type { StationApp } from "./catalog";

/** Asks the apps how they are. Nothing here throws: an app that doesn't answer is a result, not an error page. */

const TIMEOUT_MS = 5_000;

export interface Health {
  state: "up" | "degraded" | "down";
  /** Why it isn't up, in a few words. */
  problem?: string;
  latencyMs: number | null;
}

export type SummaryResult =
  | { state: "ok"; summary: AdminSummary }
  /** The app has no summary endpoint yet. */
  | { state: "not_built" }
  /** It has one, but this console doesn't hold its key. */
  | { state: "no_key"; variable: string }
  | { state: "failed"; problem: string };

type Fetch = (url: URL, init: RequestInit) => Promise<Response>;

function reason(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  return name === "TimeoutError" || name === "AbortError"
    ? "no answer in time"
    : "can't be reached";
}

export async function probeHealth(
  app: StationApp,
  fetchImpl: Fetch = fetch
): Promise<Health> {
  const started = Date.now();
  try {
    const response = await fetchImpl(new URL(app.healthPath, app.url), {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body: unknown = await response.json().catch(() => null);
    const latencyMs = Date.now() - started;
    const { status, ok } = (body ?? {}) as { status?: unknown; ok?: unknown };
    // The apps answer { status: "ok" | "degraded" } or { ok: boolean }; both can come with a 503.
    if (status === "degraded" || ok === false)
      return { state: "degraded", problem: "a check failed", latencyMs };
    if (!response.ok)
      return {
        state: "down",
        problem: `answered HTTP ${response.status}`,
        latencyMs,
      };
    return { state: "up", latencyMs };
  } catch (error) {
    return { state: "down", problem: reason(error), latencyMs: null };
  }
}

export async function fetchSummary(
  app: StationApp,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: Fetch = fetch
): Promise<SummaryResult> {
  if (!app.summaryKeyVar) return { state: "not_built" };
  const key = env[app.summaryKeyVar];
  if (!key) return { state: "no_key", variable: app.summaryKeyVar };
  try {
    const response = await fetchImpl(new URL(ADMIN_SUMMARY_PATH, app.url), {
      headers: { authorization: `Bearer ${key}` },
      cache: "no-store",
      // A redirect would carry the key somewhere else.
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 404)
      return {
        state: "failed",
        problem: "refused the key, or an older version runs there",
      };
    if (!response.ok)
      return { state: "failed", problem: `answered HTTP ${response.status}` };
    const parsed = AdminSummarySchema.safeParse(
      await response.json().catch(() => null)
    );
    if (!parsed.success)
      return {
        state: "failed",
        problem: "sent something other than the agreed totals",
      };
    if (parsed.data.app !== app.key)
      return {
        state: "failed",
        problem: `answered as another app, ${parsed.data.app}`,
      };
    return { state: "ok", summary: parsed.data };
  } catch (error) {
    return { state: "failed", problem: reason(error) };
  }
}
