import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@asafarim/db", () => ({
  prisma: {
    eduLearningBrief: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    $transaction: vi.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    eduInquiry: { create: vi.fn() },
    eduAuditEvent: { create: vi.fn() },
  },
  Prisma: { JsonNull: null, DbNull: null },
}));
vi.mock("../storage", () => ({ getSignedDownloadUrl: vi.fn() }));
vi.mock("../ai-orchestrator", () => ({}));

import { prisma } from "@asafarim/db";
import { confirmBrief, patchBrief } from "../learning-briefs";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = prisma as any;
const NEEDS = "dyslexia, needs extra time";
const brief = {
  id: "b1",
  status: "DRAFT",
  subject: "Maths",
  topic: "Fractions",
  educationalLevel: "K12",
  learningObjective: "Pass the test",
  currentUnderstanding: "I can add fractions",
  difficulties: ["dividing"],
  prerequisiteGaps: [],
  language: "en",
  mode: "ONLINE",
  availability: [{ day: "MON", from: "16:00", to: "18:00" }],
  deadlineAt: new Date("2027-01-12"),
  deadlineKind: "EXAM",
  accessibilityNeeds: NEEDS as string | null,
  attachments: [],
  turns: [],
  confirmedAt: null as Date | null,
  inquiryId: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  db.eduLearningBrief.findFirst.mockResolvedValue(brief);
  db.eduLearningBrief.update.mockImplementation(
    async ({ data }: { data: object }) => ({ ...brief, ...data }),
  );
  db.eduLearningBrief.updateMany.mockResolvedValue({ count: 1 });
  db.eduInquiry.create.mockResolvedValue({ id: "i1" });
});

describe("confirmBrief", () => {
  it("removes support needs everywhere without an explicit yes", async () => {
    const view = await confirmBrief("b1", "s1");
    expect(view.fields.accessibilityNeeds).toBeUndefined();
    expect(db.eduLearningBrief.update.mock.calls[0][0].data.accessibilityNeeds).toBeNull();
    expect(db.eduInquiry.create.mock.calls[0][0].data.description).not.toContain("dyslexia");
  });

  it("keeps them after a yes and records the choice, not the needs", async () => {
    const view = await confirmBrief("b1", "s1", { shareSupportNeeds: true });
    expect(view.fields.accessibilityNeeds).toBe(NEEDS);
    expect(db.eduInquiry.create.mock.calls[0][0].data.description).toContain(NEEDS);
    const event = JSON.stringify(db.eduAuditEvent.create.mock.calls[0][0]);
    expect(event).toContain('"supportNeedsConsent":true');
    expect(event).not.toContain("dyslexia");
  });
});

describe("patchBrief", () => {
  it("lets the student remove support needs", async () => {
    await patchBrief("b1", "s1", { accessibilityNeeds: "" });
    expect(db.eduLearningBrief.updateMany.mock.calls[0][0].data.accessibilityNeeds).toBeNull();
  });

  it("does not write old needs back when the brief was confirmed meanwhile", async () => {
    db.eduLearningBrief.updateMany.mockResolvedValue({ count: 0 });
    await expect(patchBrief("b1", "s1", { topic: "Decimals" })).rejects.toThrow(/just confirmed/);
    expect(db.eduLearningBrief.updateMany.mock.calls[0][0].where.confirmedAt).toBeNull();
  });

  it("refuses to add them after confirmation, when no consent is asked", async () => {
    db.eduLearningBrief.findFirst.mockResolvedValue({ ...brief, confirmedAt: new Date() });
    await expect(patchBrief("b1", "s1", { accessibilityNeeds: NEEDS })).rejects.toThrow(/confirmed/);
  });
});
