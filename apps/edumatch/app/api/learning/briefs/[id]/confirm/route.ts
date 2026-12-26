import { NextResponse } from "next/server";
import { requireStudentAutoProvision } from "@/lib/server/profiles";
import { badRequest } from "@/lib/server";
import { formatZodError } from "@/lib/server/validation";
import { handleBriefError } from "@/lib/server/brief-errors";
import { briefConfirmSchema } from "@/lib/server/learning-brief";
import { confirmBrief } from "@/lib/server/learning-briefs";
import { previewMatches } from "@/lib/server/brief-flow";

export const runtime = "nodejs";

/**
 * POST /api/learning/briefs/[id]/confirm
 *
 * The student approves their brief. Confirming does NOT contact any tutor —
 * it only makes the brief shareable and returns a preview of who would be
 * invited, so the decision to share stays a separate, deliberate step.
 *
 * Body: { shareSupportNeeds?: boolean }. Without true, learning support needs
 * are removed from the brief.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user } = await requireStudentAutoProvision();
    const { id } = await params;

    const body = (await req.json().catch(() => ({}))) as unknown;
    const parsed = briefConfirmSchema.safeParse(body);
    if (!parsed.success) return badRequest(formatZodError(parsed.error));

    const brief = await confirmBrief(id, user.id, parsed.data);
    const preview = await previewMatches(id, user.id);

    return NextResponse.json({
      brief,
      candidates: preview.candidates,
      consideredCount: preview.consideredCount,
      dateOfBirthMissing: preview.dateOfBirthMissing,
    });
  } catch (error) {
    return handleBriefError("learning/briefs/[id]/confirm", error);
  }
}
