import { NextResponse } from "next/server";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string; accountId: string }> }
) {
  try {
    const { clubId, accountId } = await params;
    await requireClubApiAccess(clubId);
    const data = await dashChatFetch(
      clubId,
      `/api/accounts/${encodeURIComponent(accountId)}/profile`
    );
    return NextResponse.json(data);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось запросить профиль аккаунта" },
      { status: code }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string; accountId: string }> }
) {
  try {
    const { clubId, accountId } = await params;
    await requireClubApiAccess(clubId);
    const body = await request.json().catch(() => ({}));
    const data = await dashChatFetch(
      clubId,
      `/api/accounts/${encodeURIComponent(accountId)}/profile`,
      { method: "POST", body }
    );
    return NextResponse.json(data);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось обновить профиль аккаунта" },
      { status: code }
    );
  }
}
