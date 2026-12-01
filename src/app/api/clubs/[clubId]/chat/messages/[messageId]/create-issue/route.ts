import { NextResponse } from "next/server";
import { query } from "@/db";
import { hasColumn } from "@/lib/db-compat";
import {
  ChatAccessError,
  getChatMemberContext,
  getClubChatMembers,
  hydrateMessages,
  publishChatEvent,
} from "@/lib/chat-server";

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
    const equipmentId = body?.equipmentId;
    const title = typeof body?.title === "string" ? body.title.trim().slice(0, 200) : "";
    const description =
      typeof body?.description === "string" ? body.description.trim().slice(0, 2000) : "";
    const severity = ["LOW", "MEDIUM", "HIGH", "CRITICAL"].includes(body?.severity)
      ? body.severity
      : "MEDIUM";

    if (!equipmentId || !title) {
      return NextResponse.json(
        { error: "Выберите оборудование и укажите заголовок" },
        { status: 400 }
      );
    }

    const [msgRes, eqRes] = await Promise.all([
      query(
        `SELECT m.*, u.full_name AS sender_name
         FROM chat_messages m
         LEFT JOIN users u ON u.id = m.sender_id
         WHERE m.id = $1 AND m.club_id = $2 AND m.deleted_at IS NULL`,
        [messageId, ctx.clubId]
      ),
      query(
        `SELECT id, name FROM equipment WHERE id = $1 AND club_id = $2`,
        [equipmentId, ctx.clubId]
      ),
    ]);

    const msg = msgRes.rows[0];
    if (!msg) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }
    const eq = eqRes.rows[0];
    if (!eq) {
      return NextResponse.json({ error: "Equipment not found" }, { status: 404 });
    }

    const hasClubIdColumn = await hasColumn("equipment_issues", "club_id");
    const issueRes = hasClubIdColumn
      ? await query(
          `INSERT INTO equipment_issues (club_id, equipment_id, reported_by, title, description, severity)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [ctx.clubId, equipmentId, ctx.userId, title, description || msg.body || null, severity]
        )
      : await query(
          `INSERT INTO equipment_issues (equipment_id, reported_by, title, description, severity)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING *`,
          [equipmentId, ctx.userId, title, description || msg.body || null, severity]
        );

    const issue = issueRes.rows[0];
    const nextMeta = {
      ...(msg.metadata && typeof msg.metadata === "object" ? msg.metadata : {}),
      linkedIssueId: Number(issue.id),
      linkedIssueTitle: title,
      linkedEquipmentName: eq.name,
    };

    const updatedRes = await query(
      `UPDATE chat_messages SET metadata = $1::jsonb WHERE id = $2 RETURNING *`,
      [JSON.stringify(nextMeta), messageId]
    );

    const members = await getClubChatMembers(ctx.clubId);
    const [hydrated] = await hydrateMessages(
      [{ ...updatedRes.rows[0], sender_name: msg.sender_name }],
      ctx.userId,
      members
    );

    publishChatEvent(ctx.clubId, {
      type: "message:updated",
      topicId: Number(msg.topic_id),
      message: hydrated,
    });

    return NextResponse.json({ issue, message: hydrated }, { status: 201 });
  } catch (err) {
    if (err instanceof ChatAccessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST chat/create-issue] Error:", err);
    return NextResponse.json({ error: "Failed to create equipment issue" }, { status: 500 });
  }
}
