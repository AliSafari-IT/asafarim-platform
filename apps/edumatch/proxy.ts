import { NextResponse, type NextRequest } from "next/server";
import { createAuthProxy } from "@asafarim/auth/proxy";
import { REQUESTED_PATH_HEADER } from "@/lib/requested-path";
import { hasEduAccess } from "@/lib/roles";

const hubUrl = process.env.NEXT_PUBLIC_HUB_URL || process.env.HUB_URL || "http://localhost:3001";

const authProxy = createAuthProxy({
  // Public surface: marketing landing, legal pages, the help center (a
  // support surface, not gated content — see #87 AC2), and health/docs
  // probes. Everything else requires an authenticated session.
  publicRoutes: [
    "/",
    "/privacy",
    "/terms",
    "/cookies",
    "/help",
    "/docs",
    "/about-this-project",
    "/api/health",
    // /api/status is deliberately NOT listed here — @asafarim/auth/proxy's
    // createAuthProxy now always allows it regardless of an app's own
    // publicRoutes (see #167), so listing it here would just be a second,
    // driftable source of truth.
    "/api/docs",
    "/api/auth",
  ],
  signInUrl: `${hubUrl}/sign-in`,
  // Signed in is not enough: an administrator approves each person first.
  authorize: ({ roles }) => hasEduAccess(roles),
});

export async function proxy(req: NextRequest) {
  const response = await authProxy(req);
  // Lets a page send an admin to enter their code and back to where they were.
  const headers = new Headers(req.headers);
  headers.set(REQUESTED_PATH_HEADER, `${req.nextUrl.pathname}${req.nextUrl.search}`);
  if (response.ok) return NextResponse.next({ request: { headers } });
  // A refused page shows the explanation instead of a line of JSON. A rewrite
  // keeps the address, so the page opens by itself once access is given.
  if (response.status === 403 && !req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.rewrite(new URL("/pending", req.url), { request: { headers } });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
