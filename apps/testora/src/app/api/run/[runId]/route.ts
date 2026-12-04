import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { cancelRun, getRun } from "@/test-engine/executors/runLog";
import { isAdminRole } from "@/lib/access-policy";
import { requireTester } from "@/lib/viewer-role";
import { viewerOwnerIds } from "@/lib/access/owner";

// Cancel a run (queued or running). Several people can have runs going at
// once, so only the person who started it — or an admin — may cancel it.
// "Started it" is resolved at read time over the viewer's `sub` and their
// linked Hub-era platform id (P3b § 7); the run row itself is never rewritten.
export async function DELETE(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  const denied = await requireTester();
  if (denied) return denied;
  const { runId } = await params;
  const run = await getRun(runId);
  if (!run || run.done) {
    return NextResponse.json({ error: "Run not found or already finished" }, { status: 404 });
  }

  const session = await auth();
  const isOwner = run.owner.id !== null && (await viewerOwnerIds(session?.user?.id)).includes(run.owner.id);
  if (!isOwner && !isAdminRole(session?.user?.roles ?? [])) {
    return NextResponse.json(
      { error: "Only the person who started this run, or an admin, can cancel it." },
      { status: 403 },
    );
  }

  await cancelRun(runId);
  return NextResponse.json({ cancelled: true });
}
