/**
 * Shared base for every AI domain's provider error (issue #515).
 *
 * Each domain (extraction, rewrite, categorize, tailoring, cover letter,
 * job fetch, job meta) keeps its own thin subclass so `instanceof` checks and
 * the `name` stored in call outcomes stay domain-specific. The subclass only
 * sets `name`; message and `retryable` handling live here.
 *
 * `retryable` defaults to `true`: a provider error is assumed transient
 * unless the adapter knows better (bad request, refused content, …).
 */
export class AiProviderError extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable = true) {
    super(message);
    this.name = "AiProviderError";
    this.retryable = retryable;
  }
}

/**
 * Tags a provider error with the HTTP status of the failed response, as
 * `code: "http_<status>"`. `errorCodeOf` (lib/ai/callOutcome.ts) prefers a
 * string `code`, so the status reaches `ai_call_outcomes.errorCode` and
 * the operator can tell a 404 (unknown model) from a 400 or 401 without
 * the error message, which is never logged or stored.
 */
export function withHttpStatus<E extends AiProviderError>(error: E, status: number): E {
  if (!("code" in error) || (error as { code?: unknown }).code === undefined) {
    Object.defineProperty(error, "code", { value: `http_${status}`, enumerable: true });
  }
  return error;
}
