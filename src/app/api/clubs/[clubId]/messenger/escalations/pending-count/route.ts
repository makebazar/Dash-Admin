import { NextResponse } from "next/server";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await getChatMemberContext(clubId);
    const data = await dashChatFetch<{ pendingCount: number }>(
      clubId,
      "/api/ai/escalations/pending-count"
    );
    return NextResponse.json(data);
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось получить счётчик уточнений" },
      { status: code }
    );
  }
}
