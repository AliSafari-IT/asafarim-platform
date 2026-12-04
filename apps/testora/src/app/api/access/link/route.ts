import { pool } from "@/db/client";
import { revokeOwnLink } from "@/lib/access/links";
import { ok, refusal, withAccessSession } from "@/lib/access/route-helpers";

/** Unlink your own earlier account. Runs it started stop counting as yours on the next request. */
export async function DELETE(request: Request) {
  return withAccessSession(request, async (session) => {
    const r = await revokeOwnLink(pool, session.key);
    return r.ok ? ok() : refusal(r.reason);
  });
}
