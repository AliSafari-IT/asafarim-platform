import { beforeEach, describe, expect, it, vi } from "vitest";

const { prisma, sendMail } = vi.hoisted(() => ({
  prisma: {
    user: { findUnique: vi.fn(), findFirst: vi.fn() },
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

import { requestEmailLoginCode } from "./email-code";

function userNamed(name: string | null) {
  const user = { id: "user-1", email: "person@example.com", name, isActive: true };
  prisma.user.findUnique.mockResolvedValue(user);
  prisma.user.findFirst.mockResolvedValue(user);
}

beforeEach(() => {
  vi.clearAllMocks();
  prisma.emailLoginCode.count.mockResolvedValue(0);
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
