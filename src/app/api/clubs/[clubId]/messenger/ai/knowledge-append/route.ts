import { NextResponse } from "next/server";
import { ChatAccessError, getChatMemberContext } from "@/lib/chat-server";
import { dashChatFetch } from "@/lib/dashchat";
import {
  extractSlangSectionFromKb,
  parseSlangBlock,
  upsertSlangBlockInKb,
} from "@/lib/ai-slang";

export const dynamic = "force-dynamic";

const FACTS_HEADER = "=== УТОЧНЕНИЯ И ДОП. ФАКТЫ ===";

/**
 * Appends an admin's verified answer from AI Escalations or a slang/nuance entry
 * from Guest Chat directly into the club's AI knowledgeBase.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await getChatMemberContext(clubId);

    const body = await request.json().catch(() => ({}));
    const kind = String(body?.kind || "fact");

    const current = await dashChatFetch<{ knowledgeBase?: string }>(clubId, "/api/ai/settings");
    const existingKb = String(current?.knowledgeBase || "").trim();

    if (kind === "slang" || kind === "rule") {
      const cfg = parseSlangBlock(extractSlangSectionFromKb(existingKb));

      if (kind === "slang") {
        const target = String(body?.target || "").trim();
        const synonyms = String(body?.synonyms || "").trim();
        const note = String(body?.note || "").trim();
        if (!target || (!synonyms && !note)) {
          return NextResponse.json(
            { error: "Укажите зону/объект и как его называют гости" },
            { status: 400 }
          );
        }
        const existingIdx = cfg.mappings.findIndex(
          (m) => m.target.toLowerCase() === target.toLowerCase()
        );
        if (existingIdx !== -1) {
          const prev = cfg.mappings[existingIdx];
          const mergedSyns = Array.from(
            new Set(
              `${prev.synonyms}, ${synonyms}`
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            )
          ).join(", ");
          cfg.mappings[existingIdx] = {
            target: prev.target,
            synonyms: mergedSyns,
            note: note || prev.note,
          };
        } else {
          cfg.mappings.push({ target, synonyms, note });
        }
      } else {
        const rule = String(body?.rule || "").trim();
        if (!rule) {
          return NextResponse.json({ error: "Введите текст правила/нюанса" }, { status: 400 });
        }
        if (!cfg.rules.some((r) => r.toLowerCase() === rule.toLowerCase())) {
          cfg.rules.push(rule);
        }
      }

      const nextKb = upsertSlangBlockInKb(existingKb, cfg);
      await dashChatFetch(clubId, "/api/ai/settings", {
        method: "PUT",
        body: { knowledgeBase: nextKb },
      });
      return NextResponse.json({ ok: true });
    }

    const question = String(body?.question || "").trim();
    const answer = String(body?.answer || "").trim();

    if (!answer) {
      return NextResponse.json({ error: "Пустой ответ для добавления в базу знаний" }, { status: 400 });
    }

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
