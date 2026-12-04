import { createAuthProxy } from "@asafarim/auth/proxy";

export const proxy = createAuthProxy({
  // /oidc/continue checks the ticket first and the session itself (#782):
  // an invalid ticket gets an error page even when signed out.
  // /link/authorize and /api/link/consent check the session themselves (sign-in with the parameters kept, fresh
  // credentials); /api/link/token is server to server with client authentication (P3b).
  publicRoutes: [
    "/",
    "/sign-in",
    "/sign-up",
    "/api/health",
    "/oidc/continue",
    "/link/authorize",
    "/api/link/consent",
    "/api/link/token",
  ],
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
