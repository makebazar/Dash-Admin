/**
 * Налоговый движок для компьютерных клубов (РФ, параметры 2027 года).
 *
 * Чистые функции без обращения к БД: на вход — доходы/расходы за период и настройки клуба,
 * на выход — налог по выбранному режиму, построчная расшифровка и сравнение всех режимов.
 *
 * ponytail: расчёт приблизительный (управленческий). Годовые пороги НДФЛ и страховых взносов
 * линейно масштабируются на число месяцев периода; налог считается как за "один период", без
 * авансовых платежей и кварталов. Для отчётности используйте данные бухгалтера.
 */

// ---- Параметры 2027 (сверяйте с nalog.gov.ru; все числа в одном месте) ----
export const TAX_2027 = {
  year: 2027,
  fixedContributionIp: 61_154, // фиксированные взносы ИП за год
  onePercentThreshold: 300_000, // 1% с дохода свыше
  onePercentCap: 342_923, // потолок допвзноса 1% за год
  vatExemptLimit: 20_000_000, // освобождение УСН от НДС (заморожено до 2029)
  vatRate5Limit: 288_250_000, // до этого дохода — ставка НДС 5% (УСН), выше — 7%
  usnIncomeLimit: 518_850_000, // потолок дохода для УСН
  usnMinTaxPercent: 1, // мин. налог УСН "доходы-расходы"
  vatGeneral: 22,
  ausnLimit: 60_000_000,
  ausnRateIncome: 8,
  ausnRateProfit: 20,
  ausnMinTaxPercent: 3,
  profitTaxOoo: 25,
  // шкала НДФЛ ИП на ОСНО (годовые границы, ставка %)
  ndflBands: [
    { upTo: 2_400_000, rate: 13 },
    { upTo: 5_000_000, rate: 15 },
    { upTo: 20_000_000, rate: 18 },
    { upTo: 50_000_000, rate: 20 },
    { upTo: Infinity, rate: 22 },
  ],
} as const;

export type TaxRegime =
  | "usn6"
  | "usn15"
  | "ausn6"
  | "ausn15"
  | "osno_ip"
  | "osno_ooo"
  | "patent_usn6" // устаревшие: ПСН для клубов не предусмотрена
  | "patent_usn15";

export type VatMode = "none" | "vat5" | "vat7" | "vat22";

export interface TaxParams {
  entity: "ip" | "ooo";
  rate_income: number; // региональная ставка УСН «Доходы» (1–6)
  rate_profit: number; // региональная ставка УСН «Доходы-Расходы» (5–15)
  has_employees: boolean;
  staff_contributions_month: number; // страховые взносы за сотрудников в месяц
  own_contributions: boolean; // учитывать взносы ИП "за себя"
  vat_mode: VatMode;
  vat_expense_share: number; // доля расходов с входящим НДС, % (для ставки 22%)
}

export const DEFAULT_TAX_PARAMS: TaxParams = {
  entity: "ip",
  rate_income: 6,
  rate_profit: 15,
  has_employees: true,
  staff_contributions_month: 0,
  own_contributions: true,
  vat_mode: "none",
  vat_expense_share: 50,
};

export interface TaxInput {
  income: number; // операционная выручка (с НДС, как в кассе)
  expense: number; // операционные расходы
  barSales: number;
  barProfit: number;
  months: number; // число месяцев в периоде
  annualIncome: number; // выручка за последние 12 мес. (для порогов и предупреждений)
  patentCost: number; // только для устаревших патентных режимов
}

export interface TaxLine {
  label: string;
  amount: number; // ₽ (отрицательное — уменьшение)
  note?: string;
  kind: "tax" | "vat" | "deduction";
}

export interface TaxResult {
  regime: TaxRegime;
  label: string;
  total: number;
  netProfit: number;
  burdenPercent: number; // налоговая нагрузка от выручки
  lines: TaxLine[];
  warnings: string[];
  risky?: boolean;
}

export const REGIME_META: Record<
  TaxRegime,
  { label: string; desc: string; entities: Array<"ip" | "ooo">; risky?: boolean }
