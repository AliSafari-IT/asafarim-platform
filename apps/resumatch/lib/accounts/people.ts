import { accounts } from ".";
import { monthStart } from "../tailoring/ai/quota";

export interface PersonBudget {
  workspaceId: string;
  email: string;
  monthUsd: number;
  /** Null: the budget everybody has. */
  overrideUsd: number | null;
}

/** Everybody with a workspace, and what their AI use cost this month. The caller checks that an administrator asks. */
export async function peopleBudgets(): Promise<PersonBudget[]> {
  const { rows } = await accounts().pool.query<{ id: string; email: string; usd: string; budget: string | null }>(
    `SELECT w.id, u.email, w."aiMonthlyBudgetUsd"::text AS budget,
            (coalesce((SELECT sum(coalesce(e."actualCostMicros", e."estimatedCostMicros", e."adjustmentDeltaMicros", 0))
                         FROM public.ai_cost_events e WHERE e."workspaceId" = w.id AND e."occurredAt" >= $1), 0) / 1000000.0
             + coalesce((SELECT sum(l."costUsd") FROM public.ai_usage_ledger l
                          WHERE l."workspaceId" = w.id AND l."createdAt" >= $1), 0)::numeric)::text AS usd
       FROM app_auth_users u JOIN public.workspaces w ON w."accountId" = u.id
      ORDER BY u.email`,
    [monthStart()]
  );
  return rows.map((r) => ({
    workspaceId: r.id,
    email: r.email,
    monthUsd: Number(r.usd),
    overrideUsd: r.budget === null ? null : Number(r.budget),
  }));
}
