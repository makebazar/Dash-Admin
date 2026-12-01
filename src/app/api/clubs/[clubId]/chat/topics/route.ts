import { NextResponse } from "next/server";
import { query } from "@/db";
import {
  ChatAccessError,
  ensureDefaultClubTopics,
  getChatMemberContext,
  getClubChatMembers,
  listTopicsForMember,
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

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const ctx = await getChatMemberContext(clubId);
    const members = await getClubChatMembers(ctx.clubId);
    const topics = await listTopicsForMember(ctx, members);

    return NextResponse.json({
      me: {
        userId: ctx.userId,
        fullName: ctx.fullName,
        isOwner: ctx.isOwner,
        isManager: ctx.isManager,
        roleLabel: ctx.roleLabel,
        clubName: ctx.clubName,
      },
      members,
      topics,
    });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[GET chat/topics] Error:", err);
    return NextResponse.json({ error: "Failed to load chat topics" }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const ctx = await getChatMemberContext(clubId);
    await ensureDefaultClubTopics(ctx.clubId);

    const body = await request.json().catch(() => null);
    const kind = body?.kind === "dm" ? "dm" : "topic";

    if (kind === "dm") {
      const targetUserId = typeof body?.targetUserId === "string" ? body.targetUserId.trim() : "";
      if (!targetUserId || targetUserId === ctx.userId) {
        return NextResponse.json({ error: "Invalid targetUserId" }, { status: 400 });
      }

      const members = await getClubChatMembers(ctx.clubId);
      const target = members.find((m) => m.userId === targetUserId);
      if (!target) {
        return NextResponse.json({ error: "User is not an active club member" }, { status: 404 });
      }

      const [userA, userB] =
        ctx.userId < targetUserId ? [ctx.userId, targetUserId] : [targetUserId, ctx.userId];

      const existing = await query(
        `SELECT id FROM chat_topics
         WHERE club_id = $1 AND kind = 'dm' AND dm_user_a = $2 AND dm_user_b = $3
         LIMIT 1`,
        [ctx.clubId, userA, userB]
      );

      if ((existing.rowCount || 0) > 0) {
        return NextResponse.json({ topicId: Number(existing.rows[0].id), created: false });
      }

      const created = await query(
        `INSERT INTO chat_topics (club_id, kind, title, icon, accent_color, dm_user_a, dm_user_b, created_by)
         VALUES ($1, 'dm', $2, 'message', 'slate', $3, $4, $5)
         RETURNING id`,
        [ctx.clubId, target.fullName, userA, userB, ctx.userId]
      );

      const topicId = Number(created.rows[0].id);
      publishChatEvent(ctx.clubId, { type: "topic:updated", topicId });
      return NextResponse.json({ topicId, created: true }, { status: 201 });
    }

    if (!ctx.isManager) {
      return NextResponse.json(
        { error: "Создавать темы могут только владелец и управляющий" },
        { status: 403 }
      );
    }

    const title = typeof body?.title === "string" ? body.title.trim() : "";
    if (!title || title.length > 100) {
      return NextResponse.json({ error: "Укажите название темы (до 100 символов)" }, { status: 400 });
    }

    const description =
      typeof body?.description === "string" ? body.description.trim().slice(0, 400) : null;
    const icon = ALLOWED_ICONS.has(body?.icon) ? body.icon : "hash";
    const accentColor = ALLOWED_COLORS.has(body?.accentColor) ? body.accentColor : "slate";
    const isPinned = Boolean(body?.isPinned);
    const allowedRoles =
      Array.isArray(body?.allowedRoles) && body.allowedRoles.length > 0
        ? body.allowedRoles.filter((r: unknown) =>
            typeof r === "string" && ["owner", "manager", "employee"].includes(r)
          )
        : null;

    const inserted = await query(
      `INSERT INTO chat_topics (club_id, kind, title, description, icon, accent_color, is_pinned, allowed_roles, created_by)
       VALUES ($1, 'topic', $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [ctx.clubId, title, description || null, icon, accentColor, isPinned, allowedRoles, ctx.userId]
    );

    const topicId = Number(inserted.rows[0].id);
    publishChatEvent(ctx.clubId, { type: "topic:updated", topicId });
    return NextResponse.json({ topicId, created: true }, { status: 201 });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST chat/topics] Error:", err);
    return NextResponse.json({ error: "Failed to create topic" }, { status: 500 });
  }
}
