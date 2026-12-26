import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, sendMail } = vi.hoisted(() => ({
  prisma: {
    user: { findUnique: vi.fn(), findFirst: vi.fn() },
    auditLog: { create: vi.fn(async () => ({ id: "request" })), count: vi.fn(), deleteMany: vi.fn() },
    emailLoginCode: { count: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
    $transaction: vi.fn(async (operations: Promise<unknown>[]) => Promise.all(operations)),
  },
  sendMail: vi.fn(),
}));

vi.mock("@asafarim/db", () => ({ prisma }));
vi.mock("./mailer", () => ({
  createTransport: async () => ({
    transporter: { sendMail },
    from: "no-reply@example.com",
    bcc: "archive@example.com",
  }),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));

import { MAX_CODES_SENT_PER_HOUR, MAX_CODE_REQUESTS_PER_VISITOR, requestEmailLoginCode } from "./email-code";

function userNamed(name: string | null) {
  const user = { id: "user-1", email: "person@example.com", name, isActive: true };
  prisma.user.findUnique.mockResolvedValue(user);
  prisma.user.findFirst.mockResolvedValue(user);
}

beforeEach(() => {
  vi.clearAllMocks();
  prisma.emailLoginCode.count.mockResolvedValue(0);
  prisma.auditLog.count.mockResolvedValue(1);
});

describe("limits", () => {
  type Count = { where: { ipAddress?: string; entityId?: string } };

  it("refuses a visitor who asks for many addresses, and forgets the refused request", async () => {
    userNamed("Person");
    prisma.auditLog.count.mockImplementation(async ({ where }: Count) =>
      where.ipAddress === "203.0.113.9" ? MAX_CODE_REQUESTS_PER_VISITOR + 1 : 1
    );
    expect(await requestEmailLoginCode("person@example.com")).toMatchObject({ ok: false, status: 429 });
    expect(prisma.auditLog.deleteMany).toHaveBeenCalledWith({ where: { id: "request" } });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("answers alike for an address without an account, also past the limit", async () => {
    userNamed("Person");
    const known = await requestEmailLoginCode("person@example.com");
    prisma.user.findUnique.mockResolvedValue(null);
    expect(await requestEmailLoginCode("nobody@example.com")).toEqual(known);
    prisma.auditLog.count.mockImplementation(async ({ where }: Count) => (where.entityId ? 6 : 1));
    expect(await requestEmailLoginCode("nobody@example.com")).toMatchObject({ ok: false, status: 429 });
  });

  it("stops sending at the hourly cap", async () => {
    userNamed("Person");
    prisma.emailLoginCode.count.mockResolvedValue(MAX_CODES_SENT_PER_HOUR);
    expect(await requestEmailLoginCode("person@example.com")).toMatchObject({ ok: false, status: 429 });
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe("sign-in code email", () => {
  it("goes only to the account's own address, even when SMTP_BCC is set", async () => {
    userNamed("Person");
    expect((await requestEmailLoginCode("person@example.com")).ok).toBe(true);
    expect(sendMail).toHaveBeenCalledOnce();
    const mail = sendMail.mock.calls[0]![0];
    expect(mail.to).toBe("person@example.com");
    expect(mail.bcc).toBeUndefined();
    expect(mail.cc).toBeUndefined();
  });

  it("escapes the user's name in the HTML part", async () => {
    userNamed('<a href="https://example.com">Click</a>');
    await requestEmailLoginCode("person@example.com");
    const { html } = sendMail.mock.calls[0]![0];
    expect(html).toContain("&lt;a href=&quot;https://example.com&quot;&gt;Click&lt;/a&gt;");
    expect(html).not.toContain('<a href="https://example.com">');
  });
});
