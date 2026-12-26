import { getJobmatchDb } from "../db/client";
import { Prisma } from "../db/generated";
import type { CandidateProfileContent } from "../profile/contract";
import { recordAuditEvent } from "../workspace";
import { MAX_EVIDENCE_ITEMS, readExperienceRef, type EvidenceInput, type EvidenceKind, type EvidenceScope, type ExperienceRef } from "./contract";
import { evidenceExclusion, selectGenerationEvidence, type EvidenceExclusion, type GenerationEvidence, type StoredEvidence } from "./prompt";

/**
 * Database side of background evidence (#929). Every query is scoped to the
 * workspace, so an id from another candidate reads as missing. Revisions
 * are immutable: an edit adds one, a confirm flips the latest one from
 * DRAFT to CONFIRMED, and nothing else ever changes a revision.
 */

export interface EvidenceView {
  id: string;
  scope: EvidenceScope;
  targetJobId: string | null;
  revisionId: string;
  revisionNumber: number;
  kind: EvidenceKind;
  title: string;
  detail: string;
  experienceRef: ExperienceRef | null;
  status: "DRAFT" | "CONFIRMED";
  updatedAt: string;
  /** The job an application-scoped item belongs to, as the candidate named it. */
  jobTitle: string | null;
  /** Why the next run for this job would leave it out, or null if it is used. */
  excludedBecause: EvidenceExclusion | null;
}

const latestRevision = { orderBy: { revisionNumber: "desc" as const }, take: 1 };

type Row = {
  id: string;
  workspaceId: string;
  scope: EvidenceScope;
  targetJobId: string | null;
  createdAt: Date;
  updatedAt: Date;
  targetJob?: { title: string | null } | null;
  revisions: {
    id: string;
    revisionNumber: number;
    kind: EvidenceKind;
    title: string;
    detail: string;
    experienceRef: unknown;
    status: "DRAFT" | "CONFIRMED";
  }[];
};

function toStored(row: Row): StoredEvidence {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    scope: row.scope,
    targetJobId: row.targetJobId,
    createdAt: row.createdAt,
    latest: row.revisions[0] ?? null,
  };
}

/** The items that apply to one job: its own plus background. */
async function loadForJob(workspaceId: string, targetJobId: string | null): Promise<Row[]> {
  return (await getJobmatchDb().candidateEvidence.findMany({
    where: {
      workspaceId,
      OR: [{ scope: "BACKGROUND" }, ...(targetJobId ? [{ scope: "APPLICATION" as const, targetJobId }] : [])],
    },
    include: { revisions: latestRevision },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })) as Row[];
}

function toView(row: Row, workspaceId: string, targetJobId: string | null, profile: CandidateProfileContent | null): EvidenceView | null {
  const latest = row.revisions[0];
  if (!latest) return null;
  const stored = toStored(row);
  let excludedBecause: EvidenceExclusion | null = null;
  if (profile && targetJobId) excludedBecause = evidenceExclusion(stored, workspaceId, targetJobId, profile);
  else if (latest.status !== "CONFIRMED") excludedBecause = "draft";
  return {
    id: row.id,
    scope: row.scope,
    targetJobId: row.targetJobId,
    revisionId: latest.id,
    revisionNumber: latest.revisionNumber,
    kind: latest.kind,
    title: latest.title,
    detail: latest.detail,
    experienceRef: readExperienceRef(latest.experienceRef),
    status: latest.status,
    updatedAt: row.updatedAt.toISOString(),
    jobTitle: row.targetJob?.title ?? null,
    excludedBecause,
  };
}

/**
 * Every item in the workspace, so items saved for a job the candidate never
 * finished are still there to confirm, edit or delete. Each says whether a
 * run for `targetJobId` would use it; items for other jobs never are.
 */
