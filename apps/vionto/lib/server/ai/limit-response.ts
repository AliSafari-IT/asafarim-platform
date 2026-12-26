import { NextResponse } from "next/server";
import { ViontoLimitError } from "./spend-guard";

/**
 * The response for a refused request, or null when `error` is something else.
 * Kept out of ./spend-guard because the render worker imports that, and its
 * image has no `next`.
 */
export function limitResponse(error: unknown): NextResponse | null {
  if (!(error instanceof ViontoLimitError)) return null;
  return NextResponse.json(
    { error: error.message, code: error.reason },
    { status: error.reason === "active_renders" || error.reason === "user_budget" ? 429 : 503 },
  );
}
