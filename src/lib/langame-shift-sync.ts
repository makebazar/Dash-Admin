import { query } from "@/db";
import { getClubLangameSettings } from "@/lib/marketing-db";
import { LangameMcpClient } from "@/lib/langame-mcp";
import { parseMetricNumber, parseReportData } from "@/lib/shift-metrics";

export interface LangameShiftMeta {
  id: number;
  club_id: number;
  admin_name?: string;
  date_start?: string;
  date_stop?: string | null;
  status?: string;
}

export interface LangameShiftSyncResult {
  synced: boolean;
  langameShiftId: number | null;
  dbShiftId: string | null;
  reportData: Record<string, any> | null;
  fieldMapping: Record<string, string>;
  syncedAt: string;
  message: string;
}

/**
 * Pure extractor: turns a LANGAME `GET /reports/working_shift/{id}/archive` `item`
 * into a flat dictionary of all supported `langame_source` keys.
 */
export function extractLangameShiftValues(item: Record<string, any> | null | undefined): Record<string, any> {
  const it = item || {};
  const num = (v: unknown) => {
    const n = Number(v ?? 0);
    return Number.isFinite(n) ? n : 0;
  };

  const nal = num(it.nal);
  const incomeNal = num(it.income_nal);
  const beznal = num(it.beznal);
  const incomeBeznal = num(it.income_beznal);
  const onlineTotal = num(it.online_payments?.total);
  const foodTotal = num(it.food?.total);
  const refillsTotal = num(it.balance_refills?.total);
  const servicesTotal = num(it.services?.total);
  const otherIncomesTotal = num(it.other_incomes?.total);
  const totalRevenue = num(it.total_revenue);
  const expensesTotal = num(it.expenses?.total);
  const incassTotal = num(it.incass?.total);
  const refundsNal = num(it.refunds_nal);
  const refundsBeznal = num(it.refunds_beznal);

  const rawExpenses: any[] = Array.isArray(it.expenses?.items) ? it.expenses.items : [];
  const expenseItems = rawExpenses
    .map((e) => ({
      amount: String(num(e?.sum)),
      comment: String(e?.comment || e?.name || "").trim(),
    }))
    .filter((e) => Number(e.amount) > 0 || e.comment.length > 0);

  const refillsCount = Array.isArray(it.balance_refills?.items) ? it.balance_refills.items.length : 0;
  const foodCount = Array.isArray(it.food?.items) ? it.food.items.length : 0;
  const servicesCount = Array.isArray(it.services?.items) ? it.services.items.length : 0;

  return {
    nal,
    income_nal: incomeNal,
    beznal,
    income_beznal: incomeBeznal,
    "online_payments.total": onlineTotal,
    "food.total": foodTotal,
    "balance_refills.total": refillsTotal,
    "services.total": servicesTotal,
    "other_incomes.total": otherIncomesTotal,
    total_revenue: totalRevenue,
    total_with_online: totalRevenue + onlineTotal,
    "expenses.total": expensesTotal,
    "expenses.items": expenseItems,
    "incass.total": incassTotal,
    refunds_nal: refundsNal,
    refunds_beznal: refundsBeznal,
    refunds_total: refundsNal + refundsBeznal,
    withdraw_sum: num(it.withdraw_sum),
    accrued_bonus: num(it.accrued_bonus),
    withdraw_bonus: num(it.withdraw_bonus),
    start_sum: num(it.start_sum),
    end_sum: num(it.end_sum),
    receipts_count: refillsCount + foodCount + servicesCount,
  };
}

/**
 * Parses LANGAME shift date strings like "20.12.2026 19:57".
 */
