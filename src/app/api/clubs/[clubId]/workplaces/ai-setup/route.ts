import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getClient, query } from "@/db";
import { requireClubFullAccess } from "@/lib/club-api-access";
import { getClubBrand } from "@/lib/studio-brand";
import { hasColumn } from "@/lib/db-compat";
import {
  COMPONENT_TYPES,
  DEFAULT_EQUIPMENT_STATUS,
  resolveEquipmentStateForPersistence,
} from "@/lib/equipment-status";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

interface PlannedEquipment {
  type: string;
  type_name?: string;
  name: string;
  brand?: string | null;
  model?: string | null;
  warranty_expires?: string | null;
}

interface PlannedWorkstation {
  name: string;
  equipment: PlannedEquipment[];
}

interface PlannedZone {
  name: string;
  workstations: PlannedWorkstation[];
}

interface AiSetupPlan {
  summary?: string;
  zones: PlannedZone[];
}

function generateBindingCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function extractJsonObject(raw: string): unknown {
  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const objStart = cleaned.indexOf("{");
    const objEnd = cleaned.lastIndexOf("}");
    const arrStart = cleaned.indexOf("[");
    const arrEnd = cleaned.lastIndexOf("]");

    if (arrStart !== -1 && arrEnd > arrStart && (objStart === -1 || arrStart < objStart)) {
      return JSON.parse(cleaned.slice(arrStart, arrEnd + 1));
    }
    if (objStart !== -1 && objEnd > objStart) {
      return JSON.parse(cleaned.slice(objStart, objEnd + 1));
    }
    throw new Error("Не удалось распарсить JSON от LLM");
  }
}

