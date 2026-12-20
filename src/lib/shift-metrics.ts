export type ReportFieldType = "INCOME" | "EXPENSE" | "OTHER";

export interface NormalizedExpenseItem {
  amount: number;
  comment: string;
  created_at: string | null;
}

export const SMARTSHELL_REPORT_SOURCES = [
  { value: "none", label: "Вручную (Без SmartShell)" },
  { value: "money.sum.cash", label: "SmartShell: Выручка Наличные (cash)" },
  { value: "money.sum.card", label: "SmartShell: Выручка Безнал (card)" },
  { value: "goods.total", label: "SmartShell: Выручка Бара / Товаров (goods)" },
  { value: "services.total", label: "SmartShell: Выручка за Время / Услуги (time)" },
  { value: "money.sum.deposit", label: "SmartShell: Списания с Депозита (deposit)" },
  { value: "money.sum.bonus", label: "SmartShell: Списания Бонусов (bonus)" },
  { value: "money.sum.total", label: "SmartShell: Итого выручка (total)" },
  { value: "money.cash_on_start", label: "SmartShell: Касса на начало (cash_on_start)" },
  { value: "payments.count", label: "SmartShell: Количество чеков (payments.count)" },
] as const;

export const VALID_SMARTSHELL_SOURCES = new Set<string>([
  ...SMARTSHELL_REPORT_SOURCES.map((s) => s.value).filter((v) => v !== "none"),
  "worker.name",
]);

export const LANGAME_REPORT_SOURCES = [
  { value: "none", label: "Вручную (Без LANGAME)" },
  { value: "nal", label: "LANGAME: Наличные кассы (чистые)" },
  { value: "income_nal", label: "LANGAME: Приход Наличные (до возвратов)" },
  { value: "beznal", label: "LANGAME: Безнал кассы (карта)" },
  { value: "income_beznal", label: "LANGAME: Приход Безнал (до возвратов)" },
  { value: "online_payments.total", label: "LANGAME: Онлайн-платежи / СБП" },
  { value: "food.total", label: "LANGAME: Выручка Бара / Еды" },
  { value: "balance_refills.total", label: "LANGAME: Пополнения аккаунтов" },
  { value: "services.total", label: "LANGAME: Услуги" },
  { value: "other_incomes.total", label: "LANGAME: Прочие доходы" },
  { value: "total_revenue", label: "LANGAME: Выручка кассы (Нал + Безнал)" },
  { value: "total_with_online", label: "LANGAME: Итого выручка (Касса + Онлайн/СБП)" },
  { value: "expenses.items", label: "LANGAME: Расходы за смену (список с комментариями)" },
  { value: "expenses.total", label: "LANGAME: Расходы за смену (сумма)" },
  { value: "incass.total", label: "LANGAME: Инкассация" },
  { value: "refunds_total", label: "LANGAME: Возвраты (Нал + Безнал)" },
  { value: "refunds_nal", label: "LANGAME: Возвраты Наличные" },
  { value: "refunds_beznal", label: "LANGAME: Возвраты Безнал" },
  { value: "withdraw_sum", label: "LANGAME: Списания с балансов гостей" },
  { value: "accrued_bonus", label: "LANGAME: Начисленные бонусы" },
  { value: "withdraw_bonus", label: "LANGAME: Списанные бонусы" },
  { value: "start_sum", label: "LANGAME: Касса на начало смены" },
  { value: "end_sum", label: "LANGAME: Касса на конец смены" },
  { value: "receipts_count", label: "LANGAME: Кол-во операций (пополнения + бар + услуги)" },
] as const;

export const VALID_LANGAME_SOURCES = new Set<string>(
  LANGAME_REPORT_SOURCES.map((s) => s.value).filter((v) => v !== "none"),
);

/**
 * Keys that may appear in shift.report_data as internal metadata, legacy CRM fields,
 * or comments and must never be rendered as numeric rows in Detailed Metrics tables.
 */
export const NON_METRIC_REPORT_KEYS = new Set<string>([
  "cash",
  "card",
  "cash_diff",
  "actual_cash",
  "expected_cash",
  "total_revenue",
  "shift_comment",
  "report_comment",
  "comment",
  "commentary",
  "notes",
  "has_discrepancies",
  "discrepancy_details",
  "auto_payout_amount",
  "smartshell_shift_id",
  "synced_from_smartshell",
  "langame_shift_id",
  "synced_from_langame",
  "langame_synced_at",
]);

export function parseReportData(raw: unknown): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed
        : {};
    } catch {
      return {};
    }
  }
  return typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, any>)
    : {};
}