export async function listEvidence(
  workspaceId: string,
  targetJobId: string | null,
  profile: CandidateProfileContent | null,
): Promise<EvidenceView[]> {
  const rows = (await getJobmatchDb().candidateEvidence.findMany({
    where: { workspaceId },
    include: { revisions: latestRevision, targetJob: { select: { title: true } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })) as Row[];
  return rows.map((row) => toView(row, workspaceId, targetJobId, profile)).filter((v): v is EvidenceView => v !== null);
}

/** The confirmed evidence a run for this job may use, within the budgets. */
export async function loadGenerationEvidence(
  workspaceId: string,
  targetJobId: string,
  profile: CandidateProfileContent,
  /** #930: rank items by job relevance before the budgets apply. */
  relevance?: (text: string) => number,
): Promise<GenerationEvidence> {
  const rows = await loadForJob(workspaceId, targetJobId);
  return selectGenerationEvidence(rows.map(toStored), workspaceId, targetJobId, profile, relevance);
}

export type EvidenceWriteError = "not_found" | "job_not_found" | "stale" | "too_many";

export type EvidenceWriteResult = { ok: true; id: string; revisionId: string } | { ok: false; error: EvidenceWriteError };

/**
 * What a tab saw when it started an edit. A confirm keeps the revision id
 * and only flips DRAFT to CONFIRMED, so the id alone would miss it; id and
 * status together name everything about a revision that can change.
 */
export interface EvidenceBase {
  revisionId: string;
  status: EvidenceView["status"];
}

type Tx = Parameters<Parameters<ReturnType<typeof getJobmatchDb>["$transaction"]>[0]>[0];
type Client = ReturnType<typeof getJobmatchDb> | Tx;

async function jobBelongs(db: Client, workspaceId: string, targetJobId: string): Promise<boolean> {
  const job = await db.targetJob.findFirst({ where: { id: targetJobId, workspaceId }, select: { id: true } });
  return job !== null;
}

/**
 * Locks the item's row for the rest of the transaction and reads its latest
 * revision under that lock. Every write that checks "is this still the
 * latest revision?" goes through here, so a concurrent save waits instead
 * of acting on a revision that has since been replaced.
 */
async function lockForWrite(tx: Tx, workspaceId: string, id: string): Promise<Row | null> {
  const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM candidate_evidence WHERE id = ${id} AND "workspaceId" = ${workspaceId} FOR UPDATE`;
  if (locked.length === 0) return null;
  return (await tx.candidateEvidence.findFirst({ where: { id, workspaceId }, include: { revisions: latestRevision } })) as Row | null;
}

function revisionData(input: EvidenceInput, confirm: boolean) {
  return {
    kind: input.kind,
    title: input.title,
    detail: input.detail,
    experienceRef: (input.experienceRef ?? undefined) as never,
    status: confirm ? ("CONFIRMED" as const) : ("DRAFT" as const),
    confirmedAt: confirm ? new Date() : null,
  };
}

export async function createEvidence(
  workspaceId: string,
  input: EvidenceInput,
  options: { scope: EvidenceScope; targetJobId: string | null; confirm: boolean },
  /** A transaction to write in (#932 promotions); defaults to the client. */
  client: Client = getJobmatchDb(),
): Promise<EvidenceWriteResult> {
  const db = client;
  const targetJobId = options.scope === "APPLICATION" ? options.targetJobId : null;
  if (options.scope === "APPLICATION" && (!targetJobId || !(await jobBelongs(db, workspaceId, targetJobId)))) {
    return { ok: false, error: "job_not_found" };
  }
  if ((await db.candidateEvidence.count({ where: { workspaceId } })) >= MAX_EVIDENCE_ITEMS) {
    return { ok: false, error: "too_many" };
  }
  const created = await db.candidateEvidence.create({
    data: {
      workspaceId,
      scope: options.scope,
      targetJobId,
      revisions: { create: { workspaceId, revisionNumber: 1, ...revisionData(input, options.confirm) } },
    },
    include: { revisions: latestRevision },
  });
  await recordAuditEvent(workspaceId, "evidence.created", { kind: input.kind, scope: options.scope, confirmed: options.confirm });
  return { ok: true, id: created.id, revisionId: created.revisions[0]!.id };
}

function sameContent(a: EvidenceInput, b: Row["revisions"][number]): boolean {
  const ref = readExperienceRef(b.experienceRef);
  return (
    a.kind === b.kind &&
    a.title === b.title &&
    a.detail === b.detail &&
    JSON.stringify(a.experienceRef ?? null) === JSON.stringify(ref ?? null)
  );
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}

/**
 * Saves an edit made on top of `base`. Refused as `stale` when the item
 * changed since (another tab saved or confirmed it first), so nothing is
 * overwritten unseen. Editing a confirmed item is fine as long as the
 * caller saw it confirmed.
 *
 * A new revision is added whenever the content or the scope changes, or a
 * confirmed item is explicitly saved as a draft. So the revision id moves
 * with every change a tab could have missed (a scope change included), and
 * "Save as draft" always leaves the item unused until it is confirmed.
 * Unchanged content and scope with `confirm` only confirms a draft.
 */
export async function reviseEvidence(
  workspaceId: string,
  id: string,
  base: EvidenceBase,
  input: EvidenceInput,
  options: { scope: EvidenceScope; targetJobId: string | null; confirm: boolean },
): Promise<EvidenceWriteResult> {
  try {
    const result = await getJobmatchDb().$transaction(async (tx): Promise<EvidenceWriteResult> => {
      const row = await lockForWrite(tx, workspaceId, id);
      const latest = row?.revisions[0];
      if (!row || !latest) return { ok: false, error: "not_found" };
      if (latest.id !== base.revisionId || latest.status !== base.status) return { ok: false, error: "stale" };

      const targetJobId = options.scope === "APPLICATION" ? (options.targetJobId ?? row.targetJobId) : null;
      if (options.scope === "APPLICATION" && (!targetJobId || !(await jobBelongs(tx, workspaceId, targetJobId)))) {
        return { ok: false, error: "job_not_found" };
      }

      let current = latest.id;
      const scopeChanged = row.scope !== options.scope || row.targetJobId !== targetJobId;
      const draftOverConfirmed = !options.confirm && latest.status === "CONFIRMED";
      if (!sameContent(input, latest) || scopeChanged || draftOverConfirmed) {
        const created = await tx.candidateEvidenceRevision.create({
          data: { evidenceId: id, workspaceId, revisionNumber: latest.revisionNumber + 1, ...revisionData(input, options.confirm) },
          select: { id: true },
        });
        current = created.id;
      } else if (options.confirm && latest.status === "DRAFT") {
        await tx.candidateEvidenceRevision.update({ where: { id: latest.id }, data: { status: "CONFIRMED", confirmedAt: new Date() } });
      }
      await tx.candidateEvidence.update({ where: { id }, data: { scope: options.scope, targetJobId } });
      return { ok: true, id, revisionId: current };
    });
    if (result.ok) await recordAuditEvent(workspaceId, "evidence.revised", { kind: input.kind, scope: options.scope, confirmed: options.confirm });
    return result;
  } catch (error) {
    // Belt and braces: two saves on the same base can't both add a revision.
    if (isUniqueViolation(error)) return { ok: false, error: "stale" };
    throw error;
  }
}

/** Confirms the item's latest revision. Idempotent; `stale` when the
 *  revision shown is no longer the latest. */
export async function confirmEvidence(workspaceId: string, id: string, revisionId: string): Promise<EvidenceWriteResult> {
  const outcome = await getJobmatchDb().$transaction(async (tx) => {
    const row = await lockForWrite(tx, workspaceId, id);
    const latest = row?.revisions[0];
    if (!row || !latest) return { result: { ok: false, error: "not_found" } as EvidenceWriteResult, confirmed: null };
    if (latest.id !== revisionId) return { result: { ok: false, error: "stale" } as EvidenceWriteResult, confirmed: null };
    if (latest.status !== "DRAFT") return { result: { ok: true, id, revisionId } as EvidenceWriteResult, confirmed: null };
    await tx.candidateEvidenceRevision.update({ where: { id: revisionId }, data: { status: "CONFIRMED", confirmedAt: new Date() } });
    await tx.candidateEvidence.update({ where: { id }, data: {} });
    return { result: { ok: true, id, revisionId } as EvidenceWriteResult, confirmed: latest.kind };
  });
  if (outcome.confirmed) await recordAuditEvent(workspaceId, "evidence.confirmed", { kind: outcome.confirmed });
  return outcome.result;
}

/**
 * What deleting an item touches (#933), so the candidate is told before
 * they confirm. `savedCvs`: saved CVs whose request context names one of
 * its revisions; they keep their own wording, and the review feedback
 * recorded for them (which holds the AI suggestions made from it) goes.
 * `previews`: previews made with it; they are discarded, since they can no
 * longer be confirmed and would otherwise be a hidden copy of what it led
 * the AI to write. Null when the item is not this workspace's.
 */
export interface EvidenceDeletionImpact {
  savedCvs: number;
  previews: number;
}

type Reader = Pick<Tx, "$queryRaw" | "candidateEvidenceRevision">;

async function revisionIdsOf(db: Reader, workspaceId: string, id: string): Promise<string[]> {
  const rows = await db.candidateEvidenceRevision.findMany({ where: { evidenceId: id, workspaceId }, select: { id: true } });
  return rows.map((r) => r.id);
}

/** Saved CVs and previews of this workspace whose context names any of `revisionIds`. */
async function linkedHistory(db: Reader, workspaceId: string, revisionIds: string[]): Promise<{ cvIds: string[]; previewIds: string[] }> {
  if (revisionIds.length === 0) return { cvIds: [], previewIds: [] };
  const cvs = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM tailored_resumes
    WHERE "workspaceId" = ${workspaceId}
      AND "tailoringContext" IS NOT NULL
      AND jsonb_typeof("tailoringContext"->'evidenceRevisionIds') = 'array'
      AND jsonb_exists_any("tailoringContext"->'evidenceRevisionIds', ${revisionIds}::text[])`;
  const previews = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM tailor_previews
    WHERE "workspaceId" = ${workspaceId}
      AND context IS NOT NULL
      AND jsonb_typeof(context->'evidenceRevisionIds') = 'array'
      AND jsonb_exists_any(context->'evidenceRevisionIds', ${revisionIds}::text[])`;
  return { cvIds: cvs.map((r) => r.id), previewIds: previews.map((r) => r.id) };
}

export async function evidenceDeletionImpact(workspaceId: string, id: string): Promise<EvidenceDeletionImpact | null> {
  const db = getJobmatchDb();
  const item = await db.candidateEvidence.findFirst({ where: { id, workspaceId }, select: { id: true } });
  if (!item) return null;
  const { cvIds, previewIds } = await linkedHistory(db, workspaceId, await revisionIdsOf(db, workspaceId, id));
  return { savedCvs: cvIds.length, previews: previewIds.length };
}

export interface EvidenceDeletionResult {
  savedCvs: number;
  previewsDeleted: number;
  feedbackDeleted: number;
}

/**
 * Deletes the item and every revision (#929), and with them every hidden
 * copy of what it led the AI to write (#933): previews made with it, and
 * the review feedback of saved CVs that used it, and the review in any
 * Tailor draft made from such a preview. The saved CVs keep their
 * own text, which the candidate sees and can delete, and the revision ids
 * in their context, which hold no content. All in one transaction, after
 * locking the item, so a concurrent edit or a second delete cannot leave a
 * copy behind. Null when the item is not this workspace's (or already gone).
 */
export async function deleteEvidence(workspaceId: string, id: string): Promise<EvidenceDeletionResult | null> {
  const result = await getJobmatchDb().$transaction(async (tx): Promise<EvidenceDeletionResult | null> => {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM candidate_evidence WHERE id = ${id} AND "workspaceId" = ${workspaceId} FOR UPDATE`;
    if (locked.length === 0) return null;
    const revisionIds = await revisionIdsOf(tx, workspaceId, id);
    const { cvIds, previewIds } = await linkedHistory(tx, workspaceId, revisionIds);
    // #971: a job fit assessment that read this evidence holds quotes of
    // it; it goes, and a "yes" answer that rested on it is withdrawn.
    if (revisionIds.length > 0) {
      await tx.jobFitAssessment.deleteMany({ where: { workspaceId, evidenceRevisionIds: { hasSome: revisionIds } } });
      await tx.jobFitAnswer.updateMany({
        where: { workspaceId, evidenceRevisionId: { in: revisionIds }, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    const previews = previewIds.length > 0 ? await tx.tailorPreview.deleteMany({ where: { workspaceId, id: { in: previewIds } } }) : { count: 0 };
    // A Tailor draft on one of those previews holds a copy of its
    // suggestions in its review: the review goes, the draft goes back to
    // the options card (its job and choices stay).
    if (previewIds.length > 0) {
      await tx.tailorDraft.updateMany({
        where: { workspaceId, previewId: { in: previewIds } },
        data: { step: "options", previewId: null, review: Prisma.DbNull },
      });
    }
    const feedback = cvIds.length > 0 ? await tx.tailoringFeedback.deleteMany({ where: { workspaceId, tailoredResumeId: { in: cvIds } } }) : { count: 0 };
    await tx.candidateEvidence.deleteMany({ where: { id, workspaceId } });
    return { savedCvs: cvIds.length, previewsDeleted: previews.count, feedbackDeleted: feedback.count };
  });
  if (result) {
    await recordAuditEvent(workspaceId, "evidence.deleted", {
      count: result.savedCvs,
      outcome: `previews:${result.previewsDeleted},feedback:${result.feedbackDeleted}`,
    });
  }
  return result;
}
