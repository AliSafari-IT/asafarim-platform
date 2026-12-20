/**
 * Redaction for ResuMatch log and audit payloads (JM-015).
 *
 * ResuMatch handles the two categories of data the platform most needs to
 * keep out of logs: CV content (free text that can contain a name, address,
 * date of birth, health details) and source credentials (connector API keys
 * under agreements that forbid disclosure). Neither is ever useful in a log
 * line, so this module is deny-by-default rather than deny-by-pattern:
 * only allow-listed keys survive, everything else becomes a type marker.
 *
 * Type markers ("[redacted:string]") are kept deliberately: an operator
 * debugging a failed ingestion run needs to know a field was present and
 * what shape it had, without ever seeing its contents.
 */

/** Keys whose values may appear verbatim in logs and audit metadata. */
export const ALLOWED_KEYS = new Set([
  "action",
  "applicationId",
  "attempt",
  // Workspace AI budget override in USD (issue #514): an operator setting,
  // never personal data.
  "budgetUsd",
  // Comma-separated field names only ("notes,followUpDate"), never values.
  "changedFields",
  "connector",
  "correlationId",
  "count",
  "coverLetterId",
  "degraded",
  "durationMs",
  "environment",
  "errorName",
  // Job fit diagnostics (#1031): counts, a fixed rejection code and schema
  // paths ("requirements.#.quote"), never reply or CV text.
  "fitRejection",
  "fitRequirementsKept",
  "fitSalvageDropped",
  "fitSalvageRepaired",
  "fitSchemaPaths",
  "fromStatus",
  "jobId",
  "latencyMs",
  "method",
  "ok",
  "outcome",
  "outputLanguage",
  "path",
  "previousBudgetUsd",
  // An AI provider name ("openai", "fixture"): configuration, not data.
  "provider",
  "reasonCode",
  "service",
  "sourceKey",
  "status",
  "targetJobId",
  "toStatus",
  // A TailoredResume id. Not "tailoredResumeId": any key containing
  // "resume" or "cv" is FORBIDDEN_KEYS-dropped before the allow-list runs.
  "tailoringId",
  "workspaceId",
]);

/** Keys that are never emitted at all, not even as a type marker. */
const FORBIDDEN_KEYS = [
  "cv",
  "resume",
  "document",
  "documenttext",
  "extractedtext",
  "email",
  "name",
  "phone",
  "address",
  "password",
  "secret",
  "token",
  "apikey",
  "authorization",
  "cookie",
  "connectionstring",
  "databaseurl",
];

const MAX_DEPTH = 4;

export type Redacted = Record<string, unknown>;

function isForbidden(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z]/g, "");
  return FORBIDDEN_KEYS.some((forbidden) => normalized.includes(forbidden));
}

function marker(value: unknown): string {
  if (Array.isArray(value)) return `[redacted:array(${value.length})]`;
  return `[redacted:${typeof value}]`;
}

/**
 * Reduce an arbitrary object to something safe to persist or ship to a log
 * sink. Never throws: a logger that can fail is a logger that gets removed
 * from the hot path.
 */
export function redact(input: unknown, depth = 0): Redacted {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return { value: marker(input) };
  }

  const output: Redacted = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (isForbidden(key)) continue;

    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      output[key] = depth < MAX_DEPTH ? redact(value, depth + 1) : "[redacted:object]";
      continue;
    }

    if (!ALLOWED_KEYS.has(key)) {
      output[key] = marker(value);
      continue;
    }

    // Allow-listed, but still bounded — a "path" can be attacker-influenced.
    output[key] = typeof value === "string" ? value.slice(0, 256) : value;
  }
  return output;
}
