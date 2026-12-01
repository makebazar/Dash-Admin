import { NextResponse } from "next/server";
import { query } from "@/db";
import {
  canMemberAccessTopic,
  ChatAccessError,
  getChatMemberContext,
  publishChatEvent,
} from "@/lib/chat-server";

const ALLOWED_ICONS = new Set([
  "hash",
  "clock",
  "wrench",
  "coffee",
  "shield",
  "megaphone",
  "wallet",
  "users",
  "message",
]);
const ALLOWED_COLORS = new Set(["slate", "blue", "emerald", "amber", "rose", "violet"]);

export async function PATCH(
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

    const body = await request.json().catch(() => null);

    // Personal mute toggle is allowed for any member with access
    if (typeof body?.isMuted === "boolean") {
      await query(
        `INSERT INTO chat_read_states (topic_id, user_id, is_muted, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (topic_id, user_id)
         DO UPDATE SET is_muted = EXCLUDED.is_muted, updated_at = NOW()`,
        [topicId, ctx.userId, body.isMuted]
      );
      if (Object.keys(body).length === 1) {
        return NextResponse.json({ success: true, isMuted: body.isMuted });
      }
    }

    if (topic.kind === "dm") {
      return NextResponse.json({ success: true });
    }

    if (!ctx.isManager) {
      return NextResponse.json(
        { error: "Редактировать темы могут только владелец и управляющий" },
        { status: 403 }
      );
    }

    const updates: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (typeof body?.title === "string" && body.title.trim()) {
      updates.push(`title = $${idx++}`);
      values.push(body.title.trim().slice(0, 100));
    }
    if (typeof body?.description === "string") {
      updates.push(`description = $${idx++}`);
      values.push(body.description.trim().slice(0, 400) || null);
    }
    if (typeof body?.icon === "string" && ALLOWED_ICONS.has(body.icon)) {
      updates.push(`icon = $${idx++}`);
      values.push(body.icon);
    }
    if (typeof body?.accentColor === "string" && ALLOWED_COLORS.has(body.accentColor)) {
      updates.push(`accent_color = $${idx++}`);
      values.push(body.accentColor);
    }
    if (typeof body?.isPinned === "boolean") {
      updates.push(`is_pinned = $${idx++}`);
      values.push(body.isPinned);
    }
    if (typeof body?.isClosed === "boolean") {
      updates.push(`is_closed = $${idx++}`);
      values.push(body.isClosed);
    }
    if (body && "allowedRoles" in body) {
      const roles =
        Array.isArray(body.allowedRoles) && body.allowedRoles.length > 0
          ? body.allowedRoles.filter((r: unknown) =>
              typeof r === "string" && ["owner", "manager", "employee"].includes(r)
            )
          : null;
      updates.push(`allowed_roles = $${idx++}`);
      values.push(roles);
    }

    if (updates.length > 0) {
      updates.push(`updated_at = NOW()`);
      values.push(topicId, ctx.clubId);
      await query(
        `UPDATE chat_topics SET ${updates.join(", ")} WHERE id = $${idx++} AND club_id = $${idx}`,
        values
      );
      publishChatEvent(ctx.clubId, { type: "topic:updated", topicId });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[PATCH chat/topics/[topicId]] Error:", err);
    return NextResponse.json({ error: "Failed to update topic" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ clubId: string; topicId: string }> }
) {
  try {
    const { clubId, topicId: topicIdRaw } = await params;
    const topicId = Number(topicIdRaw);
    if (!Number.isInteger(topicId) || topicId <= 0) {
      return NextResponse.json({ error: "Invalid topicId" }, { status: 400 });
    }

    const ctx = await getChatMemberContext(clubId);
    if (!ctx.isManager) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const topicRes = await query(
      `SELECT id, slug, kind FROM chat_topics WHERE id = $1 AND club_id = $2`,
      [topicId, ctx.clubId]
    );
    const topic = topicRes.rows[0];
    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }
    if (topic.slug === "general") {
      return NextResponse.json({ error: "Общую тему удалить нельзя" }, { status: 400 });
    }

    await query(`DELETE FROM chat_topics WHERE id = $1 AND club_id = $2`, [topicId, ctx.clubId]);
    publishChatEvent(ctx.clubId, { type: "topic:updated", topicId });
    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[DELETE chat/topics/[topicId]] Error:", err);
    return NextResponse.json({ error: "Failed to delete topic" }, { status: 500 });
  }
}
