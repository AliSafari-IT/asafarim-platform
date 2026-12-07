import { pool } from "@/db/client";
import { decideRequest } from "@/lib/access/store";
import { ok, refusal, withAccessSession } from "@/lib/access/route-helpers";
import { isUuid } from "@/lib/access/ids";

/** An admin approves or denies a role request. Body: `{ decision: "approve" | "deny" }`. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withAccessSession(request, async (session, body) => {
    if (!isUuid(id)) return refusal("not_found");
    if (body.decision !== "approve" && body.decision !== "deny") return refusal("invalid_decision");
    const r = await decideRequest(pool, session.key, id, body.decision);
    return r.ok ? ok() : refusal(r.reason);
  });
}
