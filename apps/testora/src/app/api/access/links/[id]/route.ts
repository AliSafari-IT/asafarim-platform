import { pool } from "@/db/client";
import { revokeLinkById } from "@/lib/access/links";
import { ok, refusal, withAccessSession } from "@/lib/access/route-helpers";
import { isUuid } from "@/lib/access/ids";

/** A superadmin revokes someone's link (e.g. a mistaken link). */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withAccessSession(request, async (session) => {
    if (!isUuid(id)) return refusal("not_found");
    const r = await revokeLinkById(pool, session.key, id);
    return r.ok ? ok() : refusal(r.reason);
  });
}
