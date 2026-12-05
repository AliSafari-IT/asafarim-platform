import { NextResponse } from "next/server";
import { TESTER_ROLE_REQUIRED, isTester } from "@/lib/access-policy";

/**
 * Message for a 403 on a tester-only action. A newly granted role takes effect
 * within a minute (the session's authorization refresh), without a new sign-in.
 */
export const TESTER_ROLE_MESSAGE =
  "Running tests and filing issues requires the Tester role — ask an admin for an invite. " +
  "If you were just granted Tester, try again in a minute.";

type SessionLike = { user?: { id?: string | null; roles?: readonly string[] | null } | null } | null;

/**
 * The route-level half of the tester gate (the proxy is the other): null when
 * the session may run tests / file issues, otherwise the response to return —
 * 401 signed out, 403 `{ code: "TESTER_ROLE_REQUIRED" }` without the role.
 */
export function testerGuard(session: SessionLike): NextResponse | null {
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (isTester(session.user.roles ?? [])) return null;
  return NextResponse.json(
    { error: TESTER_ROLE_MESSAGE, code: TESTER_ROLE_REQUIRED },
    { status: 403 },
  );
}
