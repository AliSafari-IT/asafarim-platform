import { estimateCost, simpleTokenUsage } from "@asafarim/ai-cost-ledger";
import { resumatchPricing } from "./pricing";

/** What is known about a provider call before it is made. */
export interface PlannedCall {
  provider: string;
  model: string;
  prompt: { system: string; user: string };
  /** The output limit the request itself sets, if it sets one. */
  maxOutputTokens?: number;
  /** The provider may search the web for the answer. */
  webSearch?: boolean;
}

/** The output limit that every Anthropic request here sets. */
export function anthropicMaxTokens(): number {
  return Number(process.env.ANTHROPIC_MAX_TOKENS) || 2048;
}

/**
 * The longest answer a model can give. Our OpenAI requests set no limit of
 * their own (but for the job fit), so the model's own limit is the ceiling.
 */
function modelOutputLimit(provider: string, model: string): number {
  if (provider === "anthropic") return anthropicMaxTokens();
  if (model.startsWith("gpt-4o")) return 16_384;
  if (model.startsWith("gpt-4.1")) return 32_768;
  return 128_000;
}

/**
 * What a provider adds around the two messages, with room to spare. The text
 * itself counts as one token a byte: a token is never less than a byte. Most
 * texts have a quarter of that, but some, such as codes and rare scripts, don't.
 */
const OVERHEAD_TOKENS = 500;

/** OpenAI does not say beforehand how often a model searches or how much it reads: a generous guess. */
const WEB_SEARCH = { calls: 3, inputTokens: 30_000 };

/**
 * What this call can cost at most, in micro-dollars, at the prices its cost
 * will be recorded with. Except for web searches this is a real upper limit.
 */
export function callCeilingMicros(call: PlannedCall): bigint {
  // Answers without a provider, and is recorded at $0.
  if (call.provider === "fixture") return 0n;
  const limit = modelOutputLimit(call.provider, call.model);
  const promptBytes = Buffer.byteLength(call.prompt.system) + Buffer.byteLength(call.prompt.user);
  const usage = simpleTokenUsage(
    promptBytes + OVERHEAD_TOKENS + (call.webSearch ? WEB_SEARCH.inputTokens : 0),
    Math.min(call.maxOutputTokens ?? limit, limit),
  );
  if (call.webSearch) usage.push({ bucket: "tool_call", unit: "calls", quantity: WEB_SEARCH.calls });
  const rates = resumatchPricing.lookup(call.provider, call.model);
  const micros = rates ? estimateCost(usage, rates).costMicros : null;
  // An unpriced call is recorded without an amount, so it never counts against a budget either.
  return micros ?? 0n;
}
