import { accounts, authMode } from "../../../../lib/accounts";

export const dynamic = "force-dynamic";

/**
 * Asking for access, and approving it (@asafarim/access-control). Every route
 * checks the caller itself, administrators' routes included. Only there with
 * ResuMatch's own accounts.
 */
function handle(request: Request): Promise<Response> | Response {
  if (authMode().kind === "platform") return new Response("Not found", { status: 404 });
  return accounts().handleAccess(request);
}

export { handle as GET, handle as POST };
