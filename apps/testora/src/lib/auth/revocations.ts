/**
 * Back-channel logout notices, stored in Testora's database (table
 * `auth_logout_events`, see src/db/schema.ts for the rules).
 */
import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { authLogoutEvents } from "@/db/schema";
import { OIDC_SESSION_MAX_AGE_SECONDS } from "./mode";
import type { SessionRef } from "./oidc-config";

/** Notices older than the longest session (plus clock-skew margin) can't cover any live session. */
const KEEP_SECONDS = OIDC_SESSION_MAX_AGE_SECONDS + 3600;

export async function isSessionRevoked(session: SessionRef): Promise<boolean> {
  const rows = await db
    .select({ jti: authLogoutEvents.jti })
    .from(authLogoutEvents)
    .where(
      or(
        session.sid ? eq(authLogoutEvents.sid, session.sid) : sql`false`,
        and(
          isNull(authLogoutEvents.sid),
          eq(authLogoutEvents.sub, session.sub),
          gt(authLogoutEvents.receivedAt, new Date(session.signedInAt * 1000)),
        ),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** Records one notice. False when its `jti` was seen before (a replay). */
export async function recordLogout(notice: { jti: string; sub: string | null; sid: string | null }): Promise<boolean> {
  await db
    .delete(authLogoutEvents)
    .where(lt(authLogoutEvents.receivedAt, new Date(Date.now() - KEEP_SECONDS * 1000)));
  const inserted = await db
    .insert(authLogoutEvents)
    .values({ jti: notice.jti, sub: notice.sub, sid: notice.sid })
    .onConflictDoNothing()
    .returning({ jti: authLogoutEvents.jti });
  return inserted.length > 0;
}
