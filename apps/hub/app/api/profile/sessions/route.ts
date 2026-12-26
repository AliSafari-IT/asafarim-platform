import { NextResponse } from "next/server";
import { endOtherSessions, getSession } from "@asafarim/auth";

export const runtime = "nodejs";

/** DELETE /api/profile/sessions: signs the user out on every device but this one. */
export async function DELETE() {
  const session = await getSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }
  await endOtherSessions(session.user.id);
  return NextResponse.json({ message: "Other devices were signed out." });
}
