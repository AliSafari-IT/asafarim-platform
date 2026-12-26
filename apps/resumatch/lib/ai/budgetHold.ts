import { AsyncLocalStorage } from "node:async_hooks";
import { getJobmatchDb } from "../db/client";
import type { Prisma } from "../db/generated";
import { logError } from "../observability/logger";

/**
 * Holds on the monthly AI budgets for provider calls in progress. A call's
 * cost is only known afterwards, so without a hold every call that starts
 * before the first one ends would pass on the same old total.
 *
 * One row per call. While it exists, the most the call can cost
 * (lib/costs/callCeiling.ts) counts against the workspace's budget and the
 * service-wide one. In the step that records the real cost, the row goes.
 *
 * A call's own hold is not part of its own check: a call starts while there
 * is any budget left, so the last one can still end a little over it.
 */

export interface BudgetHold {
  id: string;
  amountMicros: bigint;
}

/** A process that stopped must not block a budget for long. A call that takes longer renews its hold. */
const HOLD_MINUTES = 15;

/** Any fixed number: the lock that puts all budget decisions in one row. */
const LOCK_KEY = 7_140_120_612;

async function lock(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_KEY}::bigint)`;
}

/** Everybody's open holds but this call's own. */
export async function holdsInProgress(
  db: Prisma.TransactionClient,
  workspaceId: string,
  exceptId: string,
): Promise<{ workspaceUsd: number; globalUsd: number }> {
  const rows = await db.aiBudgetHold.findMany({
    where: { expiresAt: { gt: new Date() }, id: { not: exceptId } },
    select: { workspaceId: true, amountMicros: true },
  });
  const usd = (of: typeof rows) => Number(of.reduce((sum, row) => sum + row.amountMicros, 0n)) / 1_000_000;
  return { workspaceUsd: usd(rows.filter((row) => row.workspaceId === workspaceId)), globalUsd: usd(rows) };
}

/**
 * Runs `check` with no other budget decision in between, then stores the hold.
 * A refusal (a throw) stores nothing. `check` must use the transaction it
 * gets: with every connection waiting for the lock, there may be no other.
 */
export async function withBudgetLock(
  workspaceId: string,
  { id, amountMicros }: BudgetHold,
  check: (tx: Prisma.TransactionClient) => Promise<void>,
): Promise<void> {
  const expiresAt = new Date(Date.now() + HOLD_MINUTES * 60_000);
  await getJobmatchDb().$transaction(
    async (tx) => {
      await lock(tx);
      await check(tx);
      await tx.aiBudgetHold.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      await tx.aiBudgetHold.upsert({
        where: { id },
        create: { id, workspaceId, amountMicros, expiresAt },
        update: { amountMicros, expiresAt },
      });
    },
    { maxWait: 15_000, timeout: 15_000 },
  );
}

/** The hold of the provider call that is running. */
const currentHold = new AsyncLocalStorage<string>();

/** Runs an attempt, so that recording its cost ends this hold. */
export function duringHold<T>(holdId: string, run: () => T): T {
  return currentHold.run(holdId, run);
}

/**
 * Stores the cost of the running call, and ends its hold in the same step. No
 * budget decision comes in between, so none counts the call twice or not at all.
 */
export async function settleBudgetHold<T>(write: (db: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  const holdId = currentHold.getStore();
  if (!holdId) return write(getJobmatchDb());
  return getJobmatchDb().$transaction(
    async (tx) => {
      await lock(tx);
      const result = await write(tx);
      await tx.aiBudgetHold.deleteMany({ where: { id: holdId } });
      return result;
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
