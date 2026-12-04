import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAuthMode, safeCallbackPath, TESTORA_CLIENT_ID } from "./mode";

const SECRET = "x".repeat(32);

test("no issuer outside production: the platform (Hub) session, as before", () => {
  assert.deepEqual(resolveAuthMode({}), { kind: "platform" });
  assert.deepEqual(resolveAuthMode({ TESTORA_OIDC_ISSUER: "  " }), { kind: "platform" });
  assert.deepEqual(resolveAuthMode({ NODE_ENV: "development" }), { kind: "platform" });
});

test("no issuer in production: start-up fails instead of falling back to the platform cookie", () => {
  assert.throws(() => resolveAuthMode({ NODE_ENV: "production" }), /TESTORA_OIDC_ISSUER is required in production/);
  assert.throws(
    () => resolveAuthMode({ NODE_ENV: "production", TESTORA_OIDC_ISSUER: " " }),
    /TESTORA_OIDC_ISSUER is required in production/,
  );
  // `next build` evaluates route modules with NODE_ENV=production but no deploy configuration; the start is checked.
  assert.deepEqual(resolveAuthMode({ NODE_ENV: "production", NEXT_PHASE: "phase-production-build" }), {
    kind: "platform",
  });
});

test("issuer set: OIDC with the testora client and no trailing slash", () => {
  const mode = resolveAuthMode({
    TESTORA_OIDC_ISSUER: "https://id.asafarim.site/",
    TESTORA_OIDC_CLIENT_SECRET: "s3cret",
    AUTH_SECRET: SECRET,
    AUTH_URL: "https://testora.cloud/",
    TESTORA_SESSION_REDIS_URL: "redis://testora-redis:6379",
  });
  assert.deepEqual(mode, {
    kind: "oidc",
    issuer: "https://id.asafarim.site",
    clientId: TESTORA_CLIENT_ID,
    clientSecret: "s3cret",
    secret: SECRET,
    origin: "https://testora.cloud",
    sessionRedisUrl: "redis://testora-redis:6379",
  });
});

test("TESTORA_AUTH_SECRET wins over the shared AUTH_SECRET", () => {
  const mode = resolveAuthMode({
    TESTORA_OIDC_ISSUER: "https://id.asafarim.site",
    TESTORA_OIDC_CLIENT_SECRET: "s",
    AUTH_SECRET: SECRET,
    TESTORA_AUTH_SECRET: "y".repeat(40),
    AUTH_URL: "https://testora.cloud",
    TESTORA_SESSION_REDIS_URL: "redis://r:6379",
  });
  assert.equal(mode.kind === "oidc" && mode.secret, "y".repeat(40));
});

test("a half-configured OIDC deploy fails at start-up", () => {
  const base = {
    TESTORA_OIDC_ISSUER: "https://id.asafarim.site",
    TESTORA_OIDC_CLIENT_SECRET: "s",
    AUTH_SECRET: SECRET,
    AUTH_URL: "https://testora.cloud",
    TESTORA_SESSION_REDIS_URL: "redis://r:6379",
  };
  assert.throws(() => resolveAuthMode({ ...base, TESTORA_OIDC_CLIENT_SECRET: "" }), /CLIENT_SECRET/);
  assert.throws(() => resolveAuthMode({ ...base, AUTH_SECRET: "short" }), /AUTH_SECRET/);
  assert.throws(() => resolveAuthMode({ ...base, TESTORA_OIDC_ISSUER: "not a url" }), /not a URL/);
  assert.throws(() => resolveAuthMode({ ...base, TESTORA_OIDC_ISSUER: "http://id.asafarim.site" }), /https/);
  assert.throws(() => resolveAuthMode({ ...base, TESTORA_OIDC_ISSUER: "https://id.asafarim.site/?x=1" }), /query/);
  assert.throws(() => resolveAuthMode({ ...base, AUTH_URL: undefined }), /TESTORA_ORIGIN/);
  assert.throws(() => resolveAuthMode({ ...base, AUTH_URL: "http://testora.cloud" }), /TESTORA_ORIGIN must be https/);
  assert.throws(() => resolveAuthMode({ ...base, TESTORA_SESSION_REDIS_URL: "" }), /TESTORA_SESSION_REDIS_URL/);
  // TESTORA_ORIGIN wins over the AUTH_URL the other apps share.
  const own = resolveAuthMode({ ...base, TESTORA_ORIGIN: "https://staging.testora.cloud" });
  assert.equal(own.kind === "oidc" && own.origin, "https://staging.testora.cloud");
  // http is fine for a local identity service.
  assert.equal(resolveAuthMode({ ...base, TESTORA_OIDC_ISSUER: "http://localhost:4010" }).kind, "oidc");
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
