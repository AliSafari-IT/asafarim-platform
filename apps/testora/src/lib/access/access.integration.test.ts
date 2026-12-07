import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import {
  activeRoles,
  breakGlassRevoke,
  createInvite,
  decideRequest,
  listRequests,
  myLatestRequest,
  requestRole,
  withdrawRequest,
  issueBootstrapCode,
  redeemBootstrap,
  redeemInvite,
  revokeGrant,
  revokeInvite,
  type IdentityKey,
  type Role,
} from "./store";
import {
  commitLink,
  findChallenge,
  legacyIdFor,
  ownerIdsFor,
  revokeLinkById,
  revokeOwnLink,
  startLink,
  subjectsForLegacyId,
} from "./links";
import { classify } from "../../access/classify-owners";
import { run as cli } from "../../access/cli";
import { createRunStore } from "../../test-engine/executors/runStore";

/**
 * P3b access against a REAL Postgres (asafarim-os#339, spec § 5a and § 11): bootstrap, invites, revocation, the race
 * and authority cases under the advisory lock, the bound one-time link, read-time owner resolution, and audit hygiene.
 *
 * Needs TESTORA_TEST_DATABASE_URL pointing at a THROWAWAY database (every test truncates the access tables and runs);
 * refuses the dev database. Skipped when unset (see runStore.integration.test.ts for the setup).
 */
const url = process.env.TESTORA_TEST_DATABASE_URL;
const devUrl = process.env.TESTORA_DATABASE_URL ?? "postgres://e2e_testora:e2e_testora@127.0.0.1:55434/e2e-testing-db";
const skip = !url ? "TESTORA_TEST_DATABASE_URL is not set" : url === devUrl ? "refusing to run against the dev database" : false;

let pool: Pool;
const ISS = "https://id.example.test";
const who = (sub: string): IdentityKey => ({ iss: ISS, sub });
const OWNER = who("11111111-1111-4111-8111-111111111111");
const ADA = who("22222222-2222-4222-8222-222222222222");
const BOB = who("33333333-3333-4333-8333-333333333333");
const CAT = who("44444444-4444-4444-8444-444444444444");
const LEGACY = "ckhubera0000000000000001";

before(async () => {
  if (skip) return;
  pool = new Pool({ connectionString: url, max: 10 });
  await migrate(drizzle(pool), { migrationsFolder: fileURLToPath(new URL("../../db/migrations", import.meta.url)) });
});
after(async () => {
  await pool?.end();
});
beforeEach(async () => {
  if (skip) return;
  await pool.query(
    "TRUNCATE access_grants, access_invites, access_requests, bootstrap_codes, legacy_links, link_challenges, runs, projects CASCADE",
  );
  // access_audit is append-only (trigger); TRUNCATE is not covered by the row trigger and is how tests reset it.
  await pool.query("TRUNCATE access_audit");
});

const quiet = async <T>(fn: () => Promise<T>): Promise<T> => {
  const orig = console.info;
  console.info = () => {};
  try {
    return await fn();
  } finally {
    console.info = orig;
  }
};

async function bootstrap(key: IdentityKey) {
  const issued = await issueBootstrapCode(pool);
  assert.ok(issued.ok);
  const r = await redeemBootstrap(pool, key, issued.code);
  assert.ok(r.ok, JSON.stringify(r));
  return r.grantId;
}

async function invite(actor: IdentityKey, role: Role, to: IdentityKey) {
  const inv = await createInvite(pool, actor, role, `invite ${role}`);
  assert.ok(inv.ok, JSON.stringify(inv));
  const r = await redeemInvite(pool, to, inv.code);
  assert.ok(r.ok, JSON.stringify(r));
  return r.grantId;
}

// --- bootstrap ---

test("bootstrap: superadmin for the redeeming session only; then refused while an admin exists", { skip }, () =>
  quiet(async () => {
    assert.deepEqual(await activeRoles(pool, OWNER), []);
    await bootstrap(OWNER);
    assert.deepEqual(await activeRoles(pool, OWNER), ["superadmin"]);
    assert.deepEqual(await activeRoles(pool, ADA), []);
    const again = await issueBootstrapCode(pool);
    assert.deepEqual(again, { ok: false, reason: "admin_exists" });
  }),
);

