import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { AccountStatusWireResponse } from "@asafarim/auth/account-status";
import { prisma } from "@asafarim/db";

/**
 * GET /api/internal/account-status?userId=<platform user id>
 *
 * An account's current `isActive`, role names, `sessionVersion` and
 * whether admin roles need the second sign-in step, for admin gates in apps on
 * their own isolated database (ResuMatch, …), which can't read the platform
 * `User` table and would otherwise trust the roles frozen into the session
 * JWT at sign-in. Consumed through `createAccountStatusClient` in
 * `@asafarim/auth/account-status`, which caches answers for 60 s.
 *
 * Returns nothing else about the account: no email, name or id.
 * `{ account: null }` means there is no such user.
 *
 * Carries no session: authenticates the shared INTERNAL_API_SECRET bearer in
 * constant time and 404s when it is unset or wrong, like /api/internal/settings.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Platform user ids are cuids; this only rejects junk before it reaches Prisma. */
const USER_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function isAuthorized(request: Request): boolean {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) return false;
  const presented = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const presentedBuf = Buffer.from(presented);
  const secretBuf = Buffer.from(secret);
  if (presentedBuf.length !== secretBuf.length) return false;
  return timingSafeEqual(presentedBuf, secretBuf);
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const userId = new URL(request.url).searchParams.get("userId") ?? "";
  if (!USER_ID_PATTERN.test(userId)) {
    return NextResponse.json({ error: "Invalid userId." }, { status: 400 });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        isActive: true,
        sessionVersion: true,
        userRoles: { select: { role: { select: { name: true } } } },
        secondStep: { select: { confirmedAt: true } },
      },
    });
    const body: AccountStatusWireResponse = {
      account: user
        ? {
            isActive: user.isActive,
            sessionVersion: user.sessionVersion,
            hasSecondStep: Boolean(user.secondStep?.confirmedAt),
            roles: user.userRoles.map((userRole: { role: { name: string } }) => userRole.role.name),
          }
        : null,
    };
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[admin] internal account-status read failed:", error);
    // Callers fail closed on any non-2xx; no detail needed.
    return NextResponse.json({ error: "Account status unavailable." }, { status: 503 });
  }
}
