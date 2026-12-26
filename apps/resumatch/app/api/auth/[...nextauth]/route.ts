import { accounts, authMode } from "../../../../lib/accounts";
import type { NextRequest } from "next/server";

type RouteContext = {
  params: Promise<{ nextauth: string[] }>;
};

/**
 * Sign-in. By default Auth.js, as in every platform app. With ResuMatch's own
 * accounts the same address serves their handlers: e-mail codes, passkeys,
 * session and sign-out.
 */
export async function GET(request: NextRequest, _context: RouteContext) {
  if (authMode().kind !== "platform") return accounts().auth.handle(request);
  const { handlers } = await import("@asafarim/auth");
  return handlers.GET(request as unknown as Parameters<typeof handlers.GET>[0]);
}

export async function POST(request: NextRequest, _context: RouteContext) {
  if (authMode().kind !== "platform") return accounts().auth.handle(request);
  const { handlers } = await import("@asafarim/auth");
  return handlers.POST(request as unknown as Parameters<typeof handlers.POST>[0]);
}