test("bootstrap: wrong, expired and used codes refused; a new code retires the previous one", { skip }, () =>
  quiet(async () => {
    const expired = await issueBootstrapCode(pool, -1000);
    assert.ok(expired.ok);
    assert.deepEqual(await redeemBootstrap(pool, OWNER, expired.code), { ok: false, reason: "invalid_code" });
    assert.deepEqual(await redeemBootstrap(pool, OWNER, "nonsense"), { ok: false, reason: "invalid_code" });

    const first = await issueBootstrapCode(pool);
    const second = await issueBootstrapCode(pool);
    assert.ok(first.ok && second.ok);
    assert.deepEqual(await redeemBootstrap(pool, OWNER, first.code), { ok: false, reason: "invalid_code" });
    assert.ok((await redeemBootstrap(pool, OWNER, second.code)).ok);
    // Used: refused (also because an admin now exists).
    assert.equal((await redeemBootstrap(pool, ADA, second.code)).ok, false);
  }),
);

test("bootstrap race: the same code redeemed concurrently by two sessions → exactly one grant", { skip }, () =>
  quiet(async () => {
    const issued = await issueBootstrapCode(pool);
    assert.ok(issued.ok);
    const results = await Promise.all([ADA, BOB, CAT, OWNER].map((k) => redeemBootstrap(pool, k, issued.code)));
    assert.equal(results.filter((r) => r.ok).length, 1);
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM access_grants WHERE revoked_at IS NULL");
    assert.equal(rows[0].n, 1);
  }),
);

// --- invites ---

test("invites: role matrix, single use, no self-redeem, expiry, withdrawn invite, already granted", { skip }, () =>
  quiet(async () => {
    await bootstrap(OWNER);
    await invite(OWNER, "admin", ADA);
    // Admin: tester only.
    assert.deepEqual(await createInvite(pool, ADA, "admin", "x"), { ok: false, reason: "actor_without_authority" });
    assert.deepEqual(await createInvite(pool, ADA, "superadmin", "x"), { ok: false, reason: "actor_without_authority" });
    const t = await createInvite(pool, ADA, "tester", "QA 1");
    assert.ok(t.ok);
    assert.deepEqual(await redeemInvite(pool, ADA, t.code), { ok: false, reason: "self_redeem" });
    assert.ok((await redeemInvite(pool, BOB, t.code)).ok);
    assert.deepEqual(await redeemInvite(pool, CAT, t.code), { ok: false, reason: "invalid_code" });
    assert.deepEqual(await activeRoles(pool, BOB), ["tester"]);
    // Tester / no role: no invites.
    assert.deepEqual(await createInvite(pool, BOB, "tester", "x"), { ok: false, reason: "actor_without_authority" });
    assert.deepEqual(await createInvite(pool, CAT, "tester", "x"), { ok: false, reason: "actor_without_authority" });
    // Labels with an e-mail address are refused.
    assert.deepEqual(await createInvite(pool, ADA, "tester", "cat@example.com"), { ok: false, reason: "invalid_label" });
    // Expired.
    const old = await createInvite(pool, ADA, "tester", "old", -1000);
    assert.ok(old.ok);
    assert.deepEqual(await redeemInvite(pool, CAT, old.code), { ok: false, reason: "invalid_code" });
    // Withdrawn.
    const w = await createInvite(pool, ADA, "tester", "w");
    assert.ok(w.ok);
    assert.ok((await revokeInvite(pool, ADA, w.id)).ok);
    assert.deepEqual(await redeemInvite(pool, CAT, w.code), { ok: false, reason: "invalid_code" });
    // Already holds the role: refused, invite stays usable for nobody else's benefit but is not consumed.
    const dup = await createInvite(pool, ADA, "tester", "dup");
    assert.ok(dup.ok);
    assert.deepEqual(await redeemInvite(pool, BOB, dup.code), { ok: false, reason: "already_granted" });
    // Redeeming never removes another grant.
    const sa = await createInvite(pool, OWNER, "superadmin", "second owner");
    assert.ok(sa.ok);
    assert.ok((await redeemInvite(pool, BOB, sa.code)).ok);
    assert.deepEqual(await activeRoles(pool, BOB), ["superadmin", "tester"]);
  }),
);

