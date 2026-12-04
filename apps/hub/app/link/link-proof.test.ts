import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

// P3b fresh credential proof at Hub's link endpoints: only session.credentialAuthTime (set by a password or
// email-code sign-in, cleared by OAuth, never renewed by refresh) counts. The session shape here is what the
// shared jwt/session callbacks produce; packages/auth/src/credential-proof.test.ts covers how it is produced.

const SECRET = "hub-auth-secret-for-tests-only-0123456789";
const CLIENT_SECRET = "c".repeat(40);
const state = { session: null as null | Record<string, unknown> };

vi.mock("@asafarim/auth", () => ({ auth: async () => state.session, authConfig: { secret: SECRET } }));
vi.mock("@asafarim/db", () => ({ prisma: { user: { findUnique: vi.fn(async () => ({ isActive: true })) }, auditLog: { create: vi.fn(async () => ({})) } } }));
vi.mock("@/lib/link-store", () => ({ issueLinkCode: vi.fn(async () => "one-time-code") }));
vi.mock("@/lib/server/link-db", () => ({ prismaTx: {} }));

process.env.HUB_LINK_CLIENTS = "testora";
process.env.HUB_LINK_CLIENT_SECRET_TESTORA = CLIENT_SECRET;

const { POST } = await import("../api/link/consent/route");
const { linkSignInRedirect } = await import("@/lib/link");

const NOW = 1_800_000_000;
const params = {
  client_id: "testora",
  state: "abcdefghijklmnopqrstuvwxyz012345",
  code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  code_challenge_method: "S256",
};

function consentRequest(): Request {
  const csrf = "csrf-token-value";
  const cookie = `authjs.csrf-token=${encodeURIComponent(`${csrf}|${createHash("sha256").update(`${csrf}${SECRET}`).digest("hex")}`)}`;
  const body = new URLSearchParams({ ...params, csrfToken: csrf, decision: "allow" });
  return new Request("http://localhost:3001/api/link/consent", {
    method: "POST",
    headers: {
      host: "localhost:3001",
      origin: "http://localhost:3001",
      "sec-fetch-site": "same-origin",
      cookie,
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
  });
}

const signedIn = (extra: Record<string, unknown>) => ({ user: { id: "user-1", isActive: true }, ...extra });

/** The gate /link/authorize applies before rendering the consent form (it redirects to the returned path). */
async function openAuthorize(): Promise<string> {
  const to = linkSignInRedirect(state.session as never, "/link/authorize?x=1");
  return to ? `REDIRECT:${to}` : "RENDERED";
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW * 1000);
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("link proof: stale or OAuth-only sessions are sent to re-authenticate", () => {
  it("stale credential proof → authorize redirects to reauth; consent refuses", async () => {
    state.session = signedIn({ credentialAuthTime: NOW - 301 });
    expect(await openAuthorize()).toMatch(/^REDIRECT:\/sign-in\?reauth=1&callbackUrl=/);
    expect((await POST(consentRequest())).status).toBe(401);
  });

  it("a session from an ordinary OAuth callback (no credential proof) cannot satisfy link proof", async () => {
    // Even with the old callback-time field present, as an OAuth session minted before this fix would carry.
    state.session = signedIn({ authTime: NOW });
    expect(await openAuthorize()).toMatch(/^REDIRECT:\/sign-in\?reauth=1&callbackUrl=/);
    expect((await POST(consentRequest())).status).toBe(401);
  });

  it("a fresh password or email-code proof can consent", async () => {
    state.session = signedIn({ credentialAuthTime: NOW - 30 });
    expect(await openAuthorize()).toBe("RENDERED");
    const res = await POST(consentRequest());
    expect(res.status).toBe(303);
    const to = new URL(res.headers.get("location")!);
    expect(`${to.origin}${to.pathname}`).toBe("https://testora.cloud/settings/account/link/callback");
    expect(to.searchParams.get("code")).toBe("one-time-code");
  });

  it("signed out → plain sign-in, consent refuses", async () => {
    state.session = null;
    expect(await openAuthorize()).toMatch(/^REDIRECT:\/sign-in\?callbackUrl=/);
    expect((await POST(consentRequest())).status).toBe(401);
  });
});
