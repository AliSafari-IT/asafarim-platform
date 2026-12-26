import { NextResponse } from "next/server";
import { requireRole } from "@/lib/server/profiles";
import { handleEduError, badRequest, serverError } from "@/lib/server";
import { setEduAccess } from "@/lib/server/access";

export const runtime = "nodejs";

/**
 * POST /api/admin/users/:id/approval
 *
 * Let a person into EduMatch, or take that away. Body: { approved: boolean }
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user } = await requireRole("ADMIN");
    const { id } = await params;
    const body = (await req.json().catch(() => null)) as {
      approved?: unknown;
    } | null;
    if (typeof body?.approved !== "boolean") {
      return badRequest("approved must be true or false");
    }

    const found = await setEduAccess({
      userId: id,
      approved: body.approved,
      adminId: user.id,
    });
    if (!found) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ approved: body.approved });
  } catch (error) {
    if (error instanceof Error && error.name === "EduAuthError") {
      return handleEduError("admin/users/[id]/approval", error);
    }
    return serverError("admin/users/[id]/approval", error);
  }
}
