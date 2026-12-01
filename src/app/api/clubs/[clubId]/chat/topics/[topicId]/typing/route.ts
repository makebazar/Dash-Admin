import { NextResponse } from "next/server";
import { ChatAccessError, getChatMemberContext, publishChatEvent } from "@/lib/chat-server";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string; topicId: string }> }
) {
  try {
    const { clubId, topicId: topicIdRaw } = await params;
    const topicId = Number(topicIdRaw);
    if (!Number.isInteger(topicId) || topicId <= 0) {
      return NextResponse.json({ error: "Invalid topicId" }, { status: 400 });
    }

    const ctx = await getChatMemberContext(clubId);
    const body = await request.json().catch(() => ({}));
    const isTyping = body?.isTyping !== false;

    publishChatEvent(ctx.clubId, {
      type: "typing",
      topicId,
      userId: ctx.userId,
      fullName: ctx.fullName,
      isTyping,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Failed to broadcast typing" }, { status: 500 });
  }
}
