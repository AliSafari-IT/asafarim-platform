import assert from "node:assert/strict";
import { test } from "node:test";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { BACKCHANNEL_LOGOUT_EVENT, LogoutTokenError, validateLogoutToken } from "./backchannel";

const ISSUER = "https://id.asafarim.site";
const { privateKey, publicKey } = await generateKeyPair("ES256");
const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "ES256" };
const keys = createLocalJWKSet({ keys: [jwk] });
const other = await generateKeyPair("ES256");

async function sign(
  claims: Record<string, unknown>,
  opts: { key?: CryptoKey; iat?: number; aud?: string; iss?: string } = {},
) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "ES256", kid: "k1", typ: "logout+jwt" })
    .setIssuer(opts.iss ?? ISSUER)
    .setAudience(opts.aud ?? "testora")
    .setIssuedAt(opts.iat ?? Math.floor(Date.now() / 1000))
    .sign(opts.key ?? privateKey);
}

const good = { sub: "user-1", sid: "sid-1", jti: "j-1", events: { [BACKCHANNEL_LOGOUT_EVENT]: {} } };
const validate = (token: string) => validateLogoutToken(token, { issuer: ISSUER, clientId: "testora", keys });

async function rejects(token: string, reason?: string) {
  await assert.rejects(validate(token), (err: unknown) => {
    assert.ok(err instanceof LogoutTokenError);
    if (reason) assert.equal(err.reason, reason);
    return true;
  });
}

test("a valid logout token gives its jti, sub and sid", async () => {
  assert.deepEqual(await validate(await sign(good)), { jti: "j-1", sub: "user-1", sid: "sid-1" });
});

test("sid alone, or sub alone, is enough", async () => {
  const { sub: _sub, ...sidOnly } = good;
  assert.deepEqual(await validate(await sign(sidOnly)), { jti: "j-1", sub: null, sid: "sid-1" });
  const { sid: _sid, ...subOnly } = good;
  assert.deepEqual(await validate(await sign(subOnly)), { jti: "j-1", sub: "user-1", sid: null });
});

test("signature, issuer, audience and age are checked", async () => {
  await rejects(await sign(good, { key: other.privateKey }), "signature_or_claims");
  await rejects(await sign(good, { iss: "https://evil.example" }), "signature_or_claims");
  await rejects(await sign(good, { aud: "another-app" }), "signature_or_claims");
  await rejects(await sign(good, { iat: Math.floor(Date.now() / 1000) - 3600 }), "signature_or_claims");
});

test("an ID token or other JWT is not a logout token", async () => {
  await rejects(await sign({ ...good, events: undefined }), "events");
  await rejects(await sign({ ...good, events: { "urn:other": {} } }), "events");
  await rejects(await sign({ ...good, nonce: "n" }), "nonce");
  const { jti: _jti, ...noJti } = good;
  await rejects(await sign(noJti));
  const { sub: _sub, sid: _sid, ...nobody } = good;
  await rejects(await sign(nobody), "sub_or_sid");
});
