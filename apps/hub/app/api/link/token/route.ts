/**
 * POST /api/link/token (P3b § 6 step 4): server to server. The client authenticates FIRST (Basic, constant time); an
 * unauthenticated request touches no code row. Then `redeemLinkCode` validates under a row lock and consumes only
 * when everything holds. Answers 200 {"platform_user_id"} once; every refusal is a bare 400 (401 for client auth,
 * 429 past the failure budget) with no reason in the body. Failed attempts are audited with a reason code only.
 */
import { prisma } from "@asafarim/db";
import { authenticateClient, createFailureBudget, linkClients, logLink } from "@/lib/link";
import { redeemLinkCode } from "@/lib/link-store";
import { prismaTx } from "@/lib/server/link-db";

export const dynamic = "force-dynamic";

const budget = createFailureBudget();

const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", pragma: "no-cache", ...extra },
  });

async function refuse(clientId: string | null, reason: string, status = 400) {
  if (clientId) budget.fail(clientId);
  logLink("token.refused", reason);
  await prisma.auditLog
    .create({ data: { action: "link.token_refused", entity: "link_client", entityId: clientId, changes: { code: reason } } })
    .catch(() => {});
  return json(status, { error: status === 401 ? "invalid_client" : "invalid_grant" });
}

export async function POST(request: Request): Promise<Response> {
  const clients = linkClients();
  if (clients.size === 0) return json(404, { error: "not_found" });
  const client = authenticateClient(request.headers.get("authorization"), clients);
  if (!client) return refuse(null, "client_auth", 401);
  if (budget.exhausted(client.id)) {
    logLink("token.refused", "rate_limited");
    return json(429, { error: "slow_down" });
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/x-www-form-urlencoded")) {
    return refuse(client.id, "bad_request");
  }
  const body = await request.text();
  if (body.length > 4096) return refuse(client.id, "bad_request");
  const form = new URLSearchParams(body);
  // An e-mail address, a redirect_uri or anything else beyond these two fields is ignored, never used.
  const result = await redeemLinkCode(prismaTx, client, form.get("code") ?? "", form.get("code_verifier") ?? "");
  if (!result.ok) return refuse(client.id, result.reason);
  logLink("token.redeemed");
  await prisma.auditLog
    .create({
      data: { userId: result.platformUserId, action: "link.redeemed", entity: "link_client", entityId: client.id },
    })
    .catch(() => {});
  return json(200, { platform_user_id: result.platformUserId });
}
