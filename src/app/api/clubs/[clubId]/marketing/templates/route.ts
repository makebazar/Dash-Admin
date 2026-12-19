import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    await ensureMarketingSnapshotsTable();

    const res = await query(
      `SELECT id, title, goal, body, promo_code, created_at
       FROM marketing_templates
       WHERE club_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [clubId]
    );
    return NextResponse.json(res.rows);
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось загрузить шаблоны" },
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
    const title = String(body?.title || "").trim().slice(0, 160);
    const text = String(body?.body || "").trim();
    const goal = String(body?.goal || "").trim().slice(0, 120);
    const promoCode = String(body?.promoCode || "").trim().slice(0, 64);

    if (!title || !text) {
      return NextResponse.json(
        { error: "Укажите название и текст шаблона" },
        { status: 400 }
      );
    }

    const res = await query(
      `INSERT INTO marketing_templates (club_id, title, goal, body, promo_code)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, title, goal, body, promo_code, created_at`,
      [clubId, title, goal, text, promoCode]
    );

    return NextResponse.json({ ok: true, template: res.rows[0] }, { status: 201 });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось сохранить шаблон" },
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
    const id = searchParams.get("id") || "";
    if (!id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }

    await query(
      `DELETE FROM marketing_templates WHERE id = $1 AND club_id = $2`,
      [id, clubId]
    );
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Не удалось удалить шаблон" },
      { status }
    );
  }
}
