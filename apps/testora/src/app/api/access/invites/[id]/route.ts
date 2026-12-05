import { pool } from "@/db/client";
import { revokeInvite } from "@/lib/access/store";
import { ok, refusal, withAccessSession } from "@/lib/access/route-helpers";
import { isUuid } from "@/lib/access/ids";

/** Withdraw an open invite. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withAccessSession(request, async (session) => {
    if (!isUuid(id)) return refusal("not_found");
    const r = await revokeInvite(pool, session.key, id);
    return r.ok ? ok() : refusal(r.reason);
  });
}
