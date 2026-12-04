/**
 * Hub's side of the account link (P3b PR B, asafarim-os#339; design: asafarim-docs
 * ventures/asafarim-os/specs/reusable-auth-p3b-testora-linking-grants.md § 6). An app that signs people in through
 * the ASafariM identity service (Testora) asks Hub to confirm that the person in front of it controls a platform
 * account, so the app can resolve rows stored under the Hub-era platform user id. A bound authorization-code exchange
 * modelled on OAuth 2.0 code + PKCE (RFC 7636, S256):
 *
 *   1. GET  /link/authorize?client_id&state&code_challenge&code_challenge_method=S256   (browser, from the app)
 *      Hub sign-in with FRESH credential proof (≤ 5 min), then an explicit consent page naming the app.
 *   2. POST /api/link/consent   (CSRF token + same origin)  → a one-time code (60 s, hash stored), then a 303 to the
 *      client's REGISTERED callback with `code` and `state`. Hub accepts no redirect_uri.
 *   3. POST /api/link/token     (server to server, client Basic auth; form code + code_verifier)
 *      → 200 {"platform_user_id": …} once. The client is authenticated first; then, in one transaction under a row
 *      lock, unused + unexpired + client match + S256(verifier) = challenge are checked, and only then the code is
 *      consumed conditionally. A failed check never consumes, so a wrong client or verifier can't burn a valid code.
 *
 * Inert unless HUB_LINK_CLIENTS names the client. Nothing takes or returns an e-mail address. Logs carry an event
 * name and a reason code only.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const CODE_TTL_MS = 60_000;
export const FRESH_AUTH_SECONDS = 5 * 60;

export interface LinkClient {
  id: string;
  name: string;
  callback: string;
  secret: string;
}

type Env = Record<string, string | undefined>;

/** Known clients: the display name and production callback are code, never request input. */
const KNOWN: Record<string, { name: string; callback: string }> = {
  testora: { name: "Testora", callback: "https://testora.cloud/settings/account/link/callback" },
};

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/**
 * The enabled link clients. `HUB_LINK_CLIENTS=testora` enables a client; its secret is
 * `HUB_LINK_CLIENT_SECRET_<ID>` (≥ 32 chars). `HUB_LINK_CALLBACK_<ID>` may replace the callback, for a staging or
 * loopback test only: it must be https, or http on localhost. A half-configured client throws (fail at start).
 */
export function resolveLinkClients(env: Env): Map<string, LinkClient> {
  const out = new Map<string, LinkClient>();
  const ids = (env.HUB_LINK_CLIENTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const id of ids) {
    const known = KNOWN[id];
    if (!known) throw new Error(`HUB_LINK_CLIENTS names an unknown link client`);
    const key = id.toUpperCase();
    const secret = env[`HUB_LINK_CLIENT_SECRET_${key}`]?.trim();
    if (!secret || secret.length < 32) throw new Error(`HUB_LINK_CLIENT_SECRET_${key} (≥ 32 chars) is required`);
    const override = env[`HUB_LINK_CALLBACK_${key}`]?.trim();
    let callback = known.callback;
    if (override) {
      const u = new URL(override);
      if (u.protocol !== "https:" && !(u.protocol === "http:" && LOCAL.test(u.hostname))) {
        throw new Error(`HUB_LINK_CALLBACK_${key} must be https (http only for localhost)`);
      }
      if (u.search || u.hash || u.username || u.password) throw new Error(`HUB_LINK_CALLBACK_${key} must be a plain URL`);
      callback = u.href;
    }
    out.set(id, { id, name: known.name, callback, secret });
  }
  return out;
}

let cached: Map<string, LinkClient> | undefined;
export function linkClients(): Map<string, LinkClient> {
  cached ??= resolveLinkClients(process.env);
  return cached;
}

export interface AuthorizeRequest {
  client: LinkClient;
  state: string;
  codeChallenge: string;
}

const STATE = /^[A-Za-z0-9_-]{16,256}$/;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

/** Validates the authorize parameters. Any extra parameter (redirect_uri included) is ignored, never used. */
export function parseAuthorize(
  params: URLSearchParams | Record<string, string | undefined>,
  clients: Map<string, LinkClient>,
): AuthorizeRequest | { error: string } {
  const get = (k: string) => (params instanceof URLSearchParams ? params.get(k) : params[k]) ?? "";
  const client = clients.get(get("client_id"));
  if (!client) return { error: "unknown_client" };
  if (get("code_challenge_method") !== "S256") return { error: "invalid_request" };
  const state = get("state");
  const codeChallenge = get("code_challenge");
  if (!STATE.test(state) || !CHALLENGE.test(codeChallenge)) return { error: "invalid_request" };
  return { client, state, codeChallenge };
}

