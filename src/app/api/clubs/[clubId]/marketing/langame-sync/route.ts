import { NextResponse } from "next/server";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { syncClubFromLangame } from "@/lib/langame-mcp";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);

    const body = await request.json().catch(() => ({}));
    const result = await syncClubFromLangame(clubId, {
      force: Boolean(body?.force),
      trigger: "manual",
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("Manual LANGAME marketing sync error:", error);
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { ok: false, error: error?.message || "Ошибка синхронизации LANGAME" },
      { status }
    );
  }
}
