import { NextRequest, NextResponse } from "next/server";
import { query } from "@/db";
import { requireModuleAccess } from "@/lib/club-api-access";
import { normalizeTaxParams } from "@/lib/tax-engine";

const DEFAULT_REGIME = "usn6";

function serialize(row: any) {
  return {
    club_id: row.club_id,
    tax_regime: row.tax_regime || DEFAULT_REGIME,
    custom_tax_rate: parseFloat(row.custom_tax_rate || 6),
    patent_cost: parseFloat(row.patent_cost || 12500),
    limit_exceeded: Boolean(row.limit_exceeded),
    usn_categories: Array.isArray(row.usn_categories)
      ? row.usn_categories
      : row.usn_categories
        ? JSON.parse(row.usn_categories)
        : [],
    tax_params: normalizeTaxParams(row.tax_params, Boolean(row.limit_exceeded)),
  };
}

// GET /api/clubs/[clubId]/finance/settings
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireModuleAccess(clubId, "finance", "view");

    const result = await query(
      `SELECT * FROM club_finance_settings WHERE club_id = $1`,
      [clubId]
    );

    if (result.rows.length === 0) {
      // Return defaults if not set yet
      return NextResponse.json({
        settings: serialize({
          club_id: parseInt(clubId),
          tax_regime: DEFAULT_REGIME,
          custom_tax_rate: 6.0,
          patent_cost: 12500.0,
          limit_exceeded: false,
          usn_categories: [],
          tax_params: {},
        }),
      });
    }

    return NextResponse.json({ settings: serialize(result.rows[0]) });
  } catch (error: any) {
    console.error("Failed to fetch finance settings:", error);
    return NextResponse.json(
      { error: error.message || "Failed to fetch finance settings" },
      { status: 500 }
    );
  }
}

// POST /api/clubs/[clubId]/finance/settings
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ clubId: string }> }
) {
  try {
    const { clubId } = await params;
    await requireModuleAccess(clubId, "finance", "edit");

    const body = await request.json();
    const {
      tax_regime = DEFAULT_REGIME,
      custom_tax_rate = 6.0,
      patent_cost = 12500.0,
      limit_exceeded = false,
      usn_categories = [],
      tax_params = {},
    } = body;

    // Идемпотентно: колонка появилась позже исходной миграции
    await query(
      `ALTER TABLE club_finance_settings ADD COLUMN IF NOT EXISTS tax_params JSONB DEFAULT '{}'::jsonb`
    );

    const upsertResult = await query(
      `INSERT INTO club_finance_settings 
        (club_id, tax_regime, custom_tax_rate, patent_cost, limit_exceeded, usn_categories, tax_params, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, NOW())
       ON CONFLICT (club_id) DO UPDATE SET
        tax_regime = EXCLUDED.tax_regime,
        custom_tax_rate = EXCLUDED.custom_tax_rate,
        patent_cost = EXCLUDED.patent_cost,
        limit_exceeded = EXCLUDED.limit_exceeded,
        usn_categories = EXCLUDED.usn_categories,
        tax_params = EXCLUDED.tax_params,
        updated_at = NOW()
       RETURNING *`,
      [
        clubId,
        tax_regime,
        custom_tax_rate,
        patent_cost,
        limit_exceeded,
        JSON.stringify(usn_categories),
        JSON.stringify(normalizeTaxParams(tax_params, limit_exceeded)),
      ]
    );

    return NextResponse.json({ success: true, settings: serialize(upsertResult.rows[0]) });
  } catch (error: any) {
    console.error("Failed to save finance settings:", error);
    return NextResponse.json(
      { error: error.message || "Failed to save finance settings" },
      { status: 500 }
    );
  }
}
