import { beforeEach, describe, expect, it, vi } from "vitest";

// P3b fresh credential proof: only a Hub-verified password or email-code sign-in stamps credentialAuthTime.
// An OAuth callback clears it, and token refresh or session update never renew it.

const dbUser = {
  id: "user-1",
  email: "person@example.test",
  name: "Person",
  image: null,
  username: "person",
  emailVerified: new Date("2026-01-01T00:00:00Z"),
  isActive: true,
  userRoles: [{ role: { name: "user" } }],
};

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@asafarim/db", () => ({
  Prisma: {},
  prisma: {
    account: { findUnique: vi.fn(async () => ({ userId: "user-1" })), upsert: vi.fn(async () => ({})) },
    user: { findUnique: vi.fn(async () => dbUser), update: vi.fn(async () => dbUser), create: vi.fn() },
    role: { findUnique: vi.fn(async () => ({ id: "role-user" })) },
    userRole: { upsert: vi.fn(async () => ({})), findFirst: vi.fn(async () => ({})), create: vi.fn() },
    auditLog: { create: vi.fn(async () => ({})) },
  },
}));

import type { JWT } from "next-auth/jwt";
import { authConfig, stampCredentialProof } from "./config";

type JwtArgs = Parameters<NonNullable<NonNullable<typeof authConfig.callbacks>["jwt"]>>[0];
const jwt = (args: Partial<JwtArgs>) =>
  authConfig.callbacks!.jwt!({ token: {}, ...args } as JwtArgs) as Promise<JWT>;

const NOW = 1_800_000_000;
const STALE = NOW - 3600;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW * 1000);
});

describe("stampCredentialProof", () => {
  it("password and email-code sign-ins stamp the proof time", () => {
    for (const provider of ["credentials", "email-code"]) {
      const token: { credentialAuthTime?: number } = {};
      stampCredentialProof(token, { type: "credentials", provider }, NOW);
      expect(token.credentialAuthTime).toBe(NOW);
    }
  });

  it("an OAuth sign-in clears an earlier stamp instead of renewing it", () => {
    const token: { credentialAuthTime?: number } = { credentialAuthTime: NOW - 10 };
    stampCredentialProof(token, { type: "oidc", provider: "google" }, NOW);
    expect(token.credentialAuthTime).toBeUndefined();
    stampCredentialProof(token, { type: "oauth", provider: "google" }, NOW);
    expect(token.credentialAuthTime).toBeUndefined();
  });

  it("an unknown credentials provider or a missing account does not count", () => {
    const token: { credentialAuthTime?: number } = { credentialAuthTime: NOW };
    stampCredentialProof(token, { type: "credentials", provider: "something-else" }, NOW);
    expect(token.credentialAuthTime).toBeUndefined();
    stampCredentialProof(token, null, NOW);
    expect(token.credentialAuthTime).toBeUndefined();
  });
});

describe("jwt callback", () => {
  it("a password sign-in produces a fresh proof", async () => {
    const token = await jwt({
      user: { id: "user-1", email: dbUser.email },
      account: { type: "credentials", provider: "credentials", providerAccountId: "user-1" },
      trigger: "signIn",
    });
    expect(token.credentialAuthTime).toBe(NOW);
  });

  it("an email-code sign-in produces a fresh proof", async () => {
    const token = await jwt({
      user: { id: "user-1", email: dbUser.email },
      account: { type: "credentials", provider: "email-code", providerAccountId: "user-1" },
      trigger: "signIn",
    });
    expect(token.credentialAuthTime).toBe(NOW);
  });

  it("an ordinary Google callback cannot produce or keep a proof", async () => {
    const token = await jwt({
      token: { sub: "user-1", credentialAuthTime: STALE },
      user: { id: "user-1", email: dbUser.email },
      account: { type: "oidc", provider: "google", providerAccountId: "g-1" },
      trigger: "signIn",
    });
    expect(token.credentialAuthTime).toBeUndefined();
  });

  it("a token refresh does not renew a stale proof", async () => {
    const token = await jwt({ token: { sub: "user-1", credentialAuthTime: STALE } });
    expect(token.credentialAuthTime).toBe(STALE);
  });

  it("a session update does not renew a stale proof, even if the update asks for it", async () => {
    const token = await jwt({
      token: { sub: "user-1", credentialAuthTime: STALE },
      trigger: "update",
      session: { credentialAuthTime: NOW },
    });
    expect(token.credentialAuthTime).toBe(STALE);
  });

  it("a session update does not create a proof on an OAuth session", async () => {
    const token = await jwt({ token: { sub: "user-1" }, trigger: "update", session: { credentialAuthTime: NOW } });
    expect(token.credentialAuthTime).toBeUndefined();
  });
});
