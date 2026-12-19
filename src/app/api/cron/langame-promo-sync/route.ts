import { NextResponse } from "next/server";
import { query } from "@/db";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";
import { enqueueLangamePromoSync } from "@/lib/promo-langame-sync";

export const dynamic = "force-dynamic";

/**
 * Scheduled cron endpoint (every 10–15 min) that syncs LANGAME tariff/package purchases
 * into Promo tickets & quests for all clubs with `enabled = true AND promo_enabled = true`.
 */
export async function GET() {
  try {
    await ensureMarketingSnapshotsTable();
    const clubsRes = await query(
      `SELECT club_id
       FROM marketing_langame_settings
       WHERE enabled = true AND promo_enabled = true
         AND mcp_url <> '' AND bearer_token <> ''
       ORDER BY club_id ASC`
    );

    const results: Array<Record<string, any>> = [];
    for (const row of clubsRes.rows) {
      const clubId = Number(row.club_id);
      try {
        const res = await enqueueLangamePromoSync(clubId, { force: true, lookbackHours: 48 });
        results.push({
          clubId,
          ok: res.synced,
          processedCount: res.processedCount,
          totalTicketsAwarded: res.totalTicketsAwarded,
          message: res.message,
        });
      } catch (err: any) {
        results.push({
          clubId,
          ok: false,
          error: err?.message || "Sync failed",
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
    console.error("[GET /api/cron/langame-promo-sync error]:", error);
    return NextResponse.json(
      { ok: false, error: error?.message || "Cron failed" },
      { status: 500 }
    );
  }
}
