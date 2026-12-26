import { NextResponse } from "next/server";
import qrcode from "qrcode-generator";
import {
  confirmSecondStep,
  getSession,
  passSecondStep,
  removeSecondStep,
  renewRecoveryCodes,
  startSecondStep,
  type SecondStepResult,
} from "@asafarim/auth";

export const runtime = "nodejs";

/** A GIF data URL, drawn here so the key never leaves for a QR service. */
function qrImage(uri: string): string {
  const qr = qrcode(0, "M");
  qr.addData(uri);
  qr.make();
  return qr.createDataURL(6, 0);
}

const CODE_ACTIONS: Record<string, (userId: string, code: string) => Promise<SecondStepResult>> = {
  confirm: confirmSecondStep,
  pass: passSecondStep,
  "renew-recovery-codes": renewRecoveryCodes,
  remove: removeSecondStep,
};

/**
 * POST /api/profile/second-step: the signed-in admin's authenticator app.
 *
 * `{ action: "start" }` returns the key to scan. Every other action needs a
 * `code`: `confirm` switches the step on, `pass` gives this session its admin
 * roles, `renew-recovery-codes` and `remove` do what they say.
 */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  const userId = session.user.id;
  const body = (await request.json().catch(() => null)) as { action?: unknown; code?: unknown } | null;

  let result: SecondStepResult<{ qr?: string }>;
  if (body?.action === "start") {
    const started = await startSecondStep(userId);
    result = started.ok ? { ...started, qr: qrImage(started.uri) } : started;
  } else {
    const run =
      typeof body?.action === "string" && Object.hasOwn(CODE_ACTIONS, body.action)
        ? CODE_ACTIONS[body.action]
        : undefined;
    if (!run || typeof body?.code !== "string" || !body.code.trim() || body.code.length > 100) {
      return NextResponse.json({ error: "Enter a code." }, { status: 400 });
    }
    result = await run(userId, body.code);
  }

  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
