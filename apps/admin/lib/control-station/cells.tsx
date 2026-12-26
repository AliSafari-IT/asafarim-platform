import { formatMicros } from "@asafarim/ai-cost-ledger";
import { Badge, type BadgeTone } from "@asafarim/ui";
import type { Health } from "./probe";
import { budgetPercent, type AppStatus } from "./view";

/** Small pieces that the overview and an app's page both show. */

const HEALTH: Record<Health["state"], { tone: BadgeTone; label: string }> = {
  up: { tone: "success", label: "up" },
  degraded: { tone: "warning", label: "degraded" },
  down: { tone: "danger", label: "down" },
};

export function HealthBadge({ health }: { health: Health }) {
  return (
    <Badge tone={HEALTH[health.state].tone}>{HEALTH[health.state].label}</Badge>
  );
}

export function usd(micros: bigint): string {
  return formatMicros(micros, { maximumFractionDigits: 2 });
}

/** The line under this month's AI cost: the budget, and calls the amount leaves out. */
export function aiHint(ai: AppStatus["ai"]): string {
  if (ai === "none") return "makes no paid AI calls";
  if (ai === "unknown") return "not reported";
  const percent = budgetPercent(ai);
  return [
    percent === null
      ? "no budget reported"
      : `${percent}% of ${usd(ai.budgetMicros!)}`,
    ai.unpricedCalls > 0
      ? `${ai.unpricedCalls} calls without a known price`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
