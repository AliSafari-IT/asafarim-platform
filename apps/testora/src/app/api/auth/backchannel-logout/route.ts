import { NextResponse } from "next/server";
import { authMode, oidc } from "@/lib/auth";

/**
 * OIDC back-channel logout: the identity service POSTs a signed logout token
 * here when a session ends there (sign-out anywhere, or an admin ending
 * someone's sessions). The shared runtime validates it (signature, issuer,
 * audience, event, no nonce, age), refuses a replayed `jti`, and writes a
 * `sid`/`sub` marker into the same store Testora's sessions live in, so the
 * covered session is gone on its next request. Server to server: no cookie, no
 * CSRF token; the token's signature is the authentication.
 *
 * Exported for every method so the runtime's own 405 answers the others (Next.js
 * would otherwise answer OPTIONS itself and HEAD from GET).
 */
async function handler(request: Request): Promise<Response> {
  if (authMode.kind !== "oidc") {
    return NextResponse.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return oidc().backchannelLogout(request);
}

export {
  handler as POST,
  handler as GET,
  handler as HEAD,
  handler as PUT,
  handler as PATCH,
  handler as DELETE,
  handler as OPTIONS,
};
