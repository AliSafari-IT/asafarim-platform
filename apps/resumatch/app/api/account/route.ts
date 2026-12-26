import { NextResponse } from "next/server";
import { authMode, deleteAccount } from "../../../lib/accounts";
import { getAppSession } from "../../../lib/accounts/session";
import { getJobmatchDb } from "../../../lib/db/client";
import { eraseWorkspaceData } from "../../../lib/profile/dataRights";
import { findOwnWorkspace } from "../../../lib/workspace";

export const dynamic = "force-dynamic";

/**
 * Deletes a ResuMatch account and everything in it. If a stored file could
 * not be removed, the account stays (207), so the person can try again.
 *
 * The workspace row survives without an owner: with its audit events (action
 * names and times) it is the record that the erasure happened.
 */
export async function DELETE() {
  if (authMode().kind === "platform") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const session = await getAppSession();
  if (!session) return NextResponse.json({ error: "Not authorized" }, { status: 401 });

  const workspace = await findOwnWorkspace();
  if (workspace) {
    const erased = await eraseWorkspaceData(workspace.id);
    if (erased.objectsFailed > 0 || !erased.verified) return NextResponse.json({ deleted: false }, { status: 207 });
    await getJobmatchDb().workspace.update({
      where: { id: workspace.id },
      data: { accountId: null, platformUserId: null },
    });
  }
  await deleteAccount(session.user.id);
  return NextResponse.json({ deleted: true });
}
