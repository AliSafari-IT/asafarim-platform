import { pool } from "@/db/client";
import { requestRole, withdrawRequest } from "@/lib/access/store";
import { ok, refusal, withAccessSession } from "@/lib/access/route-helpers";

/**
 * The signed-in person asks an admin for the Tester role. Body: `{ label }`, a short name admins will recognise
 * (no e-mail address). Grants nothing until an admin approves it on the Access page.
 */
export async function POST(request: Request) {
  return withAccessSession(request, async (session, body) => {
    const r = await requestRole(pool, session.key, body.label);
    return r.ok ? ok({ ok: true, id: r.id }) : refusal(r.reason);
  });
}

/** Withdraw the viewer's own open request. */
export async function DELETE(request: Request) {
  return withAccessSession(request, async (session) => {
    const r = await withdrawRequest(pool, session.key);
    return r.ok ? ok() : refusal(r.reason);
  });
}
