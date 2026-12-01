import { NextResponse } from "next/server";
import { query } from "@/db";
import {
  canMemberAccessTopic,
  ChatAccessError,
  getChatMemberContext,
  publishChatEvent,
} from "@/lib/chat-server";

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
    const topicRes = await query(
      `SELECT id, kind, dm_user_a, dm_user_b, allowed_roles FROM chat_topics WHERE id = $1 AND club_id = $2`,
      [topicId, ctx.clubId]
    );
    const topic = topicRes.rows[0];
    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }
    if (!canMemberAccessTopic(topic, ctx)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    let lastReadMessageId = Number(body?.messageId || 0);
    if (!Number.isInteger(lastReadMessageId) || lastReadMessageId <= 0) {
      const maxRes = await query(
        `SELECT COALESCE(MAX(id), 0) AS max_id FROM chat_messages WHERE topic_id = $1 AND deleted_at IS NULL`,
        [topicId]
      );
      lastReadMessageId = Number(maxRes.rows[0]?.max_id || 0);
    }

    if (lastReadMessageId > 0) {
      await query(
        `INSERT INTO chat_read_states (topic_id, user_id, last_read_message_id, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (topic_id, user_id)
         DO UPDATE SET
           last_read_message_id = GREATEST(chat_read_states.last_read_message_id, EXCLUDED.last_read_message_id),
           updated_at = NOW()`,
        [topicId, ctx.userId, lastReadMessageId]
      );

      publishChatEvent(ctx.clubId, {
        type: "read:updated",
        topicId,
        userId: ctx.userId,
        fullName: ctx.fullName,
        lastReadMessageId,
      });
    }

    return NextResponse.json({ success: true, lastReadMessageId });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST chat/read] Error:", err);
    return NextResponse.json({ error: "Failed to mark topic read" }, { status: 500 });
  }
}
