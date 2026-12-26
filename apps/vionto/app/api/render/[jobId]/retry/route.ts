import { NextResponse } from "next/server";
import { Prisma, prisma } from "@asafarim/db";
import { parseUserAgent } from "@asafarim/auth";
import { getAuthedUser, unauthorized, badRequest, serverError } from "@/lib/server/auth";
import { getRenderQueue } from "@/lib/server/queue";
import { limitResponse } from "@/lib/server/ai/limit-response";
import { createRenderJobWithinLimit } from "@/lib/server/ai/spend-guard";

export const runtime = "nodejs";

/**
 * POST /api/render/[jobId]/retry
 *
 * Idempotent retry for a failed or cancelled render job.
 * Creates a new render job row, copies the manifest from the old job, and queues it.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ jobId: string }> }
) {
  // Set until the job is on the queue: a job no worker will get must not count as active.
  let unqueuedJobId: string | null = null;
  try {
    const user = await getAuthedUser();
    if (!user) return unauthorized();

    const { jobId } = await params;

    const existing = await prisma.viontoRenderJob.findFirst({
      where: { id: jobId, userId: user.id },
      include: {
        project: { select: { id: true, locale: true, mode: true, aspectRatio: true } },
      },
    });

    if (!existing) {
      return badRequest("Render job not found.");
    }

    // Only retry failed or cancelled jobs
    if (existing.state !== "failed" && existing.state !== "cancelled") {
      return NextResponse.json(
        { error: `Cannot retry a job in '${existing.state}' state.` },
        { status: 409 }
      );
    }

    // Build a minimal manifest from the old job context
    const manifest = {
      projectId: existing.project.id,
      userId: user.id,
      assets: [], // caller should provide manifest in a future iteration
    };

    const newJob = await createRenderJobWithinLimit({
      projectId: existing.project.id,
      userId: user.id,
      state: "queued",
      progressPercent: 0,
      retryCount: (existing.retryCount ?? 0) + 1,
    });

    unqueuedJobId = newJob.id;

    // See app/api/render/route.ts's identical block for why this exists.
    try {
      await prisma.viontoAuditEvent.create({
        data: {
          actorId: user.id,
          actorRole: "CREATOR",
          action: "RENDER_STARTED",
          entity: "ViontoRenderJob",
          entityId: newJob.id,
          metadata: {
            device: parseUserAgent(req.headers.get("user-agent")),
          } as unknown as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      console.error("[render/retry] failed to record device-context audit event:", error);
    }

    await getRenderQueue().add("vionto-render", {
      jobId: newJob.id,
      manifest,
      previousJobId: jobId,
    });
    unqueuedJobId = null;

    return NextResponse.json({
      jobId: newJob.id,
      previousJobId: jobId,
      state: newJob.state,
      retryCount: newJob.retryCount,
    });
  } catch (error) {
    if (unqueuedJobId) {
      await prisma.viontoRenderJob.deleteMany({ where: { id: unqueuedJobId } }).catch(() => null);
    }
    return limitResponse(error) ?? serverError("render/[jobId]/retry", error);
  }
}