test("§5a: invite by an admin who is then revoked → redemption refused within the TTL, invite made unusable", { skip }, () =>
  quiet(async () => {
    await bootstrap(OWNER);
    const adaAdmin = await invite(OWNER, "admin", ADA);
    const t = await createInvite(pool, ADA, "tester", "QA");
    assert.ok(t.ok);
    assert.ok((await revokeGrant(pool, OWNER, adaAdmin, "role_change")).ok);
    assert.deepEqual(await redeemInvite(pool, BOB, t.code), { ok: false, reason: "inviter_without_authority" });
    assert.deepEqual(await activeRoles(pool, BOB), []);
    const { rows } = await pool.query("SELECT revoked_at IS NOT NULL AS dead FROM access_invites WHERE id = $1", [t.id]);
    assert.equal(rows[0].dead, true);
    // Even if Ada is made admin again, the old invite stays dead.
    await invite(OWNER, "admin", ADA);
    assert.deepEqual(await redeemInvite(pool, BOB, t.code), { ok: false, reason: "invalid_code" });
  }),
);

test("§5a: superadmin demoted between invite and redemption → admin invite refused; tester invite honoured while a grant still authorizes it", { skip }, () =>
  quiet(async () => {
    await bootstrap(OWNER);
    const adaSuper = await invite(OWNER, "superadmin", ADA);
    await invite(OWNER, "admin", ADA);
    const adminInvite = await createInvite(pool, ADA, "admin", "a");
    const testerInvite = await createInvite(pool, ADA, "tester", "t");
    assert.ok(adminInvite.ok && testerInvite.ok);
    assert.ok((await revokeGrant(pool, OWNER, adaSuper, "role_change")).ok); // Ada keeps admin
    assert.deepEqual(await redeemInvite(pool, BOB, adminInvite.code), { ok: false, reason: "inviter_without_authority" });
    assert.ok((await redeemInvite(pool, CAT, testerInvite.code)).ok);
  }),
);

// --- revocation ---


// --- role requests ---

test("requests: no admin → refused; member asks, admin approves → tester grant via request; one open at a time", { skip }, () =>
  quiet(async () => {
    assert.deepEqual(await requestRole(pool, ADA, "Ada, QA"), { ok: false, reason: "no_admin" });
    await bootstrap(OWNER);
    assert.deepEqual(await requestRole(pool, ADA, "ada@example.com"), { ok: false, reason: "invalid_label" });
    const r = await requestRole(pool, ADA, "Ada, QA");
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(await requestRole(pool, ADA, "Ada again"), { ok: false, reason: "request_open" });
    assert.deepEqual(await activeRoles(pool, ADA), [], "a request grants nothing by itself");

    const listed = await listRequests(pool);
    assert.equal(listed.length, 1);
    assert.equal(listed[0]!.status, "open");
    assert.equal(listed[0]!.label, "Ada, QA");
    assert.equal("sub" in listed[0]!, false);

    const d = await decideRequest(pool, OWNER, r.id, "approve");
    assert.ok(d.ok && d.grantId, JSON.stringify(d));
    assert.deepEqual(await activeRoles(pool, ADA), ["tester"]);
    const { rows } = await pool.query("SELECT via, label FROM access_grants WHERE id = $1", [d.grantId]);
    assert.deepEqual(rows[0], { via: "request", label: "Ada, QA" });
    assert.equal((await myLatestRequest(pool, ADA))?.status, "approved");
    assert.deepEqual(await decideRequest(pool, OWNER, r.id, "deny"), { ok: false, reason: "not_found" });
    assert.deepEqual(await requestRole(pool, ADA, "Ada"), { ok: false, reason: "already_granted" });
  }),
);

