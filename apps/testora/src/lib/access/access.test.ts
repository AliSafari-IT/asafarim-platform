import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { AuthenticationRequiredError, IdentityUnavailableError } from "@asafarim/auth-runtime";
import { hashSecret, isValidVerifier, newSecret, normalizeCode, pkceChallenge } from "./codes";
import { canInvite, canRevoke, isRole, validLabel } from "./store";
import { logAccess, reasonCode } from "./audit";
import { authorizeUrl, redeemAtHub, resolveLinkSettings } from "./hub-link";
import { resolveAccessSession } from "./session";
import { testoraAuthorization } from "../auth/central";
import { isAllowed } from "../access-policy";

/**
 * Unit tests for Testora's own access (P3b, asafarim-os#339). Pure logic and fakes only; the transactional rules,
 * races and owner resolution run against a real Postgres in access.integration.test.ts.
 */

const ISS = "https://id.example.test";
const SECRET = "s".repeat(40);

test("PKCE S256 matches RFC 7636 appendix B; verifiers are 43 chars of the unreserved set", () => {
  assert.equal(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  const v = newSecret();
  assert.equal(v.length, 43);
  assert.ok(isValidVerifier(v));
  assert.equal(isValidVerifier("short"), false);
  assert.notEqual(newSecret(), newSecret());
});

test("codes are stored as SHA-256 only; pasted codes are normalized, anything else refused", () => {
  const code = newSecret();
  assert.equal(hashSecret(code).length, 32);
  assert.equal(normalizeCode(`  ${code.slice(0, 20)} ${code.slice(20)}\n`), code);
  assert.equal(normalizeCode("x"), null);
  assert.equal(normalizeCode(42), null);
  assert.equal(normalizeCode(`${code}a`), null);
});

test("role matrix: admin invites/revokes tester only; superadmin any; tester and no role nothing", () => {
  for (const role of ["tester", "admin", "superadmin"] as const) {
    assert.equal(canInvite(["superadmin"], role), true);
    assert.equal(canRevoke(["superadmin"], role), true);
    assert.equal(canInvite(["admin"], role), role === "tester");
    assert.equal(canRevoke(["admin"], role), role === "tester");
    assert.equal(canInvite(["tester"], role), false);
    assert.equal(canInvite([], role), false);
    // An identity claim is never a Testora role.
    assert.equal(canInvite(["identity.admin"], role), false);
  }
  assert.equal(isRole("identity.admin"), false);
  assert.equal(isRole("tester"), true);
});

test("invite labels: short, no e-mail address", () => {
  assert.equal(validLabel("  QA   contractor 2 "), "QA contractor 2");
  assert.equal(validLabel("someone@example.com"), null);
  assert.equal(validLabel(""), null);
  assert.equal(validLabel("x".repeat(61)), null);
});

test("refreshAuthorization: roles come from grants only; claim roles (identity.admin, tester, malformed) are ignored", async () => {
  const seen: { iss: string; sub: string }[] = [];
  const hook = testoraAuthorization(async (key) => {
    seen.push(key);
    return [];
  });
  for (const roles of [["identity.admin"], ["tester"], ["superadmin"], "admin", null]) {
    const out = await hook({ claims: { sub: "u1", roles }, session: { identityKey: { iss: ISS, sub: "u1" } } });
    assert.deepEqual(out, { roles: [] });
  }
  assert.deepEqual(seen[0], { iss: ISS, sub: "u1" });

  const granted = testoraAuthorization(async () => ["tester"]);
  assert.deepEqual(await granted({ claims: { sub: "u1", roles: [] }, session: { identityKey: { iss: ISS, sub: "u1" } } }), {
    roles: ["tester"],
  });
});

test("refreshAuthorization: a database error throws (the runtime answers 503 and keeps the session), never []", async () => {
  const hook = testoraAuthorization(async () => {
    throw new Error("connection refused");
  });
  const logged: string[] = [];
  const orig = console.info;
  console.info = (s: string) => logged.push(s);
  try {
    await assert.rejects(hook({ claims: { sub: "u1" }, session: { identityKey: { iss: ISS, sub: "u1" } } }));
  } finally {
    console.info = orig;
  }
  assert.deepEqual(logged.map((l) => JSON.parse(l)), [{ scope: "testora.access", event: "authz.unavailable" }]);
});

test("log lines carry an event and a reason code only; free text becomes `other`", () => {
  const lines: string[] = [];
  logAccess("grant.denied", "inviter_without_authority", (l) => lines.push(l));
  logAccess("link.refused", "user@example.com 1b4e28ba-2fa1-11d2-883f-0016d3cca427", (l) => lines.push(l));
  assert.deepEqual(lines.map((l) => JSON.parse(l)), [
    { scope: "testora.access", event: "grant.denied", code: "inviter_without_authority" },
    { scope: "testora.access", event: "link.refused", code: "other" },
  ]);
  assert.equal(reasonCode(null), null);
});

test("link settings: off by default; on needs https Hub + a long secret", () => {
  assert.equal(resolveLinkSettings({}), null);
  assert.equal(resolveLinkSettings({ TESTORA_LEGACY_LINK_ENABLED: "false", TESTORA_LINK_HUB_ORIGIN: "https://hub.example.test" }), null);
  assert.throws(() => resolveLinkSettings({ TESTORA_LEGACY_LINK_ENABLED: "true" }));
  assert.throws(() =>
    resolveLinkSettings({ TESTORA_LEGACY_LINK_ENABLED: "true", TESTORA_LINK_HUB_ORIGIN: "http://hub.example.test", TESTORA_LINK_CLIENT_SECRET: SECRET }),
  );
  assert.throws(() =>
    resolveLinkSettings({ TESTORA_LEGACY_LINK_ENABLED: "true", TESTORA_LINK_HUB_ORIGIN: "https://hub.example.test", TESTORA_LINK_CLIENT_SECRET: "short" }),
  );
  assert.deepEqual(
    resolveLinkSettings({ TESTORA_LEGACY_LINK_ENABLED: "true", TESTORA_LINK_HUB_ORIGIN: "https://hub.example.test/x", TESTORA_LINK_CLIENT_SECRET: SECRET }),
    { hubOrigin: "https://hub.example.test", clientId: "testora", clientSecret: SECRET },
  );
});

const SETTINGS = { hubOrigin: "https://hub.example.test", clientId: "testora", clientSecret: SECRET };

test("authorize URL: client_id, state, S256 challenge only; never a redirect_uri, verifier or e-mail", () => {
  const u = new URL(authorizeUrl(SETTINGS, "st", "ch"));
  assert.equal(u.origin + u.pathname, "https://hub.example.test/link/authorize");
  assert.deepEqual([...u.searchParams.keys()].sort(), ["client_id", "code_challenge", "code_challenge_method", "state"]);
  assert.equal(u.searchParams.get("code_challenge_method"), "S256");
});

test("Hub redemption: client auth + code + verifier in a POST body, no redirects followed; strict answer parsing", async () => {
  const verifier = newSecret();
  let seen: { url: string; init: RequestInit } | null = null;
  const fake = (status: number, body: unknown) =>
    (async (url: string | URL | Request, init?: RequestInit) => {
      seen = { url: String(url), init: init ?? {} };
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;

  assert.deepEqual(await redeemAtHub(SETTINGS, "the-code", verifier, fake(200, { platform_user_id: "ckabc123" })), {
    ok: true,
    platformUserId: "ckabc123",
  });
  const s = seen as unknown as { url: string; init: RequestInit };
  assert.equal(s.url, "https://hub.example.test/api/link/token");
  assert.equal(s.init.method, "POST");
  assert.equal(s.init.redirect, "manual");
  const auth = new Headers(s.init.headers).get("authorization")!;
  assert.equal(Buffer.from(auth.replace("Basic ", ""), "base64").toString(), `testora:${SECRET}`);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(String(s.init.body))), { code: "the-code", code_verifier: verifier });

  assert.deepEqual(await redeemAtHub(SETTINGS, "c", verifier, fake(400, {})), { ok: false, reason: "hub_refused" });
  assert.deepEqual(await redeemAtHub(SETTINGS, "c", verifier, fake(302, {})), { ok: false, reason: "hub_refused" });
  assert.deepEqual(await redeemAtHub(SETTINGS, "c", verifier, fake(503, {})), { ok: false, reason: "hub_unavailable" });
  assert.deepEqual(await redeemAtHub(SETTINGS, "c", verifier, fake(200, { platform_user_id: "a b" })), { ok: false, reason: "hub_refused" });
  assert.deepEqual(await redeemAtHub(SETTINGS, "c", verifier, fake(200, { email: "x@example.com" })), { ok: false, reason: "hub_refused" });
  assert.deepEqual(await redeemAtHub(SETTINGS, "c", "bad", fake(200, { platform_user_id: "x" })), { ok: false, reason: "hub_refused" });
  const down = (async () => {
    throw new TypeError("fetch failed");
  }) as typeof fetch;
  assert.deepEqual(await redeemAtHub(SETTINGS, "c", verifier, down), { ok: false, reason: "hub_unavailable" });
});

test("access session: the runtime's LIVE view decides; ended → null, another subject → null, outage → throws", async () => {
  const rt = (impl: (id: string) => Promise<unknown>) => () => ({ require: impl }) as never;
  const view = (sub: string) => async () => ({ view: { identityKey: { iss: ISS, sub } } });
  const token = { sub: "u1", centralSessionId: "rs-1" };

  assert.deepEqual(await resolveAccessSession(rt(view("u1")), token), { key: { iss: ISS, sub: "u1" }, sessionId: "rs-1" });
  assert.equal(await resolveAccessSession(rt(view("u2")), token), null);
  assert.equal(await resolveAccessSession(rt(view("u1")), { sub: "u1" }), null);
  assert.equal(await resolveAccessSession(rt(view("u1")), null), null);
  assert.equal(
    await resolveAccessSession(rt(async () => {
      throw new AuthenticationRequiredError();
    }), token),
    null,
  );
  await assert.rejects(
    resolveAccessSession(rt(async () => {
      throw new IdentityUnavailableError();
    }), token),
    /unavailable/,
  );
});

test("proxy policy: members may redeem codes and link/unlink themselves; invites, grants and other links are admin writes", () => {
  const member = { roles: [] as string[] };
  const tester = { roles: ["tester"] };
  for (const [method, pathname] of <[string, string][]>[
    ["POST", "/api/access/bootstrap"],
    ["POST", "/api/access/invites/redeem"],
    ["POST", "/api/access/link/start"],
    ["DELETE", "/api/access/link"],
    ["POST", "/api/access/requests"],
    ["DELETE", "/api/access/requests"],
    ["GET", "/api/access"],
  ]) {
    assert.equal(isAllowed({ method, pathname, ...member }), true, `${method} ${pathname}`);
  }
  for (const [method, pathname] of <[string, string][]>[
    ["POST", "/api/access/invites"],
    ["DELETE", "/api/access/invites/00000000-0000-0000-0000-000000000000"],
    ["DELETE", "/api/access/grants/00000000-0000-0000-0000-000000000000"],
    ["DELETE", "/api/access/links/00000000-0000-0000-0000-000000000000"],
    ["POST", "/api/access/requests/00000000-0000-0000-0000-000000000000"],
  ]) {
    assert.equal(isAllowed({ method, pathname, ...member }), false, `${method} ${pathname}`);
    assert.equal(isAllowed({ method, pathname, ...tester }), false, `${method} ${pathname}`);
    assert.equal(isAllowed({ method, pathname, roles: ["identity.admin"] }), false, `${method} ${pathname}`);
  }
});

test("migration 0027 is additive: no UPDATE/DELETE/ALTER/DROP of existing tables", () => {
  const dir = fileURLToPath(new URL("../../db/migrations", import.meta.url));
  const file = readdirSync(dir).find((f) => f.startsWith("0027_"));
  assert.ok(file);
  const sql = readFileSync(`${dir}/${file}`, "utf8");
  for (const table of ["runs", "projects", "target_changes"]) {
    assert.doesNotMatch(sql, new RegExp(`(UPDATE|DELETE\\s+FROM|ALTER\\s+TABLE|DROP\\s+TABLE)\\s+"?${table}"?\\b`, "i"));
  }
  assert.doesNotMatch(sql, /ALTER TABLE|DROP TABLE|TRUNCATE/i);
  assert.doesNotMatch(sql, /^\s*(UPDATE|DELETE)\b/im);
});

test("migration 0028 only adds access_requests and widens access_grants.via to include 'request'", () => {
  const dir = fileURLToPath(new URL("../../db/migrations", import.meta.url));
  const file = readdirSync(dir).find((f) => f.startsWith("0028_"));
  assert.ok(file);
  const sql = readFileSync(`${dir}/${file}`, "utf8");
  assert.doesNotMatch(sql, /^\s*(UPDATE|DELETE|TRUNCATE|DROP TABLE)\b/im);
  const alters = sql.match(/ALTER TABLE "[a-z_]+"[^;]*/g) ?? [];
  for (const a of alters) assert.match(a, /^ALTER TABLE "access_grants" (DROP|ADD) CONSTRAINT "access_grants_via_check"/);
  assert.match(sql, /'bootstrap', 'invite', 'request'/);
});
