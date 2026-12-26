import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@asafarim/db", () => ({
  prisma: {
    user: { findUnique: vi.fn(), update: vi.fn() },
    emailLoginCode: { findFirst: vi.fn(), updateMany: vi.fn() },
    auditLog: { create: vi.fn(), count: vi.fn(), deleteMany: vi.fn() },
  },
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }),
}));

vi.mock("bcryptjs", () => ({
  default: { compare: vi.fn(), hash: vi.fn() },
}));

import { prisma } from "@asafarim/db";
import bcrypt from "bcryptjs";
import { hashCode } from "./email-code";
import { authorizeCredentials, authorizeEmailCode } from "./providers";
import { MAX_FAILURES_PER_ACCOUNT, MAX_FAILURES_PER_IP } from "./sign-in-attempts";

const mockPrisma = prisma as unknown as {
  user: Record<"findUnique" | "update", ReturnType<typeof vi.fn>>;
  emailLoginCode: Record<"findFirst" | "updateMany", ReturnType<typeof vi.fn>>;
  auditLog: Record<"create" | "count" | "deleteMany", ReturnType<typeof vi.fn>>;
};
const mockBcrypt = bcrypt as unknown as { compare: ReturnType<typeof vi.fn> };

const authorize = authorizeCredentials;

const activeUser = {
  id: "u1",
  email: "ali@example.com",
  username: "ali_safari",
  name: "Ali Safari",
  image: null,
  password: "hashed-password",
  isActive: true,
  emailVerified: new Date("2026-01-01") as Date | null,
};

function resetMocks() {
  vi.clearAllMocks();
  mockPrisma.user.findUnique.mockResolvedValue(null);
  mockBcrypt.compare.mockResolvedValue(false);
  mockPrisma.auditLog.create.mockResolvedValue({ id: "attempt-1" });
  mockPrisma.auditLog.count.mockResolvedValue(1);
  mockPrisma.emailLoginCode.updateMany.mockResolvedValue({ count: 1 });
}

describe("credentialsProvider.authorize", () => {
  beforeEach(resetMocks);

  it("authenticates by email", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    mockBcrypt.compare.mockResolvedValue(true);

    const result = await authorize({ identifier: "ali@example.com", password: "correct" });

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { email: "ali@example.com" } });
    expect(result).toMatchObject({ id: "u1", email: "ali@example.com" });
  });

  it("authenticates by username", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    mockBcrypt.compare.mockResolvedValue(true);

    const result = await authorize({ identifier: "ali_safari", password: "correct" });

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { username: "ali_safari" } });
    expect(result).toMatchObject({ id: "u1", email: "ali@example.com" });
  });

  it("returns the same identity regardless of whether email or username was supplied", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    mockBcrypt.compare.mockResolvedValue(true);

    const byEmail = await authorize({ identifier: "ali@example.com", password: "correct" });
    const byUsername = await authorize({ identifier: "ali_safari", password: "correct" });

    expect(byEmail).toEqual(byUsername);
  });

  it("normalizes a username by lowercasing — matches the canonical lowercase form every username is stored in", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    mockBcrypt.compare.mockResolvedValue(true);

    await authorize({ identifier: "Ali_Safari", password: "correct" });

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { username: "ali_safari" } });
  });

  it("normalizes an email by lowercasing and trimming surrounding whitespace", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    mockBcrypt.compare.mockResolvedValue(true);

    await authorize({ identifier: "  Ali@Example.com  ", password: "correct" });

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { email: "ali@example.com" } });
  });

  it("trims whitespace around a username too", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    mockBcrypt.compare.mockResolvedValue(true);

    await authorize({ identifier: "  ali_safari  ", password: "correct" });

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { username: "ali_safari" } });
  });

  it("rejects wrong password for an email identifier", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    mockBcrypt.compare.mockResolvedValue(false);

    const result = await authorize({ identifier: "ali@example.com", password: "wrong" });

    expect(result).toBeNull();
  });

  it("rejects wrong password for a username identifier", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    mockBcrypt.compare.mockResolvedValue(false);

    const result = await authorize({ identifier: "ali_safari", password: "wrong" });

    expect(result).toBeNull();
  });

  it("rejects an unknown identifier", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);

    const result = await authorize({ identifier: "nobody@example.com", password: "whatever" });

    expect(result).toBeNull();
    expect(mockBcrypt.compare).not.toHaveBeenCalled();
  });

  it("rejects a user with no stored password (OAuth-only account)", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeUser, password: null });

    const result = await authorize({ identifier: "ali@example.com", password: "whatever" });

    expect(result).toBeNull();
    expect(mockBcrypt.compare).not.toHaveBeenCalled();
  });

  it("rejects a deactivated account even with the correct password", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ ...activeUser, isActive: false });

    const result = await authorize({ identifier: "ali@example.com", password: "correct" });

    expect(result).toBeNull();
    // Never even reaches the password check for a deactivated account.
    expect(mockBcrypt.compare).not.toHaveBeenCalled();
  });

  it("rejects an empty identifier or password without querying the database", async () => {
    expect(await authorize({ identifier: "", password: "x" })).toBeNull();
    expect(await authorize({ identifier: "ali@example.com", password: "" })).toBeNull();
    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
  });

  it("treats an identifier containing '@' as an email lookup even if it matches no account", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);

    const result = await authorize({ identifier: "not-an-account@example.com", password: "x" });

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: "not-an-account@example.com" },
    });
    expect(result).toBeNull();
  });
});

