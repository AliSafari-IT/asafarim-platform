/**
 * OIDC Back-Channel Logout 1.0: validating the logout token the identity
 * service POSTs when a session ends there (#784). Same rules as asafarim-os
 * `validateLogoutToken` (packages/auth-runtime): signature against the
 * provider's keys, issuer, audience, the back-channel `events` member, no
 * `nonce`, a `jti`, `sub` and/or `sid`, and a recent `iat`.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export const BACKCHANNEL_LOGOUT_EVENT = "http://schemas.openid.net/event/backchannel-logout";

/** A logout token older than this is refused (the provider sends it as the session ends). */
const MAX_TOKEN_AGE_SECONDS = 300;

export interface LogoutNotice {
  jti: string;
  sub: string | null;
  sid: string | null;
}

export class LogoutTokenError extends Error {
  constructor(readonly reason: string) {
    super(`invalid logout token: ${reason}`);
  }
}

export async function validateLogoutToken(
  token: string,
  opts: { issuer: string; clientId: string; keys: JWTVerifyGetKey; currentDate?: Date },
): Promise<LogoutNotice> {
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(token, opts.keys, {
      issuer: opts.issuer,
      audience: opts.clientId,
      // core/identity signs with ES256 (id_token_signed_response_alg); allow the other common asymmetric ones, never "none" or HMAC.
      algorithms: ["ES256", "RS256", "PS256", "EdDSA"],
      maxTokenAge: MAX_TOKEN_AGE_SECONDS,
      requiredClaims: ["iat", "jti"],
      ...(opts.currentDate ? { currentDate: opts.currentDate } : {}),
    }));
  } catch {
    throw new LogoutTokenError("signature_or_claims");
  }
  const events = payload.events;
  if (
    !events ||
    typeof events !== "object" ||
    Array.isArray(events) ||
    typeof (events as Record<string, unknown>)[BACKCHANNEL_LOGOUT_EVENT] !== "object"
  ) {
    throw new LogoutTokenError("events");
  }
  if ("nonce" in payload) throw new LogoutTokenError("nonce");
  const jti = payload.jti;
  if (typeof jti !== "string" || !jti || jti.length > 256) throw new LogoutTokenError("jti");
  const sub = typeof payload.sub === "string" && payload.sub ? payload.sub : null;
  const sid = typeof payload.sid === "string" && payload.sid ? payload.sid : null;
  if (!sub && !sid) throw new LogoutTokenError("sub_or_sid");
  return { jti, sub, sid };
}

const keySets = new Map<string, Promise<JWTVerifyGetKey>>();

/** The provider's signing keys, found through its discovery document (cached; a failed lookup is retried next time). */
export function providerKeys(issuer: string): Promise<JWTVerifyGetKey> {
  let keys = keySets.get(issuer);
  if (!keys) {
    keys = (async () => {
      const res = await fetch(`${issuer}/.well-known/openid-configuration`, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`discovery answered ${res.status}`);
      const doc = (await res.json()) as { issuer?: unknown; jwks_uri?: unknown };
      if (doc.issuer !== issuer || typeof doc.jwks_uri !== "string") throw new Error("discovery document mismatch");
      const jwksUri = new URL(doc.jwks_uri);
      if (jwksUri.origin !== new URL(issuer).origin) throw new Error("jwks_uri is not on the issuer's origin");
      return createRemoteJWKSet(jwksUri);
    })();
    keys.catch(() => keySets.delete(issuer));
    keySets.set(issuer, keys);
  }
  return keys;
}
