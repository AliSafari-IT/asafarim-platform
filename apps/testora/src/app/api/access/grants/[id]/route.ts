import { pool } from "@/db/client";
import { REVOKE_REASONS, revokeGrant, type RevokeReason } from "@/lib/access/store";
import { ok, refusal, withAccessSession } from "@/lib/access/route-helpers";
import { isUuid } from "@/lib/access/ids";

/** Revoke a grant (admins: tester; superadmins: any, never the last superadmin). Body: `{ reason }` (a code). */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withAccessSession(request, async (session, body) => {
    if (!isUuid(id)) return refusal("not_found");
    if (!(REVOKE_REASONS as readonly unknown[]).includes(body.reason)) return refusal("invalid_reason");
    const r = await revokeGrant(pool, session.key, id, body.reason as RevokeReason);
    return r.ok ? ok() : refusal(r.reason);
  });
}
