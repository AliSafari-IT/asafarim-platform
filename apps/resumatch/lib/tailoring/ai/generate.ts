import { randomUUID } from "node:crypto";
import { degradedReasonOf, type DegradedReason } from "../degradedReason";
import { getJobmatchDb } from "../../db/client";
import { getEnv, type ResuMatchAiProvider } from "../../env";
import { logError } from "../../observability/logger";
import type { CandidateProfileContent } from "../../profile/contract";
import { getVersion } from "../../profile/versions";
import { buildProfileText } from "../buildProfileText";
import { renderTailorPrompt } from "./prompts";
import { recordBilledFailure, recordUsage } from "./quota";
import { runProviderCallWithBudget } from "../../ai/runProviderCall";
import { resolveFallbackProvider } from "../../ai/fallbackProvider";
import type { CostAttribution } from "../../costs/ledger";
import { getTailorProvider, resolveTailorModelVersion } from "./registry";
import { mergeTailoringSuggestions, type TailoredResumeContent, type TailorSuggestions } from "./schema";
import { TailorProviderError } from "./provider";
import type { OutputLanguage } from "../language";
import type { TailoringSelection } from "../selection/select";

export interface TailorProviderCallResult {
  /** null when the call degraded — nothing to review, the profile carries
   *  over unchanged. */
  suggestions: TailorSuggestions | null;
  degraded: boolean;
  /** Issue #756: why the call degraded (null when it did not), so the
   *  review can tell a used-up budget from a provider failure. */
  degradedReason: DegradedReason | null;
  promptVersion: string;
  /** The model and provider that served the call: the fallback's when the
   *  fallback served it (issue #511), else the primary's. */
  modelVersion: string;
  providerName: "fixture" | "openai" | "anthropic";
}

/**
 * The provider-call step, factored out of generateTailoredResume so
 * lib/tailoring/ai/proposal.ts's preview/confirm split (issue #429) can
 * reuse the exact same budget/retry/degrade behavior instead of a second,
 * drifting copy of it. Returns the raw (already schema-validated)
 * suggestions rather than merged content — merging into persisted content
 * is `mergeTailoringSuggestions`'s job alone, called separately by each
 * caller once it knows what the candidate actually approved.
 */
