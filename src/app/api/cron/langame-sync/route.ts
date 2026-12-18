import { NextResponse } from "next/server";
import { query } from "@/db";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";
import { syncClubFromLangame } from "@/lib/langame-mcp";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Фоновый Крон для автоматической синхронизации LANGAME MCP (по умолчанию 2 раза в сутки, каждые 12 ч).
 * Можно дёргать по расписанию (например, каждый час или в 06:00 и 18:00):
 * роут сам проверяет sync_interval_hours для каждого клуба и пропускает уже свежие.
 */
export async function GET(request: Request) {
  try {
    const cronSecret = (process.env.CRON_SECRET || "").trim();
    if (cronSecret) {
      const auth = request.headers.get("authorization") || "";
      const urlSecret = new URL(request.url).searchParams.get("secret") || "";
      if (auth !== `Bearer ${cronSecret}` && urlSecret !== cronSecret) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    await ensureMarketingSnapshotsTable();

    const dueRes = await query(
      `SELECT club_id, sync_interval_hours, last_sync_at
       FROM marketing_langame_settings
       WHERE enabled = true
         AND mcp_url <> ''
         AND bearer_token <> ''
         AND (
           last_sync_at IS NULL
           OR last_sync_at <= NOW() - (sync_interval_hours * INTERVAL '1 hour')
         )`
    );

    const clubs = dueRes.rows || [];
    const results: Array<Record<string, any>> = [];

    for (const row of clubs) {
      const clubId = Number(row.club_id);
      try {
        const res = await syncClubFromLangame(clubId, { trigger: "cron" });
        results.push({
          clubId,
          status: "ok",
          guestsSynced: res.guestsSynced,
          packagesSynced: res.packagesSynced,
          bookingsSynced: res.bookingsSynced,
          aiKnowledgeUpdated: res.aiKnowledgeUpdated,
          durationMs: res.durationMs,
        });
      } catch (err: any) {
        console.error(`LANGAME cron sync error for club ${clubId}:`, err);
        results.push({
          clubId,
          status: "error",
          error: err?.message || "Unknown error",
        });
      }
    }

    return NextResponse.json({
      success: true,
      dueClubsCount: clubs.length,
      results,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("LANGAME cron route error:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Internal error" },
      { status: 500 }
    );
  }
}
