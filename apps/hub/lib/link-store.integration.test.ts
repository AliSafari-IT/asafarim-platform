/**
 * P3b PR B against a REAL platform Postgres: one-time link codes. Needs PLATFORM_TEST_DATABASE_URL (a THROWAWAY
 * database with every migration applied, `prisma migrate deploy`); skipped without it.
 */
import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resolveLinkClients } from "./link";
import type { RunTx } from "./link-store";

const URL_ = process.env.PLATFORM_TEST_DATABASE_URL;
const SECRET = "s".repeat(40);
const clients = resolveLinkClients({
  HUB_LINK_CLIENTS: "testora",
  HUB_LINK_CLIENT_SECRET_TESTORA: SECRET,
});
const testora = clients.get("testora")!;
const other = { ...testora, id: "other" };

describe.skipIf(!URL_)("link codes (integration)", () => {
  let run: RunTx;
  let store: typeof import("./link-store");
  let prisma: import("@asafarim/db").PrismaClient;

  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    ({ prisma } = await import("@asafarim/db"));
    ({ prismaTx: run } = await import("./server/link-db"));
    store = await import("./link-store");
  });
  afterAll(async () => prisma?.$disconnect());
  beforeEach(async () => {
    await prisma.$executeRawUnsafe("TRUNCATE link_codes");
  });

  const pkce = () => {
    const verifier = randomBytes(32).toString("base64url");
    return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
  };
  const issue = (challenge: string, user = "ckuser0000000000000000001") =>
    store.issueLinkCode(run, { client: testora, codeChallenge: challenge, platformUserId: user });

  it("stores only the hash; redeems once with the right verifier", async () => {
    const { verifier, challenge } = pkce();
    const code = await issue(challenge);
    const rows = await prisma.$queryRawUnsafe<{ code_hash: Buffer }[]>("SELECT code_hash FROM link_codes");
    expect(rows).toHaveLength(1);
    expect(Buffer.from(rows[0]!.code_hash).toString("utf8")).not.toContain(code);
    expect(await store.redeemLinkCode(run, testora, code, verifier)).toEqual({
      ok: true,
      platformUserId: "ckuser0000000000000000001",
    });
    expect(await store.redeemLinkCode(run, testora, code, verifier)).toEqual({ ok: false, reason: "code_used" });
  });

  it("a wrong verifier or wrong client does NOT burn the code: the valid redemption still succeeds", async () => {
    const { verifier, challenge } = pkce();
    const code = await issue(challenge);
    expect(await store.redeemLinkCode(run, testora, code, pkce().verifier)).toEqual({ ok: false, reason: "pkce_mismatch" });
    expect(await store.redeemLinkCode(run, other, code, verifier)).toEqual({ ok: false, reason: "client_mismatch" });
    expect((await store.redeemLinkCode(run, testora, code, verifier)).ok).toBe(true);
  });

  it("concurrent double redemption → exactly one success", async () => {
    const { verifier, challenge } = pkce();
    const code = await issue(challenge);
    const results = await Promise.all([1, 2, 3, 4].map(() => store.redeemLinkCode(run, testora, code, verifier)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("expired and unknown codes refused", async () => {
    const { verifier, challenge } = pkce();
    const code = await store.issueLinkCode(
      run,
      { client: testora, codeChallenge: challenge, platformUserId: "u" },
      Date.now() - 120_000,
    );
    expect(await store.redeemLinkCode(run, testora, code, verifier)).toEqual({ ok: false, reason: "code_expired" });
    expect(await store.redeemLinkCode(run, testora, "nope", verifier)).toEqual({ ok: false, reason: "invalid_code" });
  });
});
