import { NextResponse } from "next/server";
import { query } from "@/db";
import {
  ChatAccessError,
  getChatMemberContext,
  getClubChatMembers,
  hydrateMessages,
  publishChatEvent,
} from "@/lib/chat-server";

export async function PATCH(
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
    const msgRes = await query(
      `SELECT m.*, u.full_name AS sender_name
       FROM chat_messages m
       LEFT JOIN users u ON u.id = m.sender_id
       WHERE m.id = $1 AND m.club_id = $2 AND m.deleted_at IS NULL`,
      [messageId, ctx.clubId]
    );
    const msg = msgRes.rows[0];
    if (!msg) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    const payload = await request.json().catch(() => null);
    let updatedRow = msg;

    if (typeof payload?.isPinned === "boolean") {
      if (!ctx.isManager) {
        return NextResponse.json(
          { error: "Закреплять сообщения могут только владелец и управляющий" },
          { status: 403 }
        );
      }
      const pinRes = await query(
        `UPDATE chat_messages SET is_pinned = $1 WHERE id = $2 RETURNING *`,
        [payload.isPinned, messageId]
      );
      updatedRow = { ...pinRes.rows[0], sender_name: msg.sender_name };
    }

    if (typeof payload?.body === "string") {
      if (msg.sender_id !== ctx.userId) {
        return NextResponse.json(
          { error: "Редактировать можно только свои сообщения" },
          { status: 403 }
        );
      }
      const nextBody = payload.body.trim().slice(0, 4000);
      if (!nextBody && (!Array.isArray(msg.attachments) || msg.attachments.length === 0)) {
        return NextResponse.json({ error: "Сообщение не может быть пустым" }, { status: 400 });
      }
      const editRes = await query(
        `UPDATE chat_messages SET body = $1, edited_at = NOW() WHERE id = $2 RETURNING *`,
        [nextBody, messageId]
      );
      updatedRow = { ...editRes.rows[0], sender_name: msg.sender_name };
    }

    const members = await getClubChatMembers(ctx.clubId);
    const [hydrated] = await hydrateMessages([updatedRow], ctx.userId, members);

    publishChatEvent(ctx.clubId, {
      type: "message:updated",
      topicId: Number(msg.topic_id),
      message: hydrated,
    });

    return NextResponse.json({ message: hydrated });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[PATCH chat/messages/[messageId]] Error:", err);
    return NextResponse.json({ error: "Failed to update message" }, { status: 500 });
  }
}

export async function DELETE(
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
      `SELECT id, topic_id, sender_id FROM chat_messages WHERE id = $1 AND club_id = $2 AND deleted_at IS NULL`,
      [messageId, ctx.clubId]
    );
    const msg = msgRes.rows[0];
    if (!msg) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    if (msg.sender_id !== ctx.userId && !ctx.isManager) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await query(
      `UPDATE chat_messages SET deleted_at = NOW(), is_pinned = FALSE WHERE id = $1`,
      [messageId]
    );

    publishChatEvent(ctx.clubId, {
      type: "message:deleted",
      topicId: Number(msg.topic_id),
      messageId,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[DELETE chat/messages/[messageId]] Error:", err);
    return NextResponse.json({ error: "Failed to delete message" }, { status: 500 });
  }
}
