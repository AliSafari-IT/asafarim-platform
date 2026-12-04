import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { forAuthHandlers, visitorOrigin, withForwardedOrigin } from "./origin";

// What Caddy hands the container: plain HTTP on the bind address, the visitor's origin in X-Forwarded-*.
function behindCaddy(path: string, init: RequestInit = {}): NextRequest {
  const headers = new Headers(init.headers);
  headers.set("x-forwarded-host", "testora.cloud");
  headers.set("x-forwarded-proto", "https");
  return new NextRequest(`http://0.0.0.0:3000${path}`, { ...init, headers } as ConstructorParameters<typeof NextRequest>[1]);
}

// next-auth's reqWithEnvURL (lib/env.js), the line that threw in production (#992) once AUTH_URL was set (#990).
function reqWithEnvURL(req: NextRequest, authUrl: string): NextRequest {
  const { origin: envOrigin } = new URL(authUrl);
  const { href, origin } = req.nextUrl;
  return new NextRequest(href.replace(origin, envOrigin), req);
}

const CALLBACK = "/api/auth/callback/asafarim?code=abc&state=xyz";

test("the plain Request from withForwardedOrigin has no nextUrl: the #992 failure", () => {
  const plain = withForwardedOrigin(behindCaddy(CALLBACK));
  assert.equal((plain as NextRequest).nextUrl, undefined);
  assert.throws(() => reqWithEnvURL(plain as NextRequest, "https://testora.cloud"), TypeError);
});

test("forAuthHandlers: a NextRequest on the visitor's origin, query kept", () => {
  const req = forAuthHandlers(behindCaddy(CALLBACK));
  assert.ok(req instanceof NextRequest);
  assert.equal(req.nextUrl.href, `https://testora.cloud${CALLBACK}`);
  assert.equal(req.nextUrl.searchParams.get("code"), "abc");
  assert.equal(req.method, "GET");
  assert.equal(req.headers.get("x-forwarded-host"), "testora.cloud");
});

test("forAuthHandlers: Auth.js with AUTH_URL set no longer throws", () => {
  const req = reqWithEnvURL(forAuthHandlers(behindCaddy(CALLBACK)), "https://testora.cloud");
  assert.equal(req.nextUrl.href, `https://testora.cloud${CALLBACK}`);
});

test("forAuthHandlers: a POST keeps its method and body", async () => {
  const req = forAuthHandlers(
    behindCaddy("/api/auth/signout", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "csrfToken=t0k",
    }),
  );
  assert.equal(req.method, "POST");
  assert.equal(req.nextUrl.origin, "https://testora.cloud");
  assert.equal(await req.text(), "csrfToken=t0k");
});

test("forAuthHandlers: already on the visitor's origin, the same request comes back", () => {
  const direct = new NextRequest(`https://testora.cloud${CALLBACK}`, {
    headers: { "x-forwarded-host": "testora.cloud", "x-forwarded-proto": "https" },
  });
  assert.equal(forAuthHandlers(direct), direct);
});

test("forAuthHandlers: a forwarded host that doesn't look like a host is ignored", () => {
  const req = forAuthHandlers(
    new NextRequest(`http://0.0.0.0:3000${CALLBACK}`, { headers: { "x-forwarded-host": "evil.example/path" } }),
  );
  assert.ok(req instanceof NextRequest);
  assert.equal(req.nextUrl.host, "0.0.0.0:3000");
});

test("visitorOrigin: forwarded host and protocol", () => {
  assert.equal(
    visitorOrigin(new Headers({ "x-forwarded-host": "testora.cloud", "x-forwarded-proto": "https" })),
    "https://testora.cloud",
  );
});

test("forAuthHandlers: a request on the visitor's origin is passed through as is, never re-wrapped", () => {
  // A request object that is not this module's NextRequest class (as Next's own can be in a production bundle):
  // re-wrapping such an object throws, so it must come back untouched.
  const foreign = new Request(`http://127.0.0.1:4350${CALLBACK}`);
  assert.equal(forAuthHandlers(foreign), foreign);
});
