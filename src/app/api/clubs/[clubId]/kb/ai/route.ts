import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getClubApiAccess, hasModuleAccess } from "@/lib/club-api-access";
import { getClubBrand } from "@/lib/studio-brand";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

type KbAiMode = "generate" | "structure" | "steps" | "simplify" | "custom";

const ALLOWED_MODES: readonly KbAiMode[] = [
  "generate",
  "structure",
  "steps",
  "simplify",
  "custom",
];

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function sanitizeAiHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/\son\w+\s*=\s*(['"]).*?\1/gi, "")
    .replace(/javascript:/gi, "")
    .trim();
}

function parseJsonResponse(raw: string): { title?: string; content: string } | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParse = (s: string) => {
    try {
      const parsed = JSON.parse(s);
      if (parsed && typeof parsed.content === "string" && parsed.content.trim()) {
        return {
          title: typeof parsed.title === "string" ? parsed.title.trim() : undefined,
          content: sanitizeAiHtml(parsed.content),
        };
      }
    } catch {
      // fall through
    }
    return null;
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return tryParse(cleaned.slice(firstBrace, lastBrace + 1));
  }

  return null;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const { clubId } = await params;
    const userId = (await cookies()).get("session_user_id")?.value;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const access = await getClubApiAccess(clubId);
    const canEdit =
      hasModuleAccess(access, "kb", "edit", clubId) ||
      hasModuleAccess(access, "equipment", "edit", clubId);
    if (!canEdit) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const mode: KbAiMode = ALLOWED_MODES.includes(body?.mode) ? body.mode : "generate";
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const content = typeof body?.content === "string" ? body.content.trim() : "";
    const categoryName = typeof body?.categoryName === "string" ? body.categoryName.trim() : "";
    const webSearch = Boolean(body?.webSearch);
    const eq = body?.equipmentContext && typeof body.equipmentContext === "object"
      ? {
          typeName: typeof body.equipmentContext.typeName === "string" ? body.equipmentContext.typeName.trim() : "",
          typeCode: typeof body.equipmentContext.typeCode === "string" ? body.equipmentContext.typeCode.trim() : "",
          section: body.equipmentContext.section === "performance" ? "performance" as const : "cleaning" as const,
          intervalDays: Number(body.equipmentContext.intervalDays) || null,
          cleaningTimeMinutes: Number(body.equipmentContext.cleaningTimeMinutes) || null,
          metrics: Array.isArray(body.equipmentContext.metrics)
            ? body.equipmentContext.metrics
                .filter((m: any) => m && typeof m.name === "string" && m.name.trim())
                .map((m: any) => `${m.name.trim()}${m.unit ? ` (${String(m.unit).trim()})` : ""}`)
            : [],
        }
      : null;

    const hasContent = stripHtml(content).length > 0;
    if ((mode === "structure" || mode === "steps" || mode === "simplify") && !hasContent) {
      return NextResponse.json(
        { error: "Сначала добавьте текст инструкции, чтобы его можно было переработать." },
        { status: 400 },
      );
    }
    if ((mode === "generate" || mode === "custom") && !prompt && !hasContent && !eq?.typeName) {
      return NextResponse.json(
        { error: "Опишите, какую инструкцию или статью нужно создать." },
        { status: 400 },
      );
    }

    const { design, polzaKey } = await getClubBrand(clubId);
    const openrouterKey = process.env.OPENROUTER_API_KEY;
    const clubName = design.brandName || "компьютерный клуб";

    // Защищаем существующие <img> от удаления/переписывания моделью
    const savedImages: string[] = [];
    const contentWithPlaceholders = content.replace(/<img\b[^>]*>/gi, (match: string) => {
      const idx = savedImages.length;
      savedImages.push(match);
      return `[[IMG_${idx}]]`;
    });

    const systemPrompt = `Ты — опытный операционный менеджер и технический писатель базы знаний для компьютерного клуба "${clubName}".
Пиши понятные, чёткие и практичные инструкции, регламенты и статьи для администраторов и сотрудников клуба на русском языке.

ПРАВИЛА СТРУКТУРЫ И СТИЛЯ:
1. Без воды и общих фраз («В современном мире...», «Очень важно помнить...»). Сразу к делу.
2. Короткие абзацы — максимум 2–3 строки. Один шаг = одно конкретное действие.
3. Действия формулируй в повелительном наклонении или чётким глаголом («Проверь...», «Открой...», «Зафиксируй...»).
4. Типовой скелет инструкции/регламента (адаптируй по смыслу, не добавляй пустые разделы):
   - <h2>Цель</h2> — 1–2 предложения, зачем нужен регламент и когда его применять.
   - <h2>Порядок действий</h2> — нумерованный список <ol> с понятными шагами.
   - <h2>Важно и частые ошибки</h2> — маркированный список <ul>; если уместно, выделяй жирным <strong>суть пункта</strong> по смыслу (например: <strong>Стыки кресла:</strong> уделяй им особое внимание). Никогда не пиши шаблонные слова вроде «Ключевой мысли:» или «Пункт:».
   - <h2>Если не получилось</h2> — кому сообщить и какие данные передать.
5. ЧЕСТНОСТЬ ПО ФАКТАМ И ФОТОГРАФИЯМ:
   - Никогда не выдумывай пароли, суммы штрафов, телефоны, IP-адреса, графики и названия внутренних кнопок, если их нет во входных данных. В таких местах ставь понятный плейсхолдер в квадратных скобках, например: [указать сумму] или [контакт старшего админа].
   - При переработке существующего текста ОБЯЗАТЕЛЬНО сохрани все факты, цифры, названия, условия, ссылки и контакты из оригинала.
   - Если в исходном тексте есть маркеры изображений вида [[IMG_0]], [[IMG_1]] и т.д. — ОБЯЗАТЕЛЬНО сохрани каждый маркер точно в том же виде в нужном месте статьи (в отдельном абзаце <p>[[IMG_0]]</p>). Не удаляй их и не заменяй на текст.

ПРАВИЛА HTML (строго для TipTap / RichTextEditor):
- Используй ТОЛЬКО чистые теги: <h2>, <h3>, <p>, <ol>, <ul>, <li>, <strong>, <em>, <blockquote>, <a>.
- НЕ используй <h1> (заголовок статьи передаётся отдельным полем title).
- НЕ используй Markdown (никаких **, ###, - в тексте).
- НЕ добавляй inline-стили, классы, <div>, <span>, <script>.

ФОРМАТ ОТВЕТА — СТРОГО валидный JSON без пояснений и без markdown-обёртки:
{
  "title": "Короткий понятный заголовок статьи (без кавычек и слова 'Статья:')",
  "content": "<h2>...</h2><p>...</p>"
}`;

    const contextParts: string[] = [];
    if (categoryName) contextParts.push(`Раздел базы знаний: ${categoryName}`);
    if (eq?.typeName) {
      const eqLines = [
        `Тип оборудования: ${eq.typeName}${eq.typeCode ? ` (код: ${eq.typeCode})` : ""}`,
        `Назначение инструкции: ${
          eq.section === "performance"
            ? "Проверка производительности, стресс-тесты, бенчмарки и снятие замеров"
            : "Регламент чистки, профилактического обслуживания и визуальной проверки"
        }`,
      ];
      if (eq.intervalDays) eqLines.push(`Периодичность обслуживания: каждые ${eq.intervalDays} дн.`);
      if (eq.cleaningTimeMinutes) eqLines.push(`Ориентировочное время выполнения: ${eq.cleaningTimeMinutes} мин.`);
      if (eq.section === "performance" && eq.metrics.length > 0) {
        eqLines.push(`Поля замеров (метрики), которые сотрудник должен зафиксировать: ${eq.metrics.join(", ")}. Обязательно объясни в инструкции, как правильно замерить каждый из этих параметров.`);
      }
      contextParts.push(eqLines.join("\n"));
    }
    if (title) contextParts.push(`Текущий заголовок: ${title}`);
    if (hasContent) contextParts.push(`Текущий текст инструкции:\n${contentWithPlaceholders}`);

    const defaultEqPrompt = eq?.typeName
      ? eq.section === "performance"
        ? `Напиши практическую пошаговую инструкцию по проверке производительности и снятию замеров для оборудования «${eq.typeName}».`
        : `Напиши практический пошаговый регламент чистки, обслуживания и критериев проверки для оборудования «${eq.typeName}».`
      : "";

    let taskText = "";
    if (mode === "generate") {
      taskText = `Создай готовую, хорошо структурированную инструкцию по запросу:\n${prompt || defaultEqPrompt}`;
    } else if (mode === "structure") {
      taskText = `Переработай текущий текст в чистую, читаемую структуру с логичными подзаголовками (<h2>), списками и выделением главного. Сохрани все факты, цифры и детали из исходного текста.${prompt ? `\nДополнительное пожелание: ${prompt}` : ""}`;
    } else if (mode === "steps") {
      taskText = `Преврати текущий текст в чёткую пошаговую инструкцию (регламент для работы на смене): выдели цель, пронумерованные шаги (<ol>), важные нюансы и действия при проблемах. Сохрани все исходные факты.${prompt ? `\nДополнительное пожелание: ${prompt}` : ""}`;
    } else if (mode === "simplify") {
      taskText = `Упрости и сократи текущий текст: убери лишнюю воду, длинные предложения и канцеляризмы. Сделай так, чтобы стажёр понял и выполнил инструкцию с первого раза, не потеряв важных условий.${prompt ? `\nДополнительное пожелание: ${prompt}` : ""}`;
    } else {
      taskText = hasContent
        ? `Доработай текущий текст по запросу пользователя, сохраняя чистую структуру и факты:\n${prompt}`
        : `Создай структурированную инструкцию по запросу:\n${prompt || defaultEqPrompt}`;
    }

    const userMessage = [
      contextParts.length > 0 ? contextParts.join("\n\n") : "",
      taskText,
    ]
      .filter(Boolean)
      .join("\n\n---\n\n");

    let raw: string | null = null;
    let provider: string | null = null;
    let polzaError: string | null = null;
    const geminiKey = process.env.GEMINI_API_KEY;

    if (polzaKey) {
      try {
        const res = await fetch("https://polza.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${polzaKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "anthropic/claude-haiku-5.5",
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userMessage },
            ],
            temperature: 0.3,
            max_tokens: 128000,
            ...(webSearch ? { plugins: [{ id: "web" }] } : {}),
          }),
        });
        if (res.ok) {
          const data = await res.json();
          raw = data.choices?.[0]?.message?.content || null;
          if (raw) {
            provider = "polza";
          } else {
            const reason = data.choices?.[0]?.finish_reason || "empty";
            polzaError = `Модель вернула пустой ответ (${reason})`;
            console.warn("Polza kb ai empty content:", reason);
          }
        } else {
          const errData = await res.json().catch(() => null);
          polzaError = errData?.error?.message || `Polza.ai HTTP ${res.status}`;
          console.warn("Polza kb ai status:", res.status, polzaError);
        }
      } catch (err) {
        console.warn("Polza kb ai error:", err);
      }
    }

    if (!raw && geminiKey) {
      try {
        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: `${systemPrompt}\n\n${userMessage}` }] }],
              ...(webSearch ? { tools: [{ google_search: {} }] } : {}),
              generationConfig: {
                ...(webSearch ? {} : { responseMimeType: "application/json" }),
                temperature: 0.3,
                maxOutputTokens: 4096,
              },
            }),
          },
        );
        if (gRes.ok) {
          const gData = await gRes.json();
          raw = gData.candidates?.[0]?.content?.parts?.[0]?.text || null;
          if (raw) provider = "gemini";
        }
      } catch (err) {
        console.warn("Gemini kb ai error:", err);
      }
    }

    if (!raw && openrouterKey) {
      try {
        const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openrouterKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: process.env.OPENROUTER_MODEL || "google/gemini-2.5-flash",
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userMessage },
            ],
            temperature: 0.3,
            max_tokens: 4096,
            ...(webSearch ? { plugins: [{ id: "web" }] } : {}),
          }),
        });
        if (res.ok) {
          const data = await res.json();
          raw = data.choices?.[0]?.message?.content || null;
          if (raw) provider = "openrouter";
        }
      } catch (err) {
        console.warn("OpenRouter kb ai error:", err);
      }
    }

    if (!raw) {
      return NextResponse.json(
        {
          error: polzaError
            ? `Polza.ai: ${polzaError}`
            : polzaKey
              ? "Не удалось получить ответ от Polza.ai. Попробуйте ещё раз."
              : "Не настроен ключ Polza.ai. Добавьте его в общих настройках клуба.",
        },
        { status: 503 },
      );
    }

    const parsed = parseJsonResponse(raw);
    if (!parsed) {
      return NextResponse.json(
        { error: "ИИ вернул некорректный формат ответа. Попробуйте повторить запрос." },
        { status: 502 },
      );
    }

    let finalContent = parsed.content;
    const missingImages: string[] = [];
    savedImages.forEach((imgTag, idx) => {
      const token = `[[IMG_${idx}]]`;
      if (finalContent.includes(token)) {
        finalContent = finalContent.split(token).join(imgTag);
      } else {
        missingImages.push(imgTag);
      }
    });
    if (missingImages.length > 0) {
      finalContent += "\n" + missingImages.map((img) => `<p>${img}</p>`).join("\n");
    }

    return NextResponse.json({
      title: parsed.title || title,
      content: finalContent,
      provider,
    });
  } catch (error: any) {
    console.error("KB AI Error:", error);
    return NextResponse.json(
      { error: error?.message || "Ошибка генерации статьи" },
      { status: error?.status || 500 },
    );
  }
}
