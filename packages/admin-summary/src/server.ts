import { createHash, timingSafeEqual } from "node:crypto";

/** Shorter keys are treated as "not set": `openssl rand -hex 32` gives 64 characters. */
export const MIN_SUMMARY_KEY_LENGTH = 32;

const sha256 = (text: string) => createHash("sha256").update(text).digest();

/**
 * Whether a request carries this app's own summary key. False when the key isn't set, so an app that isn't connected
 * exposes nothing. Answer a refusal with 404, like the other internal routes.
 */
export function mayReadSummary(
  request: Request,
  summaryKey: string | undefined
): boolean {
  if (!summaryKey || summaryKey.length < MIN_SUMMARY_KEY_LENGTH) return false;
  // Hashing first makes both sides equally long, which timingSafeEqual needs.
  return timingSafeEqual(
    sha256(request.headers.get("authorization") ?? ""),
    sha256(`Bearer ${summaryKey}`)
  );
}
