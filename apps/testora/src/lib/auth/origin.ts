import { NextRequest } from "next/server";
import { visitorOrigin, withForwardedOrigin } from "@asafarim/auth-runtime/authjs";

/**
 * The visitor's origin behind Caddy. The forwarded-origin rules are the shared
 * runtime's (@asafarim/auth-runtime): a Next.js route handler sees `http://…`
 * (Caddy talks plain HTTP to the container), while sign-in started from the
 * forwarded https origin, and Auth.js builds the token exchange's
 * `redirect_uri` from the request URL. Forwarded headers are honoured only when
 * they look like a host and a scheme; the app is only reachable through Caddy.
 */
export { visitorOrigin, withForwardedOrigin };

/**
 * The request for Auth.js's Next.js handlers (#992): a real `NextRequest` on the visitor's origin.
 * The handlers read `req.nextUrl` whenever AUTH_URL/NEXTAUTH_URL is set (next-auth `reqWithEnvURL`), so the runtime
 * rebuilds the request with Next's own class. Method, headers and body are kept.
 */
export function forAuthHandlers(request: Request): NextRequest {
  const forwarded = withForwardedOrigin(request, (url, req) => new NextRequest(url, req));
  // Already on the visitor's origin: hand Next's own request through untouched. It can be a NextRequest of another
  // copy of Next's classes than this bundle's, so `instanceof` fails and re-wrapping it throws ("Cannot read private
  // member #state"); it was found by the real-identity two-app run, where Testora is reached directly.
  if (forwarded === request) return request as NextRequest;
  return forwarded instanceof NextRequest ? forwarded : new NextRequest(forwarded);
}