export async function runTailorProviderCall(
  workspaceId: string,
  targetJobId: string,
  profile: CandidateProfileContent,
  jobText: string,
  instructions?: string | null,
  providerOverride?: "fixture" | "openai" | "anthropic",
  /** Where the cost event is attributed (issue #586). Defaults to the job
   *  itself; the preview route passes its pre-minted preview id so the
   *  tailor + cover-letter line items share one workflow. */
  cost: Partial<Pick<CostAttribution, "subjectType" | "subjectId" | "workflowId">> = {},
  /** The language to write the generated prose in (#641). Omitted, the
   *  prompt carries no language rule (pre-#641 behaviour). */
  outputLanguage?: OutputLanguage | null,
  /** The candidate confirmed a job the fit check rated low
   *  (lib/tailoring/jobFit.ts): lead with transferable strengths. */
  lowFit = false,
  /** #929: the rendered confirmed-evidence block (lib/evidence/prompt.ts),
   *  shared with the cover letter. Null: none, and the @6 prompt text. */
  evidence: string | null = null,
  /** #930: the run's requirement-to-evidence selection. Given, the prompt
   *  gets its tagged profile text, tagged evidence, selected job text and
   *  requirement gaps instead of `buildProfileText` and `evidence`. */
  selection: Pick<TailoringSelection, "profileText" | "evidenceText" | "gapsText" | "jobTextUsed"> | null = null,
  /** #931: the candidate's saved CV style note. Null: no block, no rule. */
  styleNote: string | null = null,
): Promise<TailorProviderCallResult> {
  const primaryName = providerOverride ?? getEnv().aiProvider;
  const primaryModelVersion = await resolveTailorModelVersion(primaryName);
  // Issue #511: RESUMATCH_AI_FALLBACK_PROVIDER, if set.
  const fallbackName = resolveFallbackProvider(primaryName);
  let providerName: ResuMatchAiProvider = primaryName;
  let modelVersion = primaryModelVersion;
  const profileText = selection ? selection.profileText : buildProfileText(profile).text;
  const prompt = selection
    ? renderTailorPrompt(profileText, selection.jobTextUsed, instructions, outputLanguage, lowFit, selection.evidenceText, selection.gapsText, styleNote)
    : renderTailorPrompt(profileText, jobText, instructions, outputLanguage, lowFit, evidence, null, styleNote);

  let suggestions: TailorSuggestions | null = null;
  let degraded = false;
  let degradedReason: DegradedReason | null = null;

  const attribution: CostAttribution = {
    subjectType: cost.subjectType ?? "target_job",
    subjectId: cost.subjectId ?? targetJobId,
    parentSubjectType: cost.subjectType && cost.subjectType !== "target_job" ? "target_job" : null,
    parentSubjectId: cost.subjectType && cost.subjectType !== "target_job" ? targetJobId : null,
    targetJobId,
    workflowId: cost.workflowId ?? null,
  };

  const result = await runProviderCallWithBudget({
    workspaceId,
    kind: "tailor",
    prepare: async () => ({ provider: await getTailorProvider(primaryName), name: primaryName, modelVersion: primaryModelVersion }),
    fallback: fallbackName
      ? {
          prepare: async () => ({
            provider: await getTailorProvider(fallbackName),
            name: fallbackName,
            modelVersion: await resolveTailorModelVersion(fallbackName),
          }),
          // Unknown errors are retried, but only a provider failure is worth
          // a second provider: never a failed spend write after a success.
          isEligible: (err: unknown) => err instanceof TailorProviderError && err.retryable,
        }
      : null,
    plan: ({ name, modelVersion }) => ({ provider: name, model: modelVersion, prompt }),
    call: async ({ provider, name, modelVersion }) => {
      const started = Date.now();
      const output = await provider.generate({
        profileText,
        jobText: prompt.jobTextUsed,
        system: prompt.system,
        user: prompt.user,
        promptVersion: prompt.version,
        model: modelVersion,
        profileSkillNames: profile.skills.map((s) => s.name),
        experienceSummaries: profile.experience.map((e) => e.summary),
        instructions: prompt.instructionsUsed,
      });
      await recordUsage({
        workspaceId,
        kind: "tailor",
        provider: name,
        model: modelVersion,
        promptVersion: prompt.version,
        inputTokens: output.inputTokens,
        outputTokens: output.outputTokens,
        meta: output,
        latencyMs: Date.now() - started,
        attribution,
      });
      return { suggestions: output.suggestions, name, modelVersion };
    },
    onAttemptFailed: async (err, { name, modelVersion }, attempt) => {
      await recordBilledFailure(err, { workspaceId, kind: "tailor", provider: name, model: modelVersion, promptVersion: prompt.version, attribution });
      logError("tailoring.generate.provider_call_failed", err, { workspaceId, targetJobId, attempt, provider: name });
    },
    isRetryable: (err) => (err instanceof TailorProviderError ? err.retryable : true),
  });

  if (result.ok) {
    suggestions = result.value.suggestions;
    providerName = result.value.name;
    modelVersion = result.value.modelVersion;
  } else {
    logError("tailoring.generate.degraded", result.error, { workspaceId, targetJobId, provider: providerName });
    degraded = true;
    degradedReason = degradedReasonOf(result.error);
    suggestions = null;
  }

  return { suggestions, degraded, degradedReason, promptVersion: prompt.version, modelVersion, providerName };
}

