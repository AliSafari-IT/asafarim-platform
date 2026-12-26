import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@asafarim/db", () => ({
  prisma: {
    eduStudentProfile: { findUnique: vi.fn(), findMany: vi.fn() },
    eduTutorProfile: { findUnique: vi.fn() },
    eduQuoteRequest: { findUnique: vi.fn(), findMany: vi.fn() },
    eduQuote: { findUnique: vi.fn(), create: vi.fn() },
  },
}));
vi.mock("../storage", () => ({ signAttachments: vi.fn(async () => []) }));

import { prisma } from "@asafarim/db";
import { isTreatedAsMinor, studentsVisibleToTutor } from "../minors";
import { listAvailableQuoteRequestsForTutor, submitQuote } from "../quotes";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = prisma as any;
const NOW = new Date("2026-12-26T12:00:00Z");
const day = (iso: string) => ({ dateOfBirth: new Date(iso) });

beforeEach(() => vi.clearAllMocks());

describe("isTreatedAsMinor", () => {
  it.each([
    ["the day before turning 18", day("2008-12-27"), true],
    ["on the 18th birthday", day("2008-12-26"), false],
    ["no date of birth", { dateOfBirth: null }, true],
    ["no profile", null, true],
  ])("%s", (_name, profile, expected) => {
    expect(isTreatedAsMinor(profile, NOW)).toBe(expected);
  });
});

describe("open requests of minors", () => {
  const inquiry = (studentId: string) => ({
    id: `i-${studentId}`,
    subject: "Maths",
    gradeLevel: "K12",
    description: "",
    attachments: [],
    studentId,
  });
  const tutor = (clearedForMinorsAt: Date | null) => ({
    subjectsTaught: ["Maths"],
    levelsTaught: ["K12"],
    onlineOnly: true,
    clearedForMinorsAt,
  });

  beforeEach(() => {
    db.eduQuoteRequest.findMany.mockResolvedValue(
      ["minor", "adult", "unknown"].map((id) => ({ id, inquiry: inquiry(id) })),
    );
    db.eduStudentProfile.findMany.mockResolvedValue([
      { userId: "minor", ...day("2012-01-01") },
      { userId: "adult", ...day("1990-01-01") },
      { userId: "unknown", dateOfBirth: null },
    ]);
  });

  it("shows a tutor without clearance only adults", async () => {
    db.eduTutorProfile.findUnique.mockResolvedValue(tutor(null));
    const rows = await listAvailableQuoteRequestsForTutor("t1", null);
    expect(rows.map((r) => r.id)).toEqual(["adult"]);
  });

  it("shows a cleared tutor all of them", async () => {
    db.eduTutorProfile.findUnique.mockResolvedValue(tutor(new Date()));
    const rows = await listAvailableQuoteRequestsForTutor("t1", null);
    expect(rows).toHaveLength(3);
  });

  it("hides older invites and quotes once clearance is gone", async () => {
    const ids = ["minor", "adult", "unknown"];
    expect([...(await studentsVisibleToTutor(tutor(null), ids))]).toEqual(["adult"]);
    expect((await studentsVisibleToTutor(tutor(new Date()), ids)).size).toBe(3);
  });

  it("refuses a quote from a tutor without clearance", async () => {
    db.eduQuoteRequest.findUnique.mockResolvedValue({
      status: "OPEN",
      expiresAt: new Date(Date.now() + 60_000),
      studentId: "minor",
      inquiry: inquiry("minor"),
    });
    db.eduTutorProfile.findUnique.mockResolvedValue(tutor(null));
    db.eduStudentProfile.findUnique.mockResolvedValue(day("2012-01-01"));

    await expect(
      submitQuote({
        quoteRequestId: "minor",
        tutorId: "t1",
        hourlyRateCents: 3000,
        estimatedHours: 1,
        availabilitySlots: [],
      }),
    ).rejects.toThrow(/under 18/);
    expect(db.eduQuote.create).not.toHaveBeenCalled();
  });
});
