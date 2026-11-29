import assert from "node:assert/strict";
import { test } from "node:test";
import { OIDC_SESSION_COOKIE, OIDC_SESSION_MAX_AGE_SECONDS, type OidcSettings } from "./mode";
import { checkSessionToken, oidcAuthConfig, type SessionRef } from "./oidc-config";

const settings: OidcSettings = {
  kind: "oidc",
  issuer: "https://id.asafarim.site",
  clientId: "testora",
  clientSecret: "s",
  secret: "x".repeat(32),
};
const NOW = 1_800_000_000;

function setup(revoked: (s: SessionRef) => boolean = () => false) {
  const seen: SessionRef[] = [];
  const config = oidcAuthConfig(settings, {
    now: () => NOW,
    isRevoked: async (s) => {
      seen.push(s);
      return revoked(s);
    },
  });
  return { config, seen };
}

test("the session cookie is host-only, Secure, HttpOnly and SameSite=Lax", () => {
  const { config } = setup();
  assert.equal(config.cookies.sessionToken.name, OIDC_SESSION_COOKIE);
  assert.ok(OIDC_SESSION_COOKIE.startsWith("__Host-"));
  assert.deepEqual(config.cookies.sessionToken.options, { httpOnly: true, sameSite: "lax", path: "/", secure: true });
  assert.ok(!("domain" in config.cookies.sessionToken.options));
});

test("the provider is a confidential client with PKCE, state and nonce, asking for roles", () => {
  const [p] = setup().config.providers;
  assert.ok(p);
  assert.equal(p.issuer, "https://id.asafarim.site");
  assert.equal(p.client.token_endpoint_auth_method, "client_secret_basic");
  assert.deepEqual(p.checks, ["pkce", "state", "nonce"]);
  assert.match(p.authorization.params.scope, /\broles\b/);
});

test("at sign-in the token keeps sub, sid, roles and when it started", async () => {
  const { config, seen } = setup();
  const token = await config.callbacks.jwt({
    token: {},
    account: { provider: "asafarim" },
    profile: { sub: "user-1", sid: "sid-1", roles: ["tester"] },
  });
  assert.deepEqual(token, { sub: "user-1", sid: "sid-1", roles: ["tester"], signedInAt: NOW });
  assert.deepEqual(seen, [{ sub: "user-1", sid: "sid-1", signedInAt: NOW }]);
});

test("a sign-in without a subject is refused", async () => {
  const { config } = setup();
  assert.equal(await config.callbacks.jwt({ token: {}, account: {}, profile: {} }), null);
});

test("a session ends 12 h after sign-in, however active", async () => {
  const deps = { isRevoked: async () => false, now: () => NOW };
  const start = NOW - OIDC_SESSION_MAX_AGE_SECONDS;
  assert.equal(await checkSessionToken({ sub: "u", signedInAt: start }, deps), null);
  assert.ok(await checkSessionToken({ sub: "u", signedInAt: start + 1 }, deps));
});

test("a token this config didn't issue (no stamp, no sub) is not a session", async () => {
  const deps = { isRevoked: async () => false, now: () => NOW };
  assert.equal(await checkSessionToken({ sub: "u" }, deps), null);
  assert.equal(await checkSessionToken({ signedInAt: NOW }, deps), null);
  assert.equal(await checkSessionToken(null, deps), null);
});

test("a session a back-channel logout covers is ended", async () => {
  const { config } = setup((s) => s.sid === "sid-1");
  const token = { sub: "user-1", sid: "sid-1", roles: [], signedInAt: NOW - 60 };
  assert.equal(await config.callbacks.jwt({ token }), null);
  assert.ok(await config.callbacks.jwt({ token: { ...token, sid: "sid-2" } }));
});

test("the session has the shape the access policy reads", () => {
  const { config } = setup();
  const session = config.callbacks.session({
    session: { user: { name: "Ali", email: "a@example.test" } },
    token: { sub: "user-1", roles: ["tester", "admin"] },
  });
  assert.deepEqual(session.user, {
    name: "Ali",
    email: "a@example.test",
    id: "user-1",
    roles: ["tester", "admin"],
    username: null,
    emailVerified: null,
    isActive: true,
  });
});