/**
 * The tailoring generation pipeline. Mirrors the old matching product's
 * `lib/matching/ai/evaluate.ts` sequence (deleted with the pivot),
 * adapted:
 *
 *   load confirmed profile version + fetched target job
 *     -> assemble input (buildProfileText(profile).text + fenced job text)
 *     -> render versioned prompt (registry.ts's TAILOR_PROMPT_VERSION)
 *     -> budget/quota check
 *     -> provider call (retry x3, on exhaustion or budget-exhaustion ->
 *        degrade to the profile carried over unchanged, via runOrDegrade)
 *     -> mergeTailoringSuggestions() -- the ONLY function that turns
 *        provider output into persisted content, and the structural
 *        guarantee that no fact can be fabricated (see schema.ts)
 *     -> persist TailoredResume + AiUsageLedger row (recordUsage)
 *
 * Unlike the old evaluate.ts, there is no cache: each call is a candidate
 * deliberately asking for a fresh tailored version, not a repeatable
 * (profile, posting) pair keyed for reuse.
 */
export interface GenerateTailoredResumeOptions {
  /** Override the provider selection (tests only) — defaults to
   *  `getEnv().aiProvider` (RESUMATCH_AI_PROVIDER). */
  provider?: "fixture" | "openai" | "anthropic";
  templateKey?: string;
  /** The candidate's own freeform steering text for this run (issue #431).
   *  Already capped by the API route; renderTailorPrompt caps again
   *  defensively. Persisted on the TailoredResume row for provenance only —
   *  it plays no role in re-deriving content once saved. */
  instructions?: string | null;
  /** Output language for the generated prose (#641). Recorded on the row
   *  only when it was actually applied — i.e. not on a degraded run. */
  outputLanguage?: OutputLanguage | null;
}

export interface GeneratedTailoredResume {
  id: string;
  content: TailoredResumeContent;
  templateKey: string;
  degraded: boolean;
}

const DEFAULT_TEMPLATE_KEY = "classic";

export async function generateTailoredResume(
  workspaceId: string,
  profileVersionId: string,
  targetJobId: string,
  opts: GenerateTailoredResumeOptions = {},
): Promise<GeneratedTailoredResume> {
  const db = getJobmatchDb();
  const templateKey = opts.templateKey ?? DEFAULT_TEMPLATE_KEY;
  // Minted before the provider call so the cost event can name the exact
  // TailoredResume it paid for (issue #586) without an UPDATE afterwards.
  const tailoredResumeId = randomUUID();

  const version = await getVersion(workspaceId, profileVersionId);
  if (!version) {
    throw new Error(`generateTailoredResume: profile version ${profileVersionId} not found in workspace ${workspaceId}`);
  }

  const targetJob = await db.targetJob.findFirst({
    where: { id: targetJobId, workspaceId },
    select: { rawText: true, status: true },
  });
  if (!targetJob || targetJob.status !== "FETCHED" || !targetJob.rawText) {
    throw new Error(`generateTailoredResume: target job ${targetJobId} has no fetched text in workspace ${workspaceId}`);
  }

  const profile = version.content;
  const { suggestions, degraded, promptVersion, modelVersion } = await runTailorProviderCall(
    workspaceId,
    targetJobId,
    profile,
    targetJob.rawText,
    opts.instructions,
    opts.provider,
    { subjectType: "tailored_resume", subjectId: tailoredResumeId, workflowId: tailoredResumeId },
    opts.outputLanguage,
  );
  const content = mergeTailoringSuggestions(profile, suggestions);

  const row = await db.tailoredResume.create({
    data: {
      id: tailoredResumeId,
      workspaceId,
      profileVersionId,
      targetJobId,
      content,
      templateKey,
      promptVersion,
      modelVersion,
      degraded,
      instructions: opts.instructions?.trim() || null,
      // A degraded run carries the profile over unchanged, so no language
      // was applied; null says so rather than claiming a translation.
      outputLanguage: degraded ? null : (opts.outputLanguage ?? null),
    },
    select: { id: true },
  });

  return { id: row.id, content, templateKey, degraded };
}
