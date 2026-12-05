import { NextResponse, type NextRequest } from "next/server";
import { authMode, oidc } from "@/lib/auth";
import { testoraAppAuth } from "@/lib/auth/app-auth";
import { forAuthHandlers } from "@/lib/auth/origin";

/**
 * Auth.js's routes (callback, sign-out, session, csrf) for OIDC sign-in (#784).
 * In `app-auth` mode the same catch-all serves @asafarim/app-auth's handlers (e-mail codes, passkeys, session,
 * logout); they check Origin themselves and read only the path, so Caddy's plain-HTTP hop doesn't matter.
 * In `platform` mode Hub owns sign-in, so there is nothing here.
 */
export async function GET(request: NextRequest) {
  if (authMode.kind === "app-auth") return (await testoraAppAuth(authMode)).handle(request);
  if (authMode.kind !== "oidc") return NextResponse.json({ error: "Not found" }, { status: 404 });
  return oidc().handlers.GET(forAuthHandlers(request));
}

export async function POST(request: NextRequest) {
  if (authMode.kind === "app-auth") return (await testoraAppAuth(authMode)).handle(request);
  if (authMode.kind !== "oidc") return NextResponse.json({ error: "Not found" }, { status: 404 });
  return oidc().handlers.POST(forAuthHandlers(request));
}
