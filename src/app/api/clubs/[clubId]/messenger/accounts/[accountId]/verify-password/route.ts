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
    const res = await dashChatFetch(
      clubId,
      `/api/accounts/${encodeURIComponent(accountId)}/verify-password`,
      { method: "POST", body }
    );
    return NextResponse.json(res);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось отправить пароль 2FA" },
      { status: code }
    );
  }
}
