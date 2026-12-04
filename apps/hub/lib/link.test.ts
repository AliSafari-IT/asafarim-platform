import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  authenticateClient,
  callbackUrl,
  createFailureBudget,
  FAILURE_BUDGET_PER_MINUTE,
  isFresh,
  parseAuthorize,
  resolveLinkClients,
  verifyAuthjsCsrf,
  verifyS256,
} from "./link";

const SECRET = "s".repeat(40);
const ENV = { HUB_LINK_CLIENTS: "testora", HUB_LINK_CLIENT_SECRET_TESTORA: SECRET };
const clients = resolveLinkClients(ENV);
const CH = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const STATE = "abcdefghijklmnopqrstuvwxyz012345";

describe("link clients (inert unless HUB_LINK_CLIENTS)", () => {
  it("none by default; testora with a secret; registered production callback", () => {
    expect(resolveLinkClients({}).size).toBe(0);
    expect(clients.get("testora")).toEqual({
      id: "testora",
      name: "Testora",
      callback: "https://testora.cloud/settings/account/link/callback",
      secret: SECRET,
    });
  });
  it("refuses unknown clients, short secrets and unsafe callback overrides", () => {
    expect(() => resolveLinkClients({ HUB_LINK_CLIENTS: "evil", HUB_LINK_CLIENT_SECRET_EVIL: SECRET })).toThrow();
    expect(() => resolveLinkClients({ HUB_LINK_CLIENTS: "testora", HUB_LINK_CLIENT_SECRET_TESTORA: "short" })).toThrow();
    expect(() => resolveLinkClients({ ...ENV, HUB_LINK_CALLBACK_TESTORA: "http://evil.example/cb" })).toThrow();
    expect(() => resolveLinkClients({ ...ENV, HUB_LINK_CALLBACK_TESTORA: "https://x.example/cb?next=1" })).toThrow();
    expect(resolveLinkClients({ ...ENV, HUB_LINK_CALLBACK_TESTORA: "http://localhost:4350/cb" }).get("testora")?.callback).toBe(
      "http://localhost:4350/cb",
    );
  });
});

describe("authorize parameters", () => {
  const ok = { client_id: "testora", state: STATE, code_challenge: CH, code_challenge_method: "S256" };
  it("accepts a valid request and IGNORES a supplied redirect_uri", () => {
    const r = parseAuthorize({ ...ok, redirect_uri: "https://evil.example/steal" }, clients);
    expect("error" in r).toBe(false);
    if (!("error" in r)) {
      expect(callbackUrl(r.client, { code: "c", state: r.state })).toBe(
        `https://testora.cloud/settings/account/link/callback?code=c&state=${STATE}`,
      );
    }
  });
  it("refuses unknown client, plain method, short state, bad challenge", () => {
    expect(parseAuthorize({ ...ok, client_id: "x" }, clients)).toEqual({ error: "unknown_client" });
    expect(parseAuthorize({ ...ok, code_challenge_method: "plain" }, clients)).toEqual({ error: "invalid_request" });
    expect(parseAuthorize({ ...ok, state: "short" }, clients)).toEqual({ error: "invalid_request" });
    expect(parseAuthorize({ ...ok, code_challenge: "x" }, clients)).toEqual({ error: "invalid_request" });
    expect(parseAuthorize(ok, new Map())).toEqual({ error: "unknown_client" });
  });
  it("takes no e-mail parameter at all", () => {
    expect(Object.keys(ok).some((k) => /mail/i.test(k))).toBe(false);
  });
});

describe("fresh credential proof", () => {
  it("≤ 5 min since the last password or email-code sign-in; a missing proof is stale", () => {
    const now = 1_800_000_000;
    expect(isFresh(now - 299, now)).toBe(true);
    expect(isFresh(now - 301, now)).toBe(false);
    expect(isFresh(undefined, now)).toBe(false);
  });
});

describe("PKCE S256 and client authentication", () => {
  it("RFC 7636 appendix B vector; wrong or malformed verifier refused", () => {
    expect(verifyS256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", CH)).toBe(true);
    expect(verifyS256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXX", CH)).toBe(false);
    expect(verifyS256("short", CH)).toBe(false);
  });
  it("Basic auth: right secret only", () => {
    const basic = (id: string, s: string) => `Basic ${Buffer.from(`${id}:${s}`).toString("base64")}`;
    expect(authenticateClient(basic("testora", SECRET), clients)?.id).toBe("testora");
    expect(authenticateClient(basic("testora", "wrong"), clients)).toBeNull();
    expect(authenticateClient(basic("other", SECRET), clients)).toBeNull();
    expect(authenticateClient(null, clients)).toBeNull();
    expect(authenticateClient("Bearer x", clients)).toBeNull();
  });
});

describe("Auth.js CSRF check", () => {
  const secret = "auth-secret";
  const token = "tok123";
  const cookie = `${token}|${createHash("sha256").update(`${token}${secret}`).digest("hex")}`;
  it("token must match a cookie Hub signed", () => {
    expect(verifyAuthjsCsrf(token, cookie, secret)).toBe(true);
    expect(verifyAuthjsCsrf(undefined, cookie, secret)).toBe(false);
    expect(verifyAuthjsCsrf("other", cookie, secret)).toBe(false);
    expect(verifyAuthjsCsrf(token, undefined, secret)).toBe(false);
    expect(verifyAuthjsCsrf(token, `${token}|forged`, secret)).toBe(false);
  });
});

describe("failure budget", () => {
  it("refuses after the per-minute budget, resets after a minute", () => {
    let t = 0;
    const b = createFailureBudget(() => t);
    for (let i = 0; i < FAILURE_BUDGET_PER_MINUTE; i++) b.fail("testora");
    expect(b.exhausted("testora")).toBe(true);
    t = 60_001;
    expect(b.exhausted("testora")).toBe(false);
  });
});
