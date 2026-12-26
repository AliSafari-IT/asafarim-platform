import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession, secondStepUrl } from "@asafarim/auth";
import { REQUESTED_PATH_HEADER } from "@/lib/requested-path";

/**
 * Sends an admin who still has to enter the code from their authenticator app
 * to Hub, and back to the requested page afterwards. Until then the session
 * has no admin roles, so call this before refusing someone.
 */
export async function redirectIfSecondStepPending(): Promise<void> {
  if (!(await getSession())?.secondStepPending) return;
  const path = (await headers()).get(REQUESTED_PATH_HEADER) ?? "/";
  redirect(secondStepUrl(`${process.env.NEXT_PUBLIC_EDUMATCH_URL ?? "http://localhost:3009"}${path}`));
}
