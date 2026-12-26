import "server-only";
import { getJobmatchDb } from "../db/client";
import { EXTRACTOR_NAME, EXTRACTOR_VERSION, extractText } from "../extraction/text";
import { extractProfileWithFallback } from "../extraction/ai/degraded";
import { logError, log } from "../observability/logger";
import { createVersion, getLatestVersion } from "../profile/versions";
import { recordAuditEvent } from "../workspace";
import {
  type SupportedContentType,
  safeDisplayFilename,
  validateUpload,
} from "./fileType";
import {
  type DocumentStatusName,
  MAX_EXTRACTION_ATTEMPTS,
  extractionLeaseCutoff,
  mayClaimExtraction,
  mayExtract,
  nextStatusAfterExtractionFailure,
} from "./pipeline";
import { createScanner, decideFromVerdict } from "./scanner";
import {
  buildDocumentKey,
  deleteDocumentBytes,
  hashBytes,
  putDocumentBytes,
  readDocumentBytes,
  retainUntil,
} from "./storage";

/**
 * The upload pipeline, wired together (JM-017 / JM-018 / JM-019).
 *
 * The ordering here is the security property, so it is worth stating
 * plainly: validate the bytes, store them, scan them, and only then — if
 * and only if the verdict was clean — extract. There is no path through
 * this file that reaches `extractText` without a `CLEAN` status, and
 * `mayExtract` is asserted again at the top of the extraction step rather
 * than assumed from the call order.
 */

export type UploadOutcome =
  | { ok: true; documentId: string; status: string; reasonCode: string | null }
  | { ok: false; reasonCode: string };

export async function uploadDocument(
  workspaceId: string,
  bytes: Uint8Array,
  declaredContentType: string | null,
  filename: string,
): Promise<UploadOutcome> {
  const db = getJobmatchDb();

  const validation = validateUpload(bytes, declaredContentType);
  if (!validation.ok) {
    // Rejected before anything is stored: an unsupported or oversized file
    // never becomes an object we then have to remember to clean up.
    await recordAuditEvent(workspaceId, "document.upload.rejected", {
      reasonCode: validation.reason,
    });
    return { ok: false, reasonCode: validation.reason };
  }

  const contentHash = hashBytes(bytes);
  const storageKey = buildDocumentKey(workspaceId, validation.extension);

  // The row is written BEFORE the bytes, and this order is deliberate.
  //
  // The row is the only handle erasure and retention have on a stored
  // object. Writing bytes first means a database failure in between leaves
  // a CV in the bucket that nothing references — invisible to every future
  // erasure request, forever. Writing the row first means the opposite
  // failure leaves a row with no object, which is harmless: reads return
  // "not found" and the deletion path is a no-op.
  const document = await db.candidateDocument.create({
    data: {
      workspaceId,
      storageKey,
      originalFilename: safeDisplayFilename(filename),
      contentType: validation.contentType,
      byteSize: bytes.length,
      contentHash,
      status: "UPLOADED",
      // A mismatch between the declared and actual type is recorded but is
      // not on its own a rejection — browsers get this wrong innocently all
      // the time. It is the sniffed type that governs everything after.
      reasonCode: validation.declaredMismatch ? "DECLARED_TYPE_MISMATCH" : null,
      retainUntil: retainUntil(),
    },
    select: { id: true },
  });

  try {
    await putDocumentBytes(storageKey, bytes, validation.contentType);
  } catch (error) {
    logError("document.upload.store_failed", error, { jobId: document.id });
    // Clean up the row we just wrote, and the object in case the write
    // partially succeeded. Both are safe no-ops if there is nothing there.
    await deleteDocumentBytes(storageKey).catch(() => false);
    await db.candidateDocument.delete({ where: { id: document.id } }).catch(() => null);
    return { ok: false, reasonCode: "EXTRACTION_ERROR" };
  }

  // Erased while the bytes were on their way: without a row nobody would ever find them again.
  if (!(await db.candidateDocument.findUnique({ where: { id: document.id }, select: { id: true } }))) {
    await deleteDocumentBytes(storageKey).catch((error: unknown) => logError("document.upload.erased_meanwhile", error));
    return { ok: false, reasonCode: "EXTRACTION_ERROR" };
  }

  await recordAuditEvent(workspaceId, "document.uploaded", {
    jobId: document.id,
    count: bytes.length,
  });

  const scanned = await scanDocument(workspaceId, document.id, bytes);
  return { ok: true, documentId: document.id, status: scanned.status, reasonCode: scanned.reasonCode };
}

