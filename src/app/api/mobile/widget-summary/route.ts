import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { query } from "@/db";
import { verifySessionValue } from "@/lib/session";

const SHIFT_REVENUE_SQL = `
  COALESCE(s.cash_income, 0) +
  COALESCE(s.card_income, 0) +
  COALESCE((
    SELECT SUM(
      CASE
        WHEN jsonb_typeof(kv.v) = 'number' THEN (kv.v)::text::numeric
        WHEN jsonb_typeof(kv.v) = 'string' AND kv.v->>0 ~ '^-?[0-9.]+$' THEN (kv.v->>0)::numeric
        WHEN jsonb_typeof(kv.v) = 'object' AND (kv.v)->'value' IS NOT NULL AND jsonb_typeof((kv.v)->'value') = 'number' THEN ((kv.v)->'value')::text::numeric
        ELSE 0
      END
    )
    FROM jsonb_each(COALESCE(s.report_data, '{}'::jsonb)) AS kv(k, v)
    WHERE kv.k IN (
      SELECT f->>'metric_key'
      FROM club_report_templates t, jsonb_array_elements(t.schema) f
      WHERE t.club_id = s.club_id
        AND t.is_active = TRUE
        AND f->>'field_type' = 'INCOME'
        AND f->>'metric_key' NOT IN ('cash_income', 'card_income')
    )
  ), 0)
`;

export async function GET(request: Request) {
  try {
    const signedCookie = (await cookies()).get("session_user_id")?.value;
    const userId = signedCookie ? verifySessionValue(signedCookie) : null;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const requestedClubId = Number(searchParams.get("clubId") || 0);

    const clubsRes = await query(
      `SELECT DISTINCT ON (c.id)
         c.id,
         c.name,
         COALESCE(c.timezone, 'Europe/Moscow') AS timezone,
         (c.owner_id = $1 OR ce.role = 'Владелец') AS is_owner,
         COALESCE(r_club.employee_access_settings, r_global.employee_access_settings, '{}'::jsonb) AS permissions,
         (
           SELECT u2.full_name
           FROM shifts s
           JOIN users u2 ON s.user_id = u2.id
           WHERE s.club_id = c.id AND s.check_out IS NULL
           ORDER BY s.check_in DESC
           LIMIT 1
         ) AS active_shift_user,
         (
           SELECT COALESCE(SUM(${SHIFT_REVENUE_SQL}), 0)::numeric
           FROM shifts s
           WHERE s.club_id = c.id
             AND COALESCE(s.status, '') <> 'CANCELLED'
             AND (s.check_in AT TIME ZONE COALESCE(c.timezone, 'Europe/Moscow'))::date
                 = (NOW() AT TIME ZONE COALESCE(c.timezone, 'Europe/Moscow'))::date
         ) AS today_revenue,
         (
           SELECT COALESCE(SUM(${SHIFT_REVENUE_SQL}), 0)::numeric
           FROM shifts s
           WHERE s.club_id = c.id
             AND COALESCE(s.status, '') <> 'CANCELLED'
             AND (s.check_in AT TIME ZONE COALESCE(c.timezone, 'Europe/Moscow'))::date
                 = ((NOW() AT TIME ZONE COALESCE(c.timezone, 'Europe/Moscow'))::date - INTERVAL '1 day')::date
         ) AS yesterday_revenue
       FROM clubs c
       LEFT JOIN club_employees ce
         ON ce.club_id = c.id
        AND ce.user_id = $1
        AND ce.is_active = TRUE
        AND ce.dismissed_at IS NULL
       LEFT JOIN users u ON u.id = $1
       LEFT JOIN roles r_global ON r_global.id = u.role_id
       LEFT JOIN roles r_club ON r_club.id = ce.role_id
       WHERE c.owner_id = $1
          OR (ce.user_id = $1 AND ce.is_active = TRUE AND ce.dismissed_at IS NULL)
       ORDER BY c.id, c.created_at ASC`,
      [userId]
    );

    const managedClubs = clubsRes.rows.filter(
      (c: any) => c.is_owner || c.permissions?.employee_only !== true
    );

    if (managedClubs.length === 0) {
      return NextResponse.json({ error: "No accessible clubs" }, { status: 404 });
    }

    // Prefer requested clubId, otherwise pick club with active shift or highest recent revenue
    let club =
      requestedClubId > 0
        ? managedClubs.find((c: any) => Number(c.id) === requestedClubId)
        : null;

    if (!club) {
      club = [...managedClubs].sort((a: any, b: any) => {
        const aActive = a.active_shift_user ? 1 : 0;
        const bActive = b.active_shift_user ? 1 : 0;
        if (aActive !== bActive) return bActive - aActive;
        const aRev = Number(a.today_revenue || 0) + Number(a.yesterday_revenue || 0);
        const bRev = Number(b.today_revenue || 0) + Number(b.yesterday_revenue || 0);
        return bRev - aRev;
      })[0];
    }

    return NextResponse.json({
      clubId: Number(club.id),
      clubName: club.name,
      todayRevenue: Math.round(Number(club.today_revenue || 0)),
      yesterdayRevenue: Math.round(Number(club.yesterday_revenue || 0)),
      activeShiftUser: club.active_shift_user || null,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[GET /api/mobile/widget-summary] Error:", err);
    return NextResponse.json({ error: "Failed to load widget summary" }, { status: 500 });
  }
}
