import "server-only";
import { getJobmatchDb } from "../db/client";
import { logError } from "../observability/logger";
import type { SweepResult } from "./retention";
import { deleteDocumentBytes, putDocumentBytes } from "./storage";

/**
 * No stored file without somebody who knows about it.
 *
 * A file and the row that names it can't be saved in one step, so before a
 * file is stored, its key is written down with a time to look at it. The
 * sweep then deletes the file unless a row names it. So nothing that goes
 * wrong in between (a crash, an account deleted during its own upload, a
 * storage or database failure) can leave a file that nobody finds again.
 */

/** Far longer than any upload takes to save its row. */
const LOOK_AFTER_MS = 60 * 60 * 1000;
const later = () => new Date(Date.now() + LOOK_AFTER_MS);

/** One sweep at most, so it ends in time. */
const BATCH = 200;

/** Stores a new file. Every upload uses this and not `putDocumentBytes`. */
export async function storeNewObject(storageKey: string, bytes: Uint8Array, contentType: string): Promise<void> {
  await getJobmatchDb().pendingObjectDeletion.create({ data: { storageKey, dueAt: later() } });
  await putDocumentBytes(storageKey, bytes, contentType);
}

/** Deletes a new file that was not needed after all. Never throws: what fails is left to the sweep. */
export async function discardStoredObject(storageKey: string): Promise<void> {
  try {
    if (await deleteDocumentBytes(storageKey)) {
      await getJobmatchDb().pendingObjectDeletion.deleteMany({ where: { storageKey } });
    }
  } catch (error) {
    logError("storage.discard.failed", error);
  }
}

async function isNamed(storageKey: string): Promise<boolean> {
  const db = getJobmatchDb();
  const where = { storageKey };
  const found = await Promise.all([
    db.candidateDocument.count({ where }),
    db.profilePhoto.count({ where }),
    db.documentPdf.count({ where }),
    db.applicationEventAttachment.count({ where }),
  ]);
  return found.some((count) => count > 0);
}

/** Looks at the files whose time has come. */
export async function sweepPendingDeletes(): Promise<SweepResult> {
  const db = getJobmatchDb();
  const due = await db.pendingObjectDeletion.findMany({
    where: { dueAt: { lte: new Date() } },
    select: { storageKey: true },
    orderBy: { dueAt: "asc" },
    take: BATCH,
  });
  let deleted = 0;
  let failed = 0;
  for (const { storageKey } of due) {
    try {
      const inUse = await isNamed(storageKey);
      if (inUse || (await deleteDocumentBytes(storageKey))) {
        await db.pendingObjectDeletion.deleteMany({ where: { storageKey } });
        if (!inUse) deleted += 1;
        continue;
      }
      await db.pendingObjectDeletion.updateMany({ where: { storageKey }, data: { dueAt: later() } });
    } catch (error) {
      logError("retention.pending_delete.failed", error);
    }
    failed += 1;
  }
  return { examined: due.length, deleted, failed };
}
