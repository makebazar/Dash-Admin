import { NextResponse } from "next/server";
import { requireModuleAccess } from "@/lib/club-api-access";
import { syncLangameActiveShift } from "@/lib/langame-shift-sync";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const { clubId } = await params;
    await requireModuleAccess(clubId, "shifts", "view");

    const clubIdInt = parseInt(clubId, 10);
    if (!Number.isFinite(clubIdInt)) {
      return NextResponse.json({ error: "Invalid clubId" }, { status: 400 });
    }

    const result = await syncLangameActiveShift(clubIdInt);
    return NextResponse.json(result);
  } catch (error: any) {
    const status = error?.status || 500;
    console.error("LANGAME Shift Sync POST Error:", error);
    return NextResponse.json(
      { error: error?.message || "Ошибка синхронизации с LANGAME" },
      { status },
    );
  }
}