> = {
  usn6: {
    label: "УСН «Доходы»",
    desc: "6% с выручки (регион: 1–6%). Налог уменьшается на страховые взносы.",
    entities: ["ip", "ooo"],
  },
  usn15: {
    label: "УСН «Доходы минус расходы»",
    desc: "15% с прибыли (регион: 5–15%), минимум 1% с выручки. Выгодно при больших расходах на железо и аренду.",
    entities: ["ip", "ooo"],
  },
  ausn6: {
    label: "АУСН «Доходы»",
    desc: "8% с выручки, без отчётности. До 60 млн ₽ и 5 сотрудников, только в регионах эксперимента.",
    entities: ["ip", "ooo"],
  },
  ausn15: {
    label: "АУСН «Доходы минус расходы»",
    desc: "20% с прибыли, минимум 3% с выручки. Налог считает ФНС по данным банка.",
    entities: ["ip", "ooo"],
  },
  osno_ip: {
    label: "ОСНО для ИП",
    desc: "НДФЛ 13–22% по шкале + НДС 22%. Нужна, если клиенты — плательщики НДС или выручка очень большая.",
    entities: ["ip"],
  },
  osno_ooo: {
    label: "ОСНО для ООО",
    desc: "Налог на прибыль 25% + НДС 22%.",
    entities: ["ooo"],
  },
  patent_usn6: {
    label: "Патент + УСН 6% (устар.)",
    desc: "ПСН для компьютерных клубов Налоговым кодексом не предусмотрена — риск доначислений.",
    entities: ["ip"],
    risky: true,
  },
  patent_usn15: {
    label: "Патент + УСН 15% (устар.)",
    desc: "ПСН для компьютерных клубов Налоговым кодексом не предусмотрена — риск доначислений.",
    entities: ["ip"],
    risky: true,
  },
};

const num = (v: unknown, fallback: number) => {
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : fallback;
};

/** Приводит настройки из БД к TaxParams (учитывает старые записи без tax_params). */
export function normalizeTaxParams(raw: any, legacyLimitExceeded = false): TaxParams {
  const r = raw && typeof raw === "object" ? raw : {};
  const vat: VatMode =
    r.vat_mode && ["none", "vat5", "vat7", "vat22"].includes(r.vat_mode)
      ? r.vat_mode
      : legacyLimitExceeded
        ? "vat5"
        : "none";
  return {
    entity: r.entity === "ooo" ? "ooo" : "ip",
    rate_income: num(r.rate_income, DEFAULT_TAX_PARAMS.rate_income),
    rate_profit: num(r.rate_profit, DEFAULT_TAX_PARAMS.rate_profit),
    has_employees: r.has_employees === undefined ? true : Boolean(r.has_employees),
    staff_contributions_month: Math.max(0, num(r.staff_contributions_month, 0)),
    own_contributions: r.own_contributions === undefined ? true : Boolean(r.own_contributions),
    vat_mode: vat,
    vat_expense_share: Math.min(100, Math.max(0, num(r.vat_expense_share, 50))),
  };
}

/** Страховые взносы ИП «за себя» за период: фикс + 1% свыше 300 тыс. (с потолком). */
export function ownContributions(months: number, basis: number) {
  const k = months / 12;
  const fixed = TAX_2027.fixedContributionIp * k;
  const extra = Math.min(
    TAX_2027.onePercentCap * k,
    Math.max(0, basis - TAX_2027.onePercentThreshold * k) * 0.01,
  );
  return { fixed, extra, total: fixed + extra };
}

function progressiveNdfl(profit: number, months: number) {
  const k = months / 12;
  let prev = 0;
  let tax = 0;
  for (const b of TAX_2027.ndflBands) {
    const upper = b.upTo * k;
    if (profit > prev) tax += (Math.min(profit, upper) - prev) * (b.rate / 100);
    prev = upper;
    if (profit <= upper) break;
  }
  return Math.max(0, tax);
}

const fmt = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(Math.round(n));

