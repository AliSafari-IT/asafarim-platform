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
    auditLog: { create: vi.fn() },
  },
}));

import { getBooleanSetting, prisma } from "@asafarim/db";
import { authConfig } from "./config";

const db = prisma as unknown as {
  account: Record<"findUnique" | "upsert", ReturnType<typeof vi.fn>>;
  user: Record<"findUnique" | "create", ReturnType<typeof vi.fn>>;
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

type Where = { where: { id?: string; email?: string } };

/** Makes the user table answer like it already holds `dbUser`, by id or email. */
function userExists() {
  db.user.findUnique.mockImplementation(async ({ where }: Where) =>
    where.id === dbUser.id || where.email === dbUser.email ? dbUser : null
  );
}

function googleSignIn() {
  return authConfig.callbacks!.signIn!({
    user: { id: "google-generated-id", email: dbUser.email, name: dbUser.name },
    account: { provider: "google", providerAccountId: "g-1", type: "oidc" },
  } as never);
}

describe("Google sign-in and the registration.open setting (#1034)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.account.findUnique.mockResolvedValue(null);
    db.user.findUnique.mockResolvedValue(null);
    db.user.create.mockImplementation(async () => {
      userExists();
      return dbUser;
    });
    db.userRole.findFirst.mockResolvedValue({ id: "role-1" });
  });

  it("closed: creates no account for a new user and sends them to the explanation", async () => {
    vi.mocked(getBooleanSetting).mockResolvedValue(false);

    expect(await googleSignIn()).toBe("/sign-in?error=RegistrationClosed");
    expect(db.user.create).not.toHaveBeenCalled();
    expect(db.account.upsert).not.toHaveBeenCalled();
  });

  it("closed: still signs in a user whose Google account is linked", async () => {
    vi.mocked(getBooleanSetting).mockResolvedValue(false);
    db.account.findUnique.mockResolvedValue({ userId: dbUser.id });
    userExists();

    expect(await googleSignIn()).toBe(true);
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it("closed: links Google to an existing account with the same email", async () => {
    vi.mocked(getBooleanSetting).mockResolvedValue(false);
    userExists();

    expect(await googleSignIn()).toBe(true);
    expect(db.user.create).not.toHaveBeenCalled();
    expect(db.account.upsert).toHaveBeenCalledTimes(1);
  });

  it("open: creates an account for a new user, reading the setting with an open fallback", async () => {
    vi.mocked(getBooleanSetting).mockResolvedValue(true);

    expect(await googleSignIn()).toBe(true);
    expect(getBooleanSetting).toHaveBeenCalledWith("registration.open", true);
    expect(db.user.create).toHaveBeenCalledTimes(1);
  });

  it("any other failure still denies the sign-in", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db.account.findUnique.mockRejectedValue(new Error("db unreachable"));

    expect(await googleSignIn()).toBe(false);
    log.mockRestore();
  });
});
