import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@asafarim/auth";
import { prisma } from "@asafarim/db";
import { linkClients, linkSignInRedirect, parseAuthorize } from "@/lib/link";
import { ConsentForm } from "./ConsentForm";

export const metadata: Metadata = { title: "Link your account" };
export const dynamic = "force-dynamic";

/**
 * Step 2 of the account link (P3b § 6): an explicit consent page naming the app, shown only to a signed-in, active
 * person whose last password or email-code sign-in is ≤ 5 min old (OAuth does not count). Otherwise Hub's own sign-in first (with `reauth=1` when signed in but
 * stale), returning here with the same parameters. Hub accepts no redirect_uri: the app's callback is registered.
 */
export default async function LinkAuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const params: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(raw)) params[k] = typeof v === "string" ? v : undefined;
  const parsed = parseAuthorize(params, linkClients());
  if ("error" in parsed) {
    return (
      <main style={{ maxWidth: 560, margin: "4rem auto", padding: "0 1rem" }}>
        <h1>Link not available</h1>
        <p>This link request is not valid. Start again from the app.</p>
      </main>
    );
  }

  const here = `/link/authorize?${new URLSearchParams({
    client_id: parsed.client.id,
    state: parsed.state,
    code_challenge: parsed.codeChallenge,
    code_challenge_method: "S256",
  })}`;
  const session = await auth();
  const signIn = linkSignInRedirect(session, here);
  if (signIn || !session?.user?.id) redirect(signIn ?? `/sign-in?callbackUrl=${encodeURIComponent(here)}`);

  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { isActive: true } });
  if (!user?.isActive) {
    return (
      <main style={{ maxWidth: 560, margin: "4rem auto", padding: "0 1rem" }}>
        <h1>Link not available</h1>
        <p>This account can&apos;t be linked.</p>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 560, margin: "4rem auto", padding: "0 1rem" }}>
      <h1>Link your ASafariM account to {parsed.client.name}</h1>
      <p>
        {parsed.client.name} asks to confirm that this ASafariM account is yours, so that runs and apps you created
        there with this account count as yours again. {parsed.client.name} receives only this account&apos;s internal
        id. It receives no e-mail address, password or role.
      </p>
      <p>Only continue if you started this from {parsed.client.name} just now.</p>
      <ConsentForm clientId={parsed.client.id} state={parsed.state} codeChallenge={parsed.codeChallenge} clientName={parsed.client.name} />
    </main>
  );
}
