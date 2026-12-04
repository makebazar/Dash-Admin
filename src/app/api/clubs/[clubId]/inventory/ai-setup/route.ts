import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getClient, query } from "@/db";
import { requireClubFullAccess } from "@/lib/club-api-access";
import { getClubBrand } from "@/lib/studio-brand";
import { logStockMovement } from "@/app/clubs/[clubId]/inventory/actions/stock";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

interface PlannedProduct {
  name: string;
  category?: string | null;
  cost_price: number;
  selling_price: number;
  current_stock: number;
  min_stock_level: number;
  units_per_box: number;
  barcode?: string | null;
}

interface AiProductsPlan {
  summary?: string;
  products: PlannedProduct[];
}

function extractJson(raw: string): unknown {
  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const objStart = cleaned.indexOf("{");
    const objEnd = cleaned.lastIndexOf("}");
    const arrStart = cleaned.indexOf("[");
    const arrEnd = cleaned.lastIndexOf("]");

    if (
      arrStart !== -1 &&
      arrEnd > arrStart &&
      (objStart === -1 || arrStart < objStart)
    ) {
      return JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
    }
    if (objStart !== -1 && objEnd > objStart) {
      return JSON.parse(cleaned.slice(objStart, objEnd + 1));
    }
    throw new Error("Не удалось распарсить JSON от LLM");
  }
}