function parseLangameDate(raw: unknown): number | null {
  const s = String(raw || "").trim();
  const m = s.match(/^(\d{2})\.(\d{2})\.(\d{2,4})(?:\s+(\d{2}):(\d{2}))?/);
  if (!m) return null;
  const yr = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
  const d = new Date(yr, Number(m[2]) - 1, Number(m[1]), Number(m[4] || 0), Number(m[5] || 0));
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

/**
 * Reads club's active report template and returns `{ metric_key -> langame_source }`.
 */
export async function getLangameFieldMapping(clubId: number): Promise<Record<string, string>> {
  try {
    const res = await query(
      `SELECT schema FROM club_report_templates WHERE club_id = $1 AND is_active = TRUE ORDER BY created_at DESC LIMIT 1`,
      [clubId],
    );
    if (!Array.isArray(res.rows[0]?.schema)) return {};
    const mapping: Record<string, string> = {};
    for (const f of res.rows[0].schema as any[]) {
      if (f?.metric_key && f?.langame_source && f.langame_source !== "none") {
        mapping[String(f.metric_key)] = String(f.langame_source);
      }
    }
    return mapping;
  } catch {
    return {};
  }
}

/**
 * Fetches a specific LANGAME shift archive if `pinnedLangameShiftId` is already known,
 * OR resolves the matching LANGAME shift for a DashAdmin shift (avoiding already-bound IDs
 * so overlapping shift handovers never overwrite the outgoing shift with the new empty shift).
 */
export async function fetchActiveLangameShiftArchive(
  clubId: number,
  options?: {
    pinnedLangameShiftId?: number | null;
    excludeLangameShiftIds?: Set<number>;
  },
): Promise<{ shift: LangameShiftMeta; item: Record<string, any> } | null> {
  const settings = await getClubLangameSettings(clubId);
  if (!settings.enabled || !settings.mcpUrl || !settings.bearerToken) return null;

  const client = new LangameMcpClient(settings.mcpUrl, settings.bearerToken);
  const lgClubId = settings.langameClubId || 1;

  // 1. If this DashAdmin shift is already pinned to a specific LANGAME shift ID,
  //    ALWAYS fetch that exact shift ID (even if a newer shift was already opened in LANGAME!)
  if (options?.pinnedLangameShiftId && Number.isFinite(options.pinnedLangameShiftId)) {
    const pinnedId = Number(options.pinnedLangameShiftId);
    const archRes = await client.callRoute("GET /reports/working_shift/{workingShift}/archive", {
      path: { workingShift: pinnedId },
    });
    const item = archRes?.item;
    if (item && typeof item === "object") {
      return {
        shift: {
          id: pinnedId,
          club_id: lgClubId,
          status: item.is_closed ? "closed" : "open",
        },
        item,
      };
    }
  }

  // 2. Otherwise discover from working_shift/list
  const listRes = await client.callRoute("GET /reports/working_shift/list", {});
  const rows: any[] = Array.isArray(listRes?.data)
    ? listRes.data
    : Array.isArray(listRes?.items)
      ? listRes.items
      : [];

  const clubRows = rows.filter((r) => Number(r?.club_id) === Number(lgClubId));
  const pool = clubRows.length > 0 ? clubRows : rows;
  if (pool.length === 0) return null;

  const excluded = options?.excludeLangameShiftIds;
  const available = excluded && excluded.size > 0
    ? pool.filter((r) => !excluded.has(Number(r?.id)))
    : pool;
  const candidates = available.length > 0 ? available : pool;

  // Prefer open shift; fallback to most recently closed within 6h (handles timezone + closing gap)
  let target = candidates.find((r) => String(r?.status || "").toLowerCase() === "open");
  if (!target) {
    const latest = candidates[0];
    const stopMs = parseLangameDate(latest?.date_stop);
    if (stopMs && Math.abs(Date.now() - stopMs) <= 6 * 3600_000) {
      target = latest;
    }
  }
  if (!target?.id) return null;

  const archRes = await client.callRoute("GET /reports/working_shift/{workingShift}/archive", {
    path: { workingShift: target.id },
  });
  const item = archRes?.item;
  if (!item || typeof item !== "object") return null;

  return {
    shift: {
      id: Number(target.id),
      club_id: Number(target.club_id || lgClubId),
      admin_name: target.admin_name ? String(target.admin_name) : undefined,
      date_start: target.date_start ? String(target.date_start) : undefined,
      date_stop: target.date_stop ? String(target.date_stop) : null,
      status: target.status ? String(target.status) : undefined,
    },
    item,
  };
}

/**
 * Builds mapped `reportData` from a LANGAME shift archive according to the club's
 * `club_report_templates` `langame_source` mapping.
 */
export async function buildReportDataFromLangame(
  clubId: number,
  shift: LangameShiftMeta,
  archiveItem: Record<string, any>,
): Promise<{ reportData: Record<string, any>; fieldMapping: Record<string, string> }> {
  const values = extractLangameShiftValues(archiveItem);
  const fieldMapping = await getLangameFieldMapping(clubId);

  const reportData: Record<string, any> = {
    langame_shift_id: shift.id,
    synced_from_langame: true,
    langame_synced_at: new Date().toISOString(),
    cash_on_start: values.start_sum,
    receipts_count: values.receipts_count,
  };

  for (const [metricKey, sourceKey] of Object.entries(fieldMapping)) {
    if (sourceKey in values) {
      reportData[metricKey] = values[sourceKey];
    }
  }

  return { reportData, fieldMapping };
}

/**
 * Syncs live LANGAME shift metrics into a specific DashAdmin shift (if `targetShiftId` is passed)
 * or into the club's currently ACTIVE shift(s).
 * Pins each DashAdmin shift to its own `langame_shift_id` so overlapping shift handovers
 * NEVER overwrite the closing shift with a newly opened empty shift.
 */
export async function syncLangameActiveShift(
  clubId: number,
  targetShiftId?: string | null,
): Promise<LangameShiftSyncResult> {
  const syncedAt = new Date().toISOString();

  // Load target shift (or latest ACTIVE shift) + any other recent shifts' pinned langame_shift_id
  const activeRes = targetShiftId
    ? await query(
        `SELECT id, report_data, cash_income, card_income, expenses, status
         FROM shifts
         WHERE club_id = $1 AND id = $2
         LIMIT 1`,
        [clubId, targetShiftId],
      )
    : await query(
        `SELECT id, report_data, cash_income, card_income, expenses, status
         FROM shifts
         WHERE club_id = $1 AND status = 'ACTIVE' AND check_out IS NULL
         ORDER BY check_in DESC
         LIMIT 1`,
        [clubId],
      );

  const activeShift = activeRes.rows[0] || null;
  const existingData = activeShift ? parseReportData(activeShift.report_data) : {};
  const pinnedId = Number(existingData.langame_shift_id);
  const pinnedLangameShiftId = Number.isFinite(pinnedId) && pinnedId > 0 ? pinnedId : null;

  // Collect langame_shift_ids already bound to OTHER recent shifts in this club
  const boundRes = await query(
    `SELECT id, (report_data->>'langame_shift_id') as lg_id
     FROM shifts
     WHERE club_id = $1
       AND report_data->>'langame_shift_id' IS NOT NULL
       AND check_in >= NOW() - interval '48 hours'`,
    [clubId],
  );
  const excludeLangameShiftIds = new Set<number>();
  for (const r of boundRes.rows) {
    if (activeShift && String(r.id) === String(activeShift.id)) continue;
    const n = Number(r.lg_id);
    if (Number.isFinite(n) && n > 0) excludeLangameShiftIds.add(n);
  }

  const fetched = await fetchActiveLangameShiftArchive(clubId, {
    pinnedLangameShiftId,
    excludeLangameShiftIds,
  });
  if (!fetched) {
    return {
      synced: false,
      langameShiftId: pinnedLangameShiftId,
      dbShiftId: activeShift ? String(activeShift.id) : null,
      reportData: null,
      fieldMapping: {},
      syncedAt,
      message: "Активная смена в LANGAME не найдена или интеграция не включена",
    };
  }

  const { reportData: mappedData, fieldMapping } = await buildReportDataFromLangame(
    clubId,
    fetched.shift,
    fetched.item,
  );

  if (!activeShift) {
    return {
      synced: true,
      langameShiftId: fetched.shift.id,
      dbShiftId: null,
      reportData: mappedData,
      fieldMapping,
      syncedAt,
      message: "Данные из LANGAME получены, но активной смены в DashAdmin сейчас нет",
    };
  }

  // Never overwrite an already CLOSED shift
  if (activeShift.status === "CLOSED") {
    return {
      synced: true,
      langameShiftId: fetched.shift.id,
      dbShiftId: String(activeShift.id),
      reportData: mappedData,
      fieldMapping,
      syncedAt,
      message: `Данные из LANGAME #${fetched.shift.id} получены (смена уже закрыта)`,
    };
  }

  const mergedData: Record<string, any> = {
    ...existingData,
    ...mappedData,
  };

  // Update canonical SQL columns only when those keys are mapped
  const nextCash =
    "cash_income" in fieldMapping
      ? parseMetricNumber(mappedData.cash_income)
      : Number(activeShift.cash_income || 0);
  const nextCard =
    "card_income" in fieldMapping
      ? parseMetricNumber(mappedData.card_income)
      : Number(activeShift.card_income || 0);
  const nextExpenses =
    "expenses" in fieldMapping
      ? parseMetricNumber(mappedData.expenses)
      : Number(activeShift.expenses || 0);

  await query(
    `UPDATE shifts
     SET report_data = $1::jsonb,
         cash_income = $2,
         card_income = $3,
         expenses = $4
     WHERE id = $5`,
    [JSON.stringify(mergedData), nextCash, nextCard, nextExpenses, activeShift.id],
  );

  return {
    synced: true,
    langameShiftId: fetched.shift.id,
    dbShiftId: String(activeShift.id),
    reportData: mappedData,
    fieldMapping,
    syncedAt,
    message: `Смена обновлена из LANGAME #${fetched.shift.id} (полей: ${Object.keys(fieldMapping).length})`,
  };
}
