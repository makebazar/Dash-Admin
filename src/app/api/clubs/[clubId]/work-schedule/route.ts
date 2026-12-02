import { NextResponse } from "next/server";
import { query } from "@/db";
import { cookies } from "next/headers";
import { hasColumn } from "@/lib/db-compat";
import {
  formatDateKeyInTimezone,
  formatLocalDate,
  parseDateKey,
} from "@/lib/utils";
import { requireModuleAccess } from "@/lib/club-api-access";
import { ensureClubSubscriptionActive } from "@/lib/club-subscription-guard";
import {
  notifyClubEmployee,
  queueEmployeeScheduleChangePush,
} from "@/lib/push-notifications";

export const dynamic = "force-dynamic";

// GET: Get work schedule for a specific month
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const { clubId } = await params;
    const { searchParams } = new URL(
      request.url,
      `http://${request.headers.get("host") || "localhost"}`,
    );
    const monthStr =
      searchParams.get("month") || (new Date().getMonth() + 1).toString();
    const yearStr =
      searchParams.get("year") || new Date().getFullYear().toString();

    const month = parseInt(monthStr);
    const year = parseInt(yearStr);

    if (isNaN(month) || isNaN(year) || month < 1 || month > 12) {
      return NextResponse.json(
        { error: "Invalid month or year" },
        { status: 400 },
      );
    }

    await requireModuleAccess(clubId, "schedule", "view");

    // AUTO-MIGRATION: Ensure database is ready (necessary for prod sync)
    try {
      await query(`
                DO $$
                BEGIN
                    -- Clubs table additions
                    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='clubs' AND column_name='day_start_hour') THEN
                        ALTER TABLE clubs ADD COLUMN day_start_hour INTEGER DEFAULT 9;
                    END IF;
                    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='clubs' AND column_name='night_start_hour') THEN
                        ALTER TABLE clubs ADD COLUMN night_start_hour INTEGER DEFAULT 21;
                    END IF;

                    -- Club Employees table additions (is_active)
                    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='club_employees' AND column_name='is_active') THEN
                        ALTER TABLE club_employees ADD COLUMN is_active BOOLEAN DEFAULT TRUE;
                    END IF;

                    -- Club Employees table additions (show_in_schedule)
                    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='club_employees' AND column_name='show_in_schedule') THEN
                        ALTER TABLE club_employees ADD COLUMN show_in_schedule BOOLEAN DEFAULT TRUE;
                    END IF;
                END $$;
            `);

      await query(`
                CREATE TABLE IF NOT EXISTS work_schedules (
                    id SERIAL PRIMARY KEY,
                    club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
                    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    date DATE NOT NULL,
                    shift_type VARCHAR(20) NOT NULL,
                    created_at TIMESTAMP DEFAULT NOW(),
                    UNIQUE(club_id, user_id, date)
                );
                CREATE INDEX IF NOT EXISTS idx_work_schedules_club_date ON work_schedules(club_id, date);
                DO $$
                BEGIN
                    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='work_schedules' AND column_name='attendance_status') THEN
                        ALTER TABLE work_schedules ADD COLUMN attendance_status VARCHAR(20) DEFAULT 'PLANNED';
                    END IF;
                    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='work_schedules' AND column_name='replaced_by_user_id') THEN
                        ALTER TABLE work_schedules ADD COLUMN replaced_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
                    END IF;
                    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='work_schedules' AND column_name='replaces_user_id') THEN
                        ALTER TABLE work_schedules ADD COLUMN replaces_user_id UUID REFERENCES users(id) ON DELETE SET NULL;
                    END IF;
                    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='work_schedules' AND column_name='note') THEN
                        ALTER TABLE work_schedules ADD COLUMN note TEXT;
                    END IF;
                END $$;
            `);
    } catch (dbError: any) {
      console.error(
        "Work Schedule Auto-migration Failure (Non-fatal):",
        dbError.message,
      );
    }

    // Get club settings safely
    let clubSettings = {
      day_start_hour: 9,
      night_start_hour: 21,
      timezone: "Europe/Moscow",
    };
    try {
      const clubRes = await query(`SELECT * FROM clubs WHERE id = $1`, [
        clubId,
      ]);
      if (clubRes.rows[0]) {
        const row = clubRes.rows[0];
        clubSettings = {
          day_start_hour: row.day_start_hour ?? 9,
          night_start_hour: row.night_start_hour ?? 21,
          timezone: row.timezone || "Europe/Moscow",
        };
      }
    } catch (e: any) {
      console.warn(
        "Failed to fetch club settings (using defaults):",
        e.message,
      );
    }

    const startOfMonth = `${year}-${month.toString().padStart(2, "0")}-01`;
    const startDate = formatLocalDate(new Date(year, month - 1, -2));
    const endOfMonth = formatLocalDate(new Date(year, month, 0));

    // Get employees
    let employees = [];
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
                    dm.display_order,
                    dm.is_active,
                    dm.show_in_schedule
                FROM dedup_members dm
                JOIN users u ON dm.user_id = u.id
                LEFT JOIN roles r ON u.role_id = r.id
                WHERE (
                    (dm.dismissed_at IS NULL AND dm.is_active = TRUE AND dm.show_in_schedule = TRUE)
                    OR
                    (dm.dismissed_at IS NOT NULL AND dm.dismissed_at >= $2::date)
                )
                ORDER BY dm.dismissed_at ASC NULLS FIRST, dm.display_order ASC, u.full_name ASC`,
        [clubId, startDate],
      );
      employees = employeesRes.rows;
    } catch (err: any) {
      console.error("Failed to fetch employees:", err);
      throw new Error(`Employee query failed: ${err.message}`);
    }

    let schedule = {};
    let scheduleMeta: Record<string, Record<string, { status: string; replaced_by_user_id: string | null; replaces_user_id: string | null; note: string | null }>> = {};
    try {
      const scheduleRes = await query(
        `SELECT user_id, TO_CHAR(date, 'YYYY-MM-DD') as date, shift_type,
                COALESCE(attendance_status, 'PLANNED') as attendance_status,
                replaced_by_user_id, replaces_user_id, note
                 FROM work_schedules
                 WHERE club_id = $1 AND date >= $2 AND date <= $3`,
        [clubId, startDate, endOfMonth],
      );

      const scheduleMap: Record<string, Record<string, string>> = {};
      scheduleRes.rows.forEach((row) => {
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

    const actualShifts: Record<string, Record<string, boolean>> = {};
    try {
      const shiftsRes = await query(
        `SELECT user_id,
                TO_CHAR((check_in AT TIME ZONE 'UTC' AT TIME ZONE $4)::date, 'YYYY-MM-DD') as shift_date
         FROM shifts
         WHERE club_id = $1
           AND (check_in AT TIME ZONE 'UTC' AT TIME ZONE $4)::date >= $2::date
           AND (check_in AT TIME ZONE 'UTC' AT TIME ZONE $4)::date <= $3::date`,
        [clubId, startDate, endOfMonth, clubSettings.timezone || "Europe/Moscow"],
      );
      for (const row of shiftsRes.rows) {
        if (!actualShifts[row.user_id]) actualShifts[row.user_id] = {};
        actualShifts[row.user_id][row.shift_date] = true;
      }
    } catch (err: any) {
      console.error("Failed to fetch actual shifts for schedule:", err);
    }

    return NextResponse.json({
      employees,
      schedule,
      scheduleMeta,
      actualShifts,
      clubSettings,
    });
  } catch (error: any) {
    const status = error?.status;
    if (status) {
      return NextResponse.json(
        { error: status === 401 ? "Unauthorized" : "Forbidden" },
        { status },
      );
    }
    console.error("CRITICAL: Work Schedule API Error:", error);
    return NextResponse.json(
      {
        error: error.message,
        stack: process.env.NODE_ENV === "development" ? error.stack : undefined,
      },
      { status: 500 },
    );
  }
}

// PATCH: Toggle a shift
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const adminId = (await cookies()).get("session_user_id")?.value;
    const { clubId } = await params;
    const body = await request.json();
    const { userId, date, shiftType } = body;

    if (!adminId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await requireModuleAccess(clubId, "schedule", "edit");

    const guard = await ensureClubSubscriptionActive(clubId);
    if (!guard.ok) return guard.response;

    if (body.action === "replace") {
      const { fromUserId, toUserId, reason, status } = body;
      const replacementShiftType = shiftType || "DAY";
      if (!fromUserId || !toUserId || !date || fromUserId === toUserId) {
        return NextResponse.json({ error: "Invalid replacement payload" }, { status: 400 });
      }
      const attendanceStatus = status === "NO_SHOW" ? "NO_SHOW" : "REPLACED";
      const cleanNote = typeof reason === "string" && reason.trim() ? reason.trim() : null;

      await query(
        `INSERT INTO work_schedules (club_id, user_id, date, shift_type, attendance_status, replaced_by_user_id, replaces_user_id, note)
         VALUES ($1, $2, $3, $4, $5, $6, NULL, $7)
         ON CONFLICT (club_id, user_id, date)
         DO UPDATE SET
           attendance_status = EXCLUDED.attendance_status,
           replaced_by_user_id = EXCLUDED.replaced_by_user_id,
           replaces_user_id = NULL,
           note = EXCLUDED.note`,
        [clubId, fromUserId, date, replacementShiftType, attendanceStatus, toUserId, cleanNote],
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
        [clubId, toUserId, date, replacementShiftType, fromUserId, cleanNote],
      );

      return NextResponse.json({ success: true });
    }

    if (body.action === "clear_replacement") {
      if (!userId || !date) {
        return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
      }
      const metaRes = await query(
        `SELECT replaced_by_user_id, replaces_user_id FROM work_schedules WHERE club_id = $1 AND user_id = $2 AND date = $3`,
        [clubId, userId, date],
      );
      const row = metaRes.rows[0];
      await query(
        `UPDATE work_schedules
         SET attendance_status = 'PLANNED', replaced_by_user_id = NULL, replaces_user_id = NULL, note = NULL
         WHERE club_id = $1 AND user_id = $2 AND date = $3`,
        [clubId, userId, date],
      );
      if (row?.replaced_by_user_id) {
        await query(
          `DELETE FROM work_schedules
           WHERE club_id = $1 AND user_id = $2 AND date = $3 AND replaces_user_id = $4`,
          [clubId, row.replaced_by_user_id, date, userId],
        );
      }
      if (row?.replaces_user_id) {
        await query(
          `UPDATE work_schedules
           SET attendance_status = 'PLANNED', replaced_by_user_id = NULL, note = NULL
           WHERE club_id = $1 AND user_id = $2 AND date = $3 AND replaced_by_user_id = $4`,
          [clubId, row.replaces_user_id, date, userId],
        );
        await query(
          `DELETE FROM work_schedules
           WHERE club_id = $1 AND user_id = $2 AND date = $3`,
          [clubId, userId, date],
        );
      }
      return NextResponse.json({ success: true });
    }

    if (body.action === "bulk_fill") {
      const entries: Array<{ userId: string; date: string; shiftType: string | null }> = Array.isArray(body.entries) ? body.entries : [];
      const overwriteExisting = Boolean(body.overwriteExisting);
      if (entries.length === 0) {
        return NextResponse.json({ error: "No entries provided" }, { status: 400 });
      }
      for (const entry of entries) {
        if (!entry.userId || !entry.date) continue;
        if (entry.shiftType === null) {
          if (overwriteExisting) {
            await query(
              `DELETE FROM work_schedules WHERE club_id = $1 AND user_id = $2 AND date = $3`,
              [clubId, entry.userId, entry.date],
            );
          }
          continue;
        }
        await query(
          overwriteExisting
            ? `INSERT INTO work_schedules (club_id, user_id, date, shift_type)
               VALUES ($1, $2, $3, $4)
               ON CONFLICT (club_id, user_id, date)
               DO UPDATE SET shift_type = EXCLUDED.shift_type, attendance_status = 'PLANNED', replaced_by_user_id = NULL, replaces_user_id = NULL, note = NULL`
            : `INSERT INTO work_schedules (club_id, user_id, date, shift_type)
               VALUES ($1, $2, $3, $4)
               ON CONFLICT (club_id, user_id, date) DO NOTHING`,
          [clubId, entry.userId, entry.date, entry.shiftType],
        );
      }
      return NextResponse.json({ success: true });
    }

    if (body.action === "copy_prev_month") {
      const targetYear = Number(body.year);
      const targetMonth = Number(body.month);
      const targetUserId = body.userId ? String(body.userId) : null;
      const overwriteExisting = Boolean(body.overwriteExisting);
      if (!Number.isFinite(targetYear) || !Number.isFinite(targetMonth) || targetMonth < 1 || targetMonth > 12) {
        return NextResponse.json({ error: "Invalid month or year" }, { status: 400 });
      }
      const prevDate = new Date(targetYear, targetMonth - 2, 1);
      const prevYear = prevDate.getFullYear();
      const prevMonth = prevDate.getMonth() + 1;
      const prevStart = `${prevYear}-${String(prevMonth).padStart(2, "0")}-01`;
      const prevEnd = formatLocalDate(new Date(prevYear, prevMonth, 0));
      const daysInTargetMonth = new Date(targetYear, targetMonth, 0).getDate();

      const prevRes = await query(
        `SELECT user_id, EXTRACT(DAY FROM date)::int as day_num, shift_type
         FROM work_schedules
         WHERE club_id = $1
           AND date >= $2::date
           AND date <= $3::date
           AND ($4::uuid IS NULL OR user_id = $4::uuid)`,
        [clubId, prevStart, prevEnd, targetUserId],
      );

      for (const row of prevRes.rows) {
        const dayNum = Number(row.day_num);
        if (dayNum < 1 || dayNum > daysInTargetMonth) continue;
        const targetDateStr = `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
        await query(
          overwriteExisting
            ? `INSERT INTO work_schedules (club_id, user_id, date, shift_type)
               VALUES ($1, $2, $3, $4)
               ON CONFLICT (club_id, user_id, date)
               DO UPDATE SET shift_type = EXCLUDED.shift_type, attendance_status = 'PLANNED', replaced_by_user_id = NULL, replaces_user_id = NULL, note = NULL`
            : `INSERT INTO work_schedules (club_id, user_id, date, shift_type)
               VALUES ($1, $2, $3, $4)
               ON CONFLICT (club_id, user_id, date) DO NOTHING`,
          [clubId, row.user_id, targetDateStr, row.shift_type],
        );
      }
      return NextResponse.json({ success: true });
    }

    const [clubRes, prevSchedRes] = await Promise.all([
      query(
        `SELECT name, COALESCE(timezone, 'Europe/Moscow') as timezone
               FROM clubs
               WHERE id = $1`,
        [clubId],
      ),
      query(
        `SELECT shift_type FROM work_schedules WHERE club_id = $1 AND user_id = $2 AND date = $3`,
        [clubId, userId, date],
      ),
    ]);
    const clubName = clubRes.rows[0]?.name || "График работы";
    const clubTimezone = clubRes.rows[0]?.timezone || "Europe/Moscow";
    const prevShiftType: string | null = prevSchedRes.rows[0]?.shift_type || null;

    if (shiftType === null) {
      await query(
        `DELETE FROM work_schedules WHERE club_id = $1 AND user_id = $2 AND date = $3`,
        [clubId, userId, date],
      );

      // --- RESCHEDULE LOGIC START ---
      const affectedTasks = await query(
        `SELECT id, equipment_id, due_date FROM equipment_maintenance_tasks
                 WHERE assigned_user_id = $1 AND due_date = $2 AND status = 'PENDING'`,
        [userId, date],
      );

      if (affectedTasks.rowCount && affectedTasks.rowCount > 0) {
        const deletedDate = parseDateKey(date);
        const nextDay = new Date(deletedDate);
        nextDay.setDate(nextDay.getDate() + 1);
        const nextDayStr = formatDateKeyInTimezone(nextDay, clubTimezone);

        const nextShiftRes = await query(
          `SELECT TO_CHAR(date, 'YYYY-MM-DD') as date
                     FROM work_schedules
                     WHERE club_id = $1 AND user_id = $2 AND date >= $3
                     ORDER BY date ASC LIMIT 1`,
          [clubId, userId, nextDayStr],
        );

        if (nextShiftRes.rowCount && nextShiftRes.rowCount > 0) {
          const newDateStr = String(nextShiftRes.rows[0].date);
          const taskIds = affectedTasks.rows.map((t: any) => t.id);
          await query(
            `UPDATE equipment_maintenance_tasks
                         SET due_date = $1
                         WHERE id = ANY($2)`,
            [newDateStr, taskIds],
          );
        } else {
          const taskIds = affectedTasks.rows.map((t: any) => t.id);
          await query(
            `UPDATE equipment_maintenance_tasks
                         SET assigned_user_id = NULL
                         WHERE id = ANY($1)`,
            [taskIds],
          );
        }
      }
      // --- RESCHEDULE LOGIC END ---
    } else {
      await query(
        `INSERT INTO work_schedules (club_id, user_id, date, shift_type) VALUES ($1, $2, $3, $4)
                 ON CONFLICT (club_id, user_id, date) DO UPDATE SET shift_type = EXCLUDED.shift_type`,
        [clubId, userId, date, shiftType],
      );

      // --- OPTIMIZATION LOGIC START ---
      const hasCleaningIntervalOverrideColumn = await hasColumn(
        "equipment",
        "cleaning_interval_override_days",
      );
      const effectiveCleaningIntervalSql = hasCleaningIntervalOverrideColumn
        ? `COALESCE(e.cleaning_interval_override_days, e.cleaning_interval_days)`
        : `e.cleaning_interval_days`;

      const candidateTasks = await query(
        `SELECT t.id, t.equipment_id, t.due_date, ${effectiveCleaningIntervalSql} as cleaning_interval_days, e.last_cleaned_at, t.assigned_user_id
                 FROM equipment_maintenance_tasks t
                 JOIN equipment e ON t.equipment_id = e.id
                 WHERE (t.assigned_user_id = $1 OR (t.assigned_user_id IS NULL AND e.assigned_user_id = $1))
                   AND t.status = 'PENDING'
                   AND e.club_id = $2
                 ORDER BY t.due_date ASC`,
        [userId, clubId],
      );

      if (candidateTasks.rowCount && candidateTasks.rowCount > 0) {
        const newShiftDate = new Date(date);
        newShiftDate.setHours(0, 0, 0, 0);

        const tasksToMove = [];
        const tasksToAssignAndMove = [];

        for (const task of candidateTasks.rows) {
          const taskDate = new Date(task.due_date);
          taskDate.setHours(0, 0, 0, 0);
          if (
            taskDate.getTime() === newShiftDate.getTime() &&
            task.assigned_user_id === userId
          )
            continue;

          let canMove = true;
          if (task.last_cleaned_at) {
            const lastCleaned = new Date(task.last_cleaned_at);
            const intervalDays = task.cleaning_interval_days || 30;
            const minDate = new Date(lastCleaned);
            minDate.setDate(minDate.getDate() + intervalDays);
            minDate.setHours(0, 0, 0, 0);
            if (newShiftDate < minDate) canMove = false;
          }

          if (canMove) {
            let shouldMove = false;
            if (!task.assigned_user_id) {
              shouldMove = true;
            } else {
              const currentShiftCheck = await query(
                `SELECT 1 FROM work_schedules WHERE club_id = $1 AND user_id = $2 AND date = $3`,
                [clubId, userId, task.due_date],
              );
              if (currentShiftCheck.rowCount === 0) shouldMove = true;
              else if (newShiftDate < taskDate) shouldMove = true;
            }

            if (shouldMove) {
              if (!task.assigned_user_id) tasksToAssignAndMove.push(task.id);
              else tasksToMove.push(task.id);
            }
          }
        }

        if (tasksToMove.length > 0)
          await query(
            `UPDATE equipment_maintenance_tasks SET due_date = $1 WHERE id = ANY($2)`,
            [date, tasksToMove],
          );
        if (tasksToAssignAndMove.length > 0)
          await query(
            `UPDATE equipment_maintenance_tasks SET due_date = $1, assigned_user_id = $2 WHERE id = ANY($3)`,
            [date, userId, tasksToAssignAndMove],
          );
      }
      // --- OPTIMIZATION LOGIC END ---
    }

    const d = new Date(date);
    const month = d.getMonth() + 1;
    const year = d.getFullYear();

    const countRes = await query(
      `SELECT COUNT(*) FROM work_schedules
             WHERE club_id = $1 AND user_id = $2
             AND EXTRACT(MONTH FROM date) = $3
             AND EXTRACT(YEAR FROM date) = $4`,
      [clubId, userId, month, year],
    );
    const plannedShifts = parseInt(countRes.rows[0].count);

    await query(
      `INSERT INTO employee_shift_schedules (club_id, user_id, month, year, planned_shifts)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (club_id, user_id, month, year) DO UPDATE
             SET planned_shifts = EXCLUDED.planned_shifts, updated_at = NOW()`,
      [clubId, userId, month, year, plannedShifts],
    );

    queueEmployeeScheduleChangePush({
      clubId,
      clubName,
      userId,
      date: String(date),
      prevShiftType,
      nextShiftType: shiftType ?? null,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Update Work Schedule Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// POST: Copy schedule from previous month
export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const adminId = (await cookies()).get("session_user_id")?.value;
    const { clubId } = await params;
    const { month, year } = await request.json();

    if (!adminId)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    await requireModuleAccess(clubId, "schedule", "edit");

    const guard = await ensureClubSubscriptionActive(clubId);
    if (!guard.ok) return guard.response;

    let prevMonth = month - 1;
    let prevYear = year;
    if (prevMonth === 0) {
      prevMonth = 12;
      prevYear--;
    }

    const copyRes = await query(
      `INSERT INTO work_schedules (club_id, user_id, date, shift_type)
             SELECT
                club_id,
                user_id,
                ($1::text || '-' || $2::text || '-' || LPAD(EXTRACT(DAY FROM date)::text, 2, '0'))::date,
                shift_type
             FROM work_schedules
             WHERE club_id = $3
               AND EXTRACT(MONTH FROM date) = $4
               AND EXTRACT(YEAR FROM date) = $5
               AND EXTRACT(DAY FROM date) <= EXTRACT(DAY FROM (DATE_TRUNC('month', ($1::text || '-' || $2::text || '-01')::date) + INTERVAL '1 month - 1 day'))
             ON CONFLICT (club_id, user_id, date) DO UPDATE SET shift_type = EXCLUDED.shift_type`,
      [year, month.toString().padStart(2, "0"), clubId, prevMonth, prevYear],
    );

    await query(
      `INSERT INTO employee_shift_schedules (club_id, user_id, month, year, planned_shifts)
             SELECT club_id, user_id, $1, $2, COUNT(*)
             FROM work_schedules
             WHERE club_id = $3 AND EXTRACT(MONTH FROM date) = $1 AND EXTRACT(YEAR FROM date) = $2
             GROUP BY club_id, user_id
             ON CONFLICT (club_id, user_id, month, year) DO UPDATE
             SET planned_shifts = EXCLUDED.planned_shifts, updated_at = NOW()`,
      [month, year, clubId],
    );

    if ((copyRes.rowCount || 0) > 0) {
      void (async () => {
        try {
          const MONTHS_ACC = [
            "январь", "февраль", "март", "апрель", "май", "июнь",
            "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь",
          ];
          const [clubMeta, usersRes] = await Promise.all([
            query(`SELECT name FROM clubs WHERE id = $1`, [clubId]),
            query(
              `SELECT DISTINCT user_id FROM work_schedules
               WHERE club_id = $1 AND EXTRACT(MONTH FROM date) = $2 AND EXTRACT(YEAR FROM date) = $3`,
              [clubId, month, year],
            ),
          ]);
          const clubName = clubMeta.rows[0]?.name || "График работы";
          const monthName = MONTHS_ACC[Number(month) - 1] || `${month}.${year}`;
          for (const row of usersRes.rows) {
            await notifyClubEmployee({
              clubId,
              userId: row.user_id,
              eventKey: "emp_schedule_changed",
              title: `${clubName} · График на ${monthName}`,
              body: `Выставлен график работы на ${monthName}`,
              url: `/employee/clubs/${clubId}/schedule`,
              tag: `emp-schedule-${clubId}`,
              channelId: "dashadmin_work",
            });
          }
        } catch {
          // ignore push errors
        }
      })();
    }

    return NextResponse.json({ success: true, count: copyRes.rowCount });
  } catch (error: any) {
    console.error("Copy Work Schedule Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
