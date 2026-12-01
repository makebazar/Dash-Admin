import { NextResponse } from "next/server";
import { query } from "@/db";
import {
  canMemberAccessTopic,
  ChatAccessError,
  getChatMemberContext,
  getClubChatMembers,
  hydrateMessages,
  notifyClubChatPush,
  publishChatEvent,
} from "@/lib/chat-server";
import type { ChatAckUser, ChatAttachment, ChatMessageMetadata, ChatReactionGroup } from "@/lib/chat-types";

export const dynamic = "force-dynamic";

export async function GET(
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
      `SELECT * FROM chat_topics WHERE id = $1 AND club_id = $2`,
      [topicId, ctx.clubId]
    );
    const topic = topicRes.rows[0];
    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }
    if (!canMemberAccessTopic(topic, ctx)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const beforeId = Number(searchParams.get("beforeId") || 0);
    const afterId = Number(searchParams.get("afterId") || 0);
    const limit = Math.min(Math.max(Number(searchParams.get("limit") || 50), 10), 100);

    const members = await getClubChatMembers(ctx.clubId);

    const [messagesRes, pinnedRes, readReceiptsRes, typingRes] = await Promise.all([
      afterId > 0
        ? query(
            `SELECT m.*, u.full_name AS sender_name
             FROM chat_messages m
             LEFT JOIN users u ON u.id = m.sender_id
             WHERE m.topic_id = $1 AND m.deleted_at IS NULL AND m.id > $2
             ORDER BY m.id ASC
             LIMIT $3`,
            [topicId, afterId, limit]
          )
        : beforeId > 0
          ? query(
              `SELECT m.*, u.full_name AS sender_name
               FROM chat_messages m
               LEFT JOIN users u ON u.id = m.sender_id
               WHERE m.topic_id = $1 AND m.deleted_at IS NULL AND m.id < $2
               ORDER BY m.id DESC
               LIMIT $3`,
              [topicId, beforeId, limit]
            )
          : query(
              `SELECT m.*, u.full_name AS sender_name
               FROM chat_messages m
               LEFT JOIN users u ON u.id = m.sender_id
               WHERE m.topic_id = $1 AND m.deleted_at IS NULL
               ORDER BY m.id DESC
               LIMIT $2`,
              [topicId, limit]
            ),
      query(
        `SELECT m.*, u.full_name AS sender_name
         FROM chat_messages m
         LEFT JOIN users u ON u.id = m.sender_id
         WHERE m.topic_id = $1 AND m.deleted_at IS NULL AND m.is_pinned = TRUE
         ORDER BY m.id DESC
         LIMIT 5`,
        [topicId]
      ),
      query(
        `SELECT rs.user_id, rs.last_read_message_id, rs.updated_at, COALESCE(u.full_name, 'Пользователь') AS full_name
         FROM chat_read_states rs
         LEFT JOIN users u ON u.id = rs.user_id
         WHERE rs.topic_id = $1 AND rs.last_read_message_id > 0`,
        [topicId]
      ),
      query(
        `SELECT user_id, full_name
         FROM chat_typing_states
         WHERE topic_id = $1 AND user_id <> $2 AND expires_at > NOW()`,
        [topicId, ctx.userId]
      ),
    ]);

    const orderedRows = afterId > 0 ? messagesRes.rows : [...messagesRes.rows].reverse();
    const [messages, pinnedMessages] = await Promise.all([
      hydrateMessages(orderedRows, ctx.userId, members),
      hydrateMessages(pinnedRes.rows, ctx.userId, members),
    ]);

    const readReceipts = readReceiptsRes.rows.map((r: any) => ({
      userId: r.user_id,
      fullName: r.full_name,
      lastReadMessageId: Number(r.last_read_message_id),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));

    const typingUsers = typingRes.rows.map((r: any) => ({
      userId: r.user_id,
      fullName: r.full_name,
    }));

    // For incremental sync (polling), also return up-to-date acks & reactions for recent messages
    let acksByMessage: Record<string, ChatAckUser[]> | undefined;
    let reactionsByMessage: Record<string, ChatReactionGroup[]> | undefined;

    if (afterId > 0) {
      const [acksRes, reactionsRes] = await Promise.all([
        query(
          `SELECT a.message_id, a.user_id, a.acknowledged_at, COALESCE(u.full_name, 'Пользователь') AS full_name
           FROM chat_acknowledgements a
           LEFT JOIN users u ON u.id = a.user_id
           WHERE a.message_id IN (
             SELECT id FROM chat_messages
             WHERE topic_id = $1 AND deleted_at IS NULL AND requires_ack = TRUE
             ORDER BY id DESC
             LIMIT 60
           )
           ORDER BY a.acknowledged_at ASC`,
          [topicId]
        ),
        query(
          `SELECT r.message_id, r.emoji, r.user_id, COALESCE(u.full_name, 'Пользователь') AS full_name
           FROM chat_reactions r
           LEFT JOIN users u ON u.id = r.user_id
           WHERE r.message_id IN (
             SELECT id FROM chat_messages
             WHERE topic_id = $1 AND deleted_at IS NULL
             ORDER BY id DESC
             LIMIT 60
           )
           ORDER BY r.created_at ASC`,
          [topicId]
        ),
      ]);

      acksByMessage = {};
      for (const r of acksRes.rows) {
        const mid = String(r.message_id);
        if (!acksByMessage[mid]) acksByMessage[mid] = [];
        acksByMessage[mid].push({
          userId: r.user_id,
          fullName: r.full_name,
          acknowledgedAt: new Date(r.acknowledged_at).toISOString(),
        });
      }

      reactionsByMessage = {};
      const byMsgEmoji = new Map<string, Map<string, ChatReactionGroup>>();
      for (const r of reactionsRes.rows) {
        const mid = String(r.message_id);
        if (!byMsgEmoji.has(mid)) byMsgEmoji.set(mid, new Map());
        const emojiMap = byMsgEmoji.get(mid)!;
        const existing = emojiMap.get(r.emoji);
        if (existing) {
          existing.count += 1;
          existing.userNames.push(r.full_name);
          if (r.user_id === ctx.userId) existing.reactedByMe = true;
        } else {
          emojiMap.set(r.emoji, {
            emoji: r.emoji,
            count: 1,
            reactedByMe: r.user_id === ctx.userId,
            userNames: [r.full_name],
          });
        }
      }
      for (const [mid, emojiMap] of byMsgEmoji.entries()) {
        reactionsByMessage[mid] = Array.from(emojiMap.values());
      }
    }

    return NextResponse.json({
      messages,
      pinnedMessages,
      readReceipts,
      typingUsers,
      acksByMessage,
      reactionsByMessage,
      hasMore: messagesRes.rows.length === limit,
    });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[GET chat/messages] Error:", err);
    return NextResponse.json({ error: "Failed to load messages" }, { status: 500 });
  }
}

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
      `SELECT * FROM chat_topics WHERE id = $1 AND club_id = $2`,
      [topicId, ctx.clubId]
    );
    const topic = topicRes.rows[0];
    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }
    if (!canMemberAccessTopic(topic, ctx)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (topic.is_closed && !ctx.isManager) {
      return NextResponse.json({ error: "Тема закрыта для новых сообщений" }, { status: 403 });
    }

    const payload = await request.json().catch(() => null);
    const bodyText = typeof payload?.body === "string" ? payload.body.trim().slice(0, 4000) : "";
    const rawAttachments = Array.isArray(payload?.attachments) ? payload.attachments : [];
    const attachments: ChatAttachment[] = rawAttachments
      .filter(
        (a: any) =>
          a &&
          typeof a.url === "string" &&
          ["image", "file", "voice"].includes(a.type)
      )
      .slice(0, 10)
      .map((a: any) => ({
        type: a.type,
        url: a.url,
        name: typeof a.name === "string" ? a.name.slice(0, 200) : "Файл",
        mimeType: typeof a.mimeType === "string" ? a.mimeType : "application/octet-stream",
        size: typeof a.size === "number" ? a.size : undefined,
        durationSec: typeof a.durationSec === "number" ? a.durationSec : undefined,
        waveform: Array.isArray(a.waveform) ? a.waveform.slice(0, 48) : undefined,
      }));

    if (!bodyText && attachments.length === 0) {
      return NextResponse.json({ error: "Сообщение не может быть пустым" }, { status: 400 });
    }

    const replyToId =
      Number.isInteger(Number(payload?.replyToId)) && Number(payload?.replyToId) > 0
        ? Number(payload.replyToId)
        : null;
    const forwardedFromId =
      Number.isInteger(Number(payload?.forwardedFromId)) && Number(payload?.forwardedFromId) > 0
        ? Number(payload.forwardedFromId)
        : null;
    const requiresAck = Boolean(payload?.requiresAck && ctx.isManager);

    const metadata: ChatMessageMetadata = {};
    if (Array.isArray(payload?.mentions)) {
      metadata.mentions = payload.mentions.filter((m: unknown) => typeof m === "string").slice(0, 50);
    }
    if (requiresAck && Array.isArray(payload?.ackTargetUserIds)) {
      const targets = payload.ackTargetUserIds
        .filter((id: unknown) => typeof id === "string" && id.trim().length > 0)
        .slice(0, 100);
      if (targets.length > 0) {
        metadata.ackTargetUserIds = targets;
      }
    }
    if (bodyText.includes("@все") || bodyText.includes("@all") || payload?.mentionAll) {
      metadata.mentionAll = true;
    }

    if (forwardedFromId) {
      const originRes = await query(
        `SELECT m.id, t.title AS topic_title, COALESCE(u.full_name, 'DashAdmin') AS sender_name
         FROM chat_messages m
         JOIN chat_topics t ON t.id = m.topic_id
         LEFT JOIN users u ON u.id = m.sender_id
         WHERE m.id = $1 AND m.club_id = $2`,
        [forwardedFromId, ctx.clubId]
      );
      if (originRes.rows[0]) {
        metadata.forwardedFromTopicTitle = originRes.rows[0].topic_title;
        metadata.forwardedFromSenderName = originRes.rows[0].sender_name;
      }
    }

    const insertedRes = await query(
      `INSERT INTO chat_messages (
         topic_id, club_id, sender_id, message_type, body, attachments, metadata,
         reply_to_id, forwarded_from_id, requires_ack
       )
       VALUES ($1, $2, $3, 'text', $4, $5::jsonb, $6::jsonb, $7, $8, $9)
       RETURNING *`,
      [
        topicId,
        ctx.clubId,
        ctx.userId,
        bodyText,
        JSON.stringify(attachments),
        JSON.stringify(metadata),
        replyToId,
        forwardedFromId,
        requiresAck,
      ]
    );

    const inserted = insertedRes.rows[0];
    const messageId = Number(inserted.id);

    await Promise.all([
      query(
        `UPDATE chat_topics SET last_message_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [topicId]
      ),
      query(
        `INSERT INTO chat_read_states (topic_id, user_id, last_read_message_id, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (topic_id, user_id)
         DO UPDATE SET
           last_read_message_id = GREATEST(chat_read_states.last_read_message_id, EXCLUDED.last_read_message_id),
           updated_at = NOW()`,
        [topicId, ctx.userId, messageId]
      ),
      query(
        `DELETE FROM chat_typing_states WHERE topic_id = $1 AND user_id = $2`,
        [topicId, ctx.userId]
      ),
    ]);

    const members = await getClubChatMembers(ctx.clubId);
    const [hydrated] = await hydrateMessages(
      [{ ...inserted, sender_name: ctx.fullName }],
      ctx.userId,
      members
    );

    publishChatEvent(ctx.clubId, {
      type: "typing",
      topicId,
      userId: ctx.userId,
      fullName: ctx.fullName,
      isTyping: false,
    });

    publishChatEvent(ctx.clubId, {
      type: "message:new",
      topicId,
      message: hydrated,
    });

    // Fire-and-forget native FCM push notifications
    void notifyClubChatPush({
      clubId: ctx.clubId,
      clubName: ctx.clubName,
      topic,
      senderId: ctx.userId,
      senderName: ctx.fullName,
      body: bodyText,
      attachmentType: attachments[0]?.type,
      mentionUserIds: metadata.mentions,
      mentionAll: metadata.mentionAll,
    });

    return NextResponse.json({ message: hydrated }, { status: 201 });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST chat/messages] Error:", err);
    return NextResponse.json({ error: "Failed to send message" }, { status: 500 });
  }
}