interface ScanOutcome {
  status: "QUARANTINED" | "CLEAN";
  reasonCode: string | null;
}

/**
 * Scan and record the verdict. Returns the resulting status *and* the
 * reason code the verdict actually produced — a caller that only sees
 * "QUARANTINED" cannot tell a real malware verdict from a scanner outage,
 * and the upload route used to paper over that distinction by hardcoding
 * SCANNER_UNAVAILABLE for every quarantine, regardless of which one had
 * actually happened.
 */
async function scanDocument(
  workspaceId: string,
  documentId: string,
  bytes: Uint8Array,
): Promise<ScanOutcome> {
  const db = getJobmatchDb();
  const scanner = createScanner();

  await db.candidateDocument.update({
    where: { id: documentId },
    data: { status: "SCANNING" },
  });

  const verdict = await scanner.scan(bytes);
  const decision = decideFromVerdict(verdict);

  if (!decision.advance) {
    await db.candidateDocument.update({
      where: { id: documentId },
      data: {
        status: "QUARANTINED",
        reasonCode: decision.reasonCode,
        scannerName: verdict.scannerName,
        scannedAt: new Date(),
      },
    });
    await recordAuditEvent(workspaceId, "document.quarantined", {
      jobId: documentId,
      reasonCode: decision.reasonCode,
    });
    return { status: "QUARANTINED", reasonCode: decision.reasonCode };
  }

  await db.candidateDocument.update({
    where: { id: documentId },
    data: {
      status: "CLEAN",
      reasonCode: null,
      scannerName: verdict.scannerName,
      scannedAt: new Date(),
    },
  });
  await recordAuditEvent(workspaceId, "document.scanned", { jobId: documentId, outcome: "clean" });
  return { status: "CLEAN", reasonCode: null };
}

export type RescanResult =
  | { ok: true; status: string; reasonCode: string | null }
  | { ok: false; reasonCode: "NOT_FOUND" | "NOT_ELIGIBLE_FOR_RESCAN" | "BYTES_MISSING" };

/**
 * Send a quarantined document back through the scanner (issue #203).
 *
 * Only ever reaches a document quarantined because the scanner was
 * *unavailable*, and the eligibility check is an atomic claim, not a
 * read-then-write: `updateMany`'s `where` clause encodes the exact same
 * condition `canRetryScan` states (QUARANTINED + SCANNER_UNAVAILABLE), and
 * only the request whose update actually matched a row (`count === 1`)
 * proceeds to scan. Two concurrent rescan requests racing the same
 * document therefore cannot both win: the loser's `updateMany` matches
 * zero rows, because the winner has already moved the row to SCANNING by
 * the time it runs. Without this, both could pass a read-only eligibility
 * check, both scan, and both extract — creating duplicate profile
 * versions from one document.
 */
