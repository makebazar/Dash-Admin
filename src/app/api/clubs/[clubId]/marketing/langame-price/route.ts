import { NextResponse } from "next/server";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { fetchRawPriceTextFromLangame } from "@/lib/langame-mcp";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    const data = await fetchRawPriceTextFromLangame(clubId);
    return NextResponse.json({ ok: true, ...data });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 400;
    return NextResponse.json(
      { ok: false, error: error?.message || "Не удалось загрузить прайс из LANGAME" },
      { status }
    );
  }
}
