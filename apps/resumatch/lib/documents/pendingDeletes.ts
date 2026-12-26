import "server-only";
import { getJobmatchDb } from "../db/client";
import { logError } from "../observability/logger";
import type { SweepResult } from "./retention";
import { deleteDocumentBytes } from "./storage";

/** One sweep at most, so it ends in time. */
const BATCH = 200;

/**
 * Deletes a stored file that no row names (any more). If that fails, its key
 * is kept for the retention sweep, because nothing else could find the file.
 * It belongs to no workspace: that one may be gone. Never throws.
 */
export async function discardStoredObject(storageKey: string): Promise<void> {
  try {
    if (await deleteDocumentBytes(storageKey)) return;
  } catch (error) {
    logError("storage.discard.failed", error);
  }
  try {
    await getJobmatchDb().pendingObjectDeletion.createMany({ data: [{ storageKey }], skipDuplicates: true });
  } catch (error) {
    logError("storage.discard.not_recorded", error);
  }
}

/** Tries again to delete the files that an upload or an erasure could not delete. */
export async function sweepPendingDeletes(): Promise<SweepResult> {
  const db = getJobmatchDb();
  const waiting = await db.pendingObjectDeletion.findMany({ select: { storageKey: true }, orderBy: { triedAt: "asc" }, take: BATCH });
  let deleted = 0;
  for (const { storageKey } of waiting) {
    try {
      if (await deleteDocumentBytes(storageKey)) {
        await db.pendingObjectDeletion.deleteMany({ where: { storageKey } });
        deleted += 1;
        continue;
      }
      // To the back of the queue, so files that keep failing don't hold up the others.
      await db.pendingObjectDeletion.updateMany({ where: { storageKey }, data: { triedAt: new Date() } });
    } catch (error) {
      logError("retention.pending_delete.failed", error);
    }
  }
  return { examined: waiting.length, deleted, failed: waiting.length - deleted };
}