test("requests: deny → cooldown; withdraw; testers can't decide; nobody decides their own", { skip }, () =>
  quiet(async () => {
    await bootstrap(OWNER);
    const bob = await requestRole(pool, BOB, "Bob");
    assert.ok(bob.ok);
    await invite(OWNER, "tester", CAT);
    assert.deepEqual(await decideRequest(pool, CAT, bob.id, "approve"), { ok: false, reason: "actor_without_authority" });
    assert.deepEqual(await decideRequest(pool, BOB, bob.id, "approve"), { ok: false, reason: "actor_without_authority" });
    assert.ok((await decideRequest(pool, OWNER, bob.id, "deny")).ok);
    assert.deepEqual(await activeRoles(pool, BOB), []);
    assert.deepEqual(await requestRole(pool, BOB, "Bob"), { ok: false, reason: "request_cooldown" });
    // Once the cooldown has passed (0 ms here) they may ask again, and withdraw it.
    assert.ok((await requestRole(pool, BOB, "Bob", 0)).ok);
    assert.ok((await withdrawRequest(pool, BOB)).ok);
    assert.deepEqual(await withdrawRequest(pool, BOB), { ok: false, reason: "not_found" });
    assert.equal((await myLatestRequest(pool, BOB))?.status, "withdrawn");

    // An admin who asked before being made admin can't approve their own (they already hold a role, so they couldn't
    // ask now): simulate it with a row written directly.
    const own = await pool.query<{ id: string }>(
      "INSERT INTO access_requests (iss, sub, role, label) VALUES ($1, $2, 'tester', 'me') RETURNING id",
      [OWNER.iss, OWNER.sub],
    );
    assert.deepEqual(await decideRequest(pool, OWNER, own.rows[0]!.id, "approve"), { ok: false, reason: "self_decide" });
  }),
);

test("requests: concurrent approvals of one request → one grant", { skip }, () =>
  quiet(async () => {
    await bootstrap(OWNER);
    await invite(OWNER, "admin", CAT);
    const r = await requestRole(pool, ADA, "Ada");
    assert.ok(r.ok);
    const out = await Promise.all([decideRequest(pool, OWNER, r.id, "approve"), decideRequest(pool, CAT, r.id, "approve")]);
    assert.equal(out.filter((o) => o.ok).length, 1);
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM access_grants WHERE sub = $1", [ADA.sub]);
    assert.equal(rows[0].n, 1);
  }),
);
test("revocation: admin revokes tester only; revoked role gone from the next read; last superadmin protected", { skip }, () =>
  quiet(async () => {
    const ownerGrant = await bootstrap(OWNER);
    const adaAdmin = await invite(OWNER, "admin", ADA);
    const bobTester = await invite(ADA, "tester", BOB);
    assert.deepEqual(await revokeGrant(pool, ADA, adaAdmin, "other"), { ok: false, reason: "actor_without_authority" });
    assert.deepEqual(await revokeGrant(pool, ADA, ownerGrant, "other"), { ok: false, reason: "actor_without_authority" });
    assert.deepEqual(await revokeGrant(pool, BOB, bobTester, "other"), { ok: false, reason: "actor_without_authority" });
    assert.ok((await revokeGrant(pool, ADA, bobTester, "left")).ok);
    assert.deepEqual(await activeRoles(pool, BOB), []);
    assert.deepEqual(await revokeGrant(pool, OWNER, ownerGrant, "other"), { ok: false, reason: "last_superadmin" });
  }),
);

test("§5a: two superadmins revoke each other concurrently → one succeeds, the other is refused as last superadmin", { skip }, () =>
  quiet(async () => {
    const ownerGrant = await bootstrap(OWNER);
    const adaGrant = await invite(OWNER, "superadmin", ADA);
    for (let i = 0; i < 5; i++) {
      const [a, b] = await Promise.all([
        revokeGrant(pool, OWNER, adaGrant, "other"),
        revokeGrant(pool, ADA, ownerGrant, "other"),
      ]);
      const oks = [a, b].filter((r) => r.ok).length;
      const { rows } = await pool.query("SELECT count(*)::int AS n FROM access_grants WHERE revoked_at IS NULL AND role = 'superadmin'");
      assert.equal(oks, 1);
      assert.equal(rows[0].n, 1);
      const refused = [a, b].find((r) => !r.ok);
      // The loser is refused either as last superadmin or because it just lost its own authority.
      assert.ok(refused && !refused.ok && ["last_superadmin", "actor_without_authority"].includes(refused.reason));
      // Reset for the next round.
      await pool.query("UPDATE access_grants SET revoked_at = NULL, revoked_by_grant_id = NULL, revoke_reason = NULL");
    }
  }),
);

test("§5a: an actor revoked seconds ago (session still shows the role) cannot invite, revoke or withdraw", { skip }, () =>
  quiet(async () => {
    await bootstrap(OWNER);
    const adaAdmin = await invite(OWNER, "admin", ADA);
    const bobTester = await invite(ADA, "tester", BOB);
    const open = await createInvite(pool, ADA, "tester", "open");
    assert.ok(open.ok);
    assert.ok((await revokeGrant(pool, OWNER, adaAdmin, "compromised")).ok);
    assert.deepEqual(await createInvite(pool, ADA, "tester", "x"), { ok: false, reason: "actor_without_authority" });
    assert.deepEqual(await revokeGrant(pool, ADA, bobTester, "other"), { ok: false, reason: "actor_without_authority" });
    assert.deepEqual(await revokeInvite(pool, ADA, open.id), { ok: false, reason: "actor_without_authority" });
  }),
);

