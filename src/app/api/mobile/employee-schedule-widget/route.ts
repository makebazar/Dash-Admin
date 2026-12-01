import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { query } from "@/db";
import { verifySessionValue } from "@/lib/session";

export const dynamic = "force-dynamic";

const WEEKDAYS_RU = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const MONTHS_RU = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function addDaysYmd(baseYmd: string, offsetDays: number): { ymd: string; weekday: string; dayNum: string; monthShort: string } {
  const [y, m, d] = baseYmd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  const yy = dt.getUTCFullYear();
  const mm = dt.getUTCMonth();
  const dd = dt.getUTCDate();
  return {
    ymd: `${yy}-${pad2(mm + 1)}-${pad2(dd)}`,
    weekday: WEEKDAYS_RU[dt.getUTCDay()],
    dayNum: String(dd),
    monthShort: MONTHS_RU[mm],
  };
}

function shiftRangeText(shiftType: "DAY" | "NIGHT", dayStart: number, nightStart: number): string {
  if (shiftType === "DAY") {
    return `День ${pad2(dayStart)}:00–${pad2(nightStart)}:00`;
  }
  return `Ночь ${pad2(nightStart)}:00–${pad2(dayStart)}:00`;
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
         TO_CHAR((NOW() AT TIME ZONE COALESCE(c.timezone, 'Europe/Moscow'))::date, 'YYYY-MM-DD') AS today_ymd,
         EXTRACT(HOUR FROM (NOW() AT TIME ZONE COALESCE(c.timezone, 'Europe/Moscow')))::int AS current_hour,
         (
           SELECT TO_CHAR(s.check_in AT TIME ZONE COALESCE(c.timezone, 'Europe/Moscow'), 'HH24:MI')
           FROM shifts s
           WHERE s.club_id = c.id AND s.user_id = $1 AND s.check_out IS NULL
           ORDER BY s.check_in DESC
           LIMIT 1
         ) AS active_shift_started_at,
         (
           SELECT MIN(ws.date)
           FROM work_schedules ws
           WHERE ws.club_id = c.id
             AND ws.user_id = $1
             AND ws.date >= (NOW() AT TIME ZONE COALESCE(c.timezone, 'Europe/Moscow'))::date
         ) AS next_planned_date
       FROM clubs c
       LEFT JOIN club_employees ce
         ON ce.club_id = c.id
        AND ce.user_id = $1
        AND ce.is_active = TRUE
        AND ce.dismissed_at IS NULL
       WHERE c.owner_id = $1
          OR (ce.user_id = $1 AND ce.is_active = TRUE AND ce.dismissed_at IS NULL)
       ORDER BY c.id, c.created_at ASC`,
      [userId]
    );

    if (clubsRes.rows.length === 0) {
      return NextResponse.json({ error: "No accessible clubs" }, { status: 404 });
    }

    let club =
      requestedClubId > 0
        ? clubsRes.rows.find((c: any) => Number(c.id) === requestedClubId)
        : null;

    if (!club) {
      club = [...clubsRes.rows].sort((a: any, b: any) => {
        const aActive = a.active_shift_started_at ? 1 : 0;
        const bActive = b.active_shift_started_at ? 1 : 0;
        if (aActive !== bActive) return bActive - aActive;
        const aHasNext = a.next_planned_date ? 1 : 0;
        const bHasNext = b.next_planned_date ? 1 : 0;
        if (aHasNext !== bHasNext) return bHasNext - aHasNext;
        if (a.next_planned_date && b.next_planned_date) {
          return String(a.next_planned_date).localeCompare(String(b.next_planned_date));
        }
        return Number(a.id) - Number(b.id);
      })[0];
    }

    const tz = club.timezone || "Europe/Moscow";
    const dayStart = Number(club.day_start_hour ?? 9);
    const nightStart = Number(club.night_start_hour ?? 21);
    const todayYmd: string = club.today_ymd;
    const currentHour: number = Number(club.current_hour ?? 0);

    const scheduleMap = new Map<string, "DAY" | "NIGHT">();
    try {
      const schedRes = await query(
        `SELECT TO_CHAR(ws.date, 'YYYY-MM-DD') AS ymd, UPPER(ws.shift_type) AS shift_type
         FROM work_schedules ws
         WHERE ws.club_id = $1
           AND ws.user_id = $2
           AND ws.date >= (NOW() AT TIME ZONE $3)::date
           AND ws.date < ((NOW() AT TIME ZONE $3)::date + INTERVAL '14 days')::date
         ORDER BY ws.date ASC`,
        [club.id, userId, tz]
      );
      for (const row of schedRes.rows) {
        if (row.shift_type === "DAY" || row.shift_type === "NIGHT") {
          scheduleMap.set(row.ymd, row.shift_type);
        }
      }
    } catch {
      // work_schedules may not exist on fresh DB
    }

    const days = Array.from({ length: 7 }, (_, i) => {
      const info = addDaysYmd(todayYmd, i);
      return {
        weekday: info.weekday,
        dayNum: info.dayNum,
        shift: scheduleMap.get(info.ymd) ?? null,
        isToday: i === 0,
      };
    });

    const isOnline = Boolean(club.active_shift_started_at);
    let headline = "Смен в графике нет";

    if (isOnline) {
      headline = `На смене с ${club.active_shift_started_at}`;
    } else {
      for (let i = 0; i < 14; i++) {
        const info = addDaysYmd(todayYmd, i);
        const shift = scheduleMap.get(info.ymd);
        if (!shift) continue;
        // Skip today's DAY shift if night shift time has already started
        if (i === 0 && shift === "DAY" && currentHour >= nightStart) continue;

        const range = shiftRangeText(shift, dayStart, nightStart);
        if (i === 0) {
          headline = `Сегодня · ${range}`;
        } else if (i === 1) {
          headline = `Завтра · ${range}`;
        } else {
          headline = `${info.weekday}, ${info.dayNum} ${info.monthShort} · ${range}`;
        }
        break;
      }
    }

    return NextResponse.json({
      clubId: Number(club.id),
      clubName: club.name,
      isOnline,
      headline,
      days,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[GET /api/mobile/employee-schedule-widget] Error:", err);
    return NextResponse.json({ error: "Failed to load employee schedule widget" }, { status: 500 });
  }
}
