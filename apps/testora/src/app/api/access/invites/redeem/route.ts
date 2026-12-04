import { pool } from "@/db/client";
import { redeemInvite } from "@/lib/access/store";
import { ok, refusal, withAccessSession } from "@/lib/access/route-helpers";

/** Redeem an invite for THIS session's subject. The role works within a minute (the session's authorization refresh). */
export async function POST(request: Request) {
  return withAccessSession(request, async (session, body) => {
    const r = await redeemInvite(pool, session.key, body.code);
    return r.ok ? ok({ ok: true, role: r.role }) : refusal(r.reason);
  });
}
