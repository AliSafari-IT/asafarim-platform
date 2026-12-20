import type { ProviderCallMeta } from "../../../costs/providerMeta";
import type { ResuMatchAiProvider } from "../../../env";
import { AiProviderError } from "../../../ai/providerError";
import type { FitModelOutput } from "../contract";
import type { FitInputs } from "../inputs";
import type { FitSalvageReport } from "../salvage";

/** Job fit analysis provider (#971). The reply is parsed with
 *  `parseFitModelOutputLenient` inside the adapter (salvage.ts);
 *  validate.ts checks it against the server's inputs afterwards. */
export interface FitProviderCall {
  inputs: FitInputs;
  system: string;
  user: string;
  promptVersion: string;
  model: string;
  signal?: AbortSignal;
}

export interface FitProviderOutput extends ProviderCallMeta {
  output: FitModelOutput;
  /** Set when the strict schema failed and items were repaired or
   *  dropped one by one (salvage.ts): counts and paths, never reply text. */
  salvage?: FitSalvageReport | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface FitProvider {
  readonly name: ResuMatchAiProvider;
  analyze(call: FitProviderCall): Promise<FitProviderOutput>;
}

export type FitProviderErrorCode = "provider" | "timeout" | "invalid_output" | "unavailable";

/** Which check rejected a reply. Logged as is: `logError` never logs an
 *  error's message, so without it every rejected reply looked the same. */
export type FitProviderErrorDetail = "cut_at_output_cap" | "malformed_json" | "no_usable_requirement" | "no_quote_matched_posting";

export class FitProviderError extends AiProviderError {
  readonly code: FitProviderErrorCode;
  readonly detail: FitProviderErrorDetail | null;
  constructor(message: string, retryable = true, code: FitProviderErrorCode = "provider", detail: FitProviderErrorDetail | null = null) {
    super(message, retryable);
    this.name = "FitProviderError";
    this.code = code;
    this.detail = detail;
  }
}
