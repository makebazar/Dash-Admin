import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { query } from "@/db";
import { getClubLangameSettings } from "@/lib/marketing-db";
import {
  fetchPriceMatrixFromLangame,
  getCachedPriceMatrixForClub,
} from "@/lib/langame-mcp";

export const dynamic = "force-dynamic";

async function assertClubMember(clubId: number, userId: string): Promise<boolean> {
  const res = await query(
    `SELECT 1 FROM clubs WHERE id = $1 AND owner_id::text = $2::text
     UNION ALL
     SELECT 1 FROM club_employees WHERE club_id = $1 AND user_id::text = $2::text
     LIMIT 1`,
    [clubId, userId]
  );
  return (res.rowCount || 0) > 0;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const clubIdNum = Number(clubId);
    if (!Number.isFinite(clubIdNum)) {
      return NextResponse.json({ error: "Invalid club ID" }, { status: 400 });
    }

    const userId = (await cookies()).get("session_user_id")?.value;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const isMember = await assertClubMember(clubIdNum, userId);
    if (!isMember) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const url = new URL(request.url);
    const refresh = url.searchParams.get("refresh") === "1";

    const [settings, clubRes] = await Promise.all([
      getClubLangameSettings(clubIdNum),
      query(`SELECT timezone, name FROM clubs WHERE id = $1`, [clubIdNum]),
    ]);

    const timezone = clubRes.rows[0]?.timezone || "Europe/Moscow";
    const clubName = clubRes.rows[0]?.name || "";
    const configured = Boolean(settings.mcpUrl && settings.bearerToken);

    if (!configured || !settings.priceCalcEnabled) {
      return NextResponse.json({
        configured,
        enabled: settings.priceCalcEnabled,
        timezone,
        clubName,
        matrix: null,
        updatedAt: null,
      });
    }

    if (refresh) {
      const { matrix } = await fetchPriceMatrixFromLangame(clubIdNum, true);
      return NextResponse.json({
        configured: true,
        enabled: true,
        timezone,
        clubName,
        matrix,
        updatedAt: matrix.fetchedAt,
        refreshed: true,
      });
    }

    const cached = await getCachedPriceMatrixForClub(clubIdNum);
    if (cached.matrix) {
      return NextResponse.json({
        configured: true,
        enabled: true,
        timezone,
        clubName,
        matrix: cached.matrix,
        updatedAt: cached.updatedAt || cached.matrix.fetchedAt,
        refreshed: false,
      });
    }

    // First-time load when cache is empty: fetch live and cache
    const { matrix } = await fetchPriceMatrixFromLangame(clubIdNum, true);
    return NextResponse.json({
      configured: true,
      enabled: true,
      timezone,
      clubName,
      matrix,
      updatedAt: matrix.fetchedAt,
      refreshed: true,
    });
  } catch (error: any) {
    console.error("[GET /api/clubs/[clubId]/price-matrix error]:", error);
    return NextResponse.json(
      { error: error?.message || "Не удалось загрузить прайс-лист" },
      { status: 500 }
    );
  }
}
