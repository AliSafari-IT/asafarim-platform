import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getJobmatchDb } from "../../../../lib/db/client";
import { getCurrentWorkspace } from "../../../../lib/workspace";
import { findRecentFetch, openDraft } from "../../../../lib/tailoring/drafts/store";
import { isPublicHttpsUrl, readJobPage } from "../../../../lib/tailoring/fetchJob";
import { MAX_IMPORTED_HTML_CHARACTERS } from "../../../../lib/tailoring/browserImport";

export const dynamic = "force-dynamic";

/**
 * A job page sent from the candidate's own browser (lib/tailoring/browserImport.ts),
 * for boards that refuse ResuMatch's server fetch (BOT_BLOCKED).
 *
 * The HTML is read with the very `readJobPage` the server fetch uses
 * (JSON-LD JobPosting first, then the page text), and stored as a fetched
 * `TargetJob` under the page's own URL, so "Fetch again", draft reuse and
 * history treat it like any other fetched job. No outbound request is made
 * here, and the URL is only stored, never requested.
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

  const { url, html } = (body ?? {}) as { url?: unknown; html?: unknown };
  if (typeof url !== "string" || !isPublicHttpsUrl(url.trim())) {
    return NextResponse.json({ error: "url must be a public https address." }, { status: 400 });
  }
  if (typeof html !== "string" || html.length === 0) {
    return NextResponse.json({ error: "html is required." }, { status: 400 });
  }
  if (html.length > MAX_IMPORTED_HTML_CHARACTERS) {
    return NextResponse.json({ reasonCode: "RESPONSE_TOO_LARGE" }, { status: 422 });
  }

  const sourceUrl = url.trim();
  const result = readJobPage(html);
  if (!result.ok) {
    return NextResponse.json({ reasonCode: result.reasonCode }, { status: 422 });
  }

  const db = getJobmatchDb();
  const recent = await findRecentFetch(workspace.id, sourceUrl);
  const targetJob = await db.targetJob.create({
    data: {
      id: randomUUID(),
      workspaceId: workspace.id,
      sourceUrl,
      rawText: result.rawText,
      title: result.title,
      employer: result.employer,
      fetchLooksIncomplete: result.quality.looksIncomplete,
      fetchQualityReasons: result.quality.reasons,
      status: "FETCHED",
    },
    select: { id: true, status: true, title: true, employer: true },
  });
  // Carries the choices of an earlier fetch of the same URL, as "Fetch again" does.
  await openDraft(workspace.id, targetJob.id, recent?.id ?? null);

  return NextResponse.json({
    id: targetJob.id,
    status: targetJob.status,
    title: targetJob.title,
    employer: targetJob.employer,
    quality: result.quality,
  });
}
