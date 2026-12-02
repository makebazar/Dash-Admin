import { NextResponse } from "next/server";
import { query } from "@/db";
import { cookies } from "next/headers";
import { ensureOwnerSubscriptionActive } from "@/lib/club-subscription-guard";

// GET: Get all salary schemes for a club
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const userId = (await cookies()).get("session_user_id")?.value;
    const { clubId } = await params;
    const url = new URL(request.url);
    const archivedParam = url.searchParams.get("archived");
    const archived = archivedParam === "1" || archivedParam === "true";
    const desiredActive = !archived;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const guard = await ensureOwnerSubscriptionActive(
      clubId,
      userId,
      "settings_salary",
      "edit",
    );
    if (!guard.ok) return guard.response;

    // Get schemes with latest version formula
    const result = await query(
      `SELECT
                s.id,
                s.name,
                s.description,
                s.period_bonuses,
                s.standard_monthly_shifts,
                s.is_active,
                s.created_at,
                v.version,
                v.formula,
                v.id as version_id
             FROM salary_schemes s
             LEFT JOIN LATERAL (
                 SELECT * FROM salary_scheme_versions
                 WHERE scheme_id = s.id
                 ORDER BY version DESC
                 LIMIT 1
             ) v ON true
             WHERE s.club_id = $1
               AND s.is_active = $2
             ORDER BY s.created_at DESC`,
      [clubId, desiredActive],
    );

    const schemeEmployeesMap = new Map<number, Set<string>>();
    const addAssignee = (schemeId: unknown, userIdValue: unknown) => {
      const sid = Number(schemeId);
      if (!Number.isFinite(sid) || !userIdValue) return;
      let set = schemeEmployeesMap.get(sid);
      if (!set) {
        set = new Set<string>();
        schemeEmployeesMap.set(sid, set);
      }
      set.add(String(userIdValue));
    };

    const directRes = await query(
      `SELECT esa.scheme_id, esa.user_id
       FROM employee_salary_assignments esa
       JOIN club_employees ce ON ce.club_id = esa.club_id AND ce.user_id = esa.user_id
       WHERE esa.club_id = $1
         AND ce.is_active = true
         AND ce.dismissed_at IS NULL
         AND esa.scheme_id IS NOT NULL`,
      [clubId],
    );
    for (const row of directRes.rows) {
      addAssignee(row.scheme_id, row.user_id);
    }

    try {
      const roleRes = await query(
        `SELECT ersa.scheme_id, ersa.user_id
         FROM employee_role_salary_assignments ersa
         JOIN club_employees ce ON ce.club_id = ersa.club_id AND ce.user_id = ersa.user_id
         WHERE ersa.club_id = $1
           AND ce.is_active = true
           AND ce.dismissed_at IS NULL
           AND ersa.scheme_id IS NOT NULL`,
        [clubId],
      );
      for (const row of roleRes.rows) {
        addAssignee(row.scheme_id, row.user_id);
      }
    } catch {
      // employee_role_salary_assignments table may not exist in older schemas
    }

    const schemes = result.rows.map((row) => ({
      ...row,
      employee_count: schemeEmployeesMap.get(Number(row.id))?.size ?? 0,
    }));

    return NextResponse.json({ schemes });
  } catch (error: any) {
    console.error("Get Salary Schemes Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// POST: Create a new salary scheme
export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const userId = (await cookies()).get("session_user_id")?.value;
    const { clubId } = await params;
    const body = await request.json();

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const guard = await ensureOwnerSubscriptionActive(
      clubId,
      userId,
      "settings_salary",
      "edit",
    );
    if (!guard.ok) return guard.response;

    const {
      name,
      description,
      formula,
      period_bonuses,
      standard_monthly_shifts,
    } = body;

    if (!name || !formula) {
      return NextResponse.json(
        { error: "Name and formula are required" },
        { status: 400 },
      );
    }

    if (
      formula?.base?.rate_tiers?.period === "MONTH" &&
      formula?.base?.payout_timing === "SHIFT"
    ) {
      return NextResponse.json(
        {
          error:
            "Base payout_timing SHIFT is not allowed when base rate tiers are MONTH-based",
        },
        { status: 400 },
      );
    }

    // Create scheme
    const schemeResult = await query(
      `INSERT INTO salary_schemes (club_id, name, description, period_bonuses, standard_monthly_shifts)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id`,
      [
        clubId,
        name,
        description || "",
        JSON.stringify(period_bonuses || []),
        standard_monthly_shifts || 15,
      ],
    );

    const schemeId = schemeResult.rows[0].id;

    // Create first version
    const versionResult = await query(
      `INSERT INTO salary_scheme_versions (scheme_id, version, formula)
             VALUES ($1, 1, $2)
             RETURNING id, version`,
      [schemeId, JSON.stringify(formula)],
    );

    return NextResponse.json({
      success: true,
      scheme_id: schemeId,
      version_id: versionResult.rows[0].id,
      version: 1,
    });
  } catch (error: any) {
    console.error("Create Salary Scheme Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
