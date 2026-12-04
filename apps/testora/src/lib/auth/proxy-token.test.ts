import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { IdentityUnavailableError } from "@asafarim/auth-runtime";
import type { SessionRuntime } from "@asafarim/auth-runtime/session";
import type { OidcSettings } from "./mode";

/**
 * The proxy decides on the runtime's CURRENT view of the session the cookie names, never on fields decoded from
 * the cookie. `getToken` is replaced by whatever decoded token a test sets; the runtime is a stand-in.
 */
let decoded: Record<string, unknown> | null = null;
mock.module("next-auth/jwt", { namedExports: { getToken: async () => decoded } });

const { oidcTokenReader } = await import("./proxy-token");

const SETTINGS: OidcSettings = {
  kind: "oidc",
  issuer: "https://id.example.test",
  clientId: "testora",
  clientSecret: "s",
  secret: "x".repeat(32),
  origin: "https://testora.example.test",
  sessionRedisUrl: "redis://unused:6379",
};

function reader(current: SessionRuntime["current"]) {
  const rt = { current } as unknown as SessionRuntime;
  return oidcTokenReader(SETTINGS, () => rt);
}
const req = {} as Parameters<ReturnType<typeof oidcTokenReader>>[0];

test("roles come from the runtime view, not from the cookie", async () => {
  decoded = { sub: "u1", centralSessionId: "sid-1", roles: ["superadmin"] };
  const read = reader(async () => ({ view: { identityKey: { iss: "i", sub: "u1" }, authz: { roles: ["tester"] } } }) as never);
  assert.deepEqual(await read(req), { sub: "u1", roles: ["tester"], isActive: true });
});

test("no cookie, or a cookie without a runtime session: not signed in", async () => {
  decoded = null;
  assert.equal(await reader(async () => null)(req), null);
  decoded = { sub: "u1", roles: ["admin"] }; // pre-migration cookie
  assert.equal(await reader(async () => { throw new Error("must not be asked"); })(req), null);
});

test("an ended or revoked session: not signed in on the same request", async () => {
  decoded = { sub: "u1", centralSessionId: "sid-1" };
  assert.equal(await reader(async () => null)(req), null);
});

test("identity or the store unavailable: denied", async () => {
  decoded = { sub: "u1", centralSessionId: "sid-1" };
  const read = reader(async () => {
    throw new IdentityUnavailableError();
  });
  assert.equal(await read(req), null);
});
