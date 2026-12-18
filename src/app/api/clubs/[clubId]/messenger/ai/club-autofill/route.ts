import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubApiAccess } from "@/lib/club-api-access";

export const dynamic = "force-dynamic";

/**
 * Pulls real club data from DashAdmin (club name, address, zones/workstations, tournaments)
 * for 1-click AI knowledge base autofill. Explicitly excludes promo and internal KB articles.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);

    const clubRes = await query("SELECT name, address FROM clubs WHERE id = $1", [clubId]);
    const club = clubRes.rows[0] || {};

    // Zones & workstation counts from club_workstations
    const wsRes = await query(
      `SELECT COALESCE(NULLIF(TRIM(zone), ''), 'Основной зал') as zone,
              COUNT(*)::int as cnt,
              STRING_AGG(name, ', ' ORDER BY name) as seats
       FROM club_workstations
       WHERE club_id = $1
       GROUP BY COALESCE(NULLIF(TRIM(zone), ''), 'Основной зал')
       ORDER BY cnt DESC`,
      [clubId]
    ).catch(() => ({ rows: [] as any[] }));

    const zonesLines: string[] = [];
    let totalSeats = 0;
    for (const row of wsRes.rows || []) {
      totalSeats += Number(row.cnt || 0);
      zonesLines.push(`- ${row.zone}: ${row.cnt} мест`);
    }
    const zonesText =
      zonesLines.length > 0
        ? `Всего игровых мест в клубе: ${totalSeats}\n${zonesLines.join("\n")}`
        : "";

    // Tournaments (best-effort, excluding promo and kb)
    let tournamentsText = "";
    try {
      const tRes = await query(
        `SELECT name, discipline, start_date, prize_pool, status
         FROM tournaments
         WHERE club_id = $1 AND status IN ('upcoming', 'registration', 'active', 'open')
         ORDER BY start_date ASC NULLS LAST
         LIMIT 5`,
        [clubId]
      );
      if (tRes.rows.length > 0) {
        tournamentsText = tRes.rows
          .map((t: any) => {
            const dt = t.start_date
              ? new Date(t.start_date).toLocaleDateString("ru-RU")
              : "";
            const prize = t.prize_pool ? ` · Призовой фонд: ${t.prize_pool}` : "";
            return `- ${t.name}${t.discipline ? ` (${t.discipline})` : ""}${dt ? ` · ${dt}` : ""}${prize}`;
          })
          .join("\n");
      }
    } catch {
      // tournaments table schema may vary; skip silently
    }

    const aboutLines: string[] = [];
    if (club.name) aboutLines.push(`Клуб: ${club.name}`);
    if (club.address) aboutLines.push(`Адрес: ${club.address}`);

    return NextResponse.json({
      clubName: club.name || "",
      address: club.address || "",
      aboutText: aboutLines.join("\n"),
      zonesText,
      tournamentsText,
    });
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось подтянуть данные клуба" },
      { status: code }
    );
  }
}
