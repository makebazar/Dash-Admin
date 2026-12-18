import { NextResponse } from "next/server";
import { query } from "@/db";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

function norm10(raw: unknown): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
}

/**
 * Adds a guest phone to the club's marketing stop-list (marketing_excluded_phones)
 * and pauses AI auto-replies on the active conversation if conversationId is passed.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const ctx = await getChatMemberContext(clubId);
    await ensureMarketingSnapshotsTable();

    const body = await request.json().catch(() => ({}));
    const phone10 = norm10(body?.phone);
    const conversationId = String(body?.conversationId || "").trim();
    const reason = String(body?.reason || `Добавлен из чата (${ctx.fullName})`).trim().slice(0, 240);

    if (phone10.length !== 10) {
      return NextResponse.json({ error: "Некорректный номер телефона" }, { status: 400 });
    }

    await query(
      `INSERT INTO marketing_excluded_phones (club_id, phone, comment)
       VALUES ($1, $2, $3)
       ON CONFLICT (club_id, phone) DO UPDATE SET comment = EXCLUDED.comment`,
      [clubId, phone10, reason]
    );

    if (conversationId) {
      await dashChatFetch(
        clubId,
        `/api/conversations/${encodeURIComponent(conversationId)}/ai`,
        { method: "PATCH", body: { aiEnabled: false } }
      ).catch(() => {});
    }

    return NextResponse.json({ ok: true, phone: phone10, excluded: true });
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось добавить в стоп-лист" },
      { status: code }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await getChatMemberContext(clubId);
    await ensureMarketingSnapshotsTable();

    const { searchParams } = new URL(request.url);
    const phone10 = norm10(searchParams.get("phone"));
    if (phone10.length !== 10) {
      return NextResponse.json({ error: "Некорректный номер телефона" }, { status: 400 });
    }

    await query(
      `DELETE FROM marketing_excluded_phones WHERE club_id = $1 AND phone = $2`,
      [clubId, phone10]
    );

    return NextResponse.json({ ok: true, phone: phone10, excluded: false });
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось убрать из стоп-листа" },
      { status: code }
    );
  }
}
