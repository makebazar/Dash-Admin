import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubFullAccess } from "@/lib/club-api-access";
import { normalizeSignageBarConfig } from "@/lib/signage-bar";
import { ensureSignageBarTable } from "@/lib/signage-bar-db";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ clubId: string; slideId: string }> },
) {
  try {
    const { clubId, slideId } = await params;
    await requireClubFullAccess(clubId);
    if (!UUID_RE.test(slideId)) {
      return NextResponse.json({ error: "Некорректный ID слайда" }, { status: 400 });
    }

    await ensureSignageBarTable();
    const body = await request.json().catch(() => ({}));

    const existingRes = await query(
      `SELECT id, name, config_json FROM club_signage_bar_slides WHERE id = $1 AND club_id = $2 LIMIT 1`,
      [slideId, clubId],
    );
    if ((existingRes.rowCount || 0) === 0) {
      return NextResponse.json({ error: "Слайд не найден" }, { status: 404 });
    }

    const existing = existingRes.rows[0];
    const nextName =
      typeof body?.name === "string" && body.name.trim()
        ? body.name.trim().slice(0, 120)
        : String(existing.name || "Барное меню");
    const nextConfig =
      body?.config !== undefined
        ? normalizeSignageBarConfig(body.config)
        : normalizeSignageBarConfig(existing.config_json);

    const updateRes = await query(
      `
      UPDATE club_signage_bar_slides
      SET name = $3, config_json = $4::jsonb, updated_at = NOW()
      WHERE id = $1 AND club_id = $2
      RETURNING id, club_id, name, template_type, config_json, created_at, updated_at
      `,
      [slideId, clubId, nextName, JSON.stringify(nextConfig)],
    );

    const row = updateRes.rows[0];
    return NextResponse.json({
      slide: {
        id: String(row.id),
        clubId: Number(row.club_id),
        name: String(row.name),
        templateType: String(row.template_type || "bar"),
        config: normalizeSignageBarConfig(row.config_json),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
    });
  } catch (error: any) {
    const status = error?.status;
    if (status) {
      return NextResponse.json(
        { error: status === 401 ? "Unauthorized" : "Forbidden" },
        { status },
      );
    }
    console.error("Update signage bar slide error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ clubId: string; slideId: string }> },
) {
  try {
    const { clubId, slideId } = await params;
    await requireClubFullAccess(clubId);
    if (!UUID_RE.test(slideId)) {
      return NextResponse.json({ error: "Некорректный ID слайда" }, { status: 400 });
    }

    await ensureSignageBarTable();
    await query(
      `DELETE FROM club_signage_bar_slides WHERE id = $1 AND club_id = $2`,
      [slideId, clubId],
    );

    return NextResponse.json({ success: true });
  } catch (error: any) {
    const status = error?.status;
    if (status) {
      return NextResponse.json(
        { error: status === 401 ? "Unauthorized" : "Forbidden" },
        { status },
      );
    }
    console.error("Delete signage bar slide error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
