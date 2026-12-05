import { NextResponse, type NextRequest } from "next/server";
import { createAuthProxy } from "@asafarim/auth/proxy";
import {
  PUBLIC_PAGES,
  TESTER_ROLE_REQUIRED,
  isAllowed,
  isServiceRequest,
  isTesterWrite,
} from "@/lib/access-policy";
import { TESTER_ROLE_MESSAGE } from "@/lib/tester-guard";
import { resolveAuthMode } from "@/lib/auth/mode";
import { createTestoraRuntime } from "@/lib/auth/central";
import { appAuthTokenReader, oidcTokenReader } from "@/lib/auth/proxy-token";

// Sign-in goes through Testora's own /sign-in route (src/app/sign-in/route.ts):
// in `oidc` mode (testora.cloud) it signs in through id.asafarim.site and the
// shared session runtime keeps the session; the proxy asks that runtime for the
// session's CURRENT state and roles (src/lib/auth/proxy-token.ts). In `platform`
// mode (local development) it forwards to Hub and the session is the shared
// platform cookie (src/lib/auth/mode.ts).
const authMode = resolveAuthMode(process.env);

// Session gate + role policy (see src/lib/access-policy.ts for the rules).
const authProxy = createAuthProxy({
  // /login and /register are Testora's own sign-in pages in app-auth mode (404 in the others).
  publicRoutes: [...PUBLIC_PAGES, "/sign-in", "/login", "/register"],
  signInUrl: "/sign-in",
  authorize: isAllowed,
  ...(authMode.kind === "oidc" ? { readToken: oidcTokenReader(authMode, createTestoraRuntime(authMode)) } : {}),
  ...(authMode.kind === "app-auth" ? { readToken: appAuthTokenReader(authMode) } : {}),
});

export async function proxy(request: NextRequest) {
  // Token-authenticated service endpoints never carry a user session; the
  // route itself verifies the bearer token.
  if (isServiceRequest(request.method, request.nextUrl.pathname)) {
    return NextResponse.next();
  }
  const response = await authProxy(request);
  // A refused tester-only write carries a machine-readable code, so the UI can
  // say "ask an admin / sign in again" instead of a bare "Forbidden".
  if (response.status === 403 && isTesterWrite(request.method, request.nextUrl.pathname)) {
    const body = (await response.clone().json().catch(() => null)) as { error?: string } | null;
    if (body?.error === "Forbidden") {
      return NextResponse.json(
        { error: TESTER_ROLE_MESSAGE, code: TESTER_ROLE_REQUIRED },
        { status: 403 },
      );
    }
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
