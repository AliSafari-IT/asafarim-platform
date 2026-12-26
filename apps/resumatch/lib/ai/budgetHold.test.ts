import { afterEach, expect, it, vi } from "vitest";

const updateMany = vi.fn(async (_: { where: { id: string }; data: { expiresAt: Date } }) => ({ count: 1 }));
vi.mock("../db/client", () => ({ getJobmatchDb: () => ({ aiBudgetHold: { updateMany } }) }));
afterEach(() => vi.useRealTimers());

it("renews a hold before it expires for as long as the call runs, and not after", async () => {
  vi.useFakeTimers();
  const { keepBudgetHold } = await import("./budgetHold");
  const stop = keepBudgetHold("call");
  vi.advanceTimersByTime(14 * 60_000);
  expect(updateMany).toHaveBeenCalled();
  const { where, data } = updateMany.mock.lastCall![0];
  expect(where).toEqual({ id: "call" });
  expect(data.expiresAt.getTime()).toBeGreaterThan(Date.now() + 5 * 60_000);
  stop();
  updateMany.mockClear();
  vi.advanceTimersByTime(60 * 60_000);
  expect(updateMany).not.toHaveBeenCalled();
});
