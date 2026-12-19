import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { query } from "@/db";
import { isPromoSessionValid } from "@/lib/promo-session";
import { isClubAutoPromoAccrualEnabled } from "@/lib/marketing-db";
import { enqueueLangamePromoSync } from "@/lib/promo-langame-sync";
import { normalizePhone } from "@/lib/phone-utils";

export const dynamic = "force-dynamic";

/**
 * Player-initiated "Проверить начисления" button endpoint.
 * Uses coalesced background queue for LANGAME (or on-demand SmartShell sync)
 * so concurrent player clicks share a single billing request.
 */
export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const playerId = cookieStore.get("promo_player_id")?.value;
    const activeClubId = cookieStore.get("promo_active_club_id")?.value;
    const isFromAgent = request.headers.get("x-dashfrag-agent") === "1";

    if (!playerId || !activeClubId || !isPromoSessionValid(cookieStore, playerId, isFromAgent)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const clubIdNum = Number(activeClubId);
    if (!Number.isFinite(clubIdNum)) {
      return NextResponse.json({ error: "Invalid club" }, { status: 400 });
    }

    const playerRes = await query(
      `SELECT phone_number FROM promo_players WHERE id = $1::uuid LIMIT 1`,
      [playerId]
    );
    const playerPhone = normalizePhone(playerRes.rows[0]?.phone_number || "");

    const autoInfo = await isClubAutoPromoAccrualEnabled(clubIdNum);

    let newTicketsForPlayer = 0;
    let status: "synced" | "queued" | "fresh" | "disabled" = "disabled";
    let message = "Автоматическая синхронизация не подключена в этом клубе";
    let lastSyncedAt: string | null = null;

    if (autoInfo.enabled && autoInfo.source === "langame") {
      const res = await enqueueLangamePromoSync(clubIdNum, { lookbackHours: 48 });
      lastSyncedAt = res.lastSyncedAt;
      newTicketsForPlayer = playerPhone ? Number(res.ticketsByPhone[playerPhone] || 0) : 0;
      status = res.cached ? "fresh" : res.queued ? "queued" : "synced";
      if (newTicketsForPlayer > 0) {
        message = `Начислено +${newTicketsForPlayer} билет(ов)!`;
      } else if (res.cached) {
        message = "Баланс только что обновлялся, новых покупок пока нет";
      } else {
        message = "Проверено: новых покупок пока нет";
      }
    } else if (autoInfo.enabled && autoInfo.source === "smartshell" && playerPhone) {
      const { syncClientRecentPaymentsOnDemand } = await import("@/lib/promo-smartshell-sync");
      await syncClientRecentPaymentsOnDemand(activeClubId, playerPhone);
      status = "synced";
      lastSyncedAt = new Date().toISOString();
      message = "Баланс проверен и обновлён";
    }

    // Always return fresh available ticket count
    const ticketsRes = await query(
      `SELECT COUNT(*)::int AS count
       FROM promo_tickets
       WHERE player_id = $1::uuid AND club_id = $2::int
         AND status = 'available' AND (expires_at IS NULL OR expires_at > NOW())`,
      [playerId, clubIdNum]
    );

    return NextResponse.json({
      ok: true,
      status,
      source: autoInfo.source,
      newTicketsForPlayer,
      tickets: ticketsRes.rows[0]?.count || 0,
      lastSyncedAt,
      message,
    });
  } catch (error: any) {
    console.error("[POST /api/promo/player/check-accruals error]:", error);
    return NextResponse.json(
      { ok: false, error: error?.message || "Не удалось проверить начисления, попробуйте чуть позже" },
      { status: 500 }
    );
  }
}