export function parseMetricNumber(val: unknown): number {
  if (val === null || val === undefined || val === "") return 0;
  if (Array.isArray(val)) {
    return val.reduce(
      (sum: number, item: any) => sum + parseMetricNumber(item?.amount),
      0,
    );
  }
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const parsed = parseFloat(String(val).replace(/\s+/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function extractShiftExpensesList(
  shift: { report_data?: unknown } | null | undefined,
): NormalizedExpenseItem[] {
  const reportData = parseReportData(shift?.report_data);
  const rawList =
    Array.isArray(reportData.expenses_cash) && reportData.expenses_cash.length > 0
      ? reportData.expenses_cash
      : Array.isArray(reportData.expenses) && reportData.expenses.length > 0
        ? reportData.expenses
        : [];

  return rawList
    .map((item: any) => ({
      amount: parseMetricNumber(item?.amount),
      comment: String(item?.comment ?? item?.description ?? "").trim(),
      created_at: item?.created_at ? String(item.created_at) : null,
    }))
    .filter((item: NormalizedExpenseItem) => item.amount > 0 || item.comment.length > 0);
}

/**
 * Single source of truth for reading any shift metric value.
 * - cash_income / card_income: prefer canonical SQL columns on shifts, fallback to report_data
 * - expenses: prefer positive SQL column, fallback to report_data.expenses_cash then report_data.expenses
 * - custom keys: parse report_data[field] (supports numbers, formatted strings, and expense arrays)
 */
export function getShiftMetricValue(shift: any, field: string): number {
  if (!shift) return 0;
  const reportData = parseReportData(shift.report_data);

  if (field === "cash_income" || field === "card_income") {
    const colVal = shift[field];
    if (colVal !== null && colVal !== undefined && colVal !== "") {
      return parseMetricNumber(colVal);
    }
    return parseMetricNumber(reportData[field]);
  }

  if (field === "expenses") {
    const colVal = parseMetricNumber(shift.expenses);
    if (colVal > 0) return colVal;
    const reportExpensesCash = parseMetricNumber(reportData.expenses_cash);
    if (reportExpensesCash > 0) return reportExpensesCash;
    return parseMetricNumber(reportData.expenses);
  }

  return parseMetricNumber(reportData[field]);
}

export function extractStandardShiftFields(reportData: unknown) {
  const data = parseReportData(reportData);
  return {
    cashIncome: parseMetricNumber(data.cash_income),
    cardIncome: parseMetricNumber(data.card_income),
    expenses:
      parseMetricNumber(data.expenses_cash) || parseMetricNumber(data.expenses),
    comment: typeof data.shift_comment === "string" ? data.shift_comment : "",
  };
}

export function inferDefaultFieldType(metricKey: string): ReportFieldType {
  const key = metricKey.toLowerCase();
  if (
    key === "cash_income" ||
    key === "card_income" ||
    key.includes("income") ||
    key.includes("revenue") ||
    key === "sbp" ||
    key === "qr"
  ) {
    return "INCOME";
  }
  if (key === "expenses_cash" || key === "expenses" || key.includes("expense")) {
    return "EXPENSE";
  }
  return "OTHER";
}

export function normalizeFieldType(rawType: unknown, metricKey = ""): ReportFieldType {
  if (rawType === "INCOME") return "INCOME";
  if (rawType === "EXPENSE" || rawType === "EXPENSE_LIST") return "EXPENSE";
  if (rawType === "OTHER") return "OTHER";
  return inferDefaultFieldType(metricKey);
}

export function sanitizeReportTemplateSchema(
  schema: unknown,
  validAccountIds?: Set<number>,
) {
  if (!Array.isArray(schema)) return [];
  const seenKeys = new Set<string>();
  const sanitized: Record<string, any>[] = [];

  for (const rawField of schema) {
    if (!rawField || typeof rawField !== "object") continue;
    const metricKey = String((rawField as any).metric_key || "").trim();
    if (!metricKey || seenKeys.has(metricKey)) continue;
    seenKeys.add(metricKey);

    const rawAccountId = (rawField as any).account_id;
    let accountId: number | null = null;
    if (rawAccountId !== undefined && rawAccountId !== null && rawAccountId !== "") {
      const parsedId = Number(rawAccountId);
      if (
        Number.isFinite(parsedId) &&
        parsedId > 0 &&
        (!validAccountIds || validAccountIds.has(parsedId))
      ) {
        accountId = parsedId;
      }
    }

    const rawSource = String((rawField as any).smartshell_source || "").trim();
    const smartshellSource =
      rawSource && rawSource !== "none" && VALID_SMARTSHELL_SOURCES.has(rawSource)
        ? rawSource
        : null;

    const rawLangameSource = String((rawField as any).langame_source || "").trim();
    const langameSource =
      rawLangameSource &&
      rawLangameSource !== "none" &&
      VALID_LANGAME_SOURCES.has(rawLangameSource)
        ? rawLangameSource
        : null;

    const fieldType = normalizeFieldType((rawField as any).field_type, metricKey);

    sanitized.push({
      metric_key: metricKey,
      custom_label: String((rawField as any).custom_label || metricKey).trim(),
      is_required: Boolean((rawField as any).is_required),
      field_type: fieldType,
      show_in_stats: (rawField as any).show_in_stats !== false,
      show_for_employee: (rawField as any).show_for_employee !== false,
      account_id: fieldType === "OTHER" ? null : accountId,
      smartshell_source: smartshellSource,
      langame_source: langameSource,
    });
  }

  return sanitized;
}
