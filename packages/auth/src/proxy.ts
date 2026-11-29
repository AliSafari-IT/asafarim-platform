import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

/**
 * Configurable auth proxy (Next.js 16 `proxy.ts` convention — the renamed
 * successor to `middleware.ts`) for any app in the monorepo.
 *
 * Usage in each app's proxy.ts:
 *
 * ```ts
 * export { authProxy as proxy } from "@asafarim/auth/proxy";
 * export const config = { matcher: ["/dashboard/:path*", "/api/protected/:path*"] };
 * ```
 *
 * Or with custom logic:
 *
 * ```ts
 * import { createAuthProxy } from "@asafarim/auth/proxy";
 * export const proxy = createAuthProxy({
 *   publicRoutes: ["/", "/about", "/api/health"],
 *   signInUrl: "https://hub.asafarim.com/sign-in",
 * });
 * ```
 */

interface AuthProxyOptions {
  /** Routes that don't require authentication */
  publicRoutes?: string[];
  /** URL to redirect unauthenticated users to (defaults to /sign-in) */
  signInUrl?: string;
  /** Routes that require specific roles (user must have at least one) */
  roleRoutes?: Record<string, string[]>;
  /**
   * Optional final check for rules `roleRoutes` can't express — e.g. "any
   * signed-in user may GET this API, but only admins may POST to it". Runs
   * only after a valid, active session is confirmed; return false to answer
   * 403. Apps that don't pass it behave exactly as before.
   */
  authorize?: (request: {
    pathname: string;
    method: string;
    roles: string[];
  }) => boolean;
  /**
   * Reads the session from the request instead of the platform's shared
   * `.asafarim.com` cookie. For an app that signs people in on its own domain
   * (Testora on testora.cloud, #784) with its own host-only cookie. Return
   * null for "not signed in". Apps that don't pass it behave exactly as before.
   */
  readToken?: (req: NextRequest) => Promise<ProxyToken | null>;
}

/** What the proxy needs from a session token. */
export interface ProxyToken {
  sub?: string | null;
  roles?: unknown;
  isActive?: boolean;
}

export type AuthProxyAuthorize = NonNullable<AuthProxyOptions["authorize"]>;

export function createAuthProxy(options: AuthProxyOptions = {}) {
  const {
    publicRoutes = ["/", "/api/health"],
    signInUrl,
    roleRoutes = {},
    authorize,
    readToken,
  } = options;

  return async (req: NextRequest) => {
    const { pathname } = req.nextUrl;

    // Allow public routes
    const isPublic = publicRoutes.some(
      (route) => pathname === route || pathname.startsWith(route + "/")
    );
    if (isPublic) return NextResponse.next();

    // Allow Auth.js API routes
    if (pathname.startsWith("/api/auth")) return NextResponse.next();

    // Always allow the health/status probe, regardless of an app's own
    // publicRoutes list. It's unauthenticated by necessity: the showcase
    // proof board's live cross-app health check (getLiveHealth in
    // apps/showcase/app/proof/data.ts) does a plain server-to-server fetch
    // with no session cookie, and the same endpoint doubles as each app's
    // Docker healthcheck target. Leaving this to per-app publicRoutes lists
    // is exactly how EduMatch's /api/status silently 401'd for months (see
    // #167) — hardcoding it here means a future app can't repeat that.
    if (pathname === "/api/status" || pathname.startsWith("/api/status/"))
      return NextResponse.next();

    // Check authentication.
    const token: ProxyToken | null = readToken
      ? await readToken(req)
      : await readPlatformToken(req);
    if (!token?.sub) {
      // Never redirect API calls — return 401 JSON so fetch() callers can handle it
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      // If the sign-in page lives on a different origin (centralized SSO),
      // send an absolute callback URL so the sign-in app can bounce the
      // user back to the app they originally tried to access.
      const relativeCallbackUrl =
        `${req.nextUrl.pathname}${req.nextUrl.search}` || "/";

      // Prefer the public-facing origin from forwarded headers (set by the
      // reverse proxy) or AUTH_URL. Avoids leaking the internal bind address
      // (0.0.0.0) when the app runs behind a reverse proxy inside Docker.
      const forwardedHost = req.headers.get("x-forwarded-host");
      const forwardedProto = req.headers.get("x-forwarded-proto") ?? "https";
      const publicOrigin =
        (forwardedHost ? `${forwardedProto}://${forwardedHost}` : null) ??
        process.env.AUTH_URL ??
        req.nextUrl.origin;

      // A relative signInUrl ("/sign-in") is this app's own page, on its public origin.
      const redirectUrl = new URL(signInUrl ?? "/sign-in", publicOrigin);

      const callbackUrl =
        redirectUrl.origin === new URL(publicOrigin).origin
          ? relativeCallbackUrl
          : new URL(relativeCallbackUrl, publicOrigin).toString();
      redirectUrl.searchParams.set("callbackUrl", callbackUrl);
      return NextResponse.redirect(redirectUrl);
    }

    // Block deactivated users
    if (token.isActive === false) {
      return NextResponse.json({ error: "Account deactivated" }, { status: 403 });
    }

    // Check role-based access
    const userRoles: string[] = Array.isArray(token.roles) ? token.roles : [];
    const isSuperAdmin = userRoles.includes("superadmin");

    for (const [route, allowedRoles] of Object.entries(roleRoutes)) {
      if (pathname === route || pathname.startsWith(route + "/")) {
        // Superadmin always passes
        if (isSuperAdmin) continue;

        const hasRouteRole = userRoles.some((r) => allowedRoles.includes(r));
        if (!hasRouteRole) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
      }
    }

    if (authorize && !authorize({ pathname, method: req.method, roles: userRoles })) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.next();
  };
}

/**
 * The platform session from the shared cookie.
 *
 * cookieName/salt/secureCookie are pinned to match the NextAuth config in
 * packages/auth/src/config.ts. This matters in production where the
 * reverse proxy terminates TLS and forwards HTTP to Next.js: getToken's
 * auto-detection would otherwise look for the non-secure cookie name
 * while the browser actually holds `__Secure-authjs.session-token`.
 */
async function readPlatformToken(req: NextRequest): Promise<ProxyToken | null> {
  const isProd = process.env.NODE_ENV === "production";
  const cookieName = isProd ? "__Secure-authjs.session-token" : "authjs.session-token";
  return getToken({
    req,
    secret: process.env.AUTH_SECRET,
    cookieName,
    salt: cookieName,
    secureCookie: isProd,
  });
}

/**
 * Default proxy — protects everything except public routes.
 * Apps can override with createAuthProxy() for custom behavior.
 */
export const authProxy = createAuthProxy();
