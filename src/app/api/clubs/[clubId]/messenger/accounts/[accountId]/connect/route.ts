import { NextResponse } from "next/server";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string; accountId: string }> }
) {
  try {
    const { clubId, accountId } = await params;
    await requireClubApiAccess(clubId);
    const body = await request.json().catch(() => ({}));
    const updated = await dashChatFetch(
      clubId,
      `/api/accounts/${encodeURIComponent(accountId)}/connect`,
      { method: "POST", body }
    );
    return NextResponse.json(updated);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось запустить подключение" },
      { status: code }
    );
  }
}
