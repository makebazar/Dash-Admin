import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { dashChatFetch } from "@/lib/dashchat";
import {
  extractZonesFromKb,
  generateHeuristicSlangForZones,
  type SlangMapping,
} from "@/lib/ai-slang";

export const dynamic = "force-dynamic";

/**
 * Generates natural Russian gaming-club slang synonyms for the club's actual zones/rooms
 * using the club's configured AI provider (with deterministic heuristic fallback).
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);

    const [zonesRes, snapRes, aiSettings] = await Promise.all([
      query(`SELECT name FROM club_zones WHERE club_id = $1 ORDER BY name ASC`, [clubId]).catch(
        () => ({ rows: [] as any[] })
      ),
      query(
        `SELECT guests_data FROM marketing_snapshots WHERE club_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [clubId]
      ).catch(() => ({ rows: [] as any[] })),
      dashChatFetch<any>(clubId, "/api/ai/settings").catch(() => null),
    ]);

    const zoneSet = new Set<string>();
    for (const r of zonesRes.rows || []) {
      const n = String(r?.name || "").trim();
      if (n) zoneSet.add(n);
    }
    const guests = snapRes.rows[0]?.guests_data;
    if (Array.isArray(guests)) {
      for (const g of guests) {
        if (g?.favoriteZone && g.favoriteZone !== "Не определена") {
          zoneSet.add(String(g.favoriteZone).trim());
        }
        if (Array.isArray(g?.topZones)) {
          for (const tz of g.topZones) {
            if (tz?.zone && tz.zone !== "Не определена") zoneSet.add(String(tz.zone).trim());
          }
        }
      }
    }
    for (const z of extractZonesFromKb(String(aiSettings?.knowledgeBase || ""))) {
      zoneSet.add(z);
    }

    const zones = Array.from(zoneSet).sort();
    const heuristic = generateHeuristicSlangForZones(zones);

    // Try LLM refinement if API key + baseUrl are configured on Polza/OpenAI env or club
    const apiKey = process.env.POLZA_API_KEY || process.env.OPENAI_API_KEY || "";
    const baseUrl = (
      process.env.POLZA_API_URL ||
      (process.env.POLZA_API_KEY ? "https://polza.ai/api/v1" : "https://api.openai.com/v1")
    ).replace(/\/+$/, "");

    if (!apiKey || zones.length === 0) {
      return NextResponse.json({
        ok: true,
        zones,
        suggestions: heuristic,
        source: "heuristic",
      });
    }

    try {
      const prompt = `Ты помогаешь настроить словарь сленга для ИИ-администратора компьютерного клуба.
Вот реальные названия зон в этом клубе: ${zones.map((z) => `"${z}"`).join(", ")}.

Для каждой зоны верни JSON-массив объектов формата:
[{"target": "точное название зоны", "synonyms": "4-7 разговорных синонимов через запятую, как реально пишут геймеры в Telegram/WhatsApp", "note": "короткая подсказка для ИИ, 3-7 слов"}]

Верни ТОЛЬКО валидный JSON-массив без markdown-обёрток.`;

      const llmRes = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: process.env.POLZA_API_KEY ? "deepseek/deepseek-v4.1-flash-1214" : "gpt-4o-mini",
          temperature: 0.4,
          messages: [{ role: "user", content: prompt }],
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (llmRes.ok) {
        const data = await llmRes.json();
        const raw = String(data?.choices?.[0]?.message?.content || "").trim();
        const jsonMatch = raw.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const suggestions: SlangMapping[] = parsed
              .map((x: any) => ({
                target: String(x?.target || "").trim(),
                synonyms: String(x?.synonyms || "").trim(),
                note: String(x?.note || "").trim(),
              }))
              .filter((x) => x.target && x.synonyms);
            if (suggestions.length > 0) {
              return NextResponse.json({
                ok: true,
                zones,
                suggestions,
                source: "ai",
              });
            }
          }
        }
      }
    } catch {
      // Fall back to deterministic heuristic suggestions
    }

    return NextResponse.json({
      ok: true,
      zones,
      suggestions: heuristic,
      source: "heuristic",
    });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось подобрать сленг" },
      { status }
    );
  }
}
