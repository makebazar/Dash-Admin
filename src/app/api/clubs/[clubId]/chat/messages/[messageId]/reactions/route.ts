import { NextResponse } from "next/server";
import { query } from "@/db";
import { ChatAccessError, getChatMemberContext, publishChatEvent } from "@/lib/chat-server";
import type { ChatReactionGroup } from "@/lib/chat-types";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string; messageId: string }> }
) {
  try {
    const { clubId, messageId: messageIdRaw } = await params;
    const messageId = Number(messageIdRaw);
    if (!Number.isInteger(messageId) || messageId <= 0) {
      return NextResponse.json({ error: "Invalid messageId" }, { status: 400 });
    }

    const ctx = await getChatMemberContext(clubId);
    const body = await request.json().catch(() => null);
    const emoji = typeof body?.emoji === "string" ? body.emoji.trim().slice(0, 16) : "";
    if (!emoji) {
      return NextResponse.json({ error: "Emoji required" }, { status: 400 });
    }

    const msgRes = await query(
      `SELECT id, topic_id FROM chat_messages WHERE id = $1 AND club_id = $2 AND deleted_at IS NULL`,
      [messageId, ctx.clubId]
    );
    const msg = msgRes.rows[0];
    if (!msg) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    const existing = await query(
      `SELECT 1 FROM chat_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`,
      [messageId, ctx.userId, emoji]
    );

    if ((existing.rowCount || 0) > 0) {
      await query(
        `DELETE FROM chat_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`,
        [messageId, ctx.userId, emoji]
      );
    } else {
      await query(
        `INSERT INTO chat_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [messageId, ctx.userId, emoji]
      );
    }

    const allRes = await query(
      `SELECT r.user_id, r.emoji, COALESCE(u.full_name, 'Пользователь') AS full_name
       FROM chat_reactions r
       LEFT JOIN users u ON u.id = r.user_id
       WHERE r.message_id = $1
       ORDER BY r.created_at ASC`,
      [messageId]
    );

    const grouped = new Map<string, { count: number; reactedByMe: boolean; userNames: string[] }>();
    for (const r of allRes.rows) {
      const entry = grouped.get(r.emoji) || { count: 0, reactedByMe: false, userNames: [] };
      entry.count += 1;
      if (r.user_id === ctx.userId) entry.reactedByMe = true;
      entry.userNames.push(r.full_name);
      grouped.set(r.emoji, entry);
    }

    const reactions: ChatReactionGroup[] = Array.from(grouped.entries()).map(([em, info]) => ({
      emoji: em,
      ...info,
    }));

    publishChatEvent(ctx.clubId, {
      type: "reaction:updated",
      topicId: Number(msg.topic_id),
      messageId,
      reactions: reactions.map((r) => ({ ...r, reactedByMe: false })),
    });

    return NextResponse.json({ reactions });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST chat/reactions] Error:", err);
    return NextResponse.json({ error: "Failed to toggle reaction" }, { status: 500 });
  }
}
