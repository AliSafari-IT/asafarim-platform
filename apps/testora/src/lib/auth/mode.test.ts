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

const APP_AUTH = {
  TESTORA_AUTH_MODE: "app-auth",
  TESTORA_ORIGIN: "https://qa.testora.cloud",
  TESTORA_APP_AUTH_SECRET: SECRET,
  TESTORA_SMTP_HOST: "qa-mailpit",
  TESTORA_SMTP_FROM: "Testora QA <no-reply@qa.testora.cloud>",
};

test("TESTORA_AUTH_MODE=app-auth: Testora's own accounts, STARTTLS, sign-up open, behind the proxy", () => {
  assert.deepEqual(resolveAuthMode({ ...APP_AUTH, NODE_ENV: "production", TESTORA_SMTP_CA_FILE: "/etc/testora/smtp-ca.pem" }), {
    kind: "app-auth",
    origin: "https://qa.testora.cloud",
    secret: SECRET,
    smtp: {
      host: "qa-mailpit",
      port: 587,
      security: "starttls",
      user: undefined,
      password: undefined,
      from: "Testora QA <no-reply@qa.testora.cloud>",
      caFile: "/etc/testora/smtp-ca.pem",
    },
    allowSignup: true,
    trustProxy: true,
  });
  // The OIDC settings are not needed, and not read, in this mode.
  const m = resolveAuthMode({ ...APP_AUTH, TESTORA_OIDC_ISSUER: "https://id.asafarim.site" });
  assert.equal(m.kind, "app-auth");
});

test("the default stays OIDC: an unset or `oidc` switch changes nothing; anything else refuses to start", () => {
  const oidc = {
    TESTORA_OIDC_ISSUER: "https://id.asafarim.site",
    TESTORA_OIDC_CLIENT_SECRET: "s3cret",
    AUTH_SECRET: SECRET,
    AUTH_URL: "https://testora.cloud",
    TESTORA_SESSION_REDIS_URL: "redis://testora-redis:6379",
  };
  assert.equal(resolveAuthMode(oidc).kind, "oidc");
  assert.equal(resolveAuthMode({ ...oidc, TESTORA_AUTH_MODE: "oidc" }).kind, "oidc");
  assert.throws(() => resolveAuthMode({ ...oidc, TESTORA_AUTH_MODE: "appauth" }), /TESTORA_AUTH_MODE must be/);
});

test("app-auth refuses a half or unsafe configuration", () => {
  const without = (key: keyof typeof APP_AUTH) => {
    const env: Record<string, string> = { ...APP_AUTH };
    delete env[key];
    return env;
  };
  assert.throws(() => resolveAuthMode(without("TESTORA_ORIGIN")), /TESTORA_ORIGIN/);
  assert.throws(() => resolveAuthMode(without("TESTORA_APP_AUTH_SECRET")), /TESTORA_APP_AUTH_SECRET/);
  assert.throws(() => resolveAuthMode({ ...APP_AUTH, TESTORA_APP_AUTH_SECRET: "short" }), /at least 32/);
  assert.throws(() => resolveAuthMode(without("TESTORA_SMTP_HOST")), /TESTORA_SMTP_HOST/);
  assert.throws(() => resolveAuthMode({ ...APP_AUTH, TESTORA_ORIGIN: "http://qa.testora.cloud" }), /https/);
  assert.throws(() => resolveAuthMode({ ...APP_AUTH, TESTORA_ORIGIN: "https://qa.testora.cloud/app" }), /bare origin/);
  assert.throws(() => resolveAuthMode({ ...APP_AUTH, TESTORA_SMTP_SECURITY: "none" }), /starttls/);
  assert.throws(() => resolveAuthMode({ ...APP_AUTH, TESTORA_SMTP_USER: "u" }), /go together/);
  assert.throws(() => resolveAuthMode({ ...APP_AUTH, TESTORA_ALLOW_SIGNUP: "maybe" }), /true or false/);
  const tls = resolveAuthMode({ ...APP_AUTH, TESTORA_SMTP_SECURITY: "tls", TESTORA_ALLOW_SIGNUP: "false" });
  assert.ok(tls.kind === "app-auth" && tls.smtp.port === 465 && !tls.allowSignup);
});

test("production's app-auth: secret derived from Testora's auth secret, port 465 means implicit TLS", () => {
  const env: Record<string, string> = {
    TESTORA_AUTH_MODE: "app-auth",
    TESTORA_ORIGIN: "https://testora.cloud",
    TESTORA_AUTH_SECRET: "y".repeat(40),
    AUTH_SECRET: "z".repeat(40),
    // No TESTORA_SMTP_*: the platform's own mail settings, as .env.production holds them.
    SMTP_HOST: "smtp.example.test",
    SMTP_PORT: "465",
    SMTP_USER: "no-reply@asafarim.com",
    SMTP_PASSWORD: "pa$$word",
    SMTP_FROM: "ASafariM <no-reply@asafarim.com>",
  };
  const m = resolveAuthMode(env);
  assert.ok(m.kind === "app-auth");
  assert.match(m.secret, /^[0-9a-f]{64}$/);
  assert.notEqual(m.secret, env.TESTORA_AUTH_SECRET, "never the auth secret itself");
  assert.equal(m.secret, (resolveAuthMode(env) as typeof m).secret, "stable across starts");
  assert.deepEqual(m.smtp, {
    host: "smtp.example.test",
    port: 465,
    security: "tls",
    user: "no-reply@asafarim.com",
    password: "pa$$word",
    from: "ASafariM <no-reply@asafarim.com>",
    caFile: undefined,
  });
  // An explicit secret wins; without either it refuses to start.
  const own = resolveAuthMode({ ...env, TESTORA_APP_AUTH_SECRET: SECRET });
  assert.ok(own.kind === "app-auth" && own.secret === SECRET);
  const { TESTORA_AUTH_SECRET: _a, AUTH_SECRET: _b, ...none } = env;
  assert.throws(() => resolveAuthMode(none), /TESTORA_APP_AUTH_SECRET/);
  // 587 (or unset) stays STARTTLS.
  const starttls = resolveAuthMode({ ...env, SMTP_PORT: "587" });
  assert.ok(starttls.kind === "app-auth" && starttls.smtp.security === "starttls");
  const secure = resolveAuthMode({ ...env, SMTP_PORT: "2465", SMTP_SECURE: "true" });
  assert.ok(secure.kind === "app-auth" && secure.smtp.security === "tls");
  // Testora's own settings win as a whole: never a mix of the two.
  const mixed = resolveAuthMode({ ...env, TESTORA_SMTP_HOST: "qa-os-mailpit", TESTORA_SMTP_FROM: "QA <qa@x.test>" });
  assert.ok(mixed.kind === "app-auth" && mixed.smtp.host === "qa-os-mailpit" && mixed.smtp.user === undefined);
  const { SMTP_HOST: _h, ...noMail } = env;
  assert.throws(() => resolveAuthMode(noMail), /SMTP_HOST/);
});
