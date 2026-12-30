import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { query } from "@/db";
import { getClubApiAccess, hasModuleAccess } from "@/lib/club-api-access";
import { getClubLangameSettings } from "@/lib/marketing-db";
import { LangameMcpClient } from "@/lib/langame-mcp";
import {
  normalizePcKey,
  type DailyLoadingPoint,
  type MapAnalyticsPayload,
} from "@/lib/club-map";
import { ensureClubFloorMapsTable } from "@/lib/club-map-db";

const CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

function formatYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const userId = (await cookies()).get("session_user_id")?.value;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { clubId } = await params;
    const access = await getClubApiAccess(clubId);
    const hasView = hasModuleAccess(access, "equipment", "view", clubId);
    if (!hasView) {
      const { getEmployeeRoleAccess } = await import("@/lib/employee-role-access");
      const roleAccess = await getEmployeeRoleAccess(clubId);
      if (!roleAccess.settings.workstations_view_enabled) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const { searchParams } = new URL(request.url);
    const rawDays = Number(searchParams.get("days") || 14);
    const days = [7, 14, 30, 90].includes(rawDays) ? rawDays : 14;
    const force = searchParams.get("force") === "1";

    const clubIdNum = Number(clubId);
    const cacheKey = `days_${days}`;

    await ensureClubFloorMapsTable();

    // Check cache first
    if (!force) {
      const cacheRes = await query(
        `SELECT analytics_cache -> $2 AS cached FROM club_floor_maps WHERE club_id = $1`,
        [clubIdNum, cacheKey]
      );
      const cached = cacheRes.rows[0]?.cached as MapAnalyticsPayload | null;
      if (cached?.fetchedAt && Date.now() - new Date(cached.fetchedAt).getTime() < CACHE_TTL_MS) {
        return NextResponse.json({ ...cached, fromCache: true });
      }
    }

    const lgSettings = await getClubLangameSettings(clubIdNum);
    if (!lgSettings?.mcpUrl || !lgSettings?.bearerToken) {
      return NextResponse.json(
        { error: "LANGAME MCP не подключён для этого клуба" },
        { status: 400 }
      );
    }

    const now = new Date();
    const fromDate = new Date(now.getTime() - (days - 1) * 86400_000);
    const dateFrom = formatYmd(fromDate);
    const dateTo = formatYmd(now);
    const lgClubId = Number(lgSettings.langameClubId || 1);

    const client = new LangameMcpClient(lgSettings.mcpUrl, lgSettings.bearerToken);

    const [hoursRes, moneyRes, snapRes] = await Promise.all([
      client.callRoute("POST /analytics/loading_detailed", {
        body: {
          date_from: dateFrom,
          date_to: dateTo,
          display_mode: "hours",
          club_ids: [lgClubId],
          include_employee_sessions: false,
        },
      }),
      client.callRoute("POST /analytics/loading_detailed", {
        body: {
          date_from: dateFrom,
          date_to: dateTo,
          display_mode: "money",
          club_ids: [lgClubId],
          include_employee_sessions: false,
        },
      }),
      query(
        `SELECT pc_data FROM marketing_snapshots WHERE club_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [clubIdNum]
      ).catch(() => ({ rows: [] })),
    ]);

    const hoursItems: any[] = Array.isArray(hoursRes?.data?.items) ? hoursRes.data.items : [];
    const moneyItems: any[] = Array.isArray(moneyRes?.data?.items) ? moneyRes.data.items : [];

    // Index money by date -> uuid
    const moneyByDate = new Map<string, Map<string, number>>();
    for (const dayItem of moneyItems) {
      const dateStr = String(dayItem?.date || "");
      if (!dateStr) continue;
      const devMap = new Map<string, number>();
      for (const d of dayItem?.devices || []) {
        if (d?.uuid) devMap.set(String(d.uuid).toUpperCase(), Number(d.value || 0));
      }
      moneyByDate.set(dateStr, devMap);
    }

    // Build daily array combining hours + money + zone name
    const daily: DailyLoadingPoint[] = [];
    const allDates = new Set<string>([
      ...hoursItems.map((i) => String(i?.date || "")).filter(Boolean),
      ...moneyItems.map((i) => String(i?.date || "")).filter(Boolean),
    ]);

    const hoursByDate = new Map<string, any>();
    for (const h of hoursItems) {
      if (h?.date) hoursByDate.set(String(h.date), h);
    }
    const moneyItemByDate = new Map<string, any>();
    for (const m of moneyItems) {
      if (m?.date) moneyItemByDate.set(String(m.date), m);
    }

    for (const dateStr of Array.from(allDates).sort()) {
      const hDay = hoursByDate.get(dateStr);
      const mDay = moneyItemByDate.get(dateStr);
      const zoneNameById = new Map<number, string>();
      for (const z of [...(hDay?.zones || []), ...(mDay?.zones || [])]) {
        if (z?.zone_id && z?.zone_name) {
          zoneNameById.set(Number(z.zone_id), String(z.zone_name).trim());
        }
      }

      const mMap = moneyByDate.get(dateStr) || new Map<string, number>();
      const seen = new Set<string>();
      const devices: DailyLoadingPoint["devices"] = [];

      for (const d of hDay?.devices || []) {
        const uuid = String(d?.uuid || "").toUpperCase();
        if (!uuid) continue;
        seen.add(uuid);
        const zoneId = d?.zone_id != null ? Number(d.zone_id) : null;
        devices.push({
          uuid,
          name: String(d?.device_name || "").trim(),
          zoneId,
          zoneName: (zoneId != null ? zoneNameById.get(zoneId) : "") || "",
          hours: Number(d?.value || 0),
          money: mMap.get(uuid) || 0,
        });
      }

      // Include any device present only in money response
      for (const d of mDay?.devices || []) {
        const uuid = String(d?.uuid || "").toUpperCase();
        if (!uuid || seen.has(uuid)) continue;
        const zoneId = d?.zone_id != null ? Number(d.zone_id) : null;
        devices.push({
          uuid,
          name: String(d?.device_name || "").trim(),
          zoneId,
          zoneName: (zoneId != null ? zoneNameById.get(zoneId) : "") || "",
          hours: 0,
          money: Number(d?.value || 0),
        });
      }

      daily.push({ date: dateStr, devices });
    }

    const snapshotByPc: MapAnalyticsPayload["snapshotByPc"] = {};
    const pcData = snapRes.rows[0]?.pc_data;
    if (Array.isArray(pcData)) {
      for (const row of pcData) {
        const key = normalizePcKey(row?.pc);
        if (!key) continue;
        snapshotByPc[key] = {
          sessions: Number(row?.sessions || 0),
          uniqueGuests: Number(row?.uniqueGuests || 0),
          rub: Number(row?.rub || 0),
          bonus: Number(row?.bonus || 0),
        };
      }
    }

    const payload: MapAnalyticsPayload = {
      fetchedAt: new Date().toISOString(),
      dateFrom,
      dateTo,
      days,
      daily,
      snapshotByPc,
    };

    // Persist in cache
    await query(
      `INSERT INTO club_floor_maps (club_id, analytics_cache, updated_at)
       VALUES ($1, jsonb_build_object($2::text, $3::jsonb), NOW())
       ON CONFLICT (club_id)
       DO UPDATE SET analytics_cache = COALESCE(club_floor_maps.analytics_cache, '{}'::jsonb) || jsonb_build_object($2::text, $3::jsonb)`,
      [clubIdNum, cacheKey, JSON.stringify(payload)]
    );

    return NextResponse.json({ ...payload, fromCache: false });
  } catch (err: any) {
    console.error("GET /equipment/map/analytics error:", err);
    return NextResponse.json(
      { error: err?.message || "Не удалось загрузить аналитику из LANGAME" },
      { status: 500 }
    );
  }
}
