/** How often to see whether a sweep is due; the sweep itself runs at most once an hour. */
const CHECK_EVERY_MS = 10 * 60 * 1000;

/** Called once when the server starts. It also deletes CVs past their date. Nothing in production calls POST /api/retention, so the server keeps time itself. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { maybeSweepPersonalization } = await import("./lib/privacy/retention");
  setInterval(() => void maybeSweepPersonalization(), CHECK_EVERY_MS).unref();
}