/** The registered callback with these parameters; the only place Hub ever sends the browser back to. */
export function callbackUrl(client: LinkClient, params: Record<string, string>): string {
  const u = new URL(client.callback);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.href;
}

/**
 * Whether the session holds a recent enough proof of a Hub-verified credential (password or email code) to
 * consent to a link. Pass `session.credentialAuthTime`, which an OAuth sign-in clears and refresh never renews.
 */
export function isFresh(credentialAuthTime: number | undefined, nowSec = Math.floor(Date.now() / 1000)): boolean {
  return (
    typeof credentialAuthTime === "number" &&
    nowSec - credentialAuthTime <= FRESH_AUTH_SECONDS &&
    credentialAuthTime <= nowSec + 60
  );
}

/**
 * Where /link/authorize must send the browser before it may show the consent form: Hub's sign-in when signed out,
 * a credential re-auth (`reauth=1`) when the session has no fresh password or email-code proof, else null.
 */
export function linkSignInRedirect(
  session: { user?: { id?: string | null } | null; credentialAuthTime?: number } | null | undefined,
  here: string,
  nowSec = Math.floor(Date.now() / 1000),
): string | null {
  if (!session?.user?.id) return `/sign-in?callbackUrl=${encodeURIComponent(here)}`;
  if (!isFresh(session.credentialAuthTime, nowSec)) return `/sign-in?reauth=1&callbackUrl=${encodeURIComponent(here)}`;
  return null;
}

export const newCode = () => randomBytes(32).toString("base64url");
export const hashCode = (code: string) => createHash("sha256").update(code, "utf8").digest();

/** RFC 7636 S256 check, constant time. */
export function verifyS256(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
  const a = Buffer.from(createHash("sha256").update(verifier, "ascii").digest("base64url"));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Client authentication from an `Authorization: Basic` header (RFC 6749 § 2.3.1 encoding). Constant-time secret check. */
export function authenticateClient(header: string | null, clients: Map<string, LinkClient>): LinkClient | null {
  const m = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(header ?? "");
  if (!m) return null;
  const decoded = Buffer.from(m[1]!, "base64").toString("utf8");
  const i = decoded.indexOf(":");
  if (i < 0) return null;
  let id: string;
  let secret: string;
  try {
    id = decodeURIComponent(decoded.slice(0, i));
    secret = decodeURIComponent(decoded.slice(i + 1));
  } catch {
    return null;
  }
  const client = clients.get(id);
  if (!client) return null;
  const a = createHash("sha256").update(secret).digest();
  const b = createHash("sha256").update(client.secret).digest();
  return timingSafeEqual(a, b) ? client : null;
}

/**
 * Verifies an Auth.js CSRF token against its cookie (`<token>|<sha256(token + secret)>`), the check Auth.js itself
 * runs for its own POSTs. Constant time.
 */
export function verifyAuthjsCsrf(submitted: unknown, cookieValue: string | undefined, secret: string): boolean {
  if (typeof submitted !== "string" || !cookieValue) return false;
  const [token, hash] = cookieValue.split("|");
  if (!token || !hash) return false;
  const expected = createHash("sha256").update(`${token}${secret}`).digest("hex");
  const eq = (x: string, y: string) => x.length === y.length && timingSafeEqual(Buffer.from(x), Buffer.from(y));
  return eq(hash, expected) && eq(submitted, token);
}

export function logLink(event: string, code?: string): void {
  console.info(JSON.stringify(code ? { scope: "hub.link", event, code } : { scope: "hub.link", event }));
}

/** Failed redemptions per client per minute before refusing outright (in-process; Hub runs one instance). */
export const FAILURE_BUDGET_PER_MINUTE = 20;

export function createFailureBudget(now: () => number = Date.now) {
  const windows = new Map<string, { start: number; n: number }>();
  return {
    exhausted(clientId: string): boolean {
      const w = windows.get(clientId);
      return !!w && now() - w.start < 60_000 && w.n >= FAILURE_BUDGET_PER_MINUTE;
    },
    fail(clientId: string): void {
      const w = windows.get(clientId);
      if (!w || now() - w.start >= 60_000) windows.set(clientId, { start: now(), n: 1 });
      else w.n++;
    },
  };
}
