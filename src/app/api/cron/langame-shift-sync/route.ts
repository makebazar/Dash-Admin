import { NextResponse } from "next/server";
import { query } from "@/db";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";
import { syncLangameActiveShift } from "@/lib/langame-shift-sync";

export const dynamic = "force-dynamic";

/**
 * Scheduled cron endpoint (every 30 min) that syncs live LANGAME shift metrics
 * into each club's currently ACTIVE shift in DashAdmin using `club_report_templates` mapping.
 */
export async function GET() {
  try {
    await ensureMarketingSnapshotsTable();
    const clubsRes = await query(
      `SELECT club_id
       FROM marketing_langame_settings
       WHERE enabled = true
         AND mcp_url <> '' AND bearer_token <> ''
       ORDER BY club_id ASC`,
    );

    const results: Array<Record<string, any>> = [];
    for (const row of clubsRes.rows) {
      const clubId = Number(row.club_id);
      try {
        const res = await syncLangameActiveShift(clubId);
        results.push({
          clubId,
          ok: res.synced,
          dbShiftId: res.dbShiftId,
          langameShiftId: res.langameShiftId,
          message: res.message,
        });
      } catch (err: any) {
        results.push({
          clubId,
          ok: false,
          error: err?.message || "Shift sync failed",
        });
      }
    }

    return NextResponse.json({
      ok: true,
      clubsChecked: clubsRes.rows.length,
      results,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("[GET /api/cron/langame-shift-sync error]:", error);
    return NextResponse.json(
      { ok: false, error: error?.message || "Cron failed" },
      { status: 500 },
    );
  }
}
