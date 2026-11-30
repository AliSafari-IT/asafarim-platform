import { NextResponse, type NextRequest } from "next/server";
import { authMode } from "@/lib/auth";
import { LogoutTokenError, providerKeys, validateLogoutToken } from "@/lib/auth/backchannel";
import { recordLogout } from "@/lib/auth/revocations";

/**
 * OIDC back-channel logout (#784): the identity service POSTs a signed logout
 * token here when a session ends there (sign-out anywhere, or an admin ending
 * someone's sessions). Testora then refuses every session the notice covers on
 * its next check (src/lib/auth/revocations.ts). Server to server: no cookie, no
 * CSRF token; the token's signature is the authentication.
 */
const NO_STORE = { "Cache-Control": "no-store" };
/** A logout token is a few hundred bytes; anything far bigger is not one. */
const MAX_BODY_BYTES = 16 * 1024;

function answer(status: number, error?: string) {
  return NextResponse.json(error ? { error } : {}, { status, headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  if (authMode.kind !== "oidc") return answer(404, "not_found");
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/x-www-form-urlencoded")) {
    return answer(400, "invalid_request");
  }
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return answer(400, "invalid_request");
  const token = new URLSearchParams(body).get("logout_token");
  if (!token) return answer(400, "invalid_request");

  let notice;
  try {
    const keys = await providerKeys(authMode.issuer);
    notice = await validateLogoutToken(token, { issuer: authMode.issuer, clientId: authMode.clientId, keys });
  } catch (err) {
    if (err instanceof LogoutTokenError) return answer(400, "invalid_request");
    // The provider's keys could not be fetched: the notice may be genuine, so say "try later", not "bad token".
    return answer(503, "temporarily_unavailable");
  }

  const fresh = await recordLogout(notice);
  // Spec: a replayed token is an error. Its sessions are already refused either way.
  if (!fresh) return answer(400, "invalid_request");
  return answer(200);
}
