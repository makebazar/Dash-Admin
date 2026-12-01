import { NextResponse } from "next/server";
import { query } from "@/db";
import {
  canMemberAccessTopic,
  ChatAccessError,
  getChatMemberContext,
} from "@/lib/chat-server";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const ctx = await getChatMemberContext(clubId);
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();
    const topicId = Number(searchParams.get("topicId") || 0);

    if (q.length < 2) {
      return NextResponse.json({ results: [] });
    }

    const res = topicId > 0
      ? await query(
          `SELECT m.id, m.topic_id, m.body, m.created_at,
                  COALESCE(u.full_name, 'DashAdmin') AS sender_name,
                  t.title AS topic_title, t.kind, t.dm_user_a, t.dm_user_b, t.allowed_roles
           FROM chat_messages m
           JOIN chat_topics t ON t.id = m.topic_id
           LEFT JOIN users u ON u.id = m.sender_id
           WHERE m.club_id = $1
             AND m.topic_id = $2
             AND m.deleted_at IS NULL
             AND m.body ILIKE $3
           ORDER BY m.id DESC
           LIMIT 30`,
          [ctx.clubId, topicId, `%${q}%`]
        )
      : await query(
          `SELECT m.id, m.topic_id, m.body, m.created_at,
                  COALESCE(u.full_name, 'DashAdmin') AS sender_name,
                  t.title AS topic_title, t.kind, t.dm_user_a, t.dm_user_b, t.allowed_roles
           FROM chat_messages m
           JOIN chat_topics t ON t.id = m.topic_id
           LEFT JOIN users u ON u.id = m.sender_id
           WHERE m.club_id = $1
             AND m.deleted_at IS NULL
             AND m.body ILIKE $2
           ORDER BY m.id DESC
           LIMIT 30`,
          [ctx.clubId, `%${q}%`]
        );

    const results = res.rows
      .filter((row: any) => canMemberAccessTopic(row, ctx))
      .map((row: any) => ({
        id: Number(row.id),
        topicId: Number(row.topic_id),
        topicTitle: row.topic_title,
        senderName: row.sender_name,
        body: row.body,
        createdAt: new Date(row.created_at).toISOString(),
      }));

    return NextResponse.json({ results });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[GET chat/search] Error:", err);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
