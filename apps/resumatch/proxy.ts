import { createAuthProxy } from "@asafarim/auth/proxy";
import { denialResponse } from "@asafarim/access-control/server";
import { NextResponse, type NextRequest } from "next/server";
import { accounts, authMode } from "./lib/accounts";

const hubUrl = process.env.NEXT_PUBLIC_HUB_URL || process.env.HUB_URL || "http://localhost:3001";

/**
 * ResuMatch is public-landing / private-everything-else. Unlike TimelineAI
 * there is no guest flow to preserve: every ResuMatch surface beyond the
 * landing and legal pages reads or writes candidate data, so the default
 * here is deny and the public list stays short by design.
 */
const PUBLIC_ROUTES = [
  "/",
  "/privacy",
  "/terms",
  "/roadmap", // public product direction, no session required
  "/robots.txt",
  "/api/health",
  "/api/auth",
  // Scheduler-driven, machine-to-machine endpoints. "Public" here means
  // only that they carry no session — each one authenticates a bearer
  // token itself, in constant time, and 404s outright when its secret is
  // unset. Leaving them behind the session gate made them unreachable by
  // any scheduler, which is how the retention sweep shipped in M2 unable
  // to run at all: the proxy answered before the route's own check.
  "/api/retention",
  "/api/internal/admin-summary",
  "/api/internal/user-activity",
  "/api/internal/ai-spend",
  "/api/internal/audit-events",
  "/api/internal/ai-cost-daily",
  "/api/internal/workspace-ai-budget",
];

const platformProxy = createAuthProxy({ publicRoutes: PUBLIC_ROUTES, signInUrl: `${hubUrl}/sign-in` });

/** With ResuMatch's own accounts: its own sign-in pages, and the access routes, which check every caller themselves. */
const OWN_PUBLIC_ROUTES = [...PUBLIC_ROUTES, "/login", "/register", "/api/access"];

/**
 * Open to any signed-in account, approved or not: asking for access, managing
 * the account, and taking out or deleting the data that is held.
 */
const OPEN_TO_EVERY_ACCOUNT = ["/access", "/account", "/api/account", "/api/data-rights"];

/**
 * What the platform's Admin app may no longer ask once ResuMatch keeps its own
 * accounts: who did what, and setting a person's budget. Totals stay available.
 */
const PLATFORM_ONLY = ["/api/internal/user-activity", "/api/internal/audit-events", "/api/internal/workspace-ai-budget"];

const under = (routes: readonly string[], pathname: string) =>
  routes.some((route) => pathname === route || pathname.startsWith(`${route}/`));

const ownProxy = createAuthProxy({
  publicRoutes: OWN_PUBLIC_ROUTES,
  signInUrl: "/login",
  readToken: async (request) => {
    const user = await accounts().auth.userFromRequest(request);
    return user ? { sub: user.id, roles: [], isActive: true } : null;
  },
});

export async function proxy(request: NextRequest): Promise<Response> {
  const mode = authMode();
  if (mode.kind === "platform") return platformProxy(request);

  const { pathname } = request.nextUrl;
  if (under(PLATFORM_ONLY, pathname)) return new NextResponse("Not found", { status: 404 });
  const response = await ownProxy(request);
  // Anything but "go on" is final; so is a page that needs no approval.
  if (response.headers.get("x-middleware-next") !== "1") return response;
  if (under(OWN_PUBLIC_ROUTES, pathname) || under(OPEN_TO_EVERY_ACCOUNT, pathname)) return response;

  const decision = await accounts().guard.check(request, "workspace.use");
  if (decision.allowed) return response;
  if (pathname.startsWith("/api/")) return denialResponse(decision);
  return NextResponse.redirect(new URL("/access", mode.origin));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
