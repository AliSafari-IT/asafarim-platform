import { randomUUID } from "node:crypto";
import type { UsageLine } from "@asafarim/ai-cost-ledger";
import { getBooleanSetting, getNumberSetting, prisma, type Prisma } from "@asafarim/db";
import { NextResponse } from "next/server";

/**
 * Limits on what Vionto may spend on, and do with, the platform's resources:
 * an off switch and a monthly budget for AI calls paid with the platform's
 * own provider keys, and a cap on one person's unfinished renders.
 *
 * **Reserve, then call.** Checking the budget and then calling a provider is
 * a race: parallel requests would all pass. So every paid call first reserves
 * its worst-case cost in `ViontoAiSpendHold`, under one database lock, and is
 * refused when month-to-date spend plus open holds would exceed the budget.
 * The hold goes away once the real cost is in the ledger.
 *
 * A hold that is never released (a crash, a failed ledger write, a clip
 * nobody polls or that was deleted while it was being made) keeps counting
 * until the month ends. That errs on the side of spending less.
 *
 * Calls on a person's own key (BYOK) cost the platform nothing and are not
 * limited here. Moderation is a free endpoint. Everything fails closed: if
 * spend can't be read, no paid call is made.
 */

export const VIONTO_AI_ENABLED_KEY = "vionto.ai.enabled";
export const VIONTO_AI_MONTHLY_BUDGET_KEY = "vionto.ai.monthlyBudgetUsd";
export const VIONTO_MAX_ACTIVE_RENDERS_KEY = "vionto.render.maxActivePerUser";

/** Catalog defaults, used when the settings store can't be read. */
const DEFAULT_ENABLED = true;
const DEFAULT_MONTHLY_BUDGET_USD = 25;
const DEFAULT_MAX_ACTIVE_RENDERS = 2;

const MICROS_PER_USD = 1_000_000;
/** Room for a burst to queue on the lock; each turn takes milliseconds. */
const LOCK_WAIT = { maxWait: 10_000, timeout: 15_000 };
const ACTIVE_RENDER_STATES = ["queued", "running", "paused"];
/** A render untouched this long is stuck, and must not lock its owner out. */
export const STALE_RENDER_MS = 6 * 60 * 60 * 1000;

export type LimitReason = "disabled" | "budget" | "unavailable" | "active_renders";

const MESSAGES: Record<LimitReason, string> = {
  disabled: "AI features are paused right now.",
  budget: "Vionto has reached its AI limit for this month.",
  unavailable: "AI features are temporarily unavailable. Please try again later.",
  active_renders: "You already have the maximum number of videos rendering. Wait for one to finish or cancel it.",
};

export class ViontoLimitError extends Error {
  constructor(readonly reason: LimitReason) {
    super(MESSAGES[reason]);
    this.name = "ViontoLimitError";
  }
}

/** The response for a refused request, or null when `error` is something else. */
export function limitResponse(error: unknown): NextResponse | null {
  if (!(error instanceof ViontoLimitError)) return null;
  return NextResponse.json(
    { error: error.message, code: error.reason },
    { status: error.reason === "active_renders" ? 429 : 503 },
  );
}

// ── Cautious prices ─────────────────────────────────────────────────────

/**
 * Upper-end USD micros per unit. Used to reserve before a call, and to count
 * ledger rows without a price (ElevenLabs, Azure, an unlisted model), which
 * would otherwise be free as far as the budget is concerned.
 */
const CAUTIOUS_MICROS = { inputToken: 5, outputToken: 25, character: 300, videoSecond: 500_000 };
/** For an unpriced call that reported no usage at all. */
const CAUTIOUS_FLAT_MICROS = 50_000;
const STORY_MAX_OUTPUT_TOKENS = 4_000;

