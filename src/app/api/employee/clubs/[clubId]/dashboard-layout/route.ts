import { NextResponse } from "next/server";
import { query } from "@/db";
import { getEmployeeRoleAccess } from "@/lib/employee-role-access";
import { mergeDashboardLayout } from "@/lib/employee-dashboard-layout";

export const dynamic = "force-dynamic";

async function ensureSchema() {
  await query(`
    CREATE TABLE IF NOT EXISTS employee_dashboard_layouts (
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      layout JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMP DEFAULT NOW(),
      PRIMARY KEY (club_id, user_id)
    );
  `);
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const { clubId } = await params;
    const access = await getEmployeeRoleAccess(clubId);
    await ensureSchema();

    const res = await query(
      `SELECT layout FROM employee_dashboard_layouts WHERE club_id = $1 AND user_id = $2 LIMIT 1`,
      [clubId, access.userId],
    );

    const saved = res.rows[0]?.layout ?? null;
    const layout = mergeDashboardLayout(saved);
    return NextResponse.json({ layout, hasSaved: res.rows.length > 0 });
  } catch (error: any) {
    const status = error?.status;
    if (status) {
      return NextResponse.json(
        { error: status === 401 ? "Unauthorized" : "Forbidden" },
        { status },
      );
    }
    console.error("GET employee dashboard layout error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const { clubId } = await params;
    const access = await getEmployeeRoleAccess(clubId);
    await ensureSchema();

    const body = await request.json().catch(() => null);
    if (!body || !Array.isArray(body.layout)) {
      return NextResponse.json(
        { error: "Invalid layout payload" },
        { status: 400 },
      );
    }

    const sanitized = mergeDashboardLayout(body.layout);

    await query(
      `
      INSERT INTO employee_dashboard_layouts (club_id, user_id, layout, updated_at)
      VALUES ($1, $2, $3::jsonb, NOW())
      ON CONFLICT (club_id, user_id)
      DO UPDATE SET layout = EXCLUDED.layout, updated_at = NOW()
      `,
      [clubId, access.userId, JSON.stringify(sanitized)],
    );

    return NextResponse.json({ layout: sanitized });
  } catch (error: any) {
    const status = error?.status;
    if (status) {
      return NextResponse.json(
        { error: status === 401 ? "Unauthorized" : "Forbidden" },
        { status },
      );
    }
    console.error("PUT employee dashboard layout error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
