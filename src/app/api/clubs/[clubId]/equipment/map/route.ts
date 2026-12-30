import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { query } from "@/db";
import { getClubApiAccess, hasModuleAccess } from "@/lib/club-api-access";
import { getClubLangameSettings } from "@/lib/marketing-db";
import { LangameMcpClient } from "@/lib/langame-mcp";
import {
  DEFAULT_CLUB_MAP_LAYOUT,
  convertLangameSchemaToSeats,
  normalizeLayout,
} from "@/lib/club-map";
import { ensureClubFloorMapsTable } from "@/lib/club-map-db";

async function checkAccess(clubId: string, mode: "view" | "manage") {
  const userId = (await cookies()).get("session_user_id")?.value;
  if (!userId) return { ok: false, status: 401, error: "Unauthorized" };

  const access = await getClubApiAccess(clubId);
  const allowed =
    mode === "manage"
      ? hasModuleAccess(access, "equipment", "edit", clubId)
      : hasModuleAccess(access, "equipment", "view", clubId);

  if (allowed) return { ok: true as const };

  if (mode === "view") {
    const { getEmployeeRoleAccess } = await import("@/lib/employee-role-access");
    const roleAccess = await getEmployeeRoleAccess(clubId);
    if (roleAccess.settings.workstations_view_enabled) {
      return { ok: true as const };
    }
  }

  return { ok: false, status: 403, error: "Forbidden" };
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const auth = await checkAccess(clubId, "view");
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const clubIdNum = Number(clubId);
    await ensureClubFloorMapsTable();

    const [mapRes, wsRes, lgSettings] = await Promise.all([
      query(`SELECT layout, updated_at FROM club_floor_maps WHERE club_id = $1`, [clubIdNum]),
      query(
        `SELECT id, name, zone, is_active FROM club_workstations WHERE club_id = $1 ORDER BY zone NULLS LAST, name`,
        [clubIdNum]
      ).catch(() => ({ rows: [] })),
      getClubLangameSettings(clubIdNum).catch(() => null),
    ]);

    const row = mapRes.rows[0];
    const layout = row ? normalizeLayout(row.layout) : { ...DEFAULT_CLUB_MAP_LAYOUT };
    const workstations = (wsRes.rows || []).map((w: any) => ({
      id: String(w.id),
      name: String(w.name || ""),
      zone: w.zone ? String(w.zone) : null,
      isActive: w.is_active !== false,
    }));

    const hasLangame = Boolean(lgSettings?.mcpUrl && lgSettings?.bearerToken);

    return NextResponse.json({
      layout,
      updatedAt: row?.updated_at || null,
      workstations,
      hasLangame,
    });
  } catch (err: any) {
    console.error("GET /equipment/map error:", err);
    return NextResponse.json({ error: err?.message || "Internal error" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const auth = await checkAccess(clubId, "manage");
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const clubIdNum = Number(clubId);
    const body = await request.json().catch(() => ({}));
    const layout = normalizeLayout(body?.layout);

    await ensureClubFloorMapsTable();
    await query(
      `INSERT INTO club_floor_maps (club_id, layout, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (club_id)
       DO UPDATE SET layout = EXCLUDED.layout, updated_at = NOW()`,
      [clubIdNum, JSON.stringify(layout)]
    );

    return NextResponse.json({ ok: true, layout });
  } catch (err: any) {
    console.error("PUT /equipment/map error:", err);
    return NextResponse.json({ error: err?.message || "Internal error" }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    const auth = await checkAccess(clubId, "manage");
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const clubIdNum = Number(clubId);
    const body = await request.json().catch(() => ({}));
    if (body?.action !== "import_langame") {
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }

    const lgSettings = await getClubLangameSettings(clubIdNum);
    if (!lgSettings?.mcpUrl || !lgSettings?.bearerToken) {
      return NextResponse.json(
        { error: "LANGAME MCP не настроен для этого клуба (настройте в Маркетинг → LANGAME)" },
        { status: 400 }
      );
    }

    const client = new LangameMcpClient(lgSettings.mcpUrl, lgSettings.bearerToken);
    const lgClubId = Number(lgSettings.langameClubId || 1);

    const [adminSchema, devicesRes, filtersRes, wsRes, existingMapRes] = await Promise.all([
      client
        .callRoute("GET /club_schema_admin/{club}", { path: { club: String(lgClubId) } })
        .catch(() => null),
      client
        .callRoute("GET /club_schema/{club}/devices", { path: { club: String(lgClubId) } })
        .catch(() => null),
      client.callRoute("GET /analytics/loading_detailed/filters", {}).catch(() => null),
      query(`SELECT id, name, zone FROM club_workstations WHERE club_id = $1`, [clubIdNum]).catch(
        () => ({ rows: [] })
      ),
      (async () => {
        await ensureClubFloorMapsTable();
        return query(`SELECT layout FROM club_floor_maps WHERE club_id = $1`, [clubIdNum]);
      })(),
    ]);

    let schema = adminSchema;
    const hasAdminSeats = Array.isArray(schema?.item?.data) && schema.item.data.some((x: any) => x?.scheme_type === "seat");
    if (!hasAdminSeats) {
      schema = await client
        .callRoute("GET /club_schema/{club}", { path: { club: String(lgClubId) } })
        .catch(() => null);
    }

    // Build UUID -> zoneName map from loading_detailed/filters
    const zoneNameById = new Map<number, string>();
    for (const z of filtersRes?.data?.zones || []) {
      if (z?.id && z?.name) zoneNameById.set(Number(z.id), String(z.name).trim());
    }
    const zoneByUuid = new Map<string, string>();
    for (const d of filtersRes?.data?.devices || []) {
      if (Number(d?.club_id) !== lgClubId) continue;
      if (d?.uuid && d?.zone_id) {
        const zName = zoneNameById.get(Number(d.zone_id));
        if (zName) zoneByUuid.set(String(d.uuid).toUpperCase(), zName);
      }
    }

    const workstations = (wsRes.rows || []).map((w: any) => ({
      id: String(w.id),
      name: String(w.name || ""),
      zone: w.zone ? String(w.zone) : null,
    }));

    const devicesList = Array.isArray(devicesRes?.items) ? devicesRes.items : [];
    const importedSeats = convertLangameSchemaToSeats(schema, devicesList, zoneByUuid, workstations);

    if (importedSeats.length === 0) {
      return NextResponse.json(
        { error: "В LANGAME не найдена схема мест для этого клуба — вы можете расставить места вручную." },
        { status: 404 }
      );
    }

    const existingLayout = existingMapRes.rows[0]
      ? normalizeLayout(existingMapRes.rows[0].layout)
      : { ...DEFAULT_CLUB_MAP_LAYOUT };

    const nextLayout = {
      ...existingLayout,
      seats: importedSeats,
    };

    await query(
      `INSERT INTO club_floor_maps (club_id, layout, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (club_id)
       DO UPDATE SET layout = EXCLUDED.layout, updated_at = NOW()`,
      [clubIdNum, JSON.stringify(nextLayout)]
    );

    return NextResponse.json({
      ok: true,
      importedCount: importedSeats.length,
      layout: nextLayout,
    });
  } catch (err: any) {
    console.error("POST /equipment/map error:", err);
    return NextResponse.json({ error: err?.message || "Не удалось импортировать схему" }, { status: 500 });
  }
}