export function calculateTax(regime: TaxRegime, i: TaxInput, p: TaxParams): TaxResult {
  const lines: TaxLine[] = [];
  const warnings: string[] = [];
  const m = Math.max(1, i.months);
  const gross = Math.max(0, i.income);
  const expense = Math.max(0, i.expense);
  const isIp = p.entity === "ip";
  const meta = REGIME_META[regime];

  // --- НДС ---
  const isUsnFamily = regime.startsWith("usn") || regime.startsWith("patent");
  const vatMode: VatMode = regime.startsWith("osno") ? (p.vat_mode === "none" ? "none" : "vat22") : isUsnFamily ? p.vat_mode : "none";
  let netIncome = gross;
  let netExpense = expense;
  let vatPayable = 0;
  if (vatMode === "vat5" || vatMode === "vat7") {
    const rate = vatMode === "vat5" ? 5 : 7;
    vatPayable = (gross * rate) / (100 + rate);
    netIncome = gross - vatPayable;
    lines.push({
      label: `НДС ${rate}% (без вычета входящего)`,
      amount: vatPayable,
      note: `Цены включают НДС: ${fmt(gross)} ₽ × ${rate}/${100 + rate}`,
      kind: "vat",
    });
  } else if (vatMode === "vat22") {
    const rate = TAX_2027.vatGeneral;
    const out = (gross * rate) / (100 + rate);
    const inVat = (expense * (p.vat_expense_share / 100) * rate) / (100 + rate);
    vatPayable = Math.max(0, out - inVat);
    netIncome = gross - out;
    netExpense = expense - inVat;
    lines.push({
      label: `НДС ${rate}% к уплате`,
      amount: vatPayable,
      note: `Начислено ${fmt(out)} ₽ − входящий ${fmt(inVat)} ₽ (${p.vat_expense_share}% расходов с НДС)`,
      kind: "vat",
    });
  }
  if (isUsnFamily && p.vat_mode === "none" && i.annualIncome > TAX_2027.vatExemptLimit) {
    warnings.push(
      `Выручка за 12 месяцев (${fmt(i.annualIncome)} ₽) выше порога ${fmt(TAX_2027.vatExemptLimit)} ₽ — на УСН нужно платить НДС (5%/7% или 22%). Выберите ставку НДС в параметрах.`,
    );
  }

  // --- Основной налог ---
  if (regime === "usn6" || regime === "usn15") {
    if (regime === "usn6") {
      const base = netIncome;
      const rate = p.rate_income;
      const tax = base * (rate / 100);
      lines.push({ label: `УСН ${rate}% с доходов`, amount: tax, note: `База: ${fmt(base)} ₽`, kind: "tax" });
      const own = isIp && p.own_contributions ? ownContributions(m, base) : { fixed: 0, extra: 0, total: 0 };
      const staff = p.has_employees ? p.staff_contributions_month * m : 0;
      const cap = isIp && !p.has_employees ? 1 : 0.5;
      const reduction = Math.min(own.total + staff, tax * cap);
      if (reduction > 0) {
        lines.push({
          label: "Уменьшение налога на страховые взносы",
          amount: -reduction,
          note: `Взносы ИП ${fmt(own.total)} ₽ + за сотрудников ${fmt(staff)} ₽; не более ${cap * 100}% налога`,
          kind: "deduction",
        });
      }
    } else {
      const own = isIp && p.own_contributions ? ownContributions(m, netIncome - netExpense) : { total: 0 };
      const base = Math.max(0, netIncome - netExpense - own.total);
      const rate = p.rate_profit;
      const tax = base * (rate / 100);
      const minTax = netIncome * (TAX_2027.usnMinTaxPercent / 100);
      lines.push({
        label: `УСН ${rate}% с прибыли`,
        amount: Math.max(tax, minTax),
        note:
          tax >= minTax
            ? `База: доходы ${fmt(netIncome)} − расходы ${fmt(netExpense)}${own.total ? ` − взносы ИП ${fmt(own.total)}` : ""} = ${fmt(base)} ₽`
            : `Применён минимальный налог 1% от доходов (${fmt(minTax)} ₽), т.к. налог по ставке (${fmt(tax)} ₽) меньше`,
        kind: "tax",
      });
    }
    if (i.annualIncome > TAX_2027.usnIncomeLimit) warnings.push("Доход выше предельного для УСН — право на режим утрачивается.");
  } else if (regime === "ausn6" || regime === "ausn15") {
    if (regime === "ausn6") {
      lines.push({ label: `АУСН ${TAX_2027.ausnRateIncome}% с доходов`, amount: gross * (TAX_2027.ausnRateIncome / 100), note: `База: ${fmt(gross)} ₽`, kind: "tax" });
    } else {
      const base = Math.max(0, gross - expense);
      const tax = base * (TAX_2027.ausnRateProfit / 100);
      const minTax = gross * (TAX_2027.ausnMinTaxPercent / 100);
      lines.push({
        label: `АУСН ${TAX_2027.ausnRateProfit}% с прибыли`,
        amount: Math.max(tax, minTax),
        note: tax >= minTax ? `База: ${fmt(base)} ₽` : `Применён минимальный налог 3% от доходов (${fmt(minTax)} ₽)`,
        kind: "tax",
      });
    }
    warnings.push("АУСН доступна только в регионах эксперимента, для банков-партнёров ФНС, до 5 сотрудников.");
    if (i.annualIncome > TAX_2027.ausnLimit) warnings.push(`Выручка за 12 месяцев выше лимита АУСН ${fmt(TAX_2027.ausnLimit)} ₽.`);
  } else if (regime === "osno_ip") {
    const own = p.own_contributions ? ownContributions(m, netIncome - netExpense) : { total: 0 };
    const profit = Math.max(0, netIncome - netExpense - own.total);
    lines.push({
      label: "НДФЛ по шкале 13–22%",
      amount: progressiveNdfl(profit, m),
      note: `База: доходы ${fmt(netIncome)} − расходы ${fmt(netExpense)}${own.total ? ` − взносы ${fmt(own.total)}` : ""} = ${fmt(profit)} ₽`,
      kind: "tax",
    });
    if (p.vat_mode === "none" && i.annualIncome > TAX_2027.vatExemptLimit) warnings.push("Выручка выше 20 млн ₽ — освобождения от НДС нет, выберите «НДС 22%».");
  } else if (regime === "osno_ooo") {
    const profit = Math.max(0, netIncome - netExpense);
    lines.push({
      label: `Налог на прибыль ${TAX_2027.profitTaxOoo}%`,
      amount: profit * (TAX_2027.profitTaxOoo / 100),
      note: `База: доходы ${fmt(netIncome)} − расходы ${fmt(netExpense)} = ${fmt(profit)} ₽`,
      kind: "tax",
    });
  } else {
    // устаревшие патентные режимы: патент на ПК + УСН только с бара
    const patent = i.patentCost * m;
    lines.push({ label: `Патент (${fmt(i.patentCost)} ₽ × ${m} мес.)`, amount: patent, kind: "tax" });
    const rate = regime === "patent_usn6" ? p.rate_income : p.rate_profit;
    const base = regime === "patent_usn6" ? i.barSales : i.barProfit;
    lines.push({ label: `УСН ${rate}% с ${regime === "patent_usn6" ? "выручки" : "прибыли"} бара`, amount: base * (rate / 100), note: `База: ${fmt(base)} ₽`, kind: "tax" });
    warnings.push("ПСН для компьютерных клубов не предусмотрена Налоговым кодексом — ФНС может доначислить налоги и штрафы.");
  }

  const total = lines.reduce((s, l) => s + l.amount, 0);
  return {
    regime,
    label: meta.label,
    total: Math.max(0, total),
    netProfit: gross - expense - Math.max(0, total),
    burdenPercent: gross > 0 ? (Math.max(0, total) / gross) * 100 : 0,
    lines,
    warnings,
    risky: meta.risky,
  };
}

/** Сравнение всех режимов, подходящих под тип лица (ИП/ООО). */
export function compareRegimes(i: TaxInput, p: TaxParams, current: TaxRegime): TaxResult[] {
  const list = (Object.keys(REGIME_META) as TaxRegime[]).filter(
    (r) => REGIME_META[r].entities.includes(p.entity) && (!REGIME_META[r].risky || r === current),
  );
  return list.map((r) => calculateTax(r, i, p));
}
