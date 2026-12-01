import { NextResponse } from "next/server";
import { query } from "@/db";
import { ChatAccessError, getChatMemberContext, publishChatEvent } from "@/lib/chat-server";
import type { ChatAckUser } from "@/lib/chat-types";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ clubId: string; messageId: string }> }
) {
  try {
    const { clubId, messageId: messageIdRaw } = await params;
    const messageId = Number(messageIdRaw);
    if (!Number.isInteger(messageId) || messageId <= 0) {
      return NextResponse.json({ error: "Invalid messageId" }, { status: 400 });
    }

    const ctx = await getChatMemberContext(clubId);
    const msgRes = await query(
      `SELECT id, topic_id, requires_ack FROM chat_messages WHERE id = $1 AND club_id = $2 AND deleted_at IS NULL`,
      [messageId, ctx.clubId]
    );
    const msg = msgRes.rows[0];
    if (!msg) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    await query(
      `INSERT INTO chat_acknowledgements (message_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (message_id, user_id) DO NOTHING`,
      [messageId, ctx.userId]
    );

    const acksRes = await query(
      `SELECT a.user_id, a.acknowledged_at, COALESCE(u.full_name, 'Пользователь') AS full_name
       FROM chat_acknowledgements a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE a.message_id = $1
       ORDER BY a.acknowledged_at ASC`,
      [messageId]
    );

    const ackUsers: ChatAckUser[] = acksRes.rows.map((r: any) => ({
      userId: r.user_id,
      fullName: r.full_name,
      acknowledgedAt: new Date(r.acknowledged_at).toISOString(),
    }));

    publishChatEvent(ctx.clubId, {
      type: "ack:updated",
      topicId: Number(msg.topic_id),
      messageId,
      ackUsers,
    });

    return NextResponse.json({ ackUsers, acknowledgedByMe: true });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST chat/ack] Error:", err);
    return NextResponse.json({ error: "Failed to acknowledge message" }, { status: 500 });
  }
}