function expandWorkstationToken(token: string): string[] {
  const raw = token.trim();
  if (!raw) return [];

  const parts = raw
    .split(/\s*(?:,|;|\bи\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const out: string[] = [];
  let lastPrefix = "";
  let lastSuffix = "";

  for (const part of parts) {
    const rangeMatch = part.match(/^(.*?)\s*(\d+)\s*[-–—]\s*(\d+)\s*(.*)$/);
    if (rangeMatch) {
      const prefix = (rangeMatch[1] || "").trim() || lastPrefix;
      const start = parseInt(rangeMatch[2], 10);
      const end = parseInt(rangeMatch[3], 10);
      const suffix = (rangeMatch[4] || "").trim() || (rangeMatch[1]?.trim() ? "" : lastSuffix);
      if (prefix) lastPrefix = prefix;
      if (suffix) lastSuffix = suffix;

      if (
        Number.isFinite(start) &&
        Number.isFinite(end) &&
        end >= start &&
        end - start <= 150
      ) {
        for (let n = start; n <= end; n++) {
          out.push([prefix, String(n), suffix].filter(Boolean).join(" "));
        }
        continue;
      }
    }

    const singleNumMatch = part.match(/^(\d+)$/);
    if (singleNumMatch && (lastPrefix || lastSuffix)) {
      out.push([lastPrefix, singleNumMatch[1], lastSuffix].filter(Boolean).join(" "));
    } else {
      const singleWithPrefix = part.match(/^(.*?)\s*(\d+)\s*(.*)$/);
      if (singleWithPrefix) {
        if (singleWithPrefix[1]?.trim()) lastPrefix = singleWithPrefix[1].trim();
        if (singleWithPrefix[3]?.trim()) lastSuffix = singleWithPrefix[3].trim();
      }
      out.push(part);
    }
  }

  return out;
}

function normalizeWarrantyDate(val: unknown): string | null {
  if (!val) return null;
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const ym = s.match(/^(\d{4})-(\d{2})$/);
  if (ym) return `${ym[1]}-${ym[2]}-01`;
  const mmyyyy = s.match(/^(\d{2})\.(\d{4})$/);
  if (mmyyyy) return `${mmyyyy[2]}-${mmyyyy[1]}-01`;
  return null;
}

function normalizeEquipmentList(
  rawEq: unknown[],
  validTypes: Array<{ code: string; name_ru: string }>,
  codeSet: Set<string>,
  codeByName: Map<string, string>,
  codeByUpper: Map<string, string>,
  fallbackType: string,
): PlannedEquipment[] {
  const equipment: PlannedEquipment[] = [];
  for (const req of rawEq.slice(0, 20)) {
    if (!req || typeof req !== "object") continue;
    const eqObj = req as Record<string, unknown>;
    const eqName = String(eqObj.name || "").trim();
    const rawType = String(eqObj.type || "").trim();
    if (!eqName && !rawType) continue;

    let resolvedType = codeByUpper.get(rawType.toUpperCase());
    if (!resolvedType && rawType) {
      resolvedType = codeByName.get(rawType.toLowerCase());
    }
    if (!resolvedType || !codeSet.has(resolvedType.toUpperCase())) {
      resolvedType = fallbackType;
    }

    const matchedType = validTypes.find((t) => t.code === resolvedType);
    equipment.push({
      type: resolvedType,
      type_name: matchedType?.name_ru || resolvedType,
      name: eqName || matchedType?.name_ru || resolvedType,
      brand: eqObj.brand ? String(eqObj.brand).trim() || null : null,
      model: eqObj.model ? String(eqObj.model).trim() || null : null,
      warranty_expires: normalizeWarrantyDate(eqObj.warranty_expires),
    });
  }
  return equipment;
}

function normalizePlan(
  rawPlan: unknown,
  validTypes: Array<{ code: string; name_ru: string }>,
): AiSetupPlan {
  if (!rawPlan || typeof rawPlan !== "object") {
    throw new Error("Пустой или некорректный ответ от LLM");
  }

  const obj = Array.isArray(rawPlan)
    ? { groups: rawPlan }
    : (rawPlan as Record<string, unknown>);
  const codeSet = new Set(validTypes.map((t) => t.code.toUpperCase()));
  const codeByName = new Map(
    validTypes.map((t) => [t.name_ru.trim().toLowerCase(), t.code]),
  );
  const codeByUpper = new Map(
    validTypes.map((t) => [t.code.toUpperCase(), t.code]),
  );
  const fallbackType = validTypes[0]?.code || "PC";

  const candidateGroups = Array.isArray(obj.groups)
    ? obj.groups
    : obj.data && typeof obj.data === "object" && Array.isArray((obj.data as any).groups)
      ? (obj.data as any).groups
      : null;

  // Compact groups format returned by LLM
  if (Array.isArray(candidateGroups) && candidateGroups.length > 0 && (candidateGroups[0]?.zone || candidateGroups[0]?.equipment)) {
    const zoneMap = new Map<string, Map<string, PlannedEquipment[]>>();
    let totalWorkstations = 0;

    for (const rg of candidateGroups) {
      if (!rg || typeof rg !== "object") continue;
      const gObj = rg as Record<string, unknown>;
      const zoneName = String(gObj.zone || gObj.name || "").trim();
      if (!zoneName) continue;

      if (!zoneMap.has(zoneName)) {
        zoneMap.set(zoneName, new Map());
      }
      const wsMap = zoneMap.get(zoneName)!;
      const rawTokens = Array.isArray(gObj.workstations)
        ? gObj.workstations
        : typeof gObj.workstations === "string"
          ? gObj.workstations.split(",").map((s) => s.trim())
          : [];
      const groupEquipment = normalizeEquipmentList(
        Array.isArray(gObj.equipment) ? gObj.equipment : [],
        validTypes,
        codeSet,
        codeByName,
        codeByUpper,
        fallbackType,
      );

      for (const rawTok of rawTokens) {
        for (const wsName of expandWorkstationToken(String(rawTok || ""))) {
          if (!wsMap.has(wsName)) {
            if (totalWorkstations >= 150) break;
            wsMap.set(wsName, []);
            totalWorkstations++;
          }
          wsMap.get(wsName)!.push(...groupEquipment);
        }
      }
    }

    const zones: PlannedZone[] = [];
    for (const [name, wsMap] of zoneMap) {
      const workstations: PlannedWorkstation[] = [];
      for (const [wsName, equipment] of wsMap) {
        workstations.push({ name: wsName, equipment });
      }
      if (workstations.length > 0) {
        zones.push({ name, workstations });
      }
    }

    if (zones.length === 0) {
      throw new Error("Не удалось извлечь корректные зоны и места");
    }

    return {
      summary: typeof obj.summary === "string" ? obj.summary.trim() : undefined,
      zones,
    };
  }

  // Standard zones format (e.g. from UI apply)
  const rawZones = Array.isArray(obj.zones) ? obj.zones : [];
  if (rawZones.length === 0) {
    console.warn(
      "Unexpected LLM plan shape in ai-setup:",
      JSON.stringify(rawPlan).slice(0, 500),
    );
    throw new Error("LLM не вернула ни одной зоны");
  }

  let totalWorkstations = 0;
  const zones: PlannedZone[] = [];

  for (const rz of rawZones.slice(0, 30)) {
    if (!rz || typeof rz !== "object") continue;
    const zObj = rz as Record<string, unknown>;
    const zoneName = String(zObj.name || "").trim();
    if (!zoneName) continue;

    const rawWs = Array.isArray(zObj.workstations) ? zObj.workstations : [];
    const workstations: PlannedWorkstation[] = [];

    for (const rws of rawWs) {
      if (totalWorkstations >= 150) break;
      if (!rws || typeof rws !== "object") continue;
      const wsObj = rws as Record<string, unknown>;
      const wsName = String(wsObj.name || "").trim();
      if (!wsName) continue;

      const equipment = normalizeEquipmentList(
        Array.isArray(wsObj.equipment) ? wsObj.equipment : [],
        validTypes,
        codeSet,
        codeByName,
        codeByUpper,
        fallbackType,
      );

      workstations.push({ name: wsName, equipment });
      totalWorkstations++;
    }

    if (workstations.length > 0 || rawWs.length === 0) {
      zones.push({ name: zoneName, workstations });
    }
  }

  if (zones.length === 0) {
    throw new Error("Не удалось извлечь корректные зоны и места");
  }

  return {
    summary: typeof obj.summary === "string" ? obj.summary.trim() : undefined,
    zones,
  };
}

async function callLlmForPlan(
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
        console.warn("Polza workplaces ai-setup status:", res.status);
      }
    } catch (err) {
      console.warn("Polza workplaces ai-setup error:", err);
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
      } else {
        console.warn("Gemini workplaces ai-setup status:", gRes.status);
      }
    } catch (err) {
      console.warn("Gemini workplaces ai-setup error:", err);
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
          max_tokens: 8192,
        }),
      });
      if (orRes.ok) {
        const data = await orRes.json();
        const content = data.choices?.[0]?.message?.content;
        if (content) return { raw: content, provider: "openrouter" };
      }
    } catch (err) {
      console.warn("OpenRouter workplaces ai-setup error:", err);
    }
  }

  throw new Error(
    "Нет доступного LLM-провайдера. Проверьте ключ Polza AI в настройках бренда или переменные окружения.",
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

    const hasClubEquipmentTypes = await hasColumn("equipment_types", "club_id");
    const typesResult = await query(
      hasClubEquipmentTypes
        ? `SELECT code, name_ru, default_cleaning_interval
           FROM equipment_types
           WHERE is_active = TRUE AND (club_id IS NULL OR club_id = $1)
           ORDER BY sort_order, name_ru`
        : `SELECT code, name_ru, default_cleaning_interval
           FROM equipment_types
           ORDER BY name_ru`,
      hasClubEquipmentTypes ? [clubId] : [],
    );
    const validTypes: Array<{
      code: string;
      name_ru: string;
      default_cleaning_interval?: number | null;
    }> = typesResult.rows;

    if (action === "preview") {
      const prompt = String(body?.prompt || "").trim();
      if (!prompt) {
        return NextResponse.json(
          { error: "Опишите зоны, места и оборудование" },
          { status: 400 },
        );
      }

      const typesList = validTypes
        .map((t) => `- "${t.code}": ${t.name_ru}`)
        .join("\n");

      const systemPrompt = `Ты помощник по настройке структуры компьютерного клуба.
Преобразуй ВЕСЬ текст пользователя в КОМПАКТНЫЙ МИНИФИЦИРОВАННЫЙ JSON (в одну строку, без отступов и лишних пробелов).

ДОСТУПНЫЕ ТИПЫ ОБОРУДОВАНИЯ (используй ТОЛЬКО эти коды в поле "type"):
${typesList}

ПРАВИЛА:
1. Формат ответа (строго валидный JSON без markdown и пояснений):
{"summary":"Краткая сводка","groups":[{"zone":"Название зоны","workstations":["ПК 34-38"],"equipment":[{"type":"MONITOR","name":"ASUS VG279QM1A","brand":"ASUS","model":"VG279QM1A","warranty_expires":"2028-07-01"}]}]}
2. ОБЯЗАТЕЛЬНО включи ВСЕ зоны и ВСЕ места из текста. Сохраняй точные названия зон, не объединяй похожие зоны (например "BootCamp-Ultra +" и "BootCamp-Ultra" — это ДВЕ РАЗНЫЕ зоны!).
3. Диапазоны в "workstations" пиши КОМПАКТНО строкой-диапазоном: "ПК 1-6", "ПК 13-18", "TV 1-3" или одиночно "TV 4" (бэкенд сам развернёт их в отдельные места). Проверяй точное количество мест в каждой зоне!
4. Если внутри зоны часть мест имеет другой монитор, клавиатуру или другую периферию — вынеси их в отдельную группу для той же зоны с тем же точным названием "zone".
5. ПРОСТЫЕ НАЗВАНИЯ И КОРОТКИЕ МОДЕЛИ (тип уже отображается отдельно под названием, НЕ дублируй слово-тип в "name"):
   - "name" — короткое название модели (2-4 слова, без лишних характеристик: "ПК RTX 4060", "ASUS VG279QM1A", "HyperX Cloud III", "ASUS ROG Strix Scope RX", "ASUS M3 Gen 2", "Кресло Knight Kraft", "Intel Core i5-12400F", "ASUS RTX 4060", "Kingston FURY 16GB", "Kingston NV2 250GB", "Segotep BM750W", "PlayStation 5", "Samsung UE65AU7500U").
   - "brand" — только бренд (1 слово: "ASUS", "Intel", "HyperX", "Kingston", "Samsung", "Sony", "Knight", "Segotep").
   - "model" — короткая модель без повтора бренда и без длинных характеристик (до 25 символов: "VG279QM1A", "Cloud III", "Scope RX", "M3 Gen 2", "i5-12400F", "RTX 4060", "FURY 16GB", "NV2 250GB", "Titan Yellow", "PS5").
6. Если указана гарантия (напр. "до 07.2028"), добавь "warranty_expires": "2028-07-01" (формат YYYY-MM-DD), иначе null.`;

      const { raw, provider } = await callLlmForPlan(clubId, systemPrompt, prompt);
      const parsed = extractJsonObject(raw);
      const plan = normalizePlan(parsed, validTypes);

      return NextResponse.json({ plan, provider });
    }

    // action === "apply"
    const plan = normalizePlan(body?.plan, validTypes);
    const hasEquipmentStatusColumn = await hasColumn("equipment", "status");

    const client = await getClient();
    try {
      await client.query("BEGIN");

      const [existingZonesRes, existingWsRes, instructionsRes] = await Promise.all([
        client.query(
          `SELECT id, name, display_order FROM club_zones WHERE club_id = $1`,
          [clubId],
        ),
        client.query(
          `SELECT id, name, zone FROM club_workstations WHERE club_id = $1`,
          [clubId],
        ),
        client.query(
          `SELECT equipment_type_code, default_interval_days
           FROM club_equipment_instructions
           WHERE club_id = $1`,
          [clubId],
        ),
      ]);

      const zoneMap = new Map<string, string>();
      let maxDisplayOrder = 0;
      for (const row of existingZonesRes.rows) {
        zoneMap.set(String(row.name).trim().toLowerCase(), row.name);
        if (Number(row.display_order) > maxDisplayOrder) {
          maxDisplayOrder = Number(row.display_order);
        }
      }

      const wsMap = new Map<string, string>();
      for (const row of existingWsRes.rows) {
        wsMap.set(String(row.name).trim().toLowerCase(), row.id);
      }

      const instructionIntervalMap = new Map<string, number>();
      for (const row of instructionsRes.rows) {
        if (row.default_interval_days) {
          instructionIntervalMap.set(
            row.equipment_type_code,
            Number(row.default_interval_days),
          );
        }
      }
      const typeIntervalMap = new Map<string, number>();
      for (const t of validTypes) {
        if (t.default_cleaning_interval) {
          typeIntervalMap.set(t.code, Number(t.default_cleaning_interval));
        }
      }

      let createdZones = 0;
      let createdWorkstations = 0;
      let skippedWorkstations = 0;
      let createdEquipment = 0;

      for (const zone of plan.zones) {
        const zoneKey = zone.name.trim().toLowerCase();
        let resolvedZoneName = zoneMap.get(zoneKey);

        if (!resolvedZoneName) {
          maxDisplayOrder += 1;
          await client.query(
            `INSERT INTO club_zones (club_id, name, display_order)
             VALUES ($1, $2, $3)`,
            [clubId, zone.name.trim(), maxDisplayOrder],
          );
          resolvedZoneName = zone.name.trim();
          zoneMap.set(zoneKey, resolvedZoneName);
          createdZones += 1;
        }

        for (const ws of zone.workstations) {
          const wsKey = ws.name.trim().toLowerCase();
          let workstationId = wsMap.get(wsKey);

          if (!workstationId) {
            let bindingCode = generateBindingCode();
            for (let attempt = 0; attempt < 10; attempt++) {
              const dup = await client.query(
                `SELECT 1 FROM club_workstations WHERE binding_code = $1`,
                [bindingCode],
              );
              if ((dup.rowCount || 0) === 0) break;
              bindingCode = generateBindingCode();
            }

            const wsRes = await client.query(
              `INSERT INTO club_workstations (club_id, name, zone, binding_code)
               VALUES ($1, $2, $3, $4)
               RETURNING id`,
              [clubId, ws.name.trim(), resolvedZoneName, bindingCode],
            );
            workstationId = wsRes.rows[0].id;
            wsMap.set(wsKey, workstationId!);
            createdWorkstations += 1;
          } else {
            skippedWorkstations += 1;
          }

          const componentTypeSet = new Set(COMPONENT_TYPES);
          const sortedEquipment = [
            ...ws.equipment.filter((item) => !componentTypeSet.has(item.type)),
            ...ws.equipment.filter((item) => componentTypeSet.has(item.type)),
          ];

          let pcEquipmentId: string | null = null;
          const hasComponents = sortedEquipment.some((item) =>
            componentTypeSet.has(item.type),
          );
          if (hasComponents && !sortedEquipment.some((item) => item.type === "PC")) {
            const existingPcRes = await client.query(
              `SELECT id FROM equipment
               WHERE club_id = $1 AND workstation_id = $2 AND type = 'PC' AND is_active = TRUE
               LIMIT 1`,
              [clubId, workstationId],
            );
            pcEquipmentId = existingPcRes.rows[0]?.id || null;
          }

          for (const eq of sortedEquipment) {
            const isComponent = componentTypeSet.has(eq.type);
            const parentEquipmentId = isComponent ? pcEquipmentId : null;
            const intervalDays =
              instructionIntervalMap.get(eq.type) ||
              typeIntervalMap.get(eq.type) ||
              30;

            const resolvedState = resolveEquipmentStateForPersistence({
              currentStatus: DEFAULT_EQUIPMENT_STATUS,
              currentIsActive: true,
              currentWorkstationId: null,
              requestedWorkstationId: workstationId,
              hasRequestedWorkstation: true,
            });

            const columns = [
              "club_id",
              "workstation_id",
              "parent_equipment_id",
              "type",
              "name",
              "brand",
              "model",
              "warranty_expires",
              "cleaning_interval_days",
              "is_active",
              "maintenance_enabled",
            ];
            const values: unknown[] = [
              clubId,
              resolvedState.workstation_id,
              parentEquipmentId,
              eq.type,
              eq.name,
              eq.brand || null,
              eq.model || null,
              eq.warranty_expires || null,
              intervalDays,
              resolvedState.is_active,
              !isComponent,
            ];

            if (hasEquipmentStatusColumn) {
              columns.push("status");
              values.push(resolvedState.status || DEFAULT_EQUIPMENT_STATUS);
            }

            const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");
            const eqRes = await client.query(
              `INSERT INTO equipment (${columns.join(", ")}) VALUES (${placeholders}) RETURNING id`,
              values,
            );

            if (eq.type === "PC" && !pcEquipmentId) {
              pcEquipmentId = eqRes.rows[0].id;
            }

            await client.query(
              `INSERT INTO equipment_moves (equipment_id, from_workstation_id, to_workstation_id, moved_by, reason)
               VALUES ($1, NULL, $2, $3, 'AI setup assignment')`,
              [eqRes.rows[0].id, workstationId, userId],
            );
            createdEquipment += 1;
          }
        }
      }

      await client.query("COMMIT");

      return NextResponse.json({
        createdZones,
        createdWorkstations,
        skippedWorkstations,
        createdEquipment,
      });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  } catch (error: any) {
    console.error("Workplaces AI Setup Error:", error);
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Ошибка AI-настройки" },
      { status },
    );
  }
}