test("break-glass CLI: revokes the last superadmin; bootstrap is possible again; list prints no subject", { skip }, () =>
  quiet(async () => {
    const ownerGrant = await bootstrap(OWNER);
    const lines: string[] = [];
    assert.equal(await cli(["list"], pool, (s) => lines.push(s)), 0);
    assert.ok(lines.join("\n").includes(ownerGrant));
    assert.ok(!lines.join("\n").includes(OWNER.sub));
    assert.ok(!lines.join("\n").includes(ISS));
    assert.equal(await cli(["revoke", ownerGrant], pool, () => {}), 0);
    assert.deepEqual(await activeRoles(pool, OWNER), []);
    const out: string[] = [];
    assert.equal(await cli(["bootstrap"], pool, (s) => out.push(s)), 0);
    assert.ok(out.some((l) => /^ {2}[A-Za-z0-9_-]{43}$/.test(l)));
    assert.equal(await cli(["revoke", "not-a-uuid"], pool, () => {}), 2);
  }),
);

const APP_AUTH_ENV = {
  TESTORA_AUTH_MODE: "app-auth",
  TESTORA_ORIGIN: "https://testora.example.test",
  TESTORA_AUTH_SECRET: "x".repeat(40),
  SMTP_HOST: "smtp.example.test",
  SMTP_FROM: "Testora <noreply@example.test>",
};