export async function rescanDocument(workspaceId: string, documentId: string): Promise<RescanResult> {
  const db = getJobmatchDb();

  const claim = await db.candidateDocument.updateMany({
    where: {
      id: documentId,
      workspaceId,
      deletedAt: null,
      status: "QUARANTINED",
      reasonCode: "SCANNER_UNAVAILABLE",
    },
    data: { status: "SCANNING" },
  });

  if (claim.count === 0) {
    const exists = await db.candidateDocument.findFirst({
      where: { id: documentId, workspaceId, deletedAt: null },
      select: { id: true },
    });
    return { ok: false, reasonCode: exists ? "NOT_ELIGIBLE_FOR_RESCAN" : "NOT_FOUND" };
  }

  const document = await db.candidateDocument.findFirst({
    where: { id: documentId, workspaceId },
    select: { storageKey: true },
  });
  const stored = document ? await readDocumentBytes(document.storageKey) : null;
  if (!stored) {
    // The claim above already moved this row to SCANNING, which
    // canRetryScan does not recognise — left as-is, the document would be
    // stuck there forever, ineligible for another rescan attempt. Recorded
    // as its own terminal reason rather than put back to
    // SCANNER_UNAVAILABLE: rescanning again cannot recreate missing bytes,
    // so offering "try again" here would just repeat the same failure.
    await db.candidateDocument.update({
      where: { id: documentId },
      data: { status: "QUARANTINED", reasonCode: "BYTES_MISSING" },
    });
    return { ok: false, reasonCode: "BYTES_MISSING" };
  }

  const scanned = await scanDocument(workspaceId, documentId, stored.bytes);
  return { ok: true, status: scanned.status, reasonCode: scanned.reasonCode };
}

export type ExtractionResult =
  | { ok: true; versionId: string }
  | { ok: false; reasonCode: string; status: string };

/**
 * Whether a caller driving retries should call extractDocument again: the
 * last attempt failed with budget left. Not true for a document whose
 * attempt is running in another request — that one is in EXTRACTING too,
 * but calling again would only spin against a lease this caller cannot take.
 */
export function shouldCallExtractionAgain(result: ExtractionResult): boolean {
  return !result.ok && result.status === "EXTRACTING" && result.reasonCode !== "EXTRACTION_IN_PROGRESS";
}

/**
 * Extract text and produce a draft profile version.
 *
 * Separate from upload and re-entrant on purpose: it is the unit a
 * background worker will drive when one exists (M3 brings BullMQ in for
 * ingestion), and until then the upload route calls it directly. Either
 * way the retry budget lives in the row, so a restart does not reset it.
 */
