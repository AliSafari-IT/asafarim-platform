import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Session } from "next-auth";
import { auth } from "./auth";
import { hasRole } from "./roles";

/** Current session, or null when not signed in. */
export async function getSession(): Promise<Session | null> {
  return auth();
}

/** Hub's page that asks for the code from the authenticator app, then returns to `callbackUrl`. */
export function secondStepUrl(callbackUrl: string): string {
  const url = new URL("/second-step", process.env.NEXT_PUBLIC_HUB_URL ?? "http://localhost:3001");
  url.searchParams.set("callbackUrl", callbackUrl);
  return url.toString();
}

/** This app's public origin. Hub checks it against the platform's own before returning there. */
async function currentOrigin(): Promise<string> {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "";
  const protocol =
    list.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "production" ? "https" : "http");
  return `${protocol}://${host}/`;
}

/**
 * Require a signed-in, active user. Redirects to the sign-in page
 * (with a callbackUrl) when there is no session.
 */
export async function requireUser(options?: {
  signInUrl?: string;
  callbackUrl?: string;
}): Promise<Session> {
  const session = await auth();

  if (!session?.user?.id || session.user.isActive === false) {
    const signInUrl = options?.signInUrl ?? "/sign-in";
    const callbackUrl = options?.callbackUrl;
    redirect(
      callbackUrl
        ? `${signInUrl}?callbackUrl=${encodeURIComponent(callbackUrl)}`
        : signInUrl
    );
  }

  return session;
}

/**
 * Require a signed-in user with at least one of the given roles.
 * Unauthenticated users are redirected to sign-in; authenticated users
 * without the role are redirected to `deniedUrl` (default "/denied"). An
 * admin who hasn't passed the second step yet is sent to Hub to do that.
 */
export async function requireRole(
  role: string | string[],
  options?: { signInUrl?: string; callbackUrl?: string; deniedUrl?: string }
): Promise<Session> {
  const session = await requireUser(options);

  if (!hasRole(session, role)) {
    if (session.secondStepPending) {
      redirect(secondStepUrl(options?.callbackUrl ?? (await currentOrigin())));
    }
    redirect(options?.deniedUrl ?? "/denied");
  }

  return session;
}
