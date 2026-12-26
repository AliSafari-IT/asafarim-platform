import { afterEach, describe, expect, it, vi } from "vitest";
import { callCeilingMicros, type PlannedCall } from "./callCeiling";

const planned = (call: Partial<PlannedCall>): PlannedCall => ({ provider: "openai", model: "gpt-4o-mini", prompt: { system: "", user: "" }, ...call });

afterEach(() => vi.unstubAllEnvs());

describe("callCeilingMicros", () => {
  it("covers a long answer of an expensive model", () => {
    vi.stubEnv("ANTHROPIC_MAX_TOKENS", "");
    const opus = planned({ provider: "anthropic", model: "claude-opus-4-1", prompt: { system: "x".repeat(4000), user: "x".repeat(4000) } });
    // The call of 2,000 tokens in and 1,000 out that costs $0.105.
    expect(callCeilingMicros(opus)).toBeGreaterThan(105_000n);
    // 4,000 tokens at $15 and 2,048 at $75 per million.
    expect(callCeilingMicros(opus)).toBe(213_600n);
    vi.stubEnv("ANTHROPIC_MAX_TOKENS", "4096");
    expect(callCeilingMicros(opus)).toBe(367_200n);
  });

  it("uses the limit of the request, else that of the model", () => {
    expect(callCeilingMicros(planned({ model: "gpt-4o", maxOutputTokens: 1000 }))).toBe(10_000n);
    expect(callCeilingMicros(planned({ model: "gpt-4o" }))).toBe(163_840n);
    expect(callCeilingMicros(planned({ model: "gpt-4.1" }))).toBe(262_144n);
    // Unknown to the price list: recorded at the standard price, so held at it too.
    expect(callCeilingMicros(planned({ model: "a-new-model" }))).toBe(76_800n);
  });

  it("adds room for web searches, and holds nothing for a call without a provider", () => {
    expect(callCeilingMicros(planned({ webSearch: true })) - callCeilingMicros(planned({}))).toBe(79_500n);
    expect(callCeilingMicros(planned({ provider: "fixture", model: "fixture-1" }))).toBe(0n);
  });
});