export async function extractDocument(
  workspaceId: string,
  documentId: string,
): Promise<ExtractionResult> {
  const db = getJobmatchDb();

  const before = await db.candidateDocument.findFirst({
    where: { id: documentId, workspaceId, deletedAt: null },
  });
  if (!before) return { ok: false, reasonCode: "EXTRACTION_ERROR", status: "FAILED" };

  // Re-asserted rather than assumed from the caller's ordering. This is the
  // line that makes "no parser sees unscanned bytes" true regardless of who
  // calls this function or in what order.
  if (!mayExtract(before.status)) {
    return { ok: false, reasonCode: before.reasonCode ?? "EXTRACTION_ERROR", status: before.status };
  }

  // Someone else's attempt is running right now. Reported as its own
  // reason rather than a plain EXTRACTING: the routes loop on EXTRACTING to
  // drive retries, and must not spin against a lease they cannot take.
  const now = new Date();
  if (!mayClaimExtraction(before.status, before.extractionStartedAt, now)) {
    return { ok: false, reasonCode: "EXTRACTION_IN_PROGRESS", status: before.status };
  }

  // Atomic claim, same idea as rescanDocument's, adapted for the fact that
  // EXTRACTING is itself one of mayExtract's eligible statuses (a failed
  // attempt with retries left is left in EXTRACTING on purpose, so the next
  // call can re-enter). Two conditions in the where clause, each closing a
  // different race:
  //
  // - `extractionAttempts` pinned to the value just read is a
  //   compare-and-swap: of two calls that read the same row, only the one
  //   whose update still finds that value unchanged wins; the loser matches
  //   zero rows because the winner already bumped the counter.
  // - The lease (`extractionStartedAt` null or expired) covers a call that
  //   reads the row only *after* another call's claim has committed. That
  //   read sees EXTRACTING with the already-bumped counter, so the
  //   compare-and-swap alone would let it claim a second time: by status
  //   and counter, an attempt in progress and an attempt awaiting retry
  //   look identical. The claim sets the lease and only failExtraction's
  //   retry path clears it, so "awaiting retry" is exactly "EXTRACTING with
  //   no live lease".
  //
  // The lease is re-checked here rather than trusted from the read above,
  // so it holds even if the row changed in between.
  const claim = await db.candidateDocument.updateMany({
    where: {
      id: documentId,
      workspaceId,
      deletedAt: null,
      status: before.status,
      extractionAttempts: before.extractionAttempts,
      ...(before.status === "EXTRACTING"
        ? {
            OR: [
              { extractionStartedAt: null },
              { extractionStartedAt: { lte: extractionLeaseCutoff(now) } },
            ],
          }
        : {}),
    },
    data: { status: "EXTRACTING", extractionAttempts: { increment: 1 }, extractionStartedAt: now },
  });

  if (claim.count === 0) {
    const existing = await db.candidateDocument.findFirst({
      where: { id: documentId, workspaceId, deletedAt: null },
      select: { status: true, reasonCode: true, extractionStartedAt: true },
    });
    if (!existing) return { ok: false, reasonCode: "EXTRACTION_ERROR", status: "FAILED" };
    if (
      existing.status === "EXTRACTING" &&
      !mayClaimExtraction(existing.status, existing.extractionStartedAt, new Date())
    ) {
      return { ok: false, reasonCode: "EXTRACTION_IN_PROGRESS", status: existing.status };
    }
    return { ok: false, reasonCode: existing.reasonCode ?? "EXTRACTION_ERROR", status: existing.status };
  }

  const attempts = before.extractionAttempts + 1;

  const document = await db.candidateDocument.findFirst({
    where: { id: documentId, workspaceId, deletedAt: null },
  });
  if (!document) return { ok: false, reasonCode: "EXTRACTION_ERROR", status: "FAILED" };

  const stored = await readDocumentBytes(document.storageKey);
  if (!stored) {
    return failExtraction(workspaceId, documentId, attempts, "EXTRACTION_ERROR");
  }

  const extracted = await extractText(stored.bytes, document.contentType as SupportedContentType);
  if (!extracted.ok) {
    // NO_TEXT_LAYER is terminal on the first attempt rather than retried:
    // re-running the same parser on the same bytes cannot invent a text
    // layer, and OCR is a separate path (see ocr.ts) that is not wired yet.
    if (extracted.reasonCode === "NO_TEXT_LAYER") {
      await settleExtraction(documentId, attempts, { status: "FAILED", reasonCode: "NO_TEXT_LAYER" });
      await recordAuditEvent(workspaceId, "document.extraction.failed", {
        jobId: documentId,
        reasonCode: "NO_TEXT_LAYER",
      });
      return { ok: false, reasonCode: "NO_TEXT_LAYER", status: "FAILED" };
    }
    return failExtraction(workspaceId, documentId, attempts, extracted.reasonCode);
  }

  try {
    const profile = await extractProfileWithFallback(workspaceId, extracted.text, { documentId });
    // Links are typed by the candidate, never extracted: keep the ones they
    // already entered so uploading a newer CV doesn't wipe them. A failed
    // read fails the extraction (retryable) rather than dropping them.
    const previous = await getLatestVersion(workspaceId);
    const links = previous?.content.links ?? [];
    // Publications and research activities are often typed in by hand and
    // missing from the short CV uploaded next: when the new CV shows none,
    // the ones already on the profile stay.
    const content = { ...profile.content };
    if (links.length > 0) content.links = links;
    if (content.publications.length === 0) content.publications = previous?.content.publications ?? [];
    if (content.research.length === 0) content.research = previous?.content.research ?? [];

    const version = await createVersion({
      workspaceId,
      content,
      confidence: profile.confidence,
      origin: "EXTRACTED",
      // Both extractors are recorded: the text layer and the profile rules
      // are versioned independently, and a change to either makes a past
      // version non-comparable. The profile-rules half now names whichever
      // extractor actually produced this result (deterministic or AI) —
      // see lib/extraction/ai/degraded.ts.
      extractorName: `${EXTRACTOR_NAME}+${profile.extractorName}`,
      extractorVersion: `${EXTRACTOR_VERSION}+${profile.extractorVersion}`,
      documentId,
      sourceContentHash: document.contentHash,
    });

    await settleExtraction(documentId, attempts, {
      status: "EXTRACTED",
      // A successful extraction can still carry a caveat. Recording it
      // here is what lets the UI explain empty fields as a deliberate
      // refusal to guess rather than as a silent failure.
      reasonCode: profile.layoutReliable ? null : "LAYOUT_UNRELIABLE",
    });

    log.info("document.extracted", {
      jobId: documentId,
      // Length only. The extracted text itself is CV content and never
      // reaches a log line.
      count: extracted.characters,
    });

    return { ok: true, versionId: version.id };
  } catch (error) {
    logError("document.extraction.error", error, { jobId: documentId });
    return failExtraction(workspaceId, documentId, attempts, "EXTRACTION_ERROR");
  }
}

