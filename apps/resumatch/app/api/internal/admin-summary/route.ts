import { NextResponse } from "next/server";
import { AdminSummarySchema } from "@asafarim/admin-summary";
import { mayReadSummary } from "@asafarim/admin-summary/server";
import { buildAdminSummary } from "@/lib/adminSummary";

/**
 * Totals for the admin control station (@asafarim/admin-summary). Read-only, no session: it checks ResuMatch's own
 * RESUMATCH_ADMIN_SUMMARY_KEY, not the INTERNAL_API_SECRET that all apps share, and is 404 without it. Listed in
 * proxy.ts publicRoutes for that reason.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!mayReadSummary(request, process.env.RESUMATCH_ADMIN_SUMMARY_KEY)) {
    return new NextResponse("Not found", { status: 404 });
  }
  try {
    // Parsed on the way out too, so a mistake here can't send more than the contract allows.
    const body = AdminSummarySchema.parse(await buildAdminSummary());
    return NextResponse.json(body, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[resumatch] admin summary failed:", error);
    return NextResponse.json(
      { error: "Summary unavailable." },
      { status: 503 }
    );
  }
}