async function withEnv<T>(vars: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test("retire-issuer CLI: after a sign-in switch, the old issuer's grants end and the first admin is bootstrapped again", { skip }, () =>
  quiet(() =>
    withEnv(APP_AUTH_ENV, async () => {
      await bootstrap(OWNER);
      await invite(OWNER, "tester", ADA);
      const APP = { iss: APP_AUTH_ENV.TESTORA_ORIGIN, sub: "55555555-5555-4555-8555-555555555555" };
      // While the old superadmin is active, the new account can't bootstrap.
      assert.deepEqual((await issueBootstrapCode(pool)).ok, false);
      const out: string[] = [];
      assert.equal(await cli(["retire-issuer", ISS], pool, (s) => out.push(s)), 0);
      assert.match(out.join("\n"), /Revoked 2 active grant/);
      assert.deepEqual(await activeRoles(pool, OWNER), []);
      assert.deepEqual(await activeRoles(pool, ADA), []);
      const reasons = await pool.query("SELECT DISTINCT revoke_reason FROM access_grants");
      assert.deepEqual(reasons.rows, [{ revoke_reason: "issuer_retired" }]);
      await bootstrap(APP);
      assert.deepEqual(await activeRoles(pool, APP), ["superadmin"]);
      // Idempotent; never the issuer Testora signs in with now; issuers with a path are accepted.
      assert.equal(await cli(["retire-issuer", ISS], pool, () => {}), 0);
      assert.equal(await cli(["retire-issuer", APP.iss], pool, () => {}), 1);
      assert.equal(await cli(["retire-issuer", "https://id.example.test/realms/old"], pool, () => {}), 0);
      assert.deepEqual(await activeRoles(pool, APP), ["superadmin"]);
      // A malformed issuer is a usage error.
      assert.equal(await cli(["retire-issuer", "id.asafarim.site"], pool, () => {}), 2);
      assert.equal(await cli(["retire-issuer", "ftp://id.asafarim.site"], pool, () => {}), 2);
      // Without a resolvable current issuer it refuses rather than risk retiring it.
      await withEnv({ TESTORA_ORIGIN: undefined }, async () => {
        const msgs: string[] = [];
        assert.equal(await cli(["retire-issuer", APP.iss], pool, (s) => msgs.push(s)), 1);
        assert.match(msgs.join("\n"), /can't tell which issuer/);
      });
      assert.deepEqual(await activeRoles(pool, APP), ["superadmin"]);
    }),
  ),
);

// --- legacy link ---

async function link(key: IdentityKey, sessionId: string, legacy: string) {
  const { state } = await startLink(pool, key, sessionId);
  const ch = await findChallenge(pool, state, key, sessionId);
  assert.ok(ch.ok);
  return { state, ch, result: await commitLink(pool, ch.challengeId, key, sessionId, legacy) };
}

test("link: bound to (iss, sub, session); another session or subject finds no challenge; replay refused", { skip }, () =>
  quiet(async () => {
    const { state, codeChallenge } = await startLink(pool, ADA, "rs-ada-1");
    assert.match(codeChallenge, /^[A-Za-z0-9_-]{43}$/);
    assert.equal((await findChallenge(pool, state, ADA, "rs-ada-2")).ok, false); // same person, other browser session
    assert.equal((await findChallenge(pool, state, BOB, "rs-ada-1")).ok, false); // other subject
    assert.equal((await findChallenge(pool, state, { iss: "https://other.example", sub: ADA.sub }, "rs-ada-1")).ok, false);
    const ch = await findChallenge(pool, state, ADA, "rs-ada-1");
    assert.ok(ch.ok);
    // The PKCE verifier stored server-side matches the challenge sent to Hub.
    const { pkceChallenge } = await import("./codes");
    assert.equal(pkceChallenge(ch.codeVerifier), codeChallenge);
    // Committing from another session is refused even with the challenge id.
    assert.deepEqual(await commitLink(pool, ch.challengeId, ADA, "rs-ada-2", LEGACY), { ok: false, reason: "challenge_not_found" });
    assert.ok((await commitLink(pool, ch.challengeId, ADA, "rs-ada-1", LEGACY)).ok);
    // Replay of the same state/challenge.
    assert.equal((await findChallenge(pool, state, ADA, "rs-ada-1")).ok, false);
    assert.deepEqual(await commitLink(pool, ch.challengeId, ADA, "rs-ada-1", LEGACY), { ok: false, reason: "challenge_not_found" });
  }),
);

test("link: concurrent double commit of one challenge → one link", { skip }, () =>
  quiet(async () => {
    const { state } = await startLink(pool, ADA, "rs");
    const ch = await findChallenge(pool, state, ADA, "rs");
    assert.ok(ch.ok);
    const rs = await Promise.all([1, 2, 3].map(() => commitLink(pool, ch.challengeId, ADA, "rs", LEGACY)));
    assert.equal(rs.filter((r) => r.ok).length, 1);
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM legacy_links");
    assert.equal(rows[0].n, 1);
  }),
);

test("link conflicts: a second account cannot take a linked legacy id; a linked account cannot link another; re-link after revoke", { skip }, () =>
  quiet(async () => {
    assert.ok((await link(ADA, "rs-a", LEGACY)).result.ok);
    assert.deepEqual((await link(BOB, "rs-b", LEGACY)).result, { ok: false, reason: "legacy_id_taken" });
    assert.deepEqual((await link(ADA, "rs-a", "ckother0000000000000000")).result, { ok: false, reason: "already_linked" });
    assert.deepEqual((await link(ADA, "rs-a", "bad id!")).result, { ok: false, reason: "invalid_legacy_id" });
    assert.ok((await revokeOwnLink(pool, ADA)).ok);
    assert.ok((await link(BOB, "rs-b", LEGACY)).result.ok);
    assert.deepEqual(await subjectsForLegacyId(pool, LEGACY), [BOB.sub]);
  }),
);

test("link grants nothing, and only a superadmin revokes someone else's link", { skip }, () =>
  quiet(async () => {
    await bootstrap(OWNER);
    await invite(OWNER, "admin", CAT);
    const { result } = await link(ADA, "rs", LEGACY);
    assert.ok(result.ok);
    assert.deepEqual(await activeRoles(pool, ADA), []);
    assert.deepEqual(await revokeLinkById(pool, CAT, result.linkId), { ok: false, reason: "actor_without_authority" });
    assert.ok((await revokeLinkById(pool, OWNER, result.linkId)).ok);
    assert.equal(await legacyIdFor(pool, ADA), null);
  }),
);

// --- owner resolution (no row rewritten) ---

test("owner resolution: a legacy run counts as the linked person's (cancel + active run); unlink → not on the next read", { skip }, () =>
  quiet(async () => {
    const store = createRunStore(pool, { limit: 2, maxQueue: 20, leaseMs: 30_000 });
    await store.create({ id: "r-legacy", ownerId: LEGACY, ownerName: "Earlier", rateKey: "t" });
    await store.create({ id: "r-other", ownerId: "ckunrelated00000000000000", ownerName: "X", rateKey: "t" });
    await store.admit("r-legacy", "job-legacy", "host-a:1:aaa");
    await store.admit("r-other", "job-other", "host-a:1:aaa");
    const before = await pool.query("SELECT id, owner_id, owner_name FROM runs ORDER BY id");

    assert.deepEqual(await ownerIdsFor(pool, ADA), [ADA.sub]);
    assert.equal(await store.activeFor(await ownerIdsFor(pool, ADA)), null);

    await link(ADA, "rs", LEGACY);
    const ids = await ownerIdsFor(pool, ADA);
    assert.deepEqual(ids, [ADA.sub, LEGACY]);
    assert.equal((await store.activeFor(ids))?.id, "r-legacy");
    // The cancel route's rule: owner if run.owner.id ∈ ownerIdsFor.
    assert.ok(ids.includes(LEGACY));
    assert.ok(!(await ownerIdsFor(pool, BOB)).includes(LEGACY));

    await revokeOwnLink(pool, ADA);
    assert.deepEqual(await ownerIdsFor(pool, ADA), [ADA.sub]);
    assert.equal(await store.activeFor(await ownerIdsFor(pool, ADA)), null);
    // Signed out still matches owner-less runs only.
    assert.equal(await store.activeFor([]), null);

    const afterRows = await pool.query("SELECT id, owner_id, owner_name FROM runs ORDER BY id");
    assert.deepEqual(afterRows.rows, before.rows); // nothing rewritten
  }),
);

test("classify-owners: counts only, by class", { skip }, () =>
  quiet(async () => {
    const store = createRunStore(pool, { limit: 2, maxQueue: 20, leaseMs: 30_000 });
    await store.create({ id: "a", ownerId: LEGACY, ownerName: null, rateKey: "t" });
    await store.create({ id: "b", ownerId: ADA.sub, ownerName: null, rateKey: "t" });
    await store.create({ id: "c", ownerId: "ckunlinked000000000000000", ownerName: null, rateKey: "t" });
    await store.create({ id: "d", ownerId: "system", ownerName: null, rateKey: "t" });
    await store.create({ id: "e", ownerId: BOB.sub, ownerName: null, rateKey: "t" });
    await link(ADA, "rs", LEGACY);
    const runs = (await classify(pool)).find((c) => c.column === "runs.owner_id");
    assert.deepEqual(runs, { column: "runs.owner_id", distinct: 5, linked: 1, subject: 1, uuid_other: 1, platform_like: 1, other: 1 });
  }),
);

// --- audit hygiene ---

test("audit: every row names grants/links by row id only; no subject, issuer, legacy id or code; append-only", { skip }, () =>
  quiet(async () => {
    const issued = await issueBootstrapCode(pool);
    assert.ok(issued.ok);
    await redeemBootstrap(pool, OWNER, "wrong");
    await redeemBootstrap(pool, OWNER, issued.code);
    const inv = await createInvite(pool, OWNER, "tester", "QA");
    assert.ok(inv.ok);
    await redeemInvite(pool, ADA, inv.code);
    await link(ADA, "rs", LEGACY);
    await link(BOB, "rs-b", LEGACY);
    await revokeOwnLink(pool, ADA);

    const { rows } = await pool.query("SELECT * FROM access_audit ORDER BY at");
    const dump = JSON.stringify(rows);
    for (const secret of [OWNER.sub, ADA.sub, BOB.sub, ISS, LEGACY, issued.code, inv.code, "@"]) {
      assert.ok(!dump.includes(secret), `audit must not contain ${secret.slice(0, 8)}…`);
    }
    const events = rows.map((r) => r.event);
    for (const e of [
      "grant.bootstrap_code_issued",
      "grant.denied",
      "grant.bootstrap",
      "grant.invite_created",
      "grant.redeemed",
      "link.started",
      "link.completed",
      "link.refused",
      "link.revoked",
    ]) {
      assert.ok(events.includes(e), e);
    }
    await assert.rejects(pool.query("UPDATE access_audit SET code = 'x'"), /append-only/);
    await assert.rejects(pool.query("DELETE FROM access_audit"), /append-only/);
  }),
);
