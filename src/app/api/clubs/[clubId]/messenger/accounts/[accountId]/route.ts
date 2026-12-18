import { NextResponse } from "next/server";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ clubId: string; accountId: string }> }
) {
  try {
    const { clubId, accountId } = await params;
    await requireClubApiAccess(clubId);
    const body = await request.json().catch(() => ({}));
    const updated = await dashChatFetch(clubId, `/api/accounts/${encodeURIComponent(accountId)}`, {
      method: "PATCH",
      body,
    });
    return NextResponse.json(updated);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось обновить аккаунт" },
      { status: code }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ clubId: string; accountId: string }> }
) {
  try {
    const { clubId, accountId } = await params;
    await requireClubApiAccess(clubId);
    const res = await dashChatFetch(clubId, `/api/accounts/${encodeURIComponent(accountId)}`, {
      method: "DELETE",
    });
    return NextResponse.json(res);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось удалить аккаунт" },
      { status: code }
    );
  }
}
