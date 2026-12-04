/**
 * Testora's half of the legacy-account link with Hub (P3b § 6): a bound authorization-code exchange modelled on
 * OAuth 2.0 code + PKCE (RFC 7636, S256). Hub's half (consent page with fresh credential proof, one-time code store,
 * server-to-server redemption) is PR B; this file fixes the contract both sides implement:
 *
 *   authorize (browser):  GET  {hub}/link/authorize?client_id=testora&state=…&code_challenge=…&code_challenge_method=S256
 *                         Hub accepts no redirect_uri: it always returns to the callback registered for the client,
 *                         https://testora.cloud/settings/account/link/callback?code=…&state=…  (or ?error=… &state=…)
 *   redeem (server):      POST {hub}/api/link/token   Authorization: Basic base64(client_id:secret)
 *                         form: code, code_verifier
 *                         200 {"platform_user_id": "…"} once; anything else = refused (no reason in the body).
 *
 * Off unless TESTORA_LEGACY_LINK_ENABLED=true and the Hub origin and shared client secret are configured. Turning the
 * flag off stops NEW links only; existing links keep resolving ownership until revoked.
 */
import { isValidVerifier } from "./codes";

export const LINK_CLIENT_ID = "testora";
export const LINK_CALLBACK_PATH = "/settings/account/link/callback";

export interface LinkSettings {
  hubOrigin: string;
  clientId: string;
  clientSecret: string;
}

type Env = Record<string, string | undefined>;

/** The link settings, or null when the feature is off. Throws on a half-configured or unsafe setup (fail at start). */
export function resolveLinkSettings(env: Env): LinkSettings | null {
  if (env.TESTORA_LEGACY_LINK_ENABLED?.trim() !== "true") return null;
  const rawHub = env.TESTORA_LINK_HUB_ORIGIN?.trim();
  const clientSecret = env.TESTORA_LINK_CLIENT_SECRET?.trim();
  if (!rawHub || !clientSecret) {
    throw new Error("TESTORA_LEGACY_LINK_ENABLED needs TESTORA_LINK_HUB_ORIGIN and TESTORA_LINK_CLIENT_SECRET");
  }
  if (clientSecret.length < 32) throw new Error("TESTORA_LINK_CLIENT_SECRET must be at least 32 characters");
  let hub: URL;
  try {
    hub = new URL(rawHub);
  } catch {
    throw new Error("TESTORA_LINK_HUB_ORIGIN is not a URL");
  }
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(hub.hostname);
  if (hub.protocol !== "https:" && !(local && hub.protocol === "http:")) {
    throw new Error("TESTORA_LINK_HUB_ORIGIN must be https (http only for localhost)");
  }
  return { hubOrigin: hub.origin, clientId: LINK_CLIENT_ID, clientSecret };
}

/** Where the browser goes to give consent at Hub. Carries no redirect_uri and no bearer value. */
export function authorizeUrl(s: LinkSettings, state: string, codeChallenge: string): string {
  const u = new URL("/link/authorize", s.hubOrigin);
  u.searchParams.set("client_id", s.clientId);
  u.searchParams.set("state", state);
  u.searchParams.set("code_challenge", codeChallenge);
  u.searchParams.set("code_challenge_method", "S256");
  return u.href;
}

export type RedeemResult = { ok: true; platformUserId: string } | { ok: false; reason: "hub_refused" | "hub_unavailable" };

/**
 * Server to server: trade the one-time code and the verifier for the platform user id. Never follows a redirect, 5 s
 * timeout. The code and verifier go in the POST body only, never in a URL or a log.
 */
export async function redeemAtHub(
  s: LinkSettings,
  code: string,
  codeVerifier: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RedeemResult> {
  if (!code || code.length > 256 || !isValidVerifier(codeVerifier)) return { ok: false, reason: "hub_refused" };
  let res: Response;
  try {
    res = await fetchImpl(new URL("/api/link/token", s.hubOrigin).href, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
      headers: {
        authorization: `Basic ${Buffer.from(`${encodeURIComponent(s.clientId)}:${encodeURIComponent(s.clientSecret)}`).toString("base64")}`,
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body: new URLSearchParams({ code, code_verifier: codeVerifier }).toString(),
    });
  } catch {
    return { ok: false, reason: "hub_unavailable" };
  }
  if (res.status >= 500) return { ok: false, reason: "hub_unavailable" };
  if (res.status !== 200) return { ok: false, reason: "hub_refused" };
  const body = (await res.json().catch(() => null)) as { platform_user_id?: unknown } | null;
  const id = body?.platform_user_id;
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return { ok: false, reason: "hub_refused" };
  return { ok: true, platformUserId: id };
}
