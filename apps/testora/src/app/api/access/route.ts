import { pool } from "@/db/client";
import { listAudit } from "@/lib/access/audit";
import { linkStatus, listLinks } from "@/lib/access/links";
import { linkSettings } from "@/lib/access/link-config";
import {
  activeRoles,
  adminExists,
  canManageAccess,
  listGrants,
  listInvites,
  listRequests,
  myLatestRequest,
} from "@/lib/access/store";
import { ok, withAccessSession } from "@/lib/access/route-helpers";

export const dynamic = "force-dynamic";

/**
 * The viewer's access: their current roles (read from the store now, not the ≤ 60 s session value) and link status;
 * their own latest Tester-role request; for admins also open and recent requests, grants, invites and the audit; for superadmins the links. No subject, platform id or e-mail appears.
 */
export async function GET(request: Request) {
  return withAccessSession(request, async (session) => {
    const roles = await activeRoles(pool, session.key);
    const link = await linkStatus(pool, session.key);
    const manage = canManageAccess(roles);
    return ok({
      roles,
      link: { enabled: linkSettings() !== null, linked: link.linked, since: link.since },
      adminExists: await adminExists(pool),
      request: await myLatestRequest(pool, session.key),
      ...(manage
        ? {
            requests: await listRequests(pool),
            grants: await listGrants(pool, session.key),
            invites: await listInvites(pool),
            audit: await listAudit(pool, 100),
          }
        : {}),
      ...(roles.includes("superadmin") ? { links: await listLinks(pool) } : {}),
    });
  });
}
