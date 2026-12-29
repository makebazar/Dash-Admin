import { NextResponse } from "next/server";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { dashChatFetch, getOrProvisionClubDashChat } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await getChatMemberContext(clubId);

    const [tokenData, cfg] = await Promise.all([
      dashChatFetch<{ token: string; workspaceId: string }>(
        clubId,
        "/api/integration/socket-token",
        { method: "POST" }
      ),
      getOrProvisionClubDashChat(clubId),
    ]);

    const publicUrl = (
      process.env.NEXT_PUBLIC_DASHCHAT_API_URL ||
      cfg.apiUrl ||
      ""
    ).replace(/\/+$/, "");

    return NextResponse.json({
      token: tokenData.token,
      workspaceId: tokenData.workspaceId,
      wsUrl: publicUrl,
    });
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось получить Socket.IO токен" },
      { status: code }
    );
  }
}
