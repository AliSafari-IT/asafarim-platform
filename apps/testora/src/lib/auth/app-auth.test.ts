import assert from "node:assert/strict";
import { test } from "node:test";
import type { AppAuthSettings } from "./mode";
import { appAuthIdentity, appAuthSessionFor, sessionRef, toSession } from "./app-auth";
import { appAuthTokenReader } from "./proxy-token";

const SETTINGS: AppAuthSettings = {
  kind: "app-auth",
  origin: "https://qa.testora.example",
  secret: "x".repeat(32),
  smtp: { host: "mail.test", port: 587, security: "starttls", from: "Testora <no-reply@qa.testora.example>" },
  allowSignup: true,
  trustProxy: true,
};
const USER = { id: "4f6b2a7e-0000-4000-8000-000000000001", email: "tester@example.test", fresh: true };

test("an app-auth account's grant key is (Testora's own origin, the account id): never an identity-service issuer", () => {
  assert.deepEqual(appAuthIdentity(SETTINGS, USER.id), { iss: "https://qa.testora.example", sub: USER.id });
});

test("roles are the account's grants, read on every check; signing in grants nothing", async () => {
  const seen: unknown[] = [];
  const current = await appAuthSessionFor(SETTINGS, "token", {
    auth: { userFromToken: async (t) => (t === "token" ? USER : null) },
    roles: async (key) => {
      seen.push(key);
      return [];
    },
  });
  assert.deepEqual(current?.roles, []);
  assert.deepEqual(seen, [{ iss: SETTINGS.origin, sub: USER.id }]);
  const admin = await appAuthSessionFor(SETTINGS, "token", {
    auth: { userFromToken: async () => USER },
    roles: async () => ["admin"],
  });
  assert.deepEqual(toSession(admin!.user, admin!.roles).user, {
    id: USER.id,
    email: USER.email,
    name: null,
    image: null,
    roles: ["admin"],
    username: null,
    emailVerified: null,
    isActive: true,
  });
});

test("no cookie or an ended session: signed out, and the grant store isn't asked", async () => {
  let asked = false;
  const deps = { auth: { userFromToken: async () => null }, roles: async () => ((asked = true), []) };
  assert.equal(await appAuthSessionFor(SETTINGS, undefined, deps), null);
  assert.equal(await appAuthSessionFor(SETTINGS, "ended", deps), null);
  assert.equal(asked, false);
});

test("the proxy reads the __Host- cookie, and denies (never allows) when the database can't answer", async () => {
  const names: string[] = [];
  const req = (value?: string) => ({
    cookies: { get: (n: string) => (names.push(n), value === undefined ? undefined : { name: n, value }) },
  });
  const ok = appAuthTokenReader(SETTINGS, { auth: { userFromToken: async () => USER }, roles: async () => ["tester"] });
  assert.deepEqual(await ok(req("t") as never), { sub: USER.id, roles: ["tester"], isActive: true });
  assert.equal(names[0], "__Host-testora-auth.sid");
  const down = appAuthTokenReader(SETTINGS, {
    auth: { userFromToken: async () => USER },
    roles: async () => {
      throw new Error("connection refused");
    },
  });
  assert.equal(await down(req("t") as never), null);
  assert.equal(await ok(req() as never), null);
});

test("the session reference is a hash of the cookie, never the cookie itself", () => {
  const ref = sessionRef("abc");
  assert.match(ref, /^[0-9a-f]{64}$/);
  assert.notEqual(ref, sessionRef("abd"));
});
