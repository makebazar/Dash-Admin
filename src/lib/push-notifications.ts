import { query } from "@/db";
import { sendPushToUsers } from "@/lib/push-sender";
import {
  NON_METRIC_REPORT_KEYS,
  normalizeFieldType,
  parseMetricNumber,
} from "@/lib/shift-metrics";

export type ManagerPushEventKey =
  | "shift_opened"
  | "shift_closed"
  | "equipment_issue"
  | "recruitment_application"
  | "employee_task_done"
  | "finance_expense"
  | "low_stock";

export type EmployeePushEventKey =
  | "emp_schedule_changed"
  | "emp_task_assigned"
  | "emp_salary_updated";

export interface ManagerPushPreferences {
  enabled: boolean;
  events: Record<ManagerPushEventKey, boolean>;
  quietHoursEnabled: boolean;
  quietStart: string; // "HH:MM"
  quietEnd: string;   // "HH:MM"
}

export type ClubEmployeePushSettings = Record<EmployeePushEventKey, boolean>;

export const DEFAULT_MANAGER_EVENTS: Record<ManagerPushEventKey, boolean> = {
  shift_opened: true,
  shift_closed: true,
  equipment_issue: true,
  recruitment_application: true,
  employee_task_done: true,
  finance_expense: false,
  low_stock: true,
};

export const DEFAULT_EMPLOYEE_EVENTS: ClubEmployeePushSettings = {
  emp_schedule_changed: true,
  emp_task_assigned: true,
  emp_salary_updated: true,
};

export const DEFAULT_MANAGER_PREFS: ManagerPushPreferences = {
  enabled: true,
  events: { ...DEFAULT_MANAGER_EVENTS },
  quietHoursEnabled: false,
  quietStart: "23:00",
  quietEnd: "08:00",
};

declare global {
  var __dashadminPushPrefsSchemaReady: Promise<void> | undefined;
  var __dashadminSchedulePushBuffers:
    | Map<
        string,
        {
          clubId: number;
          clubName: string;
          userId: string;
          changes: Map<string, { initial: string | null; current: string | null }>;
          timer: ReturnType<typeof setTimeout>;
        }
      >
    | undefined;
}

