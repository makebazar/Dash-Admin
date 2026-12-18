import { NextResponse } from "next/server";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ clubId: string; conversationId: string }> }
) {
  try {
    const { clubId, conversationId } = await params;
    await getChatMemberContext(clubId);
    const data = await dashChatFetch(
      clubId,
      `/api/conversations/${encodeURIComponent(conversationId)}/ai-suggest`,
      { method: "POST" }
    );
    return NextResponse.json(data);
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось сгенерировать подсказку AI" },
      { status: code }
    );
  }
}
