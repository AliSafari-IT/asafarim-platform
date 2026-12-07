/**
 * Shared plumbing for the /api/access routes: oidc mode only, a LIVE session (runtime `require()`), same-origin JSON
 * for writes, and refusal messages that never echo a code, id or subject.
 */
import "server-only";
import { NextResponse } from "next/server";
import { authMode } from "@/lib/auth";
import { isSameOriginJson } from "@/lib/same-origin";
import { AccessUnavailableError, currentAccessSession, type AccessSession } from "./session";

const MESSAGES: Record<string, [number, string]> = {
  invalid_code: [400, "That code is not valid. It may have expired or already been used."],
  admin_exists: [409, "Testora already has an admin. Ask them for an invite."],
  self_redeem: [403, "You can't redeem an invite you created."],
  inviter_without_authority: [403, "This invite is no longer valid. Ask an admin for a new one."],
  already_granted: [409, "You already have this role."],
  actor_without_authority: [403, "You don't have the access needed for this."],
  last_superadmin: [409, "This is the last superadmin, so it can't be revoked here."],
  invalid_label: [400, "Give a short label (up to 60 characters, no e-mail address)."],
  invalid_role: [400, "Unknown role."],
  invalid_decision: [400, "Choose approve or deny."],
  no_admin: [409, "Testora has no admin yet, so there is nobody to approve a request."],
  request_open: [409, "You already have a request waiting for an admin."],
  request_cooldown: [429, "Your last request was declined. You can ask again tomorrow."],
  requests_full: [503, "Too many requests are waiting right now. Try again later."],
  self_decide: [403, "You can't decide your own request."],
  invalid_reason: [400, "Choose a reason."],
  not_found: [404, "Not found."],
  not_linked: [404, "No earlier account is linked."],
  link_disabled: [404, "Linking an earlier account is not available."],
  already_linked: [409, "An earlier account is already linked. Unlink it first."],
};

/** The response for a refusal reason (generic text; the reason code is in `code` for the UI). */
export function refusal(reason: string): NextResponse {
  const [status, error] = MESSAGES[reason] ?? [400, "The request was refused."];
  return NextResponse.json({ error, code: reason }, { status, headers: { "cache-control": "no-store" } });
}

export function ok(body: unknown = { ok: true }): NextResponse {
  return NextResponse.json(body, { headers: { "cache-control": "no-store" } });
}

/**
 * Runs `fn` with the live session. 404 outside the oidc and app-auth modes (the store does not apply), 403 for a cross-site or non-JSON
 * write, 401 without a session, 503 when the session can't be checked.
 */
export async function withAccessSession(
  request: Request,
  fn: (session: AccessSession, body: Record<string, unknown>) => Promise<NextResponse>,
): Promise<NextResponse> {
  if (authMode.kind !== "oidc" && authMode.kind !== "app-auth") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const write = !["GET", "HEAD"].includes(request.method.toUpperCase());
  let body: Record<string, unknown> = {};
  if (write) {
    if (!isSameOriginJson(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const parsed = await request.json().catch(() => null);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
  }
  let session: AccessSession | null;
  try {
    session = await currentAccessSession();
  } catch (err) {
    if (err instanceof AccessUnavailableError) {
      return NextResponse.json({ error: "Try again in a moment." }, { status: 503 });
    }
    throw err;
  }
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return fn(session, body);
}
