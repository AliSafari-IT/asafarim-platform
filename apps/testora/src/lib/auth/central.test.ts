import assert from "node:assert/strict";
import { test } from "node:test";
import { IdentityUnavailableError } from "@asafarim/auth-runtime";
import type { SessionRuntime } from "@asafarim/auth-runtime/session";
import { callbackUrl, rolesOf, testoraCentralAuth } from "./central";
import type { OidcSettings } from "./mode";

/**
 * Unit tests of Testora's wiring onto the shared session runtime: what the Auth.js
 * session shows and when it shows nothing. The runtime here is a hand-written stand-in
 * returning fixed views; the runtime itself (store, refresh, revalidation, back-channel
 * logout) is tested in its own package against the real provider. These tests are NOT
 * real-provider evidence for Testora.
 */
const SETTINGS: OidcSettings = {
  kind: "oidc",
  issuer: "https://id.example.test",
  clientId: "testora",
  clientSecret: "s",
  secret: "x".repeat(32),
  origin: "https://testora.example.test",
  sessionRedisUrl: "redis://unused:6379",
};

type Current = Awaited<ReturnType<SessionRuntime["current"]>>;

function runtimeReturning(current: () => Promise<Current>): () => SessionRuntime {
  const rt = { current } as unknown as SessionRuntime;
  return () => rt;
}

function view(sub: string, authz: unknown) {
  return { view: { identityKey: { iss: SETTINGS.issuer, sub }, authz } } as unknown as Current;
}

async function resolve(runtime: () => SessionRuntime, token: Record<string, unknown>) {
  const { config } = testoraCentralAuth(SETTINGS, runtime);
  const t = await config.callbacks.jwt({ token });
  if (!t) return null;
  return config.callbacks.session({ session: { user: { name: "N" }, expires: "" }, token: t });
}

test("the callback URL is the one registered for the testora client", () => {
  assert.equal(callbackUrl("https://testora.cloud"), "https://testora.cloud/api/auth/callback/asafarim");
});

test("rolesOf: the current authorization's roles, none without a fresh read", () => {
  assert.deepEqual(rolesOf({ roles: ["tester", "admin"] }), ["tester", "admin"]);
  assert.deepEqual(rolesOf(undefined), []);
  assert.deepEqual(rolesOf({ roles: "admin" }), []);
});

test("a live session shows the runtime's CURRENT roles and Testora's session fields", async () => {
  const s = await resolve(runtimeReturning(async () => view("u1", { roles: ["tester"] })), {
    sub: "u1",
    signedInAt: Math.floor(Date.now() / 1000),
    centralSessionId: "sid-1",
    roles: ["superadmin"], // a stale snapshot in the cookie must not be what the session shows
  });
  assert.ok(s?.user);
  assert.deepEqual(s.user, {
    name: "N",
    id: "u1",
    roles: ["tester"],
    username: null,
    emailVerified: null,
    isActive: true,
  });
});

test("an ended session (runtime has none) signs out", async () => {
  const s = await resolve(runtimeReturning(async () => null), {
    sub: "u1",
    signedInAt: Math.floor(Date.now() / 1000),
    centralSessionId: "sid-1",
  });
  assert.equal(s, null);
});

test("a runtime session of another subject is refused", async () => {
  const s = await resolve(runtimeReturning(async () => view("someone-else", { roles: ["admin"] })), {
    sub: "u1",
    signedInAt: Math.floor(Date.now() / 1000),
    centralSessionId: "sid-1",
  });
  assert.equal(s, null);
});

test("a cookie from before the migration (no runtime session) is not accepted", async () => {
  const s = await resolve(runtimeReturning(async () => view("u1", { roles: ["admin"] })), {
    sub: "u1",
    signedInAt: Math.floor(Date.now() / 1000),
    roles: ["admin"],
    sid: "old",
  });
  assert.equal(s, null);
});

test("identity unavailable: no user and no roles, but an error the guards turn into a typed failure", async () => {
  const s = await resolve(
    runtimeReturning(async () => {
      throw new IdentityUnavailableError();
    }),
    { sub: "u1", signedInAt: Math.floor(Date.now() / 1000), centralSessionId: "sid-1" },
  );
  assert.ok(s);
  assert.equal(s.user, undefined);
  assert.equal((s as { error?: string }).error, "IdentityUnavailable");
});
