/**
 * Signing a user out everywhere.
 *
 * Sessions are JWTs, so there is no list of them to delete. Each one carries
 * the account's `sessionVersion` from the moment of sign-in; raising the
 * number on the account ends every session issued before (see the jwt
 * callback in config.ts).
 */
import { cookies } from "next/headers";
import { encode, getToken, type JWT } from "next-auth/jwt";
import { prisma } from "@asafarim/db";
import { authConfig } from "./config";

/** A cookie value this size still fits one cookie, name and attributes included. */
const MAX_COOKIE_VALUE = 3_800;

/**
 * Re-issues the current request's session cookie with the given changes.
 * Returns whether that worked. With a new `sessionVersion`, only a session
 * from the version just before it is kept, so one that had already ended
 * never comes back. Only for route handlers and server actions,
 * which can set cookies.
 */
export async function renewCurrentSession(
  userId: string,
  changes: Pick<JWT, "sessionVersion" | "secondStepAt" | "roles" | "secondStepPending">
): Promise<boolean> {
  try {
    const { name, options } = authConfig.cookies!.sessionToken!;
    const secret = authConfig.secret as string;
    const jar = await cookies();
    const token = await getToken({
      req: { headers: new Headers({ cookie: jar.toString() }) },
      secret,
      cookieName: name!,
      salt: name!,
    });
    if (token?.sub !== userId) return false;
    const { sessionVersion } = changes;
    if (sessionVersion !== undefined && (token.sessionVersion ?? 0) !== sessionVersion - 1) return false;

    const maxAge = authConfig.session!.maxAge!;
    const value = await encode({ token: { ...token, ...changes }, secret, salt: name!, maxAge });
    if (value.length > MAX_COOKIE_VALUE) return false;

    // Auth.js splits a large cookie into name.0, name.1, …; leftovers would
    // be read together with the new one.
    for (const cookie of jar.getAll()) {
      if (cookie.name.startsWith(`${name}.`)) {
        jar.set(cookie.name, "", { ...options, maxAge: 0 });
      }
    }
    jar.set(name!, value, { ...options, maxAge });
    return true;
  } catch (error) {
    console.error("[auth] could not renew the current session:", error);
    return false;
  }
}

/**
 * Keeps this device signed in under the account's new version. If that isn't
 * possible the person is signed out here too, and just signs in again.
 */
export async function keepCurrentSession(userId: string, sessionVersion: number): Promise<void> {
  await renewCurrentSession(userId, { sessionVersion });
}

/** Signs the user out on every device except the one making this request. */
export async function endOtherSessions(userId: string): Promise<void> {
  const { sessionVersion } = await prisma.user.update({
    where: { id: userId },
    data: { sessionVersion: { increment: 1 } },
    select: { sessionVersion: true },
  });
  await keepCurrentSession(userId, sessionVersion);
}