export function cautiousCostMicros(usage: readonly UsageLine[]): number {
  let micros = 0;
  for (const line of usage) {
    if (line.unit === "characters") micros += line.quantity * CAUTIOUS_MICROS.character;
    else if (line.unit === "seconds") micros += line.quantity * CAUTIOUS_MICROS.videoSecond;
    else {
      const output = line.bucket === "output" || line.bucket === "reasoning_output";
      micros += line.quantity * (output ? CAUTIOUS_MICROS.outputToken : CAUTIOUS_MICROS.inputToken);
    }
  }
  return micros > 0 ? Math.ceil(micros) : CAUTIOUS_FLAT_MICROS;
}

/** Text is rarely more than one token per character, so length is a safe size for the input. */
export function estimateStoryMicros(...prompts: string[]): number {
  const characters = prompts.reduce((total, prompt) => total + prompt.length, 0);
  return characters * CAUTIOUS_MICROS.inputToken + STORY_MAX_OUTPUT_TOKENS * CAUTIOUS_MICROS.outputToken;
}

export function estimateCaptionsMicros(images: number): number {
  return images * (2_000 * CAUTIOUS_MICROS.inputToken + 150 * CAUTIOUS_MICROS.outputToken);
}

export function estimateSpeechMicros(text: string): number {
  return text.length * CAUTIOUS_MICROS.character;
}

export function estimateClipMicros(registryMicros: number | null | undefined, seconds: number): number {
  return registryMicros ?? seconds * CAUTIOUS_MICROS.videoSecond;
}

// ── Budget ──────────────────────────────────────────────────────────────

function utcMonth(now: Date): { from: Date; to: Date } {
  return {
    from: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
    to: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
  };
}

/** Platform-paid spend this month: priced rows, unpriced rows at cautious prices, and open holds. */
async function committedMicros(tx: Prisma.TransactionClient, now: Date): Promise<number> {
  const { from, to } = utcMonth(now);
  // Holds before the ledger: a call writes its ledger row before its hold is
  // released, so it can be counted twice for a moment but never missed.
  const holds = await tx.viontoAiSpendHold.aggregate({
    where: { createdAt: { gte: from, lt: to } },
    _sum: { amountMicros: true },
  });
  const [priced] = await tx.$queryRaw<{ micros: bigint }[]>`
    SELECT COALESCE(SUM(CASE WHEN "entryType" = 'adjustment'
                             THEN "adjustmentDeltaMicros"
                             ELSE COALESCE("actualCostMicros", "estimatedCostMicros") END), 0)::bigint AS micros
    FROM "ViontoAiCostEvent"
    WHERE "credentialSource" = 'platform' AND "fixture" = false
      AND "occurredAt" >= ${from} AND "occurredAt" < ${to}`;
  const unpriced = await tx.viontoAiCostEvent.findMany({
    where: {
      credentialSource: "platform",
      fixture: false,
      entryType: { not: "adjustment" },
      actualCostMicros: null,
      estimatedCostMicros: null,
      occurredAt: { gte: from, lt: to },
    },
    select: { usage: true },
  });
  return (
    Number(holds._sum.amountMicros ?? 0) +
    Number(priced?.micros ?? 0) +
    unpriced.reduce((total, row) => total + cautiousCostMicros((row.usage as unknown as UsageLine[]) ?? []), 0)
  );
}

/** This month's budget in micros; throws when AI is switched off. */
async function readBudget(): Promise<number> {
  const [enabled, budgetUsd] = await Promise.all([
    getBooleanSetting(VIONTO_AI_ENABLED_KEY, DEFAULT_ENABLED),
    getNumberSetting(VIONTO_AI_MONTHLY_BUDGET_KEY, DEFAULT_MONTHLY_BUDGET_USD),
  ]);
  if (!enabled) throw new ViontoLimitError("disabled");
  return budgetUsd * MICROS_PER_USD;
}

async function assertWithinBudget(tx: Prisma.TransactionClient, budgetMicros: number, amountMicros: number, now: Date) {
  const committed = await committedMicros(tx, now);
  if (committed + amountMicros > budgetMicros) throw new ViontoLimitError("budget");
}

function failClosed(error: unknown): never {
  if (error instanceof ViontoLimitError) throw error;
  console.error("[vionto-limits] could not check the AI budget; refusing the call:", error);
  throw new ViontoLimitError("unavailable");
}

