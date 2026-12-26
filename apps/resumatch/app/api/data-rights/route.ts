import { NextResponse } from "next/server";
import { eraseWorkspaceData, exportWorkspaceData } from "../../../lib/profile/dataRights";
import { authMode, exportAccount } from "../../../lib/accounts";
import { getAppSession } from "../../../lib/accounts/session";
import { findOwnWorkspace } from "../../../lib/workspace";

export const dynamic = "force-dynamic";

/**
 * GDPR access: everything ResuMatch holds for this candidate, as JSON. With
 * ResuMatch's own accounts that includes the account, and it works whether or
 * not the account is approved.
 */
export async function GET() {
  const session = authMode().kind === "platform" ? null : await getAppSession();
  const workspace = await findOwnWorkspace();
  if (!workspace && !session) return NextResponse.json({ error: "Not authorized" }, { status: 401 });

  const held = workspace && (await exportWorkspaceData(workspace.id));
  if (workspace && !held) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const data = { ...held, ...(session ? { account: await exportAccount(session.user.id) } : {}) };

  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": 'attachment; filename="resumatch-export.json"',
      "cache-control": "private, no-store",
    },
  });
}

/**
 * GDPR erasure. Removes documents, stored bytes, and every profile version.
 *
 * The workspace row and its audit events survive: they hold action names
 * and timestamps but no CV content, and they are the only record that the
 * erasure happened. Deleting them would make the deletion unprovable.
 *
 * It keeps a ResuMatch account too; deleting that is /api/account.
 */
export async function DELETE() {
  const workspace = await findOwnWorkspace();
  if (!workspace) return NextResponse.json({ error: "Not authorized" }, { status: 401 });

  const result = await eraseWorkspaceData(workspace.id);
  return NextResponse.json(result, { status: result.objectsFailed > 0 ? 207 : 200 });
}
