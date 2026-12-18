import { NextResponse } from "next/server";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { dashChatFetch } from "@/lib/dashchat";

export const dynamic = "force-dynamic";

const FACTS_HEADER = "=== УТОЧНЕНИЯ И ДОП. ФАКТЫ ===";

/**
 * Appends an admin's verified answer from AI Escalations into the club's AI knowledgeBase
 * so the AI learns from shift answers and stops asking the same question again.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await getChatMemberContext(clubId);

    const body = await request.json().catch(() => ({}));
    const question = String(body?.question || "").trim();
    const answer = String(body?.answer || "").trim();

    if (!answer) {
      return NextResponse.json({ error: "Пустой ответ для добавления в базу знаний" }, { status: 400 });
    }

    const current = await dashChatFetch<{ knowledgeBase?: string }>(clubId, "/api/ai/settings");
    const existingKb = String(current?.knowledgeBase || "").trim();

    const line = question ? `- ${question}: ${answer}` : `- ${answer}`;

    // Prevent exact duplicate lines
    if (existingKb.includes(answer)) {
      return NextResponse.json({ ok: true, alreadyExists: true });
    }

    let nextKb: string;
    if (existingKb.includes(FACTS_HEADER)) {
      nextKb = `${existingKb}\n${line}`;
    } else if (existingKb) {
      nextKb = `${existingKb}\n\n${FACTS_HEADER}\n${line}`;
    } else {
      nextKb = `${FACTS_HEADER}\n${line}`;
    }

    await dashChatFetch(clubId, "/api/ai/settings", {
      method: "PUT",
      body: { knowledgeBase: nextKb },
    });

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    if (error instanceof ChatAccessError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    const code = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось сохранить факт в базу знаний" },
      { status: code }
    );
  }
}
