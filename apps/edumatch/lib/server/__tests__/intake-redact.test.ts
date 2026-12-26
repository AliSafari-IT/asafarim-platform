import { beforeEach, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as string[]);
vi.mock("../ai-orchestrator", () => ({
  buildVisionContent: vi.fn(async (prompt: string) => prompt),
  generateWithOpenAI: vi.fn(async (content: string) => {
    sent.push(content);
    return { error: "down" };
  }),
  generateWithAnthropic: vi.fn(async (prompt: string) => {
    sent.push(prompt);
    return { error: "down" };
  }),
}));

import { analyseIntake } from "../learning-intake";

beforeEach(() => {
  sent.length = 0;
});

it("neither provider sees contact details, and the exam date survives", async () => {
  await analyseIntake({
    turns: [
      {
        role: "STUDENT",
        kind: "MESSAGE",
        content:
          "I'm stuck on fractions. Exam on 12-01-2027 14:00. Mail noor@school.be or call 0470 12 34 56.",
      },
    ],
    known: {
      learningObjective: "Pass, ask mum@home.be",
      deadlineAt: new Date("2027-01-12T00:00:00Z"),
    },
  });

  expect(sent).toHaveLength(2);
  for (const prompt of sent) {
    expect(prompt).not.toMatch(/noor@school|mum@home|0470/);
    expect(prompt).toContain("[EMAIL]");
    expect(prompt).toContain("[PHONE]");
    expect(prompt).toContain("stuck on fractions. Exam on 12-01-2027 14:00.");
    expect(prompt).toContain('"deadlineAt": "2027-01-12"');
  }
});
