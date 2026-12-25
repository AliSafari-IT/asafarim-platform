import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@asafarim/db", () => ({
  getBooleanSetting: vi.fn(async () => true),
  Prisma: {},
  prisma: {
    account: { findUnique: vi.fn(async () => null), upsert: vi.fn() },
    user: { findUnique: vi.fn(), update: vi.fn() },
    role: { findUnique: vi.fn(async () => ({ id: "role-superadmin" })) },
    userRole: { findFirst: vi.fn(async () => ({ id: "r" })), upsert: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

import { prisma } from "@asafarim/db";
import { authConfig } from "./config";

const db = prisma as unknown as {
  user: Record<"findUnique" | "update", ReturnType<typeof vi.fn>>;
  userRole: { upsert: ReturnType<typeof vi.fn> };
};
const account = {
  id: "u1",
  email: "a@example.com",
  name: "A",
  image: null,
  username: "a",
  password: "hash",
  emailVerified: null as Date | null,
  isActive: true,
  userRoles: [{ role: { name: "guest" } }],
};
const jwt = (args: object) => authConfig.callbacks!.jwt!(args as never);
const oldCookie = () => ({ sub: "u1", isActive: true, roles: ["superadmin"] });

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgresql://platform.test/db");
  db.user.findUnique.mockReset().mockResolvedValue(account);
  db.user.update.mockReset().mockImplementation(async ({ data }) => ({ ...account, ...data }));
  db.userRole.upsert.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("an existing session", () => {
  it("loses a role as soon as it is removed", async () => {
    expect(await jwt({ token: oldCookie() })).toMatchObject({ roles: ["guest"] });
  });

  it("ends when the account is deactivated or deleted", async () => {
    db.user.findUnique.mockResolvedValue({ ...account, isActive: false });
    expect(await jwt({ token: oldCookie() })).toBeNull();
    db.user.findUnique.mockResolvedValue(null);
    expect(await jwt({ token: oldCookie() })).toBeNull();
  });

  it("keeps the token as issued, without a query, in an app with no platform database", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await jwt({ token: oldCookie() })).toEqual(oldCookie());
    expect(db.user.findUnique).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("survives a database outage", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db.user.findUnique.mockRejectedValue(new Error("db down"));
    expect(await jwt({ token: oldCookie() })).toMatchObject({ sub: "u1" });
    log.mockRestore();
  });
});

describe("signing in to an unconfirmed account", () => {
  const signIn = (provider: string, type: string) =>
    jwt({
      token: {},
      user: { id: "u1", email: account.email },
      account: { provider, type, providerAccountId: "p1" },
    });

  it("Google confirms the address and drops the unproven password", async () => {
    await signIn("google", "oidc");
    expect(db.user.update.mock.calls[0]![0].data).toEqual({
      emailVerified: expect.any(Date),
      password: null,
    });
  });

  it("a password never confirms it, nor unlocks the superadmin allowlist", async () => {
    vi.stubEnv("SUPERADMIN_EMAILS", '["a@example.com"]');
    await signIn("credentials", "credentials");
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.userRole.upsert).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});