async function failExtraction(
  workspaceId: string,
  documentId: string,
  attempts: number,
  reasonCode: string,
): Promise<ExtractionResult> {
  const status = nextStatusAfterExtractionFailure(attempts);

  // Clearing the lease is what marks a retryable failure as "awaiting
  // retry" rather than "in progress" — see the claim in extractDocument.
  await settleExtraction(documentId, attempts, {
    status,
    reasonCode: reasonCode as never,
    extractionStartedAt: null,
  });
  await recordAuditEvent(workspaceId, "document.extraction.failed", {
    jobId: documentId,
    reasonCode,
    attempt: attempts,
  });

  return { ok: false, reasonCode, status };
}

/**
 * Write the outcome of an extraction attempt, fenced to the attempt that
 * holds the claim. If this attempt outlived its lease and another call took
 * the document over, the attempt counter has moved on, the update matches
 * nothing, and the newer attempt's state is left alone rather than
 * overwritten by a stale result.
 */
async function settleExtraction(
  documentId: string,
  attempts: number,
  data: {
    status: DocumentStatusName;
    reasonCode: "NO_TEXT_LAYER" | "LAYOUT_UNRELIABLE" | null;
    extractionStartedAt?: null;
  },
): Promise<void> {
  const settled = await getJobmatchDb().candidateDocument.updateMany({
    where: { id: documentId, status: "EXTRACTING", extractionAttempts: attempts },
    data,
  });
  if (settled.count === 0) {
    log.warn("document.extraction.lease_lost", { jobId: documentId, attempt: attempts });
  }
}

export { MAX_EXTRACTION_ATTEMPTS };

export interface DocumentSummary {
  id: string;
  originalFilename: string;
  contentType: string;
  byteSize: number;
  status: string;
  reasonCode: string | null;
  uploadedAt: Date;
  retainUntil: Date | null;
}

export async function listDocuments(workspaceId: string): Promise<DocumentSummary[]> {
  const db = getJobmatchDb();
  return db.candidateDocument.findMany({
    where: { workspaceId, deletedAt: null },
    orderBy: { uploadedAt: "desc" },
    select: {
      id: true,
      originalFilename: true,
      contentType: true,
      byteSize: true,
      status: true,
      reasonCode: true,
      uploadedAt: true,
      retainUntil: true,
    },
  });
}

/**
 * Delete a document: the stored bytes first, then the row.
 *
 * That order matters. If the row goes first and the object delete then
 * fails, the bytes are orphaned with nothing left pointing at them — a CV
 * sitting in a bucket that no erasure request can ever find again.
 */
export async function deleteDocument(workspaceId: string, documentId: string): Promise<boolean> {
  const db = getJobmatchDb();
  const document = await db.candidateDocument.findFirst({
    where: { id: documentId, workspaceId, deletedAt: null },
    select: { id: true, storageKey: true },
  });
  if (!document) return false;

  // The row is dropped only once the bytes are confirmed gone. Dropping it
  // on an unverified delete would leave a CV in the bucket that no future
  // erasure request could find.
  const bytesRemoved = await deleteDocumentBytes(document.storageKey);
  if (!bytesRemoved) {
    await recordAuditEvent(workspaceId, "document.delete.failed", { jobId: documentId });
    return false;
  }

  await db.candidateDocument.delete({ where: { id: document.id } });
  await recordAuditEvent(workspaceId, "document.deleted", { jobId: documentId });
  return true;
}
