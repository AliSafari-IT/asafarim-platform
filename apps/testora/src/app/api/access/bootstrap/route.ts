import { pool } from "@/db/client";
import { redeemBootstrap } from "@/lib/access/store";
import { ok, refusal, withAccessSession } from "@/lib/access/route-helpers";

/** Redeem the owner's bootstrap code: `superadmin` for THIS session's subject, only while no admin exists. */
export async function POST(request: Request) {
  return withAccessSession(request, async (session, body) => {
    const r = await redeemBootstrap(pool, session.key, body.code);
    return r.ok ? ok({ ok: true, role: "superadmin" }) : refusal(r.reason);
  });
}
