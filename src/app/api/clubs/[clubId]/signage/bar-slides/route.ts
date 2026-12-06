import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubFullAccess, requireModuleAccess } from "@/lib/club-api-access";
import {
  createDefaultSignageBarConfig,
  normalizeSignageBarConfig,
} from "@/lib/signage-bar";
import { ensureSignageBarTable, loadClubBarCatalog } from "@/lib/signage-bar-db";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const { clubId } = await params;
    await requireModuleAccess(clubId, "signage", "view");
    await ensureSignageBarTable();

    const [slidesRes, catalog] = await Promise.all([
      query(
        `
        SELECT id, club_id, name, template_type, config_json, created_at, updated_at
        FROM club_signage_bar_slides
        WHERE club_id = $1
        ORDER BY created_at ASC
        `,
        [clubId],
      ),
      loadClubBarCatalog(clubId),
    ]);

    return NextResponse.json({
      slides: slidesRes.rows.map((row: any) => ({
        id: String(row.id),
        clubId: Number(row.club_id),
        name: String(row.name || "Барное меню"),
        templateType: String(row.template_type || "bar"),
        config: normalizeSignageBarConfig(row.config_json),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })),
      catalog,
    });
  } catch (error: any) {
    const status = error?.status;
    if (status) {
      return NextResponse.json(
        { error: status === 401 ? "Unauthorized" : "Forbidden" },
        { status },
      );
    }
    console.error("Get signage bar slides error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const { clubId } = await params;
    await requireClubFullAccess(clubId);
    await ensureSignageBarTable();

    const body = await request.json().catch(() => ({}));
    const name = String(body?.name || "Барное меню").trim().slice(0, 120) || "Барное меню";
    const orientation = body?.orientation === "portrait" ? "portrait" : "landscape";
    const config = body?.config
      ? normalizeSignageBarConfig(body.config)
      : createDefaultSignageBarConfig(orientation);

    const insertRes = await query(
      `
      INSERT INTO club_signage_bar_slides (club_id, name, template_type, config_json)
      VALUES ($1, $2, 'bar', $3::jsonb)
      RETURNING id, club_id, name, template_type, config_json, created_at, updated_at
      `,
      [clubId, name, JSON.stringify(config)],
    );

    const row = insertRes.rows[0];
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
    console.error("Create signage bar slide error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
