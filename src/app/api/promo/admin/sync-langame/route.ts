import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { enqueueLangamePromoSync } from "@/lib/promo-langame-sync";
import { requireClubApiAccess } from "@/lib/club-api-access";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const userId = (await cookies()).get("session_user_id")?.value;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const url = new URL(request.url);
    const clubId = body.clubId || url.searchParams.get("clubId");
    const clubIdInt = parseInt(String(clubId), 10);
    if (isNaN(clubIdInt)) {
      return NextResponse.json({ error: "Invalid club ID" }, { status: 400 });
    }

    await requireClubApiAccess(String(clubIdInt));

    const result = await enqueueLangamePromoSync(clubIdInt, {
      force: true,
      lookbackHours: Number(body.lookbackHours) || 48,
    });

    return NextResponse.json({
      success: result.synced,
      processedCount: result.processedCount,
      totalTicketsAwarded: result.totalTicketsAwarded,
      lastSyncedAt: result.lastSyncedAt,
      message: result.message,
    });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Ошибка синхронизации LANGAME Промо" },
      { status }
    );
  }
}
