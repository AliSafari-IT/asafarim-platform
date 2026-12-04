import { NextResponse } from "next/server";
import { pool } from "@/db/client";
import { authMode } from "@/lib/auth";
import { writeAudit } from "@/lib/access/audit";
import { redeemAtHub } from "@/lib/access/hub-link";
import { linkSettings } from "@/lib/access/link-config";
import { commitLink, findChallenge, refuseChallenge } from "@/lib/access/links";
import { AccessUnavailableError, currentAccessSession } from "@/lib/access/session";

export const dynamic = "force-dynamic";

/**
 * Hub returns here after consent (P3b § 6 steps 3–5). The challenge must be bound to THIS session; Hub's code is
 * redeemed server to server with the PKCE verifier; the session is checked live again right before the link is
 * written. The browser is then sent to /settings/account with an outcome word only: no code, state or id in any URL
 * after this one, and no referrer.
 */
export async function GET(request: Request) {
  const back = (outcome: string) => {
    const origin = authMode.kind === "oidc" ? authMode.origin : new URL(request.url).origin;
    const res = NextResponse.redirect(new URL(`/settings/account?link=${outcome}`, origin), 303);
    res.headers.set("cache-control", "no-store");
    res.headers.set("referrer-policy", "no-referrer");
    return res;
  };
  const settings = linkSettings();
  if (authMode.kind !== "oidc" || !settings) return back("unavailable");

  const params = new URL(request.url).searchParams;
  const state = params.get("state");
  const code = params.get("code");

  let session;
  try {
    session = await currentAccessSession();
  } catch (err) {
    if (err instanceof AccessUnavailableError) return back("retry");
    throw err;
  }
  if (!session) return back("signin");
  if (!state || state.length > 256) return back("failed");

  const challenge = await findChallenge(pool, state, session.key, session.sessionId);
  if (!challenge.ok) {
    // Another browser's code, a replayed state or an expired challenge: nothing to consume, only the refusal.
    await writeAudit(pool, "link.refused", { code: challenge.reason });
    return back("failed");
  }
  if (!code || params.get("error")) {
    await refuseChallenge(pool, challenge.challengeId, "hub_denied");
    return back("cancelled");
  }

  const redeemed = await redeemAtHub(settings, code, challenge.codeVerifier);
  if (!redeemed.ok) {
    await refuseChallenge(pool, challenge.challengeId, redeemed.reason);
    return back(redeemed.reason === "hub_unavailable" ? "retry" : "failed");
  }

  // The session must still be the same live one: ended or switched between redemption and commit → discard.
  let again;
  try {
    again = await currentAccessSession();
  } catch (err) {
    if (err instanceof AccessUnavailableError) again = null;
    else throw err;
  }
  if (
    !again ||
    again.sessionId !== session.sessionId ||
    again.key.iss !== session.key.iss ||
    again.key.sub !== session.key.sub
  ) {
    await refuseChallenge(pool, challenge.challengeId, "session_ended");
    return back("failed");
  }

  const linked = await commitLink(pool, challenge.challengeId, session.key, session.sessionId, redeemed.platformUserId);
  return back(linked.ok ? "done" : "refused");
}
