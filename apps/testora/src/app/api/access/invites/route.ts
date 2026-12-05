import { pool } from "@/db/client";
import { createInvite, isRole } from "@/lib/access/store";
import { ok, refusal, withAccessSession } from "@/lib/access/route-helpers";

/** An admin creates a single-use invite. The code is shown once, in this response, and stored only as a hash. */
export async function POST(request: Request) {
  return withAccessSession(request, async (session, body) => {
    if (!isRole(body.role)) return refusal("invalid_role");
    const r = await createInvite(pool, session.key, body.role, body.label);
    return r.ok ? ok({ id: r.id, code: r.code, expiresAt: r.expiresAt }) : refusal(r.reason);
  });
}
