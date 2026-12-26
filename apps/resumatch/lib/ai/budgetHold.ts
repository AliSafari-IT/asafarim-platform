import { getJobmatchDb } from "../db/client";
import type { Prisma } from "../db/generated";
import { logError } from "../observability/logger";

/**
 * Holds on the monthly AI budgets for provider calls in progress. A call's
 * cost is only known afterwards, so without a hold every call that starts
 * before the first one ends would pass on the same old total.
 *
 * One row per call. While it exists it counts as HOLD_USD against the
 * workspace's budget and the service-wide one; when the call ends, the row
 * goes and the real cost is in the ledger.
 */

/**
 * A fixed amount, not an estimate: what the call will cost is not known when
 * the budget is checked. A long answer of an expensive model costs more, so
 * calls that run together can still end a little over the budget, as a single
 * last call always could. Small next to any real budget.
 */
export const HOLD_USD = 0.05;

/** A process that stopped must not block a budget for long. A call that takes longer renews its hold. */
const HOLD_MINUTES = 15;

/** Any fixed number: the lock that puts all budget decisions in one row. */
const LOCK_KEY = 7_140_120_612;

/** Everybody's open holds but this call's own. */
export async function holdsInProgress(
  db: Prisma.TransactionClient,
  workspaceId: string,
  exceptId: string,
): Promise<{ workspaceUsd: number; globalUsd: number }> {
  const rows = await db.aiBudgetHold.findMany({
    where: { expiresAt: { gt: new Date() }, id: { not: exceptId } },
    select: { workspaceId: true },
  });
  return {
    workspaceUsd: rows.filter((row) => row.workspaceId === workspaceId).length * HOLD_USD,
    globalUsd: rows.length * HOLD_USD,
  };
}

/**
 * Runs `check` with no other budget decision in between, then stores the hold.
 * A refusal (a throw) stores nothing. `check` must use the transaction it
 * gets: with every connection waiting for the lock, there may be no other.
 */
export async function withBudgetLock(
  workspaceId: string,
  holdId: string,
  check: (tx: Prisma.TransactionClient) => Promise<void>,
): Promise<void> {
  const expiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000);
  await getJobmatchDb().$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_KEY}::bigint)`;
      await check(tx);
      await tx.aiBudgetHold.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      await tx.aiBudgetHold.upsert({
        where: { id: holdId },
        create: { id: holdId, workspaceId, expiresAt },
        update: { expiresAt },
      });
    },
    { maxWait: 15_000, timeout: 15_000 },
  );
}

/** Renews the hold while its call runs, however long a provider takes. Returns how to stop that. */
export function keepBudgetHold(holdId: string): () => void {
  const timer = setInterval(
    () => {
      const expiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000);
      getJobmatchDb()
        .aiBudgetHold.updateMany({ where: { id: holdId }, data: { expiresAt } })
        .catch((error: unknown) => logError("ai.budget_hold.renew_failed", error));
    },
    (HOLD_MINUTES / 3) * 60_000,
  );
  timer.unref();
  return () => clearInterval(timer);
}

/** Never throws: the call is over, and a hold that stays behind expires. */
export async function releaseBudgetHold(holdId: string): Promise<void> {
  try {
    await getJobmatchDb().aiBudgetHold.deleteMany({ where: { id: holdId } });
  } catch (error) {
    logError("ai.budget_hold.release_failed", error);
  }
}
