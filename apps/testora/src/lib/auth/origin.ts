/**
 * The visitor's origin behind Caddy (#784). Moved unchanged in behaviour from
 * asafarim-os `packages/auth-runtime/src/origin.ts`: a Next.js route handler
 * sees `http://…` (Caddy talks plain HTTP to the container), while sign-in
 * started from the forwarded https origin. Auth.js builds the token exchange's
 * `redirect_uri` from the request URL, so it must be the visitor's, or identity
 * answers `invalid_grant`. Forwarded headers are honoured only when they look
 * like a host and a scheme; the app is only reachable through Caddy.
 */
const FORWARDED_HOST = /^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:\d{1,5})?$/;

export function withForwardedOrigin(request: Request): Request {
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (!host || !FORWARDED_HOST.test(host)) return request;
  const url = new URL(request.url);
  if (proto === "http" || proto === "https") url.protocol = `${proto}:`;
  const [hostname, port = ""] = host.split(":") as [string, string?];
  url.hostname = hostname;
  url.port = port;
  if (url.href === request.url) return request;
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  return new Request(url, {
    method: request.method,
    headers: request.headers,
    body: hasBody ? request.body : undefined,
    redirect: request.redirect,
    signal: request.signal,
    ...(hasBody ? { duplex: "half" } : {}),
  } as RequestInit);
}

/** `https://testora.cloud`, from the forwarded host and protocol, else the Host header; null when none looks like a host. */
export function visitorOrigin(headers: Pick<Headers, "get">): string | null {
  const forwarded = headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwarded && FORWARDED_HOST.test(forwarded) ? forwarded : headers.get("host")?.trim();
  if (!host || !FORWARDED_HOST.test(host)) return null;
  const proto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const local = /^(localhost|127\.0\.0\.1|[^:]+\.localhost)(:\d+)?$/.test(host);
  const scheme = proto === "http" || proto === "https" ? proto : local ? "http" : "https";
  return `${scheme}://${host}`;
}