function toNonNegativeNumber(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function toNonNegativeInt(val: unknown, fallback = 0): number {
  const n = Math.round(Number(val));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function normalizeProductsPlan(rawPlan: unknown): AiProductsPlan {
  if (!rawPlan || typeof rawPlan !== "object") {
    throw new Error("Пустой или некорректный ответ от LLM");
  }

  const obj = Array.isArray(rawPlan)
    ? { products: rawPlan }
    : (rawPlan as Record<string, unknown>);

  const rawProducts = Array.isArray(obj.products)
    ? obj.products
    : Array.isArray(obj.items)
      ? obj.items
      : [];

  if (rawProducts.length === 0) {
    console.warn(
      "Unexpected LLM products shape:",
      JSON.stringify(rawPlan).slice(0, 500),
    );
    throw new Error("LLM не вернула ни одного товара");
  }

  const products: PlannedProduct[] = [];
  for (const rp of rawProducts.slice(0, 200)) {
    if (!rp || typeof rp !== "object") continue;
    const p = rp as Record<string, unknown>;
    const name = String(p.name || "").trim();
    if (!name) continue;

    products.push({
      name,
      category: p.category ? String(p.category).trim() || null : null,
      cost_price: toNonNegativeNumber(p.cost_price, 0),
      selling_price: toNonNegativeNumber(p.selling_price, 0),
      current_stock: toNonNegativeInt(p.current_stock, 0),
      min_stock_level: toNonNegativeInt(p.min_stock_level, 0),
      units_per_box: Math.max(1, toNonNegativeInt(p.units_per_box, 1)),
      barcode: p.barcode ? String(p.barcode).trim() || null : null,
    });
  }

  if (products.length === 0) {
    throw new Error("Не удалось извлечь корректные товары");
  }

  return {
    summary: typeof obj.summary === "string" ? obj.summary.trim() : undefined,
    products,
  };
}

async function callLlm(
  clubId: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<{ raw: string; provider: string }> {
  const { polzaKey } = await getClubBrand(clubId);
  const geminiKey = process.env.GEMINI_API_KEY;
  const openrouterKey = process.env.OPENROUTER_API_KEY;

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
            { role: "user", content: userPrompt },
          ],
          temperature: 0.1,
          max_tokens: 16384,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const content = data.choices?.[0]?.message?.content;
        if (content) return { raw: content, provider: "polza" };
      } else {
        console.warn("Polza inventory ai-setup status:", res.status);
      }
    } catch (err) {
      console.warn("Polza inventory ai-setup error:", err);
    }
  }

  if (geminiKey) {
    try {
      const gRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.1,
              maxOutputTokens: 32768,
            },
          }),
        },
      );
      if (gRes.ok) {
        const gData = await gRes.json();
        const content = gData.candidates?.[0]?.content?.parts?.[0]?.text;
        if (content) return { raw: content, provider: "gemini" };
      }
    } catch (err) {
      console.warn("Gemini inventory ai-setup error:", err);
    }
  }

  if (openrouterKey) {
    try {
      const orRes = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openrouterKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature: 0.1,
          max_tokens: 16384,
        }),
      });
      if (orRes.ok) {
        const data = await orRes.json();
        const content = data.choices?.[0]?.message?.content;
        if (content) return { raw: content, provider: "openrouter" };
      }
    } catch (err) {
      console.warn("OpenRouter inventory ai-setup error:", err);
    }
  }

  throw new Error(
    "Нет доступного LLM-провайдера. Добавьте ключ Polza.ai в общих настройках клуба.",
  );
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const userId = (await cookies()).get("session_user_id")?.value;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { clubId } = await params;
    await requireClubFullAccess(String(clubId));

    const body = await request.json();
    const action = body?.action === "apply" ? "apply" : "preview";

    if (action === "preview") {
      const prompt = String(body?.prompt || "").trim();
      if (!prompt) {
        return NextResponse.json(
          { error: "Опишите список товаров для добавления" },
          { status: 400 },
        );
      }

      const categoriesRes = await query(
        `SELECT name FROM warehouse_categories WHERE club_id = $1 ORDER BY name`,
        [clubId],
      );
      const existingCategories =
        categoriesRes.rows.map((r: { name: string }) => r.name).join(", ") ||
        "нет";

      const systemPrompt = `Ты помощник по заполнению каталога товаров бара/склада компьютерного клуба.
Преобразуй текст пользователя в КОМПАКТНЫЙ МИНИФИЦИРОВАННЫЙ JSON (в одну строку, без отступов и лишних пробелов).

СУЩЕСТВУЮЩИЕ КАТЕГОРИИ В КЛУБЕ: ${existingCategories}

ПРАВИЛА:
1. Формат ответа (строго валидный JSON без markdown и пояснений):
{"summary":"Краткая сводка","products":[{"name":"Red Bull 0.25л","category":"Напитки","cost_price":110,"selling_price":180,"current_stock":24,"min_stock_level":5,"units_per_box":1,"barcode":null}]}
2. Если категория подходит под существующую в клубе — используй её точное название; если нет — предложи короткую понятную категорию (Напитки, Снеки, Энергетики, Еда и т.д.) или null.
3. "cost_price" — закупочная цена (число, 0 если не указана).
4. "selling_price" — цена продажи (число, 0 если не указана).
5. "current_stock" — начальный остаток (целое число, 0 если не указан).
6. "min_stock_level" — минимальный остаток (целое число, 0 если не указан).
7. "units_per_box" — штук в упаковке/коробке (целое число >= 1, по умолчанию 1).
8. "barcode" — штрихкод строкой, если указан, иначе null.
9. Включи ВСЕ товары из текста пользователя, не пропускай позиции.`;

      const { raw, provider } = await callLlm(clubId, systemPrompt, prompt);
      const parsed = extractJson(raw);
      const plan = normalizeProductsPlan(parsed);

      return NextResponse.json({ plan, provider });
    }

    // action === "apply"
    const plan = normalizeProductsPlan(body?.plan);
    const client = await getClient();
    try {
      await client.query("BEGIN");

      const [categoriesRes, existingProductsRes, whRes] = await Promise.all([
        client.query(
          `SELECT id, name FROM warehouse_categories WHERE club_id = $1`,
          [clubId],
        ),
        client.query(
          `SELECT name FROM warehouse_products WHERE club_id = $1 AND deleted_at IS NULL`,
          [clubId],
        ),
        client.query(
          `SELECT id FROM warehouses WHERE club_id = $1 ORDER BY is_default DESC LIMIT 1`,
          [clubId],
        ),
      ]);

      const categoryMap = new Map<string, number>();
      for (const row of categoriesRes.rows) {
        categoryMap.set(String(row.name).trim().toLowerCase(), Number(row.id));
      }

      const existingProductNames = new Set<string>(
        existingProductsRes.rows.map((r: { name: string }) =>
          String(r.name).trim().toLowerCase(),
        ),
      );

      const defaultWarehouseId: number | null = whRes.rows[0]?.id ?? null;

      let createdCategories = 0;
      let createdProducts = 0;
      let skippedProducts = 0;

      for (const item of plan.products) {
        const nameKey = item.name.trim().toLowerCase();
        if (existingProductNames.has(nameKey)) {
          skippedProducts += 1;
          continue;
        }

        let categoryId: number | null = null;
        if (item.category) {
          const catKey = item.category.trim().toLowerCase();
          if (categoryMap.has(catKey)) {
            categoryId = categoryMap.get(catKey)!;
          } else {
            const catRes = await client.query(
              `INSERT INTO warehouse_categories (club_id, name) VALUES ($1, $2) RETURNING id`,
              [clubId, item.category.trim()],
            );
            categoryId = Number(catRes.rows[0].id);
            categoryMap.set(catKey, categoryId);
            createdCategories += 1;
          }
        }

        const stock =
          defaultWarehouseId && item.current_stock > 0 ? item.current_stock : 0;

        const prodRes = await client.query(
          `INSERT INTO warehouse_products (
            club_id, category_id, name, barcode, barcodes,
            cost_price, selling_price, current_stock, min_stock_level, units_per_box
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          RETURNING id`,
          [
            clubId,
            categoryId,
            item.name,
            item.barcode || null,
            item.barcode ? [item.barcode] : [],
            item.cost_price,
            item.selling_price,
            stock,
            item.min_stock_level,
            item.units_per_box,
          ],
        );

        const productId = Number(prodRes.rows[0].id);
        existingProductNames.add(nameKey);
        createdProducts += 1;

        if (stock > 0 && defaultWarehouseId) {
          await client.query(
            `INSERT INTO warehouse_stock (warehouse_id, product_id, quantity)
             VALUES ($1, $2, $3)
             ON CONFLICT (warehouse_id, product_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
            [defaultWarehouseId, productId, stock],
          );

          await logStockMovement(
            client,
            clubId,
            userId,
            productId,
            stock,
            0,
            stock,
            "SUPPLY",
            "AI Initial Stock",
            "WAREHOUSE",
            defaultWarehouseId,
            null,
            defaultWarehouseId,
          );
        }
      }

      await client.query("COMMIT");

      return NextResponse.json({
        createdCategories,
        createdProducts,
        skippedProducts,
      });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  } catch (error: any) {
    console.error("Inventory AI Setup Error:", error);
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Ошибка AI-добавления товаров" },
      { status },
    );
  }
}
