import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { query } from "@/db";
import { verifySessionValue } from "@/lib/session";
import { ensureChatSchema } from "@/lib/chat-server";

export async function GET() {
  try {
    const signedCookie = (await cookies()).get("session_user_id")?.value;
    const userId = signedCookie ? verifySessionValue(signedCookie) : null;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureChatSchema();

    const res = await query(
      `SELECT
         t.club_id,
         COUNT(m.id)::int AS unread_count
       FROM chat_topics t
       JOIN chat_messages m
         ON m.topic_id = t.id
        AND m.deleted_at IS NULL
        AND (m.sender_id IS NULL OR m.sender_id <> $1)
       LEFT JOIN chat_read_states rs
         ON rs.topic_id = t.id AND rs.user_id = $1
       JOIN clubs c ON c.id = t.club_id
       LEFT JOIN club_employees ce
         ON ce.club_id = c.id
        AND ce.user_id = $1
        AND ce.is_active = TRUE
        AND ce.dismissed_at IS NULL
       WHERE (c.owner_id = $1 OR ce.user_id IS NOT NULL)
         AND m.id > COALESCE(rs.last_read_message_id, 0)
         AND (
           (t.kind = 'dm' AND (t.dm_user_a = $1 OR t.dm_user_b = $1))
           OR (
             t.kind = 'topic'
             AND (
               t.allowed_roles IS NULL
               OR cardinality(t.allowed_roles) = 0
               OR c.owner_id = $1
               OR (ce.role IN ('Владелец', 'Управляющий', 'Manager') AND ('manager' = ANY(t.allowed_roles) OR 'owner' = ANY(t.allowed_roles)))
               OR 'employee' = ANY(t.allowed_roles)
             )
           )
         )
       GROUP BY t.club_id`,
      [userId]
    );

    const unreadByClub: Record<string, number> = {};
    for (const row of res.rows) {
      unreadByClub[String(row.club_id)] = Number(row.unread_count || 0);
    }

    return NextResponse.json({ unreadByClub });
  } catch (err) {
    console.error("[GET /api/clubs/chat-unread] Error:", err);
    return NextResponse.json({ unreadByClub: {} });
  }
}
