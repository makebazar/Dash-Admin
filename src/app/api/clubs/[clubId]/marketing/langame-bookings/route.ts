import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { getDashChatMasterSecret } from "@/lib/dashchat";
import { fetchLiveBookingsForClub } from "@/lib/langame-mcp";

export const dynamic = "force-dynamic";

function hasValidMasterSecret(request: Request): boolean {
  const expected = getDashChatMasterSecret();
  const provided = (request.headers.get("x-master-secret") || "").trim();
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * On-demand live bookings lookup (60s per-club cache).
 * Callable by:
 *  - DashChat AI agent right when a guest asks about bookings (via X-Master-Secret)
 *  - DashAdmin UI (via standard club session)
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    if (!hasValidMasterSecret(request)) {
      await requireClubApiAccess(clubId);
    }

    const { searchParams } = new URL(request.url);
    const phone = searchParams.get("phone") || "";
    const force = searchParams.get("force") === "1";

    const data = await fetchLiveBookingsForClub(clubId, phone, force);
    return NextResponse.json({ ok: true, ...data });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { ok: false, error: error?.message || "Failed to fetch live bookings" },
      { status }
    );
  }
}
