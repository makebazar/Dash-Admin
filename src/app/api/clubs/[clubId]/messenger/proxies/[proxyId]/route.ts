import { NextResponse } from "next/server";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ clubId: string; proxyId: string }> }
) {
  try {
    const { clubId, proxyId } = await params;
    await requireClubApiAccess(clubId);
    const data = await dashChatFetch(
      clubId,
      `/api/proxies/${encodeURIComponent(proxyId)}`,
      { method: "DELETE" }
    );
    return NextResponse.json(data);
  } catch (error: any) {
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось удалить прокси" },
      { status: code }
    );
  }
}
