import { NextResponse } from "next/server";
import { query } from "@/db";
import { ChatAccessError, getChatMemberContext, publishChatEvent } from "@/lib/chat-server";

export const dynamic = "force-dynamic";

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

    if (isTyping) {
      await query(
        `INSERT INTO chat_typing_states (topic_id, user_id, full_name, expires_at)
         VALUES ($1, $2, $3, NOW() + INTERVAL '5 seconds')
         ON CONFLICT (topic_id, user_id)
         DO UPDATE SET full_name = EXCLUDED.full_name, expires_at = EXCLUDED.expires_at`,
        [topicId, ctx.userId, ctx.fullName]
      );
    } else {
      await query(
        `DELETE FROM chat_typing_states WHERE topic_id = $1 AND user_id = $2`,
        [topicId, ctx.userId]
      );
    }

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
