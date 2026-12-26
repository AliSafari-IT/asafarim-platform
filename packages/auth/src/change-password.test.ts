import { beforeEach, describe, expect, it, vi } from "vitest";
import { decode, encode } from "next-auth/jwt";

const { db, jar, sendMail } = vi.hoisted(() => ({
  db: {
    user: { findUnique: vi.fn(), update: vi.fn() },
    auditLog: { create: vi.fn(), count: vi.fn(), deleteMany: vi.fn() },
  },
  jar: new Map<string, string>(),
  sendMail: vi.fn(),
}));

vi.mock("@asafarim/db", () => ({ prisma: db, Prisma: {}, getBooleanSetting: vi.fn() }));
vi.mock("./mailer", () => ({
  createTransport: async () => ({ transporter: { sendMail }, from: "no-reply@example.com" }),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    toString: () => [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string, options: { maxAge: number }) =>
      options.maxAge === 0 ? jar.delete(name) : jar.set(name, value),
  }),
}));

import { hashPassword } from "./providers";
import { changePassword } from "./profile";
import { keepCurrentSession } from "./session-version";
import { MAX_FAILURES_PER_ACCOUNT } from "./sign-in-attempts";

const COOKIE = "authjs.session-token";
const secret = "test-secret-test-secret-test-secret";
const input = { currentPassword: "old password", newPassword: "new password" };

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv("AUTH_SECRET", secret);
  jar.clear();
  db.user.findUnique.mockResolvedValue({ email: "a@example.com", password: await hashPassword("old password") });
  db.user.update.mockResolvedValue({ sessionVersion: 1 });
  db.auditLog.create.mockResolvedValue({ id: "attempt" });
  db.auditLog.count.mockResolvedValue(1);
});

describe("changePassword", () => {
  it("ends every session in the same write and tells the owner", async () => {
    expect(await changePassword("u1", input)).toEqual({ ok: true, sessionVersion: 1 });
    expect(db.user.update.mock.calls[0]![0].data).toMatchObject({ sessionVersion: { increment: 1 } });
    expect(db.auditLog.deleteMany).toHaveBeenCalled();
    expect(sendMail.mock.calls[0]![0].to).toBe("a@example.com");
  });

  it("changes nothing on a wrong password, and stops after too many", async () => {
    const wrong = { ...input, currentPassword: "guess" };
    expect(await changePassword("u1", wrong)).toMatchObject({ ok: false, status: 401 });
    db.auditLog.count.mockResolvedValue(MAX_FAILURES_PER_ACCOUNT + 1);
    expect(await changePassword("u1", input)).toMatchObject({ ok: false, status: 429 });
    expect(db.user.update).not.toHaveBeenCalled();
  });
});

describe("keepCurrentSession", () => {
  const signedIn = async (sub: string) =>
    jar.set(COOKIE, await encode({ token: { sub, roles: ["guest"], sessionVersion: 0 }, secret, salt: COOKIE }));

  it("moves this device to the new version", async () => {
    await signedIn("u1");
    await keepCurrentSession("u1", 1);
    const token = await decode({ token: jar.get(COOKIE), secret, salt: COOKIE });
    expect(token).toMatchObject({ sub: "u1", roles: ["guest"], sessionVersion: 1 });
  });

  it("never touches somebody else's session", async () => {
    await signedIn("u2");
    const before = jar.get(COOKIE);
    await keepCurrentSession("u1", 1);
    expect(jar.get(COOKIE)).toBe(before);
  });

  it("doesn't revive a session that had already ended", async () => {
    await signedIn("u1");
    const before = jar.get(COOKIE);
    await keepCurrentSession("u1", 2); // someone else raised it to 1 in between
    expect(jar.get(COOKIE)).toBe(before);
  });
});
