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
  sessionVersion: 0,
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

  it("ends once the user is signed out everywhere, unless it is newer", async () => {
    db.user.findUnique.mockResolvedValue({ ...account, sessionVersion: 2 });
    expect(await jwt({ token: oldCookie() })).toBeNull();
    expect(await jwt({ token: { ...oldCookie(), sessionVersion: 1 } })).toBeNull();
    expect(await jwt({ token: { ...oldCookie(), sessionVersion: 2 } })).toMatchObject({ sessionVersion: 2 });
  });

  it("starts at the account's current version", async () => {
    db.user.findUnique.mockResolvedValue({ ...account, emailVerified: new Date(), sessionVersion: 3 });
    const token = await jwt({
      token: {},
      user: { id: "u1", email: account.email },
      account: { provider: "credentials", type: "credentials", providerAccountId: "u1" },
    });
    expect(token).toMatchObject({ sub: "u1", sessionVersion: 3 });
  });

  it("keeps the token as issued, without a query, in an app with no platform database", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await jwt({ token: oldCookie() })).toEqual(oldCookie());
    expect(db.user.findUnique).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  describe("of an admin with an authenticator app", () => {
    const admin = {
      ...account,
      userRoles: [{ role: { name: "superadmin" } }, { role: { name: "guest" } }],
      secondStep: { confirmedAt: new Date() },
    };
    const secondsAgo = (seconds: number) => Math.floor(Date.now() / 1000) - seconds;

    it("has no admin roles until the code is entered, and again after 12 hours", async () => {
      db.user.findUnique.mockResolvedValue(admin);
      const waiting = { roles: ["guest"], secondStepPending: true };
      expect(await jwt({ token: oldCookie() })).toMatchObject(waiting);
      expect(await jwt({ token: { ...oldCookie(), secondStepAt: secondsAgo(13 * 3600) } })).toMatchObject(waiting);
      expect(await jwt({ token: { ...oldCookie(), secondStepAt: secondsAgo(11 * 3600) } })).toMatchObject({
        roles: ["superadmin", "guest"],
        secondStepPending: false,
      });
    });

    it("loses the admin roles after 12 hours also when the database can't answer", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      db.user.findUnique.mockRejectedValue(new Error("down"));
      const token = (hours: number) => ({
        ...oldCookie(),
        roles: ["superadmin", "guest"],
        secondStepAt: secondsAgo(hours * 3600),
      });
      expect(await jwt({ token: token(13) })).toMatchObject({ sub: "u1", roles: ["guest"], secondStepPending: true });
      expect(await jwt({ token: token(11) })).toMatchObject({ roles: ["superadmin", "guest"] });
      log.mockRestore();
    });

    it("asks again at every sign-in", async () => {
      db.user.findUnique.mockResolvedValue({ ...admin, emailVerified: new Date() });
      const token = await jwt({
        token: { secondStepAt: secondsAgo(1) },
        user: { id: "u1", email: account.email },
        account: { provider: "credentials", type: "credentials", providerAccountId: "u1" },
      });
      expect(token).toMatchObject({ roles: ["guest"], secondStepPending: true });
    });

    it("is not asked while the setup is unconfirmed", async () => {
      db.user.findUnique.mockResolvedValue({ ...admin, secondStep: { confirmedAt: null } });
      expect(await jwt({ token: oldCookie() })).toMatchObject({ roles: ["superadmin", "guest"] });
    });
  });

  describe("in an app that can only ask Admin", () => {
    const answer = (account: unknown) => vi.fn(async (_url: URL) => Response.json({ account }));
    const withAdmin = async (fetchMock: ReturnType<typeof vi.fn>) => {
      vi.stubEnv("DATABASE_URL", "");
      vi.stubEnv("INTERNAL_API_SECRET", "s");
      vi.stubEnv("NEXT_PUBLIC_ADMIN_URL", "https://admin.test");
      vi.stubGlobal("fetch", fetchMock);
      vi.resetModules(); // a fresh answer cache
      const fresh = (await import("./config")).authConfig;
      return (sub = "u1") => fresh.callbacks!.jwt!({ token: { ...oldCookie(), sub } } as never);
    };
    afterEach(() => vi.unstubAllGlobals());

    it("takes the live roles, and asks once a minute at most", async () => {
      const fetchMock = answer({ isActive: true, roles: ["guest"] });
      const read = await withAdmin(fetchMock);
      expect(await read()).toMatchObject({ sub: "u1", roles: ["guest"] });
      await read();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(db.user.findUnique).not.toHaveBeenCalled();
    });

    it("ends when the account is deactivated or deleted", async () => {
      expect(await (await withAdmin(answer({ isActive: false, roles: ["guest"] })))()).toBeNull();
      expect(await (await withAdmin(answer(null)))()).toBeNull();
    });

    it("has no admin roles while the second step is open", async () => {
      const read = await withAdmin(answer({ isActive: true, roles: ["admin", "guest"], hasSecondStep: true }));
      expect(await read()).toMatchObject({ roles: ["guest"], secondStepPending: true });
    });

    it("has no admin roles when Admin doesn't say whether there is a second step", async () => {
      const read = await withAdmin(answer({ isActive: true, roles: ["admin", "guest"] }));
      expect(await read()).toMatchObject({ roles: ["guest"], secondStepPending: true });
    });

    it("ends once the user is signed out everywhere", async () => {
      expect(await (await withAdmin(answer({ isActive: true, roles: [], sessionVersion: 1 })))()).toBeNull();
    });

    it("still ends a deactivated account's session when another lookup has just failed", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const fetchMock = answer({ isActive: false, roles: [] });
      const read = await withAdmin(fetchMock);
      expect(await read()).toBeNull();
      fetchMock.mockRejectedValue(new Error("down"));
      expect(await read("u2")).toMatchObject({ sub: "u2" });
      expect(await read()).toBeNull();
      expect(await read("u3")).toMatchObject({ sub: "u3" });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      log.mockRestore();
    });

    it("keeps the session while Admin is down, without waiting on every request", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const fetchMock = vi.fn(async () => { throw new Error("down"); });
      const read = await withAdmin(fetchMock);
      expect(await read()).toEqual(oldCookie());
      expect(await read()).toEqual(oldCookie());
      expect(fetchMock).toHaveBeenCalledTimes(1);
      log.mockRestore();
    });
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

  it("Google does not confirm an address other than its own", async () => {
    vi.stubEnv("SUPERADMIN_EMAILS", '["a@example.com"]');
    await jwt({
      token: {},
      user: { id: "u1", email: "someone-else@example.com" },
      account: { provider: "google", type: "oidc", providerAccountId: "p1" },
    });
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.userRole.upsert).not.toHaveBeenCalled();
  });

  it("a password never confirms it, nor unlocks the superadmin allowlist", async () => {
    vi.stubEnv("SUPERADMIN_EMAILS", '["a@example.com"]');
    await signIn("credentials", "credentials");
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.userRole.upsert).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});
