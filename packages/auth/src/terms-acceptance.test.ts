import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

vi.mock("@asafarim/db", () => ({
  getBooleanSetting: vi.fn(),
  prisma: {
    account: { findUnique: vi.fn(), upsert: vi.fn() },
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    userRole: { findFirst: vi.fn() },
    auditLog: { create: vi.fn(), count: vi.fn(), deleteMany: vi.fn() },
  },
}));

import { getBooleanSetting, prisma } from "@asafarim/db";
import { authConfig } from "./config";
import { TERMS_VERSION } from "./legal";
import { MAX_REGISTRATIONS_PER_HOUR, registerUser } from "./register";

const db = prisma as unknown as {
  account: Record<"findUnique" | "upsert", ReturnType<typeof vi.fn>>;
  user: Record<"findUnique" | "create" | "update", ReturnType<typeof vi.fn>>;
  auditLog: Record<"create" | "count" | "deleteMany", ReturnType<typeof vi.fn>>;
  userRole: { findFirst: ReturnType<typeof vi.fn> };
};

const dbUser = {
  id: "user-1",
  email: "person@example.com",
  name: "Person",
  username: "person",
  image: null,
  emailVerified: new Date("2026-01-01"),
  isActive: true,
  userRoles: [],
};

const form = {
  username: "person",
  email: dbUser.email,
  password: "a-long-password",
};

type Where = { where: { id?: string; email?: string } };

/** Makes the user table answer like it already holds `user`, by id or email. */
function userExists(user: { username: string | null } = dbUser) {
  db.user.findUnique.mockImplementation(async ({ where }: Where) =>
    where.id === dbUser.id || where.email === dbUser.email
      ? { ...dbUser, ...user }
      : null
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getBooleanSetting).mockResolvedValue(true);
  db.auditLog.create.mockResolvedValue({ id: "request" });
  db.auditLog.count.mockResolvedValue(1);
  db.account.findUnique.mockResolvedValue(null);
  db.user.findUnique.mockResolvedValue(null);
  db.user.create.mockImplementation(async () => {
    userExists();
    return dbUser;
  });
  db.userRole.findFirst.mockResolvedValue({ id: "role-1" });
});

describe("accepting the terms with email + password (#1033)", () => {
  it.each([
    ["missing", {}],
    ["false", { acceptTerms: false }],
    ['the text "true"', { acceptTerms: "true" }],
  ])(
    "refuses to create an account when acceptTerms is %s",
    async (_, extra) => {
      expect(await registerUser({ ...form, ...extra })).toEqual({
        ok: false,
        status: 400,
        error: "Please agree to the Terms of Service to create an account.",
      });
      expect(db.user.create).not.toHaveBeenCalled();
    }
  );

  it("saves the acceptance with the user, using the server's version", async () => {
    const result = await registerUser({
      ...form,
      acceptTerms: true,
      termsVersion: "sent-by-the-browser",
    });

    expect(result.ok).toBe(true);
    expect(db.user.create.mock.calls[0][0].data.termsAcceptances).toEqual({
      create: { termsVersion: TERMS_VERSION, method: "password" },
    });
  });
});

describe("registering", () => {
  it("doesn't reveal that an address already has an account", async () => {
    db.user.findUnique.mockImplementation(async ({ where }: Where) => (where.email ? dbUser : null));
    expect(await registerUser({ ...form, acceptTerms: true })).toEqual({ ok: true, user: null });
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it("stops at the limit", async () => {
    db.auditLog.count.mockResolvedValue(MAX_REGISTRATIONS_PER_HOUR + 1);
    expect(await registerUser({ ...form, acceptTerms: true })).toMatchObject({ ok: false, status: 429 });
    expect(db.user.create).not.toHaveBeenCalled();
  });
});

describe("accepting the terms with Google (#1033)", () => {
  function googleSignIn() {
    return authConfig.callbacks!.signIn!({
      user: { id: "google-id", email: dbUser.email, name: dbUser.name },
      account: { provider: "google", providerAccountId: "g-1", type: "oidc" },
    } as never);
  }

  it("saves the acceptance when a new user is created", async () => {
    expect(await googleSignIn()).toBe(true);
    expect(db.user.create.mock.calls[0][0].data.termsAcceptances).toEqual({
      create: { termsVersion: TERMS_VERSION, method: "google" },
    });
  });

  it("saves nothing for an existing user", async () => {
    // Without a username, so the sign-in also updates the user row.
    userExists({ username: null });
    db.user.update.mockResolvedValue(dbUser);

    expect(await googleSignIn()).toBe(true);
    expect(db.user.create).not.toHaveBeenCalled();
    expect(db.user.update).toHaveBeenCalledTimes(1);
    expect(db.user.update.mock.calls[0][0].data).not.toHaveProperty(
      "termsAcceptances"
    );
  });
});