/** Reserve `amountMicros` of this month's budget, or throw {@link ViontoLimitError}. */
export async function reserveAiSpend(input: {
  userId: string;
  operation: string;
  amountMicros: number;
  /** Set it when a later request has to find the hold again (AI clips). */
  id?: string;
  now?: Date;
}): Promise<string> {
  const now = input.now ?? new Date();
  const id = input.id ?? `call:${randomUUID()}`;
  try {
    // Read before taking the lock: the settings helper uses its own pooled
    // connection, and requests waiting for the lock may hold all the others.
    const budgetMicros = await readBudget();
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('vionto:ai-budget', 0))`;
      await assertWithinBudget(tx, budgetMicros, input.amountMicros, now);
      await tx.viontoAiSpendHold.create({
        data: {
          id,
          userId: input.userId,
          operation: input.operation,
          amountMicros: BigInt(Math.ceil(input.amountMicros)),
          createdAt: now,
        },
      });
    }, LOCK_WAIT);
  } catch (error) {
    failClosed(error);
  }
  return id;
}

/** Drop a hold. Never throws: a hold left behind only makes the budget stricter. */
export async function releaseAiSpend(id: string): Promise<void> {
  try {
    await prisma.viontoAiSpendHold.deleteMany({ where: { id } });
  } catch (error) {
    console.error(`[vionto-limits] could not release hold ${id}:`, error);
  }
}

/**
 * Run a paid call under a hold. `run` must record the call's cost and pass
 * the ledger's answer to `recorded`; if a write failed, the hold stays, so the
 * money still counts.
 */
export async function withAiSpend<T>(
  input: { userId: string; operation: string; amountMicros: number },
  run: (recorded: (result: { written: boolean }) => void) => Promise<T>,
): Promise<T> {
  const id = await reserveAiSpend(input);
  let ledgerComplete = true;
  try {
    return await run((result) => {
      if (!result.written) ledgerComplete = false;
    });
  } finally {
    if (ledgerComplete) await releaseAiSpend(id);
  }
}

/** An early answer for work that spends later (a render's narration). Reserves nothing. */
export async function assertAiSpendAvailable(amountMicros: number, now: Date = new Date()): Promise<void> {
  try {
    await assertWithinBudget(prisma, await readBudget(), amountMicros, now);
  } catch (error) {
    failClosed(error);
  }
}

// ── AI clips ────────────────────────────────────────────────────────────

/** Keyed by clip id, so the hold outlives the clip row if that is deleted. */
export function clipHoldId(clipId: string): string {
  return `clip:${clipId}`;
}

/** Release a finished clip's hold, but only if its cost really is in the ledger. */
export async function settleClipSpend(clipId: string, idempotencyKey: string): Promise<void> {
  try {
    const recorded = await prisma.viontoAiCostEvent.count({ where: { idempotencyKey } });
    if (recorded > 0) await releaseAiSpend(clipHoldId(clipId));
  } catch (error) {
    console.error(`[vionto-limits] could not settle clip ${clipId}:`, error);
  }
}

// ── Renders ─────────────────────────────────────────────────────────────

/** Create a render job unless this person already has the maximum unfinished ones. */
export async function createRenderJobWithinLimit(
  data: Prisma.ViontoRenderJobUncheckedCreateInput,
  now: Date = new Date(),
) {
  const limit = await getNumberSetting(VIONTO_MAX_ACTIVE_RENDERS_KEY, DEFAULT_MAX_ACTIVE_RENDERS);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`vionto:renders:${data.userId}`}, 0))`;
    const active = await tx.viontoRenderJob.count({
      where: {
        userId: data.userId,
        state: { in: ACTIVE_RENDER_STATES },
        updatedAt: { gte: new Date(now.getTime() - STALE_RENDER_MS) },
      },
    });
    if (active >= limit) throw new ViontoLimitError("active_renders");
    return tx.viontoRenderJob.create({ data });
  }, LOCK_WAIT);
}
