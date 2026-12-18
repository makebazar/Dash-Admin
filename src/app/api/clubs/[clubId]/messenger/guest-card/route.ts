import { NextResponse } from "next/server";
import { query } from "@/db";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";

export const dynamic = "force-dynamic";

function normalize10(raw: string): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
}

/**
 * Looks up a guest's club profile from the latest saved marketing snapshot by phone.
 * Used in Guest Chat sidebar for both Owners and Admins on shift.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await getChatMemberContext(clubId);
    await ensureMarketingSnapshotsTable();

    const { searchParams } = new URL(request.url);
    const phoneNorm = normalize10(searchParams.get("phone") || "");
    if (phoneNorm.length < 10) {
      return NextResponse.json({ found: false, profile: null });
    }

    const res = await query(
      `SELECT id, name, period_start, period_end, created_at, guests_data
       FROM marketing_snapshots
       WHERE club_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [clubId]
    );

    const snap = res.rows[0];
    if (!snap || !Array.isArray(snap.guests_data)) {
      return NextResponse.json({ found: false, profile: null });
    }

    const match = snap.guests_data.find((g: any) => normalize10(g?.phone) === phoneNorm);
    if (!match) {
      return NextResponse.json({
        found: false,
        profile: null,
        snapshotName: snap.name,
      });
    }

    return NextResponse.json({
      found: true,
      snapshotName: snap.name,
      snapshotDate: snap.created_at,
      profile: match,
    });
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Failed to load guest card" },
      { status: code }
    );
  }
}
