import { NextResponse } from "next/server";
import { runCoverLetterProviderCall } from "../../../../lib/tailoring/ai/coverLetter/generate";
import { nextMonthStart } from "../../../../lib/tailoring/ai/quota";
import { parseStoredTailoringContext, staleContextReason } from "../../../../lib/tailoring/context";
import { getJobmatchDb } from "../../../../lib/db/client";
import { loadGenerationEvidence } from "../../../../lib/evidence/store";
import { renderMotivationEvidence, renderProfessionalEvidence, usedRevisionIds } from "../../../../lib/evidence/prompt";
import { getVersion } from "../../../../lib/profile/versions";
import { evidenceRelevanceForJob, selectTailoringInputs } from "../../../../lib/tailoring/selection/select";
import { getCurrentWorkspace } from "../../../../lib/workspace";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Retry only the cover letter of an unsaved tailoring preview, when its
 * letter could not be drafted. The CV suggestions on the review screen stay
 * as they are; no second CV call is paid for.
 *
 * The letter is rebuilt from the preview's own stored context (#928): the
 * same profile version, job text, note, tone, length, language, style note
 * and evidence. If any of those changed since the preview was made, the
 * retry is refused with PREVIEW_CONTEXT_STALE, the same rule
 * generate-confirm applies, so a retried letter can never pair with a CV
 * made from different inputs. Only the preview's cover-letter fields are
 * updated; its context and CV suggestions are not touched.
 */
export async function POST(request: Request) {
  const workspace = await getCurrentWorkspace();
  if (!workspace) return NextResponse.json({ error: "Not authorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const { previewId } = (body ?? {}) as { previewId?: unknown };
  if (typeof previewId !== "string" || previewId.length === 0) {
    return NextResponse.json({ error: "previewId is required." }, { status: 400 });
  }

  const db = getJobmatchDb();
  // Workspace-scoped: another workspace's preview id reads as missing.
  const preview = await db.tailorPreview.findFirst({
    where: { id: previewId, workspaceId: workspace.id },
    select: { id: true, profileVersionId: true, targetJobId: true, context: true, consumedAt: true, coverLetterDegraded: true },
  });
  if (!preview || preview.consumedAt !== null) {
    return NextResponse.json({ error: "That preview is missing, expired, or already saved. Generate a new one." }, { status: 404 });
  }
  const context = parseStoredTailoringContext(preview.context);
  if (!context || !context.coverLetter || !context.selection) {
    return NextResponse.json({ error: "This preview can't retry its cover letter. Generate a new one." }, { status: 409 });
  }
  if (preview.coverLetterDegraded !== true) {
    return NextResponse.json({ error: "This preview already has a cover letter." }, { status: 409 });
  }

  const version = await getVersion(workspace.id, preview.profileVersionId);
  if (!version) return NextResponse.json({ error: "Profile version not found." }, { status: 404 });
  const targetJob = await db.targetJob.findFirst({
    where: { id: preview.targetJobId, workspaceId: workspace.id },
    select: { rawText: true },
  });
  if (!targetJob || !targetJob.rawText) return NextResponse.json({ error: "Job not found." }, { status: 404 });

  const profile = version.content;
  const evidence = await loadGenerationEvidence(workspace.id, preview.targetJobId, profile, evidenceRelevanceForJob(targetJob.rawText));
  const stale = staleContextReason(context, {
    workspaceId: workspace.id,
    profileVersionId: preview.profileVersionId,
    targetJobId: preview.targetJobId,
    jobRawText: targetJob.rawText,
    profileVersionConfirmed: version.isConfirmed,
    evidenceRevisionIds: usedRevisionIds(evidence, true),
  });
  if (stale) {
    return NextResponse.json(
      {
        error: "Your profile, the job or your evidence changed after these suggestions were made. Generate them again.",
        code: "PREVIEW_CONTEXT_STALE",
        reason: stale,
      },
      { status: 409 },
    );
  }

  // The same selection generate-preview made: same profile, job text,
  // evidence and the stored "no" answers and fit gaps.
  const selection = selectTailoringInputs({
    profile,
    jobText: targetJob.rawText,
    evidence,
    unmetRequirementIds: context.selection.unmetRequirementIds,
    extraGaps: context.fit?.gaps ?? [],
  });

  const result = await runCoverLetterProviderCall(
    workspace.id,
    preview.targetJobId,
    selection.plainProfileText,
    context.jobTextUsed ?? selection.jobTextUsed,
    context.coverLetter.tone,
    context.coverLetter.length,
    undefined,
    // Billed against the same preview, as one more line item of it.
    { subjectType: "tailor_preview", subjectId: preview.id, workflowId: preview.id },
    context.coverLetter.outputLanguage,
    context.instructions,
    { evidence: renderProfessionalEvidence(evidence), motivation: renderMotivationEvidence(evidence) },
    context.writing?.letterStyleNote ?? null,
  );

  // Only while the preview is still unsaved: a confirm that raced this
  // retry keeps what it saved.
  const updated = await db.tailorPreview.updateMany({
    where: { id: preview.id, workspaceId: workspace.id, consumedAt: null },
    data: {
      coverLetterPromptVersion: result.promptVersion,
      coverLetterModelVersion: result.modelVersion,
      coverLetterDegraded: result.degraded,
      coverLetterSuggestion: result.suggestion ? (result.suggestion as never) : undefined,
    },
  });
  if (updated.count === 0) {
    return NextResponse.json({ error: "That preview was saved meanwhile. Generate a new one." }, { status: 409 });
  }

  return NextResponse.json({
    budgetResetsOn: nextMonthStart().toISOString().slice(0, 10),
    coverLetter: {
      suggestion: result.suggestion,
      degraded: result.degraded,
      degradedReason: result.degradedReason,
      outputLanguage: context.coverLetter.outputLanguage,
      promptVersion: result.promptVersion,
      modelVersion: result.modelVersion,
      removedSentences: result.removedSentences,
      droppedParagraphs: result.droppedParagraphs,
    },
  });
}
