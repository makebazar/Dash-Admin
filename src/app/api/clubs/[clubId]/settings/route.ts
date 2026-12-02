import { NextResponse } from "next/server";
import { query } from "@/db";
import { cookies } from "next/headers";
import { ensureOwnerSubscriptionActive } from "@/lib/club-subscription-guard";
import {
  getClubApiAccess,
  hasModuleAccess,
  requireClubFullAccess,
  requireClubApiAccess,
} from "@/lib/club-api-access";
import { normalizeInventorySettings } from "@/lib/inventory-settings";

// GET: Get club settings
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const { clubId } = await params;
    await requireClubApiAccess(clubId);

    const result = await query(
      `SELECT id, name, address, city, timezone, day_start_hour, night_start_hour, inventory_required, inventory_settings, lateness_settings, ip_address, promo_settings FROM clubs WHERE id = $1`,
      [clubId],
    );

    if ((result.rowCount || 0) === 0) {
      return NextResponse.json({ error: "Club not found" }, { status: 404 });
    }

    // Fetch additional data for settings UI
    const warehousesRes = await query(
      `SELECT id, name FROM warehouses WHERE club_id = $1 ORDER BY name`,
      [clubId],
    );
    const metricsRes = await query(
      `SELECT key, label FROM system_metrics WHERE type = 'MONEY' ORDER BY label`,
    );

    return NextResponse.json({
      club: {
        ...result.rows[0],
        inventory_settings: normalizeInventorySettings(
          result.rows[0]?.inventory_settings,
        ),
      },
      warehouses: warehousesRes.rows,
      metrics: metricsRes.rows,
    });
  } catch (error: any) {
    const status = error?.status;
    if (status) {
      return NextResponse.json(
        { error: status === 401 ? "Unauthorized" : "Forbidden" },
        { status },
      );
    }
    console.error("Get Club Settings Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// PATCH: Update club settings
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const { clubId } = await params;
    const body = await request.json();

    const access = await getClubApiAccess(clubId);

    if (!hasModuleAccess(access, "settings_general", "edit", clubId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const guard = await ensureOwnerSubscriptionActive(clubId, access.userId);
    if (!guard.ok) return guard.response;

    // Build update query
    const updates: string[] = [];
    const values: any[] = [];
    let idx = 1;

    if (body.name !== undefined) {
      updates.push(`name = $${idx++}`);
      values.push(body.name);
    }
    if (body.address !== undefined) {
      updates.push(`address = $${idx++}`);
      values.push(body.address);
    }
    if (body.city !== undefined) {
      updates.push(`city = $${idx++}`);
      values.push(body.city || null);
    }
    if (body.timezone !== undefined) {
      updates.push(`timezone = $${idx++}`);
      values.push(body.timezone);
    }
    if (body.day_start_hour !== undefined) {
      updates.push(`day_start_hour = $${idx++}`);
      values.push(body.day_start_hour);
    }
    if (body.night_start_hour !== undefined) {
      updates.push(`night_start_hour = $${idx++}`);
      values.push(body.night_start_hour);
    }
    if (body.inventory_settings !== undefined) {
      updates.push(`inventory_settings = $${idx++}`);
      values.push(normalizeInventorySettings(body.inventory_settings));
    }
    if (body.ip_address !== undefined) {
      updates.push(`ip_address = $${idx++}`);
      values.push(body.ip_address || null);
    }
    if (body.lateness_settings !== undefined) {
      updates.push(`lateness_settings = $${idx++}`);
      values.push(JSON.stringify(body.lateness_settings));
    }

    if (updates.length === 0) {
      return NextResponse.json(
        { error: "No fields to update" },
        { status: 400 },
      );
    }

    values.push(clubId);

    const result = await query(
      `UPDATE clubs SET ${updates.join(", ")} WHERE id = $${idx} RETURNING id, name, address, city, timezone, day_start_hour, night_start_hour, inventory_required, inventory_settings, lateness_settings, ip_address, promo_settings`,
      values,
    );

    return NextResponse.json({
      success: true,
      club: {
        ...result.rows[0],
        inventory_settings: normalizeInventorySettings(
          result.rows[0]?.inventory_settings,
        ),
      },
    });
  } catch (error: any) {
    console.error("Update Club Settings Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
