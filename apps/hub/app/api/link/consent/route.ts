/**
 * POST /api/link/consent (P3b § 6 step 2). Form POST from /link/authorize. Requires: same origin, Hub's Auth.js
 * CSRF token, a signed-in ACTIVE person whose last password or email-code sign-in is ≤ 5 min old (an OAuth sign-in does not count), and valid link parameters. On "allow" a
 * one-time code (60 s, hash stored) is issued for this person and the browser goes to the client's REGISTERED
 * callback with `code` and `state`; on "deny" it goes there with `error=access_denied` and `state`.
 */
import { auth, authConfig } from "@asafarim/auth";
import { prisma } from "@asafarim/db";
import { callbackUrl, isFresh, linkClients, logLink, parseAuthorize, verifyAuthjsCsrf } from "@/lib/link";
import { issueLinkCode } from "@/lib/link-store";
import { prismaTx } from "@/lib/server/link-db";

export const dynamic = "force-dynamic";

const plain = (status: number, text: string) =>
  new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

function redirectTo(location: string) {
  return new Response(null, {
    status: 303,
    headers: { location, "cache-control": "no-store", "referrer-policy": "no-referrer" },
  });
}

function readCookie(header: string | null, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

/** A browser form POST from this site: Sec-Fetch-Site same-origin (when sent) and an Origin whose host is ours. */
function isSameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) {
    logLink("consent.refused", "cross_site");
    return plain(403, "Forbidden");
  }
  const form = await request.formData().catch(() => null);
  if (!form) return plain(400, "Bad request");
  const field = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : undefined;
  };

  const csrfCookie = readCookie(
    request.headers.get("cookie"),
    process.env.NODE_ENV === "production" ? "__Host-authjs.csrf-token" : "authjs.csrf-token",
  );
  const secret = typeof authConfig.secret === "string" ? authConfig.secret : String(authConfig.secret ?? "");
  if (!verifyAuthjsCsrf(field("csrfToken"), csrfCookie, secret)) {
    logLink("consent.refused", "csrf");
    return plain(403, "Forbidden");
  }

  const parsed = parseAuthorize(
    {
      client_id: field("client_id"),
      state: field("state"),
      code_challenge: field("code_challenge"),
      code_challenge_method: field("code_challenge_method"),
    },
    linkClients(),
  );
  if ("error" in parsed) {
    logLink("consent.refused", parsed.error);
    return plain(400, "This link request is not valid.");
  }

  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || !isFresh(session.credentialAuthTime)) {
    logLink("consent.refused", userId ? "stale_auth" : "signed_out");
    return plain(401, "Sign in again, then start the link from the app.");
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isActive: true } });
  if (!user?.isActive) {
    logLink("consent.refused", "inactive");
    return plain(403, "Forbidden");
  }

  if (field("decision") !== "allow") {
    logLink("consent.denied");
    return redirectTo(callbackUrl(parsed.client, { error: "access_denied", state: parsed.state }));
  }
  const code = await issueLinkCode(prismaTx, {
    client: parsed.client,
    codeChallenge: parsed.codeChallenge,
    platformUserId: userId,
  });
  await prisma.auditLog.create({
    data: { userId, action: "link.consented", entity: "link_client", entityId: parsed.client.id },
  });
  logLink("consent.granted");
  return redirectTo(callbackUrl(parsed.client, { code, state: parsed.state }));
}
