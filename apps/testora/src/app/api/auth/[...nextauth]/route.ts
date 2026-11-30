import { NextResponse, type NextRequest } from "next/server";
import { authMode, oidc } from "@/lib/auth";
import { withForwardedOrigin } from "@/lib/auth/origin";

/**
 * Auth.js's routes (callback, sign-out, session, csrf) for OIDC sign-in (#784).
 * In `platform` mode Hub owns sign-in, so there is nothing here.
 */
export async function GET(request: NextRequest) {
  if (authMode.kind !== "oidc") return NextResponse.json({ error: "Not found" }, { status: 404 });
  return oidc().handlers.GET(withForwardedOrigin(request) as NextRequest);
}

export async function POST(request: NextRequest) {
  if (authMode.kind !== "oidc") return NextResponse.json({ error: "Not found" }, { status: 404 });
  return oidc().handlers.POST(withForwardedOrigin(request) as NextRequest);
}
