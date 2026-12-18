import { NextResponse } from "next/server";
import { query } from "@/db";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";
import { dashChatFetch } from "@/lib/dashchat";
import { extractFirstName } from "@/lib/guest-name";
import { formatClubProfileNote } from "@/lib/guest-crm-note";
import { fetchLiveBookingsForClub } from "@/lib/langame-mcp";

export const dynamic = "force-dynamic";

function normalize10(raw: string): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
}

/**
 * Looks up a guest's club profile from the latest saved marketing snapshot by phone,
 * enriched with live on-demand LANGAME bookings (60s cache).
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
      return NextResponse.json({ found: false, isExcluded: false, profile: null });
    }

    const [res, exclRes, liveBookings] = await Promise.all([
      query(
        `SELECT id, name, period_start, period_end, created_at, guests_data
         FROM marketing_snapshots
         WHERE club_id = $1
         ORDER BY created_at DESC
         LIMIT 1`,
        [clubId]
      ),
      query(
        `SELECT 1 FROM marketing_excluded_phones WHERE club_id = $1 AND phone = $2 LIMIT 1`,
        [clubId, phoneNorm]
      ),
      fetchLiveBookingsForClub(clubId, phoneNorm).catch(() => null),
    ]);

    const isExcluded = (exclRes.rows?.length || 0) > 0;
    const snap = res.rows[0];
    if (!snap || !Array.isArray(snap.guests_data)) {
      return NextResponse.json({ found: false, isExcluded, profile: null });
    }

    const rawMatch = snap.guests_data.find((g: any) => normalize10(g?.phone) === phoneNorm);
    if (!rawMatch) {
      return NextResponse.json({
        found: false,
        isExcluded,
        profile: null,
        snapshotName: snap.name,
      });
    }

    const match = liveBookings?.configured
      ? {
          ...rawMatch,
          activeBooking: liveBookings.guestBooking,
          noShowCount: liveBookings.guestNoShowCount || rawMatch.noShowCount || 0,
        }
      : rawMatch;

    // Best-effort sync of club profile into DashChat contact.notes so AI knows favorite zone/PC/balance/booking
    const note = formatClubProfileNote(match);
    if (note) {
      const cleanName = extractFirstName(match?.name);
      dashChatFetch(clubId, "/api/contacts/import", {
        method: "POST",
        body: {
          contacts: [
            {
              phone: `+7${phoneNorm}`,
              ...(cleanName ? { name: cleanName } : {}),
              notes: note,
            },
          ],
        },
      }).catch(() => {});
    }

    return NextResponse.json({
      found: true,
      isExcluded,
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