export async function ensurePushPreferencesSchema(): Promise<void> {
  if (!globalThis.__dashadminPushPrefsSchemaReady) {
    globalThis.__dashadminPushPrefsSchemaReady = (async () => {
      await query(`
        CREATE TABLE IF NOT EXISTS user_push_preferences (
          user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          enabled BOOLEAN NOT NULL DEFAULT TRUE,
          events JSONB NOT NULL DEFAULT '{}'::jsonb,
          quiet_hours_enabled BOOLEAN NOT NULL DEFAULT FALSE,
          quiet_start VARCHAR(5) NOT NULL DEFAULT '23:00',
          quiet_end VARCHAR(5) NOT NULL DEFAULT '08:00',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await query(`
        CREATE TABLE IF NOT EXISTS club_push_settings (
          club_id INTEGER PRIMARY KEY REFERENCES clubs(id) ON DELETE CASCADE,
          employee_events JSONB NOT NULL DEFAULT '{}'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
    })().catch((err) => {
      globalThis.__dashadminPushPrefsSchemaReady = undefined;
      throw err;
    });
  }
  await globalThis.__dashadminPushPrefsSchemaReady;
}

function normalizeManagerEvents(raw: unknown): Record<ManagerPushEventKey, boolean> {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result = { ...DEFAULT_MANAGER_EVENTS };
  for (const key of Object.keys(DEFAULT_MANAGER_EVENTS) as ManagerPushEventKey[]) {
    if (typeof obj[key] === "boolean") {
      result[key] = obj[key] as boolean;
    }
  }
  return result;
}

function normalizeEmployeeEvents(raw: unknown): ClubEmployeePushSettings {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result = { ...DEFAULT_EMPLOYEE_EVENTS };
  for (const key of Object.keys(DEFAULT_EMPLOYEE_EVENTS) as EmployeePushEventKey[]) {
    if (typeof obj[key] === "boolean") {
      result[key] = obj[key] as boolean;
    }
  }
  return result;
}

function parseHhMmToMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function isWithinQuietHours(
  nowMinutes: number,
  quietStart: string,
  quietEnd: string
): boolean {
  const start = parseHhMmToMinutes(quietStart);
  const end = parseHhMmToMinutes(quietEnd);
  if (start === null || end === null || start === end) return false;
  if (start < end) {
    return nowMinutes >= start && nowMinutes < end;
  }
  // Overnight window, e.g. 23:00 -> 08:00
  return nowMinutes >= start || nowMinutes < end;
}

function getCurrentMinutesInTimezone(timezone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone || "Europe/Moscow",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
    const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    return h * 60 + m;
  } catch {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }
}

export async function getManagerPushPreferences(
  userId: string
): Promise<ManagerPushPreferences> {
  await ensurePushPreferencesSchema();
  const res = await query(
    `SELECT enabled, events, quiet_hours_enabled, quiet_start, quiet_end
     FROM user_push_preferences
     WHERE user_id = $1`,
    [userId]
  );
  const row = res.rows[0];
  if (!row) return { ...DEFAULT_MANAGER_PREFS, events: { ...DEFAULT_MANAGER_EVENTS } };
  return {
    enabled: Boolean(row.enabled),
    events: normalizeManagerEvents(row.events),
    quietHoursEnabled: Boolean(row.quiet_hours_enabled),
    quietStart: row.quiet_start || "23:00",
    quietEnd: row.quiet_end || "08:00",
  };
}

export async function saveManagerPushPreferences(
  userId: string,
  patch: Partial<ManagerPushPreferences>
): Promise<ManagerPushPreferences> {
  await ensurePushPreferencesSchema();
  const current = await getManagerPushPreferences(userId);
  const next: ManagerPushPreferences = {
    enabled: typeof patch.enabled === "boolean" ? patch.enabled : current.enabled,
    events: patch.events
      ? normalizeManagerEvents({ ...current.events, ...patch.events })
      : current.events,
    quietHoursEnabled:
      typeof patch.quietHoursEnabled === "boolean"
        ? patch.quietHoursEnabled
        : current.quietHoursEnabled,
    quietStart:
      typeof patch.quietStart === "string" && parseHhMmToMinutes(patch.quietStart) !== null
        ? patch.quietStart
        : current.quietStart,
    quietEnd:
      typeof patch.quietEnd === "string" && parseHhMmToMinutes(patch.quietEnd) !== null
        ? patch.quietEnd
        : current.quietEnd,
  };

  await query(
    `INSERT INTO user_push_preferences (user_id, enabled, events, quiet_hours_enabled, quiet_start, quiet_end, updated_at)
     VALUES ($1, $2, $3::jsonb, $4, $5, $6, NOW())
     ON CONFLICT (user_id)
     DO UPDATE SET
       enabled = EXCLUDED.enabled,
       events = EXCLUDED.events,
       quiet_hours_enabled = EXCLUDED.quiet_hours_enabled,
       quiet_start = EXCLUDED.quiet_start,
       quiet_end = EXCLUDED.quiet_end,
       updated_at = NOW()`,
    [
      userId,
      next.enabled,
      JSON.stringify(next.events),
      next.quietHoursEnabled,
      next.quietStart,
      next.quietEnd,
    ]
  );
  return next;
}

export async function getClubEmployeePushSettings(
  clubId: number
): Promise<ClubEmployeePushSettings> {
  await ensurePushPreferencesSchema();
  const res = await query(
    `SELECT employee_events FROM club_push_settings WHERE club_id = $1`,
    [clubId]
  );
  return normalizeEmployeeEvents(res.rows[0]?.employee_events);
}

export async function saveClubEmployeePushSettings(
  clubId: number,
  patch: Partial<ClubEmployeePushSettings>
): Promise<ClubEmployeePushSettings> {
  await ensurePushPreferencesSchema();
  const current = await getClubEmployeePushSettings(clubId);
  const next = normalizeEmployeeEvents({ ...current, ...patch });
  await query(
    `INSERT INTO club_push_settings (club_id, employee_events, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (club_id)
     DO UPDATE SET employee_events = EXCLUDED.employee_events, updated_at = NOW()`,
    [clubId, JSON.stringify(next)]
  );
  return next;
}

/**
 * Send a business push notification to club owner & managers who enabled this event
 * and are not currently in quiet hours.
 */
export async function notifyClubManagers(params: {
  clubId: number | string;
  eventKey: ManagerPushEventKey;
  excludeUserId?: string | null;
  title: string;
  body: string;
  url: string;
  tag?: string;
  channelId?: string;
}): Promise<void> {
  try {
    const clubId = Number(params.clubId);
    if (!Number.isInteger(clubId) || clubId <= 0) return;

    await ensurePushPreferencesSchema();

    const clubRes = await query(
      `SELECT id, owner_id, COALESCE(timezone, 'Europe/Moscow') AS timezone FROM clubs WHERE id = $1`,
      [clubId]
    );
    const club = clubRes.rows[0];
    if (!club) return;

    // Collect club owner + active managers (not employee_only)
    const managersRes = await query(
      `SELECT DISTINCT u.id
       FROM users u
       LEFT JOIN club_employees ce
         ON ce.user_id = u.id
        AND ce.club_id = $1
        AND ce.is_active = TRUE
        AND ce.dismissed_at IS NULL
       LEFT JOIN roles r_global ON r_global.id = u.role_id
       LEFT JOIN roles r_club ON r_club.id = ce.role_id
       WHERE u.id = $2
          OR (
            ce.user_id IS NOT NULL
            AND (
              ce.role IN ('Владелец', 'Управляющий')
              OR LOWER(COALESCE(ce.role, '')) LIKE '%управля%'
              OR LOWER(COALESCE(ce.role, '')) LIKE '%manager%'
              OR LOWER(COALESCE(r_club.name, r_global.name, '')) LIKE '%управля%'
              OR COALESCE(r_club.employee_access_settings->>'employee_only', r_global.employee_access_settings->>'employee_only') = 'false'
            )
          )`,
      [clubId, club.owner_id]
    );

    const candidateIds: string[] = managersRes.rows
      .map((r: { id: string }) => r.id)
      .filter((id: string) => id && id !== params.excludeUserId);

    if (candidateIds.length === 0) return;

    const prefsRes = await query(
      `SELECT user_id, enabled, events, quiet_hours_enabled, quiet_start, quiet_end
       FROM user_push_preferences
       WHERE user_id = ANY($1::uuid[])`,
      [candidateIds]
    );

    const prefsByUser = new Map<string, ManagerPushPreferences>();
    for (const row of prefsRes.rows) {
      prefsByUser.set(row.user_id, {
        enabled: Boolean(row.enabled),
        events: normalizeManagerEvents(row.events),
        quietHoursEnabled: Boolean(row.quiet_hours_enabled),
        quietStart: row.quiet_start || "23:00",
        quietEnd: row.quiet_end || "08:00",
      });
    }

    const nowMinutes = getCurrentMinutesInTimezone(club.timezone);
    const allowedIds = candidateIds.filter((uid) => {
      const p = prefsByUser.get(uid) || DEFAULT_MANAGER_PREFS;
      if (!p.enabled) return false;
      if (!p.events[params.eventKey]) return false;
      if (p.quietHoursEnabled && isWithinQuietHours(nowMinutes, p.quietStart, p.quietEnd)) {
        return false;
      }
      return true;
    });

    if (allowedIds.length === 0) return;

    await sendPushToUsers(
      allowedIds,
      {
        title: params.title,
        body: params.body,
        url: params.url,
        tag: params.tag || `club-${clubId}-${params.eventKey}`,
        channelId: params.channelId || "dashadmin_alerts",
      },
      "owner"
    );
  } catch (err) {
    console.error("[notifyClubManagers] Error:", err);
  }
}

/**
 * Send a work push notification to a specific employee if enabled in club settings.
 */
export async function notifyClubEmployee(params: {
  clubId: number | string;
  userId: string;
  eventKey: EmployeePushEventKey;
  title: string;
  body: string;
  url: string;
  tag?: string;
  channelId?: string;
}): Promise<void> {
  try {
    const clubId = Number(params.clubId);
    if (!Number.isInteger(clubId) || clubId <= 0 || !params.userId) return;

    const settings = await getClubEmployeePushSettings(clubId);
    if (!settings[params.eventKey]) return;

    await sendPushToUsers(
      [params.userId],
      {
        title: params.title,
        body: params.body,
        url: params.url,
        tag: params.tag || `emp-${clubId}-${params.eventKey}`,
        channelId: params.channelId || "dashadmin_work",
      },
      "employee"
    );
  } catch (err) {
    console.error("[notifyClubEmployee] Error:", err);
  }
}

const MONTHS_SHORT_RU = [
  "янв", "фев", "мар", "апр", "май", "июн",
  "июл", "авг", "сен", "окт", "ноя", "дек",
];

function formatShortRuDate(ymd: string): string {
  const parts = ymd.split("-").map(Number);
  if (parts.length !== 3 || !parts[1] || !parts[2]) return ymd;
  return `${parts[2]} ${MONTHS_SHORT_RU[parts[1] - 1] || ""}`.trim();
}

function shiftTypeRu(st: string | null): string {
  if (!st) return "выходной";
  const up = st.toUpperCase();
  if (up === "DAY") return "День";
  if (up === "NIGHT") return "Ночь";
  return st;
}

const SCHEDULE_DEBOUNCE_MS = 90_000;

/**
 * Smart debounced push for work schedule cell edits (90s quiet window per employee).
 * Cancels out edits that revert to the original value so managers clicking through cells
 * never spam employees.
 * ponytail: In-memory timer buffer; ceiling: single Node process (fine for Coolify standalone).
 */
export function queueEmployeeScheduleChangePush(params: {
  clubId: number | string;
  clubName?: string;
  userId: string;
  date: string; // YYYY-MM-DD
  prevShiftType: string | null;
  nextShiftType: string | null;
}): void {
  const clubId = Number(params.clubId);
  if (!Number.isInteger(clubId) || clubId <= 0 || !params.userId || !params.date) return;

  const prev = params.prevShiftType ? params.prevShiftType.toUpperCase() : null;
  const next = params.nextShiftType ? params.nextShiftType.toUpperCase() : null;
  if (prev === next) return;

  if (!globalThis.__dashadminSchedulePushBuffers) {
    globalThis.__dashadminSchedulePushBuffers = new Map();
  }
  const buffers = globalThis.__dashadminSchedulePushBuffers;
  const key = `${clubId}:${params.userId}`;
  const existing = buffers.get(key);

  if (existing) {
    clearTimeout(existing.timer);
    const entry = existing.changes.get(params.date);
    if (entry) {
      entry.current = next;
      if (entry.current === entry.initial) {
        existing.changes.delete(params.date);
      }
    } else {
      existing.changes.set(params.date, { initial: prev, current: next });
    }

    if (existing.changes.size === 0) {
      buffers.delete(key);
      return;
    }

    existing.timer = setTimeout(() => {
      void flushSchedulePushBuffer(key);
    }, SCHEDULE_DEBOUNCE_MS);
    return;
  }

  const changes = new Map<string, { initial: string | null; current: string | null }>();
  changes.set(params.date, { initial: prev, current: next });

  const timer = setTimeout(() => {
    void flushSchedulePushBuffer(key);
  }, SCHEDULE_DEBOUNCE_MS);

  buffers.set(key, {
    clubId,
    clubName: params.clubName || "График работы",
    userId: params.userId,
    changes,
    timer,
  });
}

async function flushSchedulePushBuffer(key: string): Promise<void> {
  const buffers = globalThis.__dashadminSchedulePushBuffers;
  if (!buffers) return;
  const item = buffers.get(key);
  if (!item) return;
  buffers.delete(key);

  const entries = Array.from(item.changes.entries()).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return;

  let body: string;
  if (entries.length === 1) {
    const [ymd, change] = entries[0];
    body = `${formatShortRuDate(ymd)} — ${shiftTypeRu(change.current)}`;
  } else {
    const datesPreview = entries
      .slice(0, 4)
      .map(([ymd]) => formatShortRuDate(ymd))
      .join(", ");
    const suffix = entries.length > 4 ? ` и ещё ${entries.length - 4}` : "";
    body = `Изменено смен: ${entries.length} (${datesPreview}${suffix})`;
  }

  await notifyClubEmployee({
    clubId: item.clubId,
    userId: item.userId,
    eventKey: "emp_schedule_changed",
    title: `${item.clubName} · График обновлён`,
    body,
    url: `/employee/clubs/${item.clubId}/schedule`,
    tag: `emp-schedule-${item.clubId}`,
    channelId: "dashadmin_work",
  });
}

const FALLBACK_SHIFT_FIELD_LABELS: Record<string, string> = {
  cash_income: "Нал",
  card_income: "Безнал",
  expenses: "Расходы",
  expenses_cash: "Расходы",
};

export interface ShiftClosePushField {
  metric_key?: string;
  key?: string;
  custom_label?: string;
  label?: string;
  field_type?: string;
  calculation_category?: string;
}

export function formatShiftClosePushBody(params: {
  employeeName: string;
  reportMode?: string | null;
  fields?: ShiftClosePushField[];
  reportData?: Record<string, unknown> | null;
  cashIncomeFallback?: number;
  cardIncomeFallback?: number;
  expensesFallback?: number;
}): string {
  const name = params.employeeName?.trim() || "Сотрудник";
  if (params.reportMode === "NO_REPORT") {
    return `${name} закрыл(а) смену`;
  }

  const fmt = (n: number) => Math.round(n).toLocaleString("ru-RU");
  const data = params.reportData && typeof params.reportData === "object" ? params.reportData : {};

  const templateFields =
    Array.isArray(params.fields) && params.fields.length > 0
      ? params.fields
      : [
          { metric_key: "cash_income", custom_label: "Нал", field_type: "INCOME" },
          { metric_key: "card_income", custom_label: "Безнал", field_type: "INCOME" },
          { metric_key: "expenses_cash", custom_label: "Расходы", field_type: "EXPENSE" },
        ];

  const seenKeys = new Set<string>();
  let hasIncomeField = false;
  let totalIncome = 0;
  const incomeDetails: string[] = [];
  const expenseDetails: string[] = [];
  const otherDetails: string[] = [];

  for (const field of templateFields) {
    const key = String(field.metric_key || field.key || "").trim();
    if (!key || seenKeys.has(key) || NON_METRIC_REPORT_KEYS.has(key)) continue;
    seenKeys.add(key);

    const type = normalizeFieldType(field.field_type || field.calculation_category, key);
    const label =
      field.custom_label?.trim() ||
      field.label?.trim() ||
      FALLBACK_SHIFT_FIELD_LABELS[key] ||
      key;

    let raw = data[key];
    if (raw === undefined || raw === null || raw === "") {
      if (key === "cash_income" && params.cashIncomeFallback !== undefined) {
        raw = params.cashIncomeFallback;
      } else if (key === "card_income" && params.cardIncomeFallback !== undefined) {
        raw = params.cardIncomeFallback;
      } else if ((key === "expenses_cash" || key === "expenses") && params.expensesFallback) {
        raw = params.expensesFallback;
      }
    }

    if (type === "INCOME") {
      hasIncomeField = true;
      const num = Math.round(parseMetricNumber(raw));
      totalIncome += num;
      if (num !== 0) {
        incomeDetails.push(`${label} ${fmt(num)}`);
      }
    } else if (type === "EXPENSE") {
      const num = Math.round(parseMetricNumber(raw));
      if (num > 0) {
        expenseDetails.push(`${label} ${fmt(num)} ₽`);
      }
    } else {
      if (raw === undefined || raw === null || raw === "") continue;
      if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (!trimmed) continue;
        const asNum = Number(trimmed.replace(/\s+/g, "").replace(",", "."));
        if (Number.isFinite(asNum)) {
          if (Math.round(asNum) !== 0) {
            otherDetails.push(`${label} ${fmt(asNum)}`);
          }
        } else {
          otherDetails.push(`${label}: ${trimmed.slice(0, 40)}`);
        }
      } else {
        const num = Math.round(parseMetricNumber(raw));
        if (num !== 0) {
          otherDetails.push(`${label} ${fmt(num)}`);
        }
      }
    }
  }

  const parts: string[] = [name];
  if (hasIncomeField) {
    const incomeStr =
      incomeDetails.length > 0
        ? `Выручка ${fmt(totalIncome)} ₽ (${incomeDetails.join(", ")})`
        : `Выручка ${fmt(totalIncome)} ₽`;
    parts.push(incomeStr);
  }
  if (expenseDetails.length > 0) {
    parts.push(expenseDetails.join(", "));
  }
  if (otherDetails.length > 0) {
    parts.push(otherDetails.join(", "));
  }

  const joined = parts.length > 1 ? parts.join(" · ") : `${name} закрыл(а) смену`;
  return joined.length > 300 ? `${joined.slice(0, 297)}…` : joined;
}

