import { formatLocalDate } from "@/lib/utils";
import { getEmployeeRoleAccess } from "@/lib/employee-role-access";
import { cookies } from "next/headers";
import { query } from "@/db";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const userId = (await cookies()).get("session_user_id")?.value;
    const { clubId } = await params;
    const { searchParams } = new URL(request.url);
    const monthStr =
      searchParams.get("month") || (new Date().getMonth() + 1).toString();
    const yearStr =
      searchParams.get("year") || new Date().getFullYear().toString();

    const month = parseInt(monthStr);
    const year = parseInt(yearStr);

    const access = await getEmployeeRoleAccess(clubId);

    // Get club settings
    let clubSettings = { day_start_hour: 9, night_start_hour: 21 };
    try {
      const clubRes = await query(`SELECT * FROM clubs WHERE id = $1`, [
        clubId,
      ]);
      if (clubRes.rows[0]) {
        const row = clubRes.rows[0];
        clubSettings = {
          day_start_hour: row.day_start_hour ?? 9,
          night_start_hour: row.night_start_hour ?? 21,
        };
      }
    } catch (e: any) {
      console.warn("Failed to fetch club settings:", e.message);
    }

    const startDate = formatLocalDate(new Date(year, month - 1, -2));
    const endOfMonth = formatLocalDate(new Date(year, month, 0));

    // Get employees - Filtered for shift staff
    let employees: any[] = [];
    try {
      const employeesRes = await query(
        `WITH member_rows AS (
                    SELECT
                        ce.user_id,
                        ce.dismissed_at,
                        ce.display_order,
                        ce.is_active,
                        ce.show_in_schedule,
                        ce.role as club_role,
                        1 as priority
                    FROM club_employees ce
                    WHERE ce.club_id = $1
                    UNION ALL
                    SELECT
                        c.owner_id as user_id,
                        NULL::timestamp as dismissed_at,
                        0::int as display_order,
                        TRUE as is_active,
                        TRUE as show_in_schedule,
                        'Владелец'::varchar as club_role,
                        0 as priority
                    FROM clubs c
                    WHERE c.id = $1
                ),
                dedup_members AS (
                    SELECT DISTINCT ON (user_id)
                        user_id,
                        dismissed_at,
                        display_order,
                        COALESCE(is_active, TRUE) as is_active,
                        COALESCE(show_in_schedule, TRUE) as show_in_schedule,
                        club_role
                    FROM member_rows
                    ORDER BY user_id, priority DESC
                )
                SELECT
                    u.id,
                    u.full_name,
                    CASE
                        WHEN LOWER(COALESCE(dm.club_role, '')) IN ('employee', 'emp', 'сотрудник') THEN COALESCE(r.name, 'Сотрудник')
                        WHEN COALESCE(NULLIF(dm.club_role, ''), '') <> '' THEN INITCAP(LOWER(dm.club_role))
                        ELSE COALESCE(r.name, 'Сотрудник')
                    END as role,
                    dm.dismissed_at,
                    dm.display_order
                FROM dedup_members dm
                JOIN users u ON u.id = dm.user_id
                LEFT JOIN roles r ON u.role_id = r.id
                WHERE (
                    (dm.dismissed_at IS NULL AND dm.is_active = TRUE AND dm.show_in_schedule = TRUE)
                    OR
                    (dm.dismissed_at IS NOT NULL AND dm.dismissed_at >= $2::date)
                  )
                  AND (
                    LOWER(COALESCE(dm.club_role, '')) LIKE '%админ%'
                    OR LOWER(COALESCE(r.name, '')) LIKE '%админ%'
                    OR LOWER(COALESCE(dm.club_role, '')) LIKE '%admin%'
                    OR LOWER(COALESCE(r.name, '')) LIKE '%admin%'
                    OR LOWER(COALESCE(dm.club_role, '')) LIKE '%управля%'
                    OR LOWER(COALESCE(r.name, '')) LIKE '%управля%'
                    OR LOWER(COALESCE(dm.club_role, '')) LIKE '%manager%'
                    OR LOWER(COALESCE(r.name, '')) LIKE '%manager%'
                    OR COALESCE(dm.club_role, '') = 'Хостес'
                    OR COALESCE(r.name, '') = 'Хостес'
                    OR COALESCE(dm.club_role, '') = 'Владелец'
                  )
                ORDER BY dm.dismissed_at ASC NULLS FIRST, dm.display_order ASC, u.full_name ASC`,
        [clubId, startDate],
      );
      employees = employeesRes.rows;
    } catch (err: any) {
      throw new Error(`Employee query failed: ${err.message}`);
    }

    // Get schedule + replacement metadata for these employees
    let schedule: Record<string, Record<string, string>> = {};
    const scheduleMeta: Record<string, Record<string, { status: string; replaced_by_user_id: string | null; replaces_user_id: string | null; note: string | null }>> = {};
    if (employees.length > 0) {
      const employeeIds = employees.map((e) => e.id); // Should be UUIDs
      try {
        const scheduleRes = await query(
          `SELECT user_id, TO_CHAR(date, 'YYYY-MM-DD') as date, shift_type,
                  COALESCE(attendance_status, 'PLANNED') as attendance_status,
                  replaced_by_user_id, replaces_user_id, note
                     FROM work_schedules
                     WHERE club_id = $1
                     AND date >= $2 AND date <= $3
                     AND user_id = ANY($4::uuid[])`,
          [clubId, startDate, endOfMonth, employeeIds],
        );

        const scheduleMap: Record<string, Record<string, string>> = {};
        scheduleRes.rows.forEach((row: any) => {
          if (!scheduleMap[row.user_id]) scheduleMap[row.user_id] = {};
          scheduleMap[row.user_id][row.date] = row.shift_type;
          if (
            row.attendance_status !== "PLANNED" ||
            row.replaced_by_user_id ||
            row.replaces_user_id ||
            row.note
          ) {
            if (!scheduleMeta[row.user_id]) scheduleMeta[row.user_id] = {};
            scheduleMeta[row.user_id][row.date] = {
              status: row.attendance_status || "PLANNED",
              replaced_by_user_id: row.replaced_by_user_id || null,
              replaces_user_id: row.replaces_user_id || null,
              note: row.note || null,
            };
          }
        });
        schedule = scheduleMap;
      } catch (err: any) {
        console.error("Failed to fetch schedule:", err);
        schedule = {};
      }
    }

    return NextResponse.json({
      employees,
      schedule,
      scheduleMeta,
      clubSettings,
      currentUserId: access.userId || userId || null,
    });
  } catch (error: any) {
    console.error("Schedule API error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const { clubId } = await params;
    const access = await getEmployeeRoleAccess(clubId);
    const currentUserId = String(access.userId);
    const body = await request.json();

    if (body.action === "replace") {
      const { fromUserId, toUserId, date, shiftType, reason } = body;
      if (!date || !toUserId || String(fromUserId) !== currentUserId || String(toUserId) === currentUserId) {
        return NextResponse.json({ error: "Можно указать замену только на свою смену" }, { status: 403 });
      }

      const memberCheck = await query(
        `SELECT 1 FROM club_employees WHERE club_id = $1 AND user_id = $2 AND dismissed_at IS NULL
         UNION ALL
         SELECT 1 FROM clubs WHERE id = $1 AND owner_id = $2
         LIMIT 1`,
        [clubId, toUserId],
      );
      if (memberCheck.rows.length === 0) {
        return NextResponse.json({ error: "Сотрудник не найден в клубе" }, { status: 400 });
      }

      const existingRes = await query(
        `SELECT shift_type FROM work_schedules WHERE club_id = $1 AND user_id = $2 AND date = $3`,
        [clubId, currentUserId, date],
      );
      const effectiveShiftType = existingRes.rows[0]?.shift_type || shiftType || "DAY";
      const cleanNote = typeof reason === "string" && reason.trim() ? reason.trim() : null;

      await query(
        `INSERT INTO work_schedules (club_id, user_id, date, shift_type, attendance_status, replaced_by_user_id, replaces_user_id, note)
         VALUES ($1, $2, $3, $4, 'REPLACED', $5, NULL, $6)
         ON CONFLICT (club_id, user_id, date)
         DO UPDATE SET
           attendance_status = 'REPLACED',
           replaced_by_user_id = EXCLUDED.replaced_by_user_id,
           replaces_user_id = NULL,
           note = EXCLUDED.note`,
        [clubId, currentUserId, date, effectiveShiftType, toUserId, cleanNote],
      );

      await query(
        `INSERT INTO work_schedules (club_id, user_id, date, shift_type, attendance_status, replaced_by_user_id, replaces_user_id, note)
         VALUES ($1, $2, $3, $4, 'PLANNED', NULL, $5, $6)
         ON CONFLICT (club_id, user_id, date)
         DO UPDATE SET
           shift_type = EXCLUDED.shift_type,
           attendance_status = 'PLANNED',
           replaced_by_user_id = NULL,
           replaces_user_id = EXCLUDED.replaces_user_id,
           note = EXCLUDED.note`,
        [clubId, toUserId, date, effectiveShiftType, currentUserId, cleanNote],
      );

      return NextResponse.json({ success: true });
    }

    if (body.action === "clear_replacement") {
      const { userId, date } = body;
      if (!date || String(userId) !== currentUserId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const metaRes = await query(
        `SELECT replaced_by_user_id FROM work_schedules WHERE club_id = $1 AND user_id = $2 AND date = $3`,
        [clubId, currentUserId, date],
      );
      const replacedBy = metaRes.rows[0]?.replaced_by_user_id;
      await query(
        `UPDATE work_schedules
         SET attendance_status = 'PLANNED', replaced_by_user_id = NULL, note = NULL
         WHERE club_id = $1 AND user_id = $2 AND date = $3`,
        [clubId, currentUserId, date],
      );
      if (replacedBy) {
        await query(
          `DELETE FROM work_schedules
           WHERE club_id = $1 AND user_id = $2 AND date = $3 AND replaces_user_id = $4`,
          [clubId, replacedBy, date, currentUserId],
        );
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (error: any) {
    const status = error?.status || 500;
    return NextResponse.json({ error: error.message || "Error" }, { status });
  }
}