describe("password sign-in limits", () => {
  beforeEach(resetMocks);

  /** Answers the per-account and per-IP counts separately. */
  function failures(account: number, ip: number) {
    mockPrisma.auditLog.count.mockImplementation(async ({ where }) =>
      "entityId" in where ? account : ip
    );
  }

  it("records a wrong password against the account and address, and keeps it", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    await authorize({ identifier: "ali_safari", password: "wrong" });

    expect(mockPrisma.auditLog.create.mock.calls[0]![0].data).toEqual({
      action: "sign_in_failed",
      entity: "auth",
      entityId: "u1",
      ipAddress: "203.0.113.9",
    });
    expect(mockPrisma.auditLog.deleteMany).not.toHaveBeenCalled();
  });

  it("forgets the attempt when the password is right", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    mockBcrypt.compare.mockResolvedValue(true);
    await authorize({ identifier: "ali_safari", password: "right" });

    expect(mockPrisma.auditLog.deleteMany).toHaveBeenCalledWith({ where: { id: "attempt-1" } });
  });

  it("never stores an unknown identifier in clear text", async () => {
    await authorize({ identifier: "my-secret-password", password: "x" });
    expect(JSON.stringify(mockPrisma.auditLog.create.mock.calls)).not.toContain("my-secret-password");
  });

  it.each([
    ["account", MAX_FAILURES_PER_ACCOUNT + 1, 1],
    ["address", 1, MAX_FAILURES_PER_IP + 1],
  ])("refuses even the right password once the %s is over its limit", async (_, account, ip) => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    mockBcrypt.compare.mockResolvedValue(true);
    failures(account, ip);

    await expect(authorize({ identifier: "ali_safari", password: "right" })).rejects.toMatchObject({
      code: "too_many_attempts",
    });
    expect(mockBcrypt.compare).not.toHaveBeenCalled();
  });

  it("still allows the last attempt within the limits", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    mockBcrypt.compare.mockResolvedValue(true);
    failures(MAX_FAILURES_PER_ACCOUNT, MAX_FAILURES_PER_IP);
    expect(await authorize({ identifier: "ali_safari", password: "right" })).toMatchObject({ id: "u1" });
  });
});

describe("unconfirmed email addresses", () => {
  const unverified = { ...activeUser, emailVerified: null };
  beforeEach(() => {
    resetMocks();
    mockPrisma.user.findUnique.mockResolvedValue(unverified);
    mockPrisma.emailLoginCode.findFirst.mockResolvedValue({
      id: "code-1",
      codeHash: hashCode("ABC123"),
      attempts: 0,
    });
  });

  it("a correct password is refused until the address is confirmed", async () => {
    mockBcrypt.compare.mockResolvedValue(true);
    await expect(authorize({ identifier: "ali@example.com", password: "right" })).rejects.toMatchObject({
      code: "email_unverified",
    });
  });

  it("a wrong password doesn't reveal that the address is unconfirmed", async () => {
    expect(await authorize({ identifier: "ali@example.com", password: "wrong" })).toBeNull();
  });

  it("a code plus the account's password confirms the address and keeps the password", async () => {
    mockBcrypt.compare.mockResolvedValue(true);
    expect(
      await authorizeEmailCode({ email: "ali@example.com", code: "abc123", password: "right" })
    ).toMatchObject({ id: "u1" });
    expect(mockPrisma.user.update.mock.calls[0]![0].data).toEqual({ emailVerified: expect.any(Date) });
  });

  it("a code alone confirms the address but drops a password somebody else may have set", async () => {
    await authorizeEmailCode({ email: "ali@example.com", code: "abc123" });
    expect(mockPrisma.user.update.mock.calls[0]![0].data).toEqual({
      emailVerified: expect.any(Date),
      password: null,
    });
  });

  it("a wrong code confirms nothing", async () => {
    expect(await authorizeEmailCode({ email: "ali@example.com", code: "ZZZ999" })).toBeNull();
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it("the right code fails once its attempts are used up, or when it was just used", async () => {
    mockPrisma.emailLoginCode.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await authorizeEmailCode({ email: "ali@example.com", code: "abc123" })).toBeNull();
    mockPrisma.emailLoginCode.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    expect(await authorizeEmailCode({ email: "ali@example.com", code: "abc123" })).toBeNull();
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it("a code on a confirmed account leaves the password alone", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(activeUser);
    await authorizeEmailCode({ email: "ali@example.com", code: "abc123" });
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });
});
