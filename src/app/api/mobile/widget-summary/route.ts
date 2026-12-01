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

function shortName(fullName: string | null | undefined): string | null {
  if (!fullName) return null;
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || null;
  return `${parts[0]} ${parts[1][0]}.`;
}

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
         COALESCE(c.day_start_hour, 9) AS day_start_hour,
         COALESCE(c.night_start_hour, 21) AS night_start_hour,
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

    // Fetch today's and tomorrow's work schedule (DAY & NIGHT) in club timezone
    let dayShiftUser: string | null = null;
    let nightShiftUser: string | null = null;
    let nextShiftUser: string | null = null;
    let nextShiftLabel: string | null = null;

    try {
      const tz = club.timezone || "Europe/Moscow";
      const dayStart = Number(club.day_start_hour ?? 9);
      const nightStart = Number(club.night_start_hour ?? 21);

      const schedRes = await query(
        `SELECT
           (ws.date = (NOW() AT TIME ZONE $2)::date) AS is_today,
           (ws.date = ((NOW() AT TIME ZONE $2)::date + INTERVAL '1 day')::date) AS is_tomorrow,
           UPPER(ws.shift_type) AS shift_type,
           u.full_name,
           EXTRACT(HOUR FROM (NOW() AT TIME ZONE $2))::int AS current_hour
         FROM work_schedules ws
         JOIN users u ON u.id = ws.user_id
         WHERE ws.club_id = $1
           AND ws.date BETWEEN (NOW() AT TIME ZONE $2)::date
                           AND ((NOW() AT TIME ZONE $2)::date + INTERVAL '1 day')::date
         ORDER BY ws.date ASC, ws.id ASC`,
        [club.id, tz]
      );

      let tomorrowDay: string | null = null;
      let tomorrowNight: string | null = null;
      let currentHour = new Date().getHours();

      for (const row of schedRes.rows) {
        if (typeof row.current_hour === "number") {
          currentHour = row.current_hour;
        }
        const name = shortName(row.full_name);
        if (row.is_today) {
          if (row.shift_type === "DAY" && !dayShiftUser) dayShiftUser = name;
          if (row.shift_type === "NIGHT" && !nightShiftUser) nightShiftUser = name;
        } else if (row.is_tomorrow) {
          if (row.shift_type === "DAY" && !tomorrowDay) tomorrowDay = name;
          if (row.shift_type === "NIGHT" && !tomorrowNight) tomorrowNight = name;
        }
      }

      if (currentHour < dayStart) {
        // Currently in last night's shift -> next is today DAY
        nextShiftUser = dayShiftUser;
        nextShiftLabel = "день";
      } else if (currentHour < nightStart) {
        // Currently in today's DAY shift -> next is today NIGHT
        nextShiftUser = nightShiftUser;
        nextShiftLabel = "ночь";
      } else {
        // Currently in today's NIGHT shift -> next is tomorrow DAY (fallback tomorrow NIGHT)
        if (tomorrowDay) {
          nextShiftUser = tomorrowDay;
          nextShiftLabel = "завтра день";
        } else if (tomorrowNight) {
          nextShiftUser = tomorrowNight;
          nextShiftLabel = "завтра ночь";
        }
      }
    } catch {
      // work_schedules may not exist on fresh DB
    }

    return NextResponse.json({
      clubId: Number(club.id),
      clubName: club.name,
      todayRevenue: Math.round(Number(club.today_revenue || 0)),
      yesterdayRevenue: Math.round(Number(club.yesterday_revenue || 0)),
      activeShiftUser: club.active_shift_user || null,
      dayShiftUser,
      nightShiftUser,
      nextShiftUser,
      nextShiftLabel,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[GET /api/mobile/widget-summary] Error:", err);
    return NextResponse.json({ error: "Failed to load widget summary" }, { status: 500 });
  }
}
