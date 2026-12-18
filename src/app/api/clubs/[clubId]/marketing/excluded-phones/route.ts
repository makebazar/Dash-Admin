import { NextResponse } from "next/server";
import { query } from "@/db";
import { requireClubApiAccess } from "@/lib/club-api-access";
import { ensureMarketingSnapshotsTable } from "@/lib/marketing-db";

export const dynamic = "force-dynamic";

function normalize10(raw: string): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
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
      `SELECT phone, comment, created_at
       FROM marketing_excluded_phones
       WHERE club_id = $1
       ORDER BY created_at DESC`,
      [clubId]
    );

    return NextResponse.json({
      phones: res.rows.map((r) => r.phone),
      items: res.rows,
    });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Failed to load excluded phones" },
      { status }
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);
    await ensureMarketingSnapshotsTable();

    const body = await request.json().catch(() => ({}));
    const rawItems: Array<{ phone: string; comment?: string }> = Array.isArray(body?.items)
      ? body.items
      : Array.isArray(body?.phones)
        ? body.phones.map((p: string) => ({ phone: p, comment: "" }))
        : [];

    const deduped = new Map<string, string>();
    for (const item of rawItems) {
      const norm = normalize10(item.phone);
      if (norm.length === 10) {
        deduped.set(norm, String(item.comment || "").trim().slice(0, 250));
      }
    }

    await query("DELETE FROM marketing_excluded_phones WHERE club_id = $1", [clubId]);

    for (const [phone, comment] of deduped.entries()) {
      await query(
        `INSERT INTO marketing_excluded_phones (club_id, phone, comment)
         VALUES ($1, $2, $3)
         ON CONFLICT (club_id, phone) DO UPDATE SET comment = EXCLUDED.comment`,
        [clubId, phone, comment]
      );
    }

    return NextResponse.json({
      ok: true,
      phones: Array.from(deduped.keys()),
    });
  } catch (error: any) {
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json(
      { error: error?.message || "Failed to save excluded phones" },
      { status }
    );
  }
}
