import { pool } from "@/db/client";
import { authorizeUrl } from "@/lib/access/hub-link";
import { linkSettings } from "@/lib/access/link-config";
import { linkStatus, startLink } from "@/lib/access/links";
import { ok, refusal, withAccessSession } from "@/lib/access/route-helpers";

/**
 * Start "Link my earlier ASafariM account": a challenge bound to this session; returns Hub's consent URL. A POST (same
 * origin, JSON), so another site can't start a link flow in someone's browser.
 */
export async function POST(request: Request) {
  return withAccessSession(request, async (session) => {
    const settings = linkSettings();
    if (!settings) return refusal("link_disabled");
    if ((await linkStatus(pool, session.key)).linked) return refusal("already_linked");
    const { state, codeChallenge } = await startLink(pool, session.key, session.sessionId);
    return ok({ url: authorizeUrl(settings, state, codeChallenge) });
  });
}
