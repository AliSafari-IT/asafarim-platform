import assert from "node:assert/strict";
import { test } from "node:test";
import { endSessionUrl, resolveAuthMode, safeCallbackPath, TESTORA_CLIENT_ID } from "./mode";

const SECRET = "x".repeat(32);

test("no issuer: the platform (Hub) session, as before", () => {
  assert.deepEqual(resolveAuthMode({}), { kind: "platform" });
  assert.deepEqual(resolveAuthMode({ TESTORA_OIDC_ISSUER: "  " }), { kind: "platform" });
});

test("issuer set: OIDC with the testora client and no trailing slash", () => {
  const mode = resolveAuthMode({
    TESTORA_OIDC_ISSUER: "https://id.asafarim.site/",
    TESTORA_OIDC_CLIENT_SECRET: "s3cret",
    AUTH_SECRET: SECRET,
  });
  assert.deepEqual(mode, {
    kind: "oidc",
    issuer: "https://id.asafarim.site",
    clientId: TESTORA_CLIENT_ID,
    clientSecret: "s3cret",
    secret: SECRET,
  });
});

test("TESTORA_AUTH_SECRET wins over the shared AUTH_SECRET", () => {
  const mode = resolveAuthMode({
    TESTORA_OIDC_ISSUER: "https://id.asafarim.site",
    TESTORA_OIDC_CLIENT_SECRET: "s",
    AUTH_SECRET: SECRET,
    TESTORA_AUTH_SECRET: "y".repeat(40),
  });
  assert.equal(mode.kind === "oidc" && mode.secret, "y".repeat(40));
});

test("a half-configured OIDC deploy fails at start-up", () => {
  const base = { TESTORA_OIDC_ISSUER: "https://id.asafarim.site", TESTORA_OIDC_CLIENT_SECRET: "s", AUTH_SECRET: SECRET };
  assert.throws(() => resolveAuthMode({ ...base, TESTORA_OIDC_CLIENT_SECRET: "" }), /CLIENT_SECRET/);
  assert.throws(() => resolveAuthMode({ ...base, AUTH_SECRET: "short" }), /AUTH_SECRET/);
  assert.throws(() => resolveAuthMode({ ...base, TESTORA_OIDC_ISSUER: "not a url" }), /not a URL/);
  assert.throws(() => resolveAuthMode({ ...base, TESTORA_OIDC_ISSUER: "http://id.asafarim.site" }), /https/);
  assert.throws(() => resolveAuthMode({ ...base, TESTORA_OIDC_ISSUER: "https://id.asafarim.site/?x=1" }), /query/);
  // http is fine for a local identity service.
  assert.equal(resolveAuthMode({ ...base, TESTORA_OIDC_ISSUER: "http://localhost:4010" }).kind, "oidc");
});

test("end-session URL names the client and comes back to the visitor's origin", () => {
  const url = new URL(endSessionUrl({ issuer: "https://id.asafarim.site", clientId: "testora" }, "https://testora.cloud"));
  assert.equal(url.origin + url.pathname, "https://id.asafarim.site/session/end");
  assert.equal(url.searchParams.get("client_id"), "testora");
  assert.equal(url.searchParams.get("post_logout_redirect_uri"), "https://testora.cloud/");
});

test("callbackUrl is only ever a path on this site", () => {
  assert.equal(safeCallbackPath("/runs?x=1#y"), "/runs?x=1#y");
  assert.equal(safeCallbackPath("/"), "/");
  for (const bad of [
    null,
    undefined,
    "",
    "https://evil.example/",
    "//evil.example/",
    "/\\evil.example",
    "\\\\evil.example",
    "/x\ty",
    "/x y",
    "javascript:alert(1)",
    "/sign-in",
    "/sign-in?callbackUrl=/x",
    `/${"a".repeat(3000)}`,
  ]) {
    assert.equal(safeCallbackPath(bad), "/", String(bad));
  }
});
