import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";

export const dynamic = "force-dynamic";

function serializePreset(r: any) {
  return {
    id: r.id,
    name: String(r.name || ""),
    description: String(r.description || ""),
    rules: r.rules && typeof r.rules === "object" ? r.rules : {},
    defaultTemplate: String(r.default_template || ""),
    defaultPromoCode: String(r.default_promo_code || ""),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    await ensureMarketingSnapshotsTable();

    const res = await query(
      `SELECT id, name, description, rules, default_template, default_promo_code, created_at, updated_at
       FROM marketing_segment_presets
       WHERE club_id = $1
       ORDER BY created_at ASC`,
      [clubId]
    );
    return NextResponse.json(res.rows.map(serializePreset));
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось загрузить пресеты" },
      { status }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    await ensureMarketingSnapshotsTable();

    const body = await request.json().catch(() => ({}));
    const name = String(body?.name || "").trim().slice(0, 120);
    if (!name) {
      return NextResponse.json({ error: "Укажите название пресета" }, { status: 400 });
    }
    const description = String(body?.description || "").trim().slice(0, 240);
    const rules = body?.rules && typeof body.rules === "object" ? body.rules : {};
    const defaultTemplate = String(body?.defaultTemplate || "").trim();
    const defaultPromoCode = String(body?.defaultPromoCode || "").trim().slice(0, 64);

    const res = await query(
      `INSERT INTO marketing_segment_presets
        (club_id, name, description, rules, default_template, default_promo_code)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)
       RETURNING id, name, description, rules, default_template, default_promo_code, created_at, updated_at`,
      [clubId, name, description, JSON.stringify(rules), defaultTemplate, defaultPromoCode]
    );
    return NextResponse.json(serializePreset(res.rows[0]), { status: 201 });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось создать пресет" },
      { status }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    await ensureMarketingSnapshotsTable();

    const body = await request.json().catch(() => ({}));
    const id = String(body?.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Не указан id пресета" }, { status: 400 });
    }
    const name = String(body?.name || "").trim().slice(0, 120);
    if (!name) {
      return NextResponse.json({ error: "Укажите название пресета" }, { status: 400 });
    }
    const description = String(body?.description || "").trim().slice(0, 240);
    const rules = body?.rules && typeof body.rules === "object" ? body.rules : {};
    const defaultTemplate = String(body?.defaultTemplate || "").trim();
    const defaultPromoCode = String(body?.defaultPromoCode || "").trim().slice(0, 64);

    const res = await query(
      `UPDATE marketing_segment_presets
       SET name = $3,
           description = $4,
           rules = $5::jsonb,
           default_template = $6,
           default_promo_code = $7,
           updated_at = NOW()
       WHERE id = $1 AND club_id = $2
       RETURNING id, name, description, rules, default_template, default_promo_code, created_at, updated_at`,
      [id, clubId, name, description, JSON.stringify(rules), defaultTemplate, defaultPromoCode]
    );
    if (res.rows.length === 0) {
      return NextResponse.json({ error: "Пресет не найден" }, { status: 404 });
    }
    return NextResponse.json(serializePreset(res.rows[0]));
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось обновить пресет" },
      { status }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    await ensureMarketingSnapshotsTable();

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Не указан id пресета" }, { status: 400 });
    }
    await query(
      `DELETE FROM marketing_segment_presets WHERE id = $1 AND club_id = $2`,
      [id, clubId]
    );
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось удалить пресет" },
      { status }
    );
  }
}
