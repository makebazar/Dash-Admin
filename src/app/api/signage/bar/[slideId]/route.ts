import { NextResponse } from "next/server";
import { query } from "@/db";
import { normalizeSignageBarConfig } from "@/lib/signage-bar";
import { ensureSignageBarTable, loadClubBarCatalog } from "@/lib/signage-bar-db";

export const dynamic = "force-dynamic";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slideId: string }> },
) {
  try {
    const { slideId } = await params;
    if (!UUID_RE.test(slideId)) {
      return NextResponse.json({ error: "Слайд не найден" }, { status: 404 });
    }

    await ensureSignageBarTable();
    const res = await query(
      `
      SELECT id, club_id, name, template_type, config_json, updated_at
      FROM club_signage_bar_slides
      WHERE id = $1
      LIMIT 1
      `,
      [slideId],
    );

    if ((res.rowCount || 0) === 0) {
      return NextResponse.json({ error: "Слайд не найден" }, { status: 404 });
    }

    const row = res.rows[0];
    const catalog = await loadClubBarCatalog(row.club_id);

    return NextResponse.json(
      {
        slide: {
          id: String(row.id),
          clubId: Number(row.club_id),
          name: String(row.name || "Барное меню"),
          templateType: String(row.template_type || "bar"),
          config: normalizeSignageBarConfig(row.config_json),
          updatedAt: row.updated_at,
        },
        catalog,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      },
    );
  } catch (error) {
    console.error("Public signage bar slide error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
