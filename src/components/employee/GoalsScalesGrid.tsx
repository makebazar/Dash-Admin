"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface LiveShiftMetrics {
  enabled: boolean;
  provider?: "langame" | "smartshell";
  reportData: Record<string, any> | null;
  fieldMapping?: Record<string, string>;
  updatedAt?: string;
}

export interface WidgetGridSize {
  w: number;
  h: number;
}

interface NormalizedStep {
  threshold: number;
  label: string;
  rewardLabel: string;
  isMet: boolean;
  hitCount?: number;
}

const PROMO_SOURCE_LABELS: Record<string, string> = {
  promo_new_players: "Новые игроки",
  promo_new_paying_players: "Игроки с оплатой",
  promo_topup_total_sum: "Сумма пополнений",
  promo_service_count: "Услуги",
};

function getReadableSourceLabel(source?: string | null): string {
  if (!source) return "Показатель";
  const clean = source.replace(/\s*\(sum\)/g, "").trim();
  return PROMO_SOURCE_LABELS[clean] || clean;
}

function toNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function formatCompactRub(value: number): string {
  return `${Math.round(value).toLocaleString("ru-RU")} ₽`;
}

function formatStepReward(
  step: any,
  formatCurrency: (n: number) => string,
  rewardMode?: "PERCENT" | "FIXED",
): string {
  const pct = toNum(step?.percent ?? step?.bonus_percent);
  const amt = toNum(step?.amount ?? step?.bonus ?? step?.bonus_amount ?? step?.reward);
  if (rewardMode === "PERCENT") {
    return pct > 0 ? `${pct}%` : "—";
  }
  if (rewardMode === "FIXED") {
    return amt > 0 ? `+${formatCurrency(amt)}` : "—";
  }
  if (pct > 0) return `${pct}%`;
  if (amt > 0) return `+${formatCurrency(amt)}`;
  return "—";
}

const TOTAL_REVENUE_SOURCE_KEYS = new Set([
  "",
  "sum",
  "total",
  "total_revenue",
  "revenue",
  "total_income",
]);

function resolveLiveShiftMetricValue(
  reportData: Record<string, any> | null | undefined,
  sourceKey?: string | null,
  bonusName?: string | null,
): number | null {
  if (!reportData || typeof reportData !== "object") return null;

  const entries = Object.entries(reportData);
  const findByKeys = (candidates: string[]): number | null => {
    for (const key of candidates) {
      const lower = key.toLowerCase();
      const match = entries.find(([k]) => k.toLowerCase() === lower);
      if (match && Number.isFinite(Number(match[1]))) {
        return Number(match[1]);
      }
    }
    return null;
  };

  const normalizedSource = String(sourceKey || "").trim().toLowerCase();
  const normalizedName = String(bonusName || "").trim().toLowerCase();

  if (normalizedSource && !TOTAL_REVENUE_SOURCE_KEYS.has(normalizedSource)) {
    const direct = findByKeys([normalizedSource]);
    if (direct !== null) return direct;
  }

  if (
    normalizedSource.includes("bar") ||
    normalizedSource.includes("shop") ||
    normalizedName.includes("бар")
  ) {
    return findByKeys([
      "bar_revenue",
      "bar_income",
      "bar",
      "bar_sales",
      "shop_revenue",
      "goods_revenue",
    ]);
  }

  if (normalizedSource === "cash_income" || normalizedSource === "cash") {
    return findByKeys(["cash_income", "cash", "nal"]);
  }
  if (normalizedSource === "card_income" || normalizedSource === "card") {
    return findByKeys(["card_income", "card", "beznal"]);
  }

  if (!TOTAL_REVENUE_SOURCE_KEYS.has(normalizedSource)) {
    return null;
  }

  const explicitTotal = findByKeys(["total_revenue", "revenue", "total_income", "sum"]);
  if (explicitTotal !== null) return explicitTotal;

  const cash = findByKeys(["cash_income", "cash", "nal"]) ?? 0;
  const card = findByKeys(["card_income", "card", "beznal"]) ?? 0;
  const online = findByKeys(["online_income", "sbp_income", "online"]) ?? 0;
  if (cash > 0 || card > 0 || online > 0) {
    return cash + card + online;
  }

  return null;
}

function detectShiftType(activeShift: any): "DAY" | "NIGHT" {
  const raw = String(activeShift?.shift_type || "").toUpperCase();
  if (raw === "NIGHT") return "NIGHT";
  if (raw === "DAY") return "DAY";
  if (activeShift?.check_in) {
    const h = new Date(activeShift.check_in).getHours();
    if (h >= 20 || h < 8) return "NIGHT";
  }
  return "DAY";
}

function LiveDot({ updatedAt }: { updatedAt?: string }) {
  return (
    <span
      className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0"
      title={updatedAt ? `Live · ${updatedAt}` : "Live"}
    />
  );
}

function SteppedScale({
  currentValue,
  steps,
  unit = "rub",
  showLegend = true,
  gridW = 6,
  gridH = 5,
}: {
  currentValue: number;
  steps: NormalizedStep[];
  unit?: "rub" | "percent" | "count";
  showLegend?: boolean;
  gridW?: number;
  gridH?: number;
}) {
  if (!steps.length) return null;

  const sorted = [...steps].sort((a, b) => a.threshold - b.threshold);
  const maxThreshold = Math.max(sorted[sorted.length - 1]?.threshold || 1, 1);
  const fillPct = Math.max(0, Math.min(100, (currentValue / maxThreshold) * 100));
  const allMet = sorted.every((s) => s.isMet);

  const legendCols = gridW <= 4 ? 1 : gridW <= 7 ? 2 : 3;
  const legendColsClass =
    legendCols === 1 ? "grid-cols-1" : legendCols === 2 ? "grid-cols-2" : "grid-cols-3";

  const maxRows = Math.max(1, gridH - 3);
  const maxItems = legendCols * maxRows;
  let visibleSteps = sorted;
  if (sorted.length > maxItems) {
    const nextIdx = sorted.findIndex((s) => !s.isMet);
    const anchor = nextIdx === -1 ? sorted.length - 1 : nextIdx;
    const start = Math.max(0, Math.min(sorted.length - maxItems, anchor - Math.floor(maxItems / 2)));
    visibleSteps = sorted.slice(start, start + maxItems);
  }

  return (
    <div className={cn(showLegend ? "space-y-2" : "")}>
      {/* Hairline stepped progress track */}
      <div className="relative h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-500",
            allMet ? "bg-emerald-400" : "bg-white",
          )}
          style={{ width: `${fillPct}%` }}
        />
        {sorted.map((s, idx) => {
          const pos = Math.min(99, Math.max(1, (s.threshold / maxThreshold) * 100));
          if (idx === sorted.length - 1) return null;
          return (
            <div
              key={`${s.threshold}-${idx}`}
              className="absolute top-0 bottom-0 w-px bg-[#111113]/90"
              style={{ left: `${pos}%` }}
            />
          );
        })}
      </div>

      {/* Step legend */}
      {showLegend && (
        <div className={cn("grid gap-1.5", legendColsClass)}>
          {visibleSteps.map((s, idx) => {
            const origIdx = sorted.indexOf(s);
            const isNext = !s.isMet && (origIdx === 0 || sorted[origIdx - 1].isMet);
            const thresholdText =
              unit === "percent"
                ? `${Math.round(s.threshold)}%`
                : unit === "count"
                  ? `${Math.round(s.threshold)}`
                  : formatCompactRub(s.threshold);

            return (
              <div
                key={`${s.threshold}-${idx}`}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1 text-xs transition-colors",
                  s.isMet
                    ? "border-emerald-500/25 bg-emerald-500/[0.07] text-emerald-300"
                    : isNext
                      ? "border-white/25 bg-white/[0.05] text-white"
                      : "border-white/[0.05] bg-transparent text-zinc-500",
                )}
              >
                <div className="min-w-0 truncate">
                  <span className="font-semibold tabular-nums">{thresholdText}</span>
                  {typeof s.hitCount === "number" && s.hitCount > 0 && (
                    <span className="ml-1.5 text-[10px] text-zinc-400 tabular-nums">
                      ({s.hitCount})
                    </span>
                  )}
                </div>
                <span
                  className={cn(
                    "font-bold tabular-nums shrink-0",
                    s.isMet
                      ? "text-emerald-300"
                      : isNext
                        ? "text-white"
                        : "text-zinc-500",
                  )}
                >
                  {s.rewardLabel}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ShiftBonusScaleCard({
  item,
  activeShift,
  liveShiftData,
  formatCurrency,
  gridSize,
}: {
  item: any;
  activeShift: any;
  liveShiftData: LiveShiftMetrics | null;
  formatCurrency: (amount: number) => string;
  gridSize?: WidgetGridSize;
}) {
  const defaultShiftType = detectShiftType(activeShift);
  const [selectedTab, setSelectedTab] = useState<"DAY" | "NIGHT">(defaultShiftType);

  const w = gridSize?.w ?? 6;
  const h = gridSize?.h ?? 5;
  const isMini = h <= 2 || w <= 3;
  const isCompact = !isMini && h <= 3;

  const hasSplitThresholds = Boolean(
    item.split_by_shift_type &&
      ((Array.isArray(item.day_thresholds) && item.day_thresholds.length > 0) ||
        (Array.isArray(item.night_thresholds) && item.night_thresholds.length > 0)),
  );
  const hasSplitFlatRates = Boolean(
    item.split_by_shift_type &&
      !hasSplitThresholds &&
      (item.day_percent !== undefined || item.night_percent !== undefined),
  );

  const activeThresholds: any[] = useMemo(() => {
    if (hasSplitThresholds) {
      return selectedTab === "DAY"
        ? item.day_thresholds || []
        : item.night_thresholds || [];
    }
    return Array.isArray(item.thresholds) ? item.thresholds : [];
  }, [
    hasSplitThresholds,
    selectedTab,
    item.day_thresholds,
    item.night_thresholds,
    item.thresholds,
  ]);

  const liveValue = activeShift
    ? resolveLiveShiftMetricValue(
        liveShiftData?.reportData,
        item.source_key || item.metric_key,
        item.name,
      )
    : null;

  const hasLive = liveValue !== null;
  const currentForScale = hasLive ? liveValue : 0;
  const rewardMode: "PERCENT" | "FIXED" =
    item.reward_type === "FIXED" ||
    item.original_type === "progressive_bonus" ||
    item.original_type === "fixed"
      ? "FIXED"
      : "PERCENT";

  const steps: NormalizedStep[] = useMemo(() => {
    const counts = item.threshold_counts || {};
    const prefix = hasSplitThresholds
      ? selectedTab === "DAY"
        ? "День"
        : "Ночь"
      : "";
    return [...activeThresholds]
      .sort((a, b) => toNum(a.from) - toNum(b.from))
      .map((t, idx) => {
        const fromVal = toNum(t.from);
        const baseLabel = t.label || `Ступень ${idx + 1}`;
        const hitCount = hasSplitThresholds
          ? toNum(counts[`${prefix} · ${baseLabel}`]) ||
            toNum(counts[`${prefix}:${fromVal}`]) ||
            0
          : toNum(counts[baseLabel]) || toNum(counts[String(fromVal)]) || 0;
        return {
          threshold: fromVal,
          label: baseLabel,
          rewardLabel: formatStepReward(t, formatCurrency, rewardMode),
          isMet: hasLive ? currentForScale >= fromVal : hitCount > 0,
          hitCount,
        };
      });
  }, [
    activeThresholds,
    item.threshold_counts,
    hasSplitThresholds,
    selectedTab,
    hasLive,
    currentForScale,
    formatCurrency,
    rewardMode,
  ]);

  const nextStep = hasLive
    ? steps.find((s) => currentForScale < s.threshold)
    : steps[0];
  const currentMetStep = hasLive
    ? [...steps].reverse().find((s) => currentForScale >= s.threshold)
    : null;

  const flatPercent =
    hasSplitFlatRates || hasSplitThresholds
      ? selectedTab === "DAY"
        ? toNum(item.day_percent)
        : toNum(item.night_percent)
      : toNum(item.rules?.[0]?.percent);

  const liveProjectedBonus = useMemo(() => {
    if (!hasLive) return null;
    if (steps.length > 0) {
      if (!currentMetStep) return 0;
      const rawStep = activeThresholds.find(
        (t) => toNum(t.from) === currentMetStep.threshold,
      );
      if (rewardMode === "FIXED") {
        return toNum(rawStep?.amount ?? rawStep?.bonus);
      }
      const pct = toNum(rawStep?.percent ?? rawStep?.bonus_percent);
      return pct > 0 ? (currentForScale * pct) / 100 : 0;
    }
    if (flatPercent > 0) {
      return (currentForScale * flatPercent) / 100;
    }
    return null;
  }, [
    hasLive,
    steps.length,
    currentMetStep,
    activeThresholds,
    currentForScale,
    flatPercent,
    rewardMode,
  ]);

  const isVirtual = item.payout_type === "VIRTUAL_BALANCE";

  if (isMini) {
    return (
      <div className="h-full rounded-2xl border border-white/[0.07] bg-[#111113] p-3.5 sm:p-4 flex flex-col justify-between gap-2 overflow-hidden">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {hasLive && <LiveDot updatedAt={liveShiftData?.updatedAt} />}
            <span className="text-[11px] font-semibold text-zinc-300 truncate">
              {item.name}
            </span>
          </div>
          <span
            className={cn(
              "text-xs font-bold tabular-nums shrink-0",
              isVirtual ? "text-sky-400" : "text-emerald-400",
            )}
          >
            +{formatCurrency(toNum(item.bonus_amount))}
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl sm:text-2xl font-black tracking-tight tabular-nums text-white leading-none">
              {hasLive
                ? formatCurrency(currentForScale)
                : formatCurrency(toNum(item.current_value))}
            </span>
            {hasLive && nextStep && (
              <span className="text-[10px] text-zinc-500 tabular-nums shrink-0">
                → {formatCompactRub(nextStep.threshold)}
              </span>
            )}
          </div>
          {steps.length > 0 && (
            <SteppedScale
              currentValue={currentForScale}
              steps={steps}
              unit="rub"
              showLegend={false}
              gridW={w}
              gridH={h}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "h-full rounded-2xl border border-white/[0.07] bg-[#111113] flex flex-col justify-between overflow-hidden",
        isCompact ? "p-4 gap-3" : "p-5 gap-4",
      )}
    >
      <div className="flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            {hasLive && <LiveDot updatedAt={liveShiftData?.updatedAt} />}
            <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
              За смену
            </span>
            {isVirtual && (
              <span className="text-[10px] font-semibold uppercase tracking-widest text-sky-400">
                · Вирт. баланс
              </span>
            )}
          </div>
          <h3 className="text-base font-bold tracking-tight text-white truncate">
            {item.name}
          </h3>
        </div>

        <div className="text-right shrink-0">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            За месяц
          </div>
          <div
            className={cn(
              "text-base font-black tabular-nums",
              isVirtual ? "text-sky-400" : "text-emerald-400",
            )}
          >
            +{formatCurrency(toNum(item.bonus_amount))}
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-hidden">
        {hasSplitThresholds && !isCompact && (
          <div className="inline-flex self-start rounded-lg border border-white/[0.08] bg-white/[0.03] p-0.5 text-[11px] font-semibold shrink-0">
            <button
              type="button"
              onClick={() => setSelectedTab("DAY")}
              className={cn(
                "rounded-md px-3 py-1 transition-colors",
                selectedTab === "DAY"
                  ? "bg-white text-black"
                  : "text-zinc-400 hover:text-white",
              )}
            >
              День{activeShift && defaultShiftType === "DAY" ? " · сейчас" : ""}
            </button>
            <button
              type="button"
              onClick={() => setSelectedTab("NIGHT")}
              className={cn(
                "rounded-md px-3 py-1 transition-colors",
                selectedTab === "NIGHT"
                  ? "bg-white text-black"
                  : "text-zinc-400 hover:text-white",
              )}
            >
              Ночь{activeShift && defaultShiftType === "NIGHT" ? " · сейчас" : ""}
            </button>
          </div>
        )}

        {/* Primary metric line */}
        <div className="flex flex-wrap items-baseline justify-between gap-2 shrink-0">
          <div className="flex items-baseline gap-2">
            <span
              className={cn(
                isCompact ? "text-2xl" : "text-3xl",
                "font-black tracking-tight tabular-nums text-white",
              )}
            >
              {hasLive
                ? formatCurrency(currentForScale)
                : formatCurrency(toNum(item.current_value))}
            </span>
            <span className="text-xs text-zinc-500">
              {hasLive ? "смена" : "за месяц"}
            </span>
          </div>

          {hasLive && liveProjectedBonus !== null && (
            <span
              className={cn(
                "text-xs font-semibold tabular-nums",
                isVirtual ? "text-sky-400" : "text-emerald-400",
              )}
            >
              прогноз: +{formatCurrency(liveProjectedBonus)}
            </span>
          )}
        </div>

        {/* Scale or flat rates */}
        {steps.length > 0 ? (
          <div className="space-y-2.5">
            <p className="text-xs text-zinc-400 truncate">
              {hasLive ? (
                nextStep ? (
                  <>
                    До{" "}
                    <span className="font-semibold text-white tabular-nums">
                      {formatCompactRub(nextStep.threshold)} ({nextStep.rewardLabel})
                    </span>{" "}
                    — ещё{" "}
                    <span className="font-bold text-white tabular-nums">
                      {formatCompactRub(
                        Math.max(0, nextStep.threshold - currentForScale),
                      )}
                    </span>
                  </>
                ) : (
                  <span className="font-semibold text-emerald-400">
                    Максимальная ступень достигнута
                  </span>
                )
              ) : (
                "Откройте смену для живого прогресса"
              )}
            </p>

            <SteppedScale
              currentValue={currentForScale}
              steps={steps}
              unit="rub"
              showLegend={!isCompact}
              gridW={w}
              gridH={h}
            />
          </div>
        ) : hasSplitFlatRates ? (
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06]">
            <div
              className={cn(
                "flex items-center justify-between rounded-lg border px-3 py-1.5 text-xs",
                activeShift && defaultShiftType === "DAY"
                  ? "border-white/25 bg-white/[0.05] text-white"
                  : "border-white/[0.06] text-zinc-400",
              )}
            >
              <span>День</span>
              <span className="font-bold tabular-nums text-white">
                {toNum(item.day_percent)}%
              </span>
            </div>
            <div
              className={cn(
                "flex items-center justify-between rounded-lg border px-3 py-1.5 text-xs",
                activeShift && defaultShiftType === "NIGHT"
                  ? "border-white/25 bg-white/[0.05] text-white"
                  : "border-white/[0.06] text-zinc-400",
              )}
            >
              <span>Ночь</span>
              <span className="font-bold tabular-nums text-white">
                {toNum(item.night_percent)}%
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-xs">
            <span className="text-zinc-500">Условие</span>
            <span className="font-semibold text-zinc-200 tabular-nums">
              {flatPercent > 0
                ? `${flatPercent}% от выручки`
                : toNum(item.rules?.[0]?.amount) > 0
                  ? `+${formatCurrency(toNum(item.rules[0].amount))}`
                  : "По итогам смены"}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function PeriodKpiScaleCard({
  item,
  activeShift,
  liveShiftData,
  remainingShifts,
  formatCurrency,
  gridSize,
}: {
  item: any;
  activeShift: any;
  liveShiftData: LiveShiftMetrics | null;
  remainingShifts: number;
  formatCurrency: (amount: number) => string;
  gridSize?: WidgetGridSize;
}) {
  const w = gridSize?.w ?? 6;
  const h = gridSize?.h ?? 5;
  const isMini = h <= 2 || w <= 3;
  const isCompact = !isMini && h <= 3;

  const isShiftMode = item.bonus_mode === "SHIFT" || item.mode === "SHIFT";
  const baseValue = toNum(item.current_value);
  const liveDelta =
    activeShift && !isShiftMode
      ? resolveLiveShiftMetricValue(
          liveShiftData?.reportData,
          item.source_key || item.metric_key,
          item.name,
        )
      : null;

  const hasLive = liveDelta !== null && liveDelta > 0;
  const effectiveValue = baseValue + (hasLive ? liveDelta : 0);

  const rawThresholds: any[] = Array.isArray(item.all_thresholds)
    ? item.all_thresholds
    : Array.isArray(item.thresholds)
      ? item.thresholds
      : [];

  const periodRewardMode: "PERCENT" | "FIXED" =
    item.reward_type === "FIXED" ||
    item.current_reward_type === "FIXED" ||
    item.original_type === "progressive_bonus"
      ? "FIXED"
      : "PERCENT";

  const steps: NormalizedStep[] = rawThresholds
    .map((t, idx) => {
      const target = toNum(
        isShiftMode
          ? t.original_from ?? t.from
          : t.planned_month_threshold ?? t.from ?? t.original_from,
      );
      return {
        threshold: target,
        label: t.label || `Ступень ${idx + 1}`,
        rewardLabel: formatStepReward(t, formatCurrency, periodRewardMode),
        isMet: Boolean(t.is_met) || effectiveValue >= target,
      };
    })
    .filter((s) => s.threshold > 0)
    .sort((a, b) => a.threshold - b.threshold);

  const nextStep = steps.find((s) => !s.isMet);
  const remainingAmount = nextStep
    ? Math.max(0, nextStep.threshold - effectiveValue)
    : 0;
  const perShiftNeeded =
    nextStep && remainingShifts > 0 ? remainingAmount / remainingShifts : 0;
  const avgPerShift = toNum(item.avg_per_shift);
  const onPace =
    avgPerShift > 0 && perShiftNeeded > 0 && avgPerShift >= perShiftNeeded;
  const isVirtual = item.payout_type === "VIRTUAL_BALANCE";

  if (isMini) {
    return (
      <div className="h-full rounded-2xl border border-white/[0.07] bg-[#111113] p-3.5 sm:p-4 flex flex-col justify-between gap-2 overflow-hidden">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {hasLive && <LiveDot updatedAt={liveShiftData?.updatedAt} />}
            <span className="text-[11px] font-semibold text-zinc-300 truncate">
              {item.name || "Выручка"}
            </span>
          </div>
          <span
            className={cn(
              "text-xs font-bold tabular-nums shrink-0",
              isVirtual ? "text-sky-400" : "text-emerald-400",
            )}
          >
            +{formatCurrency(toNum(item.bonus_amount))}
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl sm:text-2xl font-black tracking-tight tabular-nums text-white leading-none">
              {formatCurrency(effectiveValue)}
            </span>
            {nextStep && (
              <span className="text-[10px] text-zinc-500 tabular-nums shrink-0">
                → {formatCompactRub(nextStep.threshold)}
              </span>
            )}
          </div>
          {steps.length > 0 && (
            <SteppedScale
              currentValue={effectiveValue}
              steps={steps}
              unit="rub"
              showLegend={false}
              gridW={w}
              gridH={h}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "h-full rounded-2xl border border-white/[0.07] bg-[#111113] flex flex-col justify-between overflow-hidden",
        isCompact ? "p-4 gap-3" : "p-5 gap-4",
      )}
    >
      <div className="flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            {hasLive && <LiveDot updatedAt={liveShiftData?.updatedAt} />}
            <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
              {isShiftMode ? "План на смену" : "План на месяц"}
            </span>
            {isVirtual && (
              <span className="text-[10px] font-semibold uppercase tracking-widest text-sky-400">
                · Вирт. баланс
              </span>
            )}
          </div>
          <h3 className="text-base font-bold tracking-tight text-white truncate">
            {item.name || "Выручка"}
          </h3>
        </div>

        <div className="text-right shrink-0">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            Премия
          </div>
          <div
            className={cn(
              "text-base font-black tabular-nums",
              isVirtual ? "text-sky-400" : "text-emerald-400",
            )}
          >
            +{formatCurrency(toNum(item.bonus_amount))}
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 shrink-0">
          <div className="flex items-baseline gap-2.5">
            <span
              className={cn(
                isCompact ? "text-2xl" : "text-3xl",
                "font-black tracking-tight tabular-nums text-white",
              )}
            >
              {formatCurrency(effectiveValue)}
            </span>
            {avgPerShift > 0 && !isCompact && (
              <span className="text-xs text-zinc-500 tabular-nums">
                ср. {formatCurrency(avgPerShift)} / см.
              </span>
            )}
          </div>
          {remainingShifts > 0 && (
            <span className="text-xs text-zinc-500 tabular-nums">
              осталось смен: {remainingShifts}
            </span>
          )}
        </div>

        {steps.length > 0 && (
          <div className="space-y-2.5">
            <p className="text-xs text-zinc-400 truncate">
              {nextStep ? (
                <>
                  До{" "}
                  <span className="font-semibold text-white tabular-nums">
                    {formatCompactRub(nextStep.threshold)} ({nextStep.rewardLabel})
                  </span>{" "}
                  — ещё{" "}
                  <span className="font-bold text-white tabular-nums">
                    {formatCompactRub(remainingAmount)}
                  </span>
                  {perShiftNeeded > 0 && !isCompact && (
                    <span
                      className={cn(
                        "ml-1 tabular-nums",
                        onPace ? "text-emerald-400" : "text-zinc-500",
                      )}
                    >
                      (≈ {formatCompactRub(perShiftNeeded)} / см.{onPace ? " · в темпе" : ""})
                    </span>
                  )}
                </>
              ) : (
                <span className="font-semibold text-emerald-400">
                  Максимальная ступень достигнута
                </span>
              )}
            </p>

            <SteppedScale
              currentValue={effectiveValue}
              steps={steps}
              unit="rub"
              showLegend={!isCompact}
              gridW={w}
              gridH={h}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function ChecklistScaleCard({
  clubId,
  item,
  formatCurrency,
  gridSize,
}: {
  clubId: string;
  item: any;
  formatCurrency: (amount: number) => string;
  gridSize?: WidgetGridSize;
}) {
  const w = gridSize?.w ?? 6;
  const h = gridSize?.h ?? 4;
  const isMini = h <= 2 || w <= 3;
  const isCompact = !isMini && h <= 3;

  const score = Math.round(toNum(item.current_value));
  const steps: NormalizedStep[] = (item.thresholds || [])
    .map((t: any) => ({
      threshold: toNum(t.from),
      label: `От ${Math.round(toNum(t.from))}%`,
      rewardLabel: `+${formatCurrency(toNum(t.amount ?? t.bonus))}`,
      isMet: Boolean(t.is_met) || score >= toNum(t.from),
    }))
    .sort((a: NormalizedStep, b: NormalizedStep) => a.threshold - b.threshold);

  const nextStep = steps.find((s) => !s.isMet);
  const isVirtual = item.payout_type === "VIRTUAL_BALANCE";

  if (isMini) {
    return (
      <Link
        href={`/employee/clubs/${clubId}/evaluations`}
        className="h-full rounded-2xl border border-white/[0.07] bg-[#111113] p-3.5 sm:p-4 flex flex-col justify-between gap-2 overflow-hidden hover:border-white/[0.15] transition-colors"
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="text-[11px] font-semibold text-zinc-300 truncate">
            {item.name || "Чек-листы"}
          </span>
          <span
            className={cn(
              "text-xs font-bold tabular-nums shrink-0",
              isVirtual ? "text-sky-400" : "text-emerald-400",
            )}
          >
            +{formatCurrency(toNum(item.bonus_amount))}
          </span>
        </div>
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl sm:text-2xl font-black tracking-tight tabular-nums text-white leading-none">
              {score}%
            </span>
            <span className="text-[10px] text-zinc-500 tabular-nums">
              {toNum(item.count)} шт.
            </span>
          </div>
          {steps.length > 0 && (
            <SteppedScale
              currentValue={score}
              steps={steps}
              unit="percent"
              showLegend={false}
              gridW={w}
              gridH={h}
            />
          )}
        </div>
      </Link>
    );
  }

  return (
    <div
      className={cn(
        "h-full rounded-2xl border border-white/[0.07] bg-[#111113] flex flex-col justify-between overflow-hidden",
        isCompact ? "p-4 gap-3" : "p-5 gap-4",
      )}
    >
      <div className="flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
              Чек-листы · {toNum(item.count)} шт.
            </span>
            {isVirtual && (
              <span className="text-[10px] font-semibold uppercase tracking-widest text-sky-400">
                · Вирт. баланс
              </span>
            )}
          </div>
          <h3 className="text-base font-bold tracking-tight text-white truncate">
            {item.name || "Средний балл чек-листов"}
          </h3>
        </div>
        <div className="text-right shrink-0">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            Бонус
          </div>
          <div
            className={cn(
              "text-base font-black tabular-nums",
              isVirtual ? "text-sky-400" : "text-emerald-400",
            )}
          >
            +{formatCurrency(toNum(item.bonus_amount))}
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span
            className={cn(
              isCompact ? "text-2xl" : "text-3xl",
              "font-black tracking-tight tabular-nums text-white",
            )}
          >
            {score}%
          </span>
          <span className="text-xs text-zinc-400 truncate">
            {nextStep
              ? `До ${Math.round(nextStep.threshold)}% (${nextStep.rewardLabel}) не хватает ${Math.max(0, Math.round(nextStep.threshold - score))}%`
              : "Максимальный порог выполнен"}
          </span>
        </div>

        {steps.length > 0 && (
          <SteppedScale
            currentValue={score}
            steps={steps}
            unit="percent"
            showLegend={!isCompact}
            gridW={w}
          />
        )}
      </div>

      {!isCompact && (
        <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-end shrink-0">
          <Link
            href={`/employee/clubs/${clubId}/evaluations`}
            className="text-xs font-medium text-zinc-400 hover:text-white transition-colors"
          >
            История проверок →
          </Link>
        </div>
      )}
    </div>
  );
}

export function MaintenanceScaleCard({
  clubId,
  item,
  pendingTasksCount = 0,
  reworkTasksCount = 0,
  formatCurrency,
  gridSize,
}: {
  clubId: string;
  item: any;
  pendingTasksCount?: number;
  reworkTasksCount?: number;
  formatCurrency: (amount: number) => string;
  gridSize?: WidgetGridSize;
}) {
  const [showBreakdown, setShowBreakdown] = useState(false);

  const w = gridSize?.w ?? 12;
  const h = gridSize?.h ?? 5;
  const isMini = h <= 2 || w <= 3;
  const isCompact = !isMini && h <= 3;

  const completed = Math.round(toNum(item.completed_month_value ?? item.current_value));
  const target = Math.round(toNum(item.total_month_target ?? item.target_value));
  const overdue = Math.round(toNum(item.overdue_open_tasks));
  const rework = Math.max(
    reworkTasksCount,
    Math.round(toNum(item.rework_open_tasks)),
  );
  const efficiency =
    item.efficiency !== undefined && item.efficiency !== null
      ? Math.round(toNum(item.efficiency))
      : target > 0
        ? Math.min(100, Math.round((completed / target) * 100))
        : 0;
  const penalty = toNum(item.penalty_amount);
  const finalBonus = toNum(item.final_bonus_amount ?? item.bonus_amount);
  const grossBonus = toNum(item.base_bonus_amount ?? item.total_gross);
  const isVirtual = item.payout_type === "VIRTUAL_BALANCE";

  const breakdown: any[] = Array.isArray(item.breakdown)
    ? item.breakdown.filter((b: any) => toNum(b.count) > 0)
    : [];

  const steps: NormalizedStep[] = Array.isArray(item.thresholds)
    ? item.thresholds
        .map((t: any, idx: number) => ({
          threshold: toNum(t.from),
          label: t.label || `От ${Math.round(toNum(t.from))}%`,
          rewardLabel: formatStepReward(t, formatCurrency),
          isMet: Boolean(t.is_met) || efficiency >= toNum(t.from),
        }))
        .filter((s: NormalizedStep) => s.threshold > 0)
        .sort((a: NormalizedStep, b: NormalizedStep) => a.threshold - b.threshold)
    : [];

  if (isMini) {
    return (
      <Link
        href={`/employee/clubs/${clubId}/tasks`}
        className="h-full rounded-2xl border border-white/[0.07] bg-[#111113] p-3.5 sm:p-4 flex flex-col justify-between gap-2 overflow-hidden hover:border-white/[0.15] transition-colors"
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="text-[11px] font-semibold text-zinc-300 truncate">
            {item.name || "Обслуживание"}
          </span>
          <span
            className={cn(
              "text-xs font-bold tabular-nums shrink-0",
              isVirtual ? "text-sky-400" : "text-emerald-400",
            )}
          >
            +{formatCurrency(finalBonus || grossBonus)}
          </span>
        </div>
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2 tabular-nums">
            <span className="text-xl sm:text-2xl font-black tracking-tight text-white leading-none">
              {completed}
              <span className="text-xs font-semibold text-zinc-500">/{target}</span>
            </span>
            <span
              className={cn(
                "text-[10px] font-semibold",
                pendingTasksCount > 0 ? "text-amber-300" : "text-emerald-400",
              )}
            >
              {pendingTasksCount > 0 ? `${pendingTasksCount} на см.` : `${efficiency}%`}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                efficiency >= 100 ? "bg-emerald-400" : "bg-white",
              )}
              style={{ width: `${Math.min(100, Math.max(0, efficiency))}%` }}
            />
          </div>
        </div>
      </Link>
    );
  }

  return (
    <div
      className={cn(
        "h-full rounded-2xl border border-white/[0.07] bg-[#111113] flex flex-col justify-between overflow-hidden",
        isCompact ? "p-4 gap-3" : "p-5 gap-4",
      )}
    >
      <div className="flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
              Обслуживание · Месяц
            </span>
            {isVirtual && (
              <span className="text-[10px] font-semibold uppercase tracking-widest text-sky-400">
                · Вирт. баланс
              </span>
            )}
          </div>
          <h3 className="text-base font-bold tracking-tight text-white truncate">
            {item.name || "План обслуживания"}
          </h3>
        </div>

        <div className="text-right shrink-0 tabular-nums">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            Итого
          </div>
          <div
            className={cn(
              "text-base font-black",
              isVirtual ? "text-sky-400" : "text-emerald-400",
            )}
          >
            +{formatCurrency(finalBonus || grossBonus)}
          </div>
          {penalty > 0 && (
            <div className="text-[11px] font-semibold text-rose-400">
              -{formatCurrency(penalty)} штр.
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col justify-between gap-3 overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2 tabular-nums">
            <span
              className={cn(
                isCompact ? "text-2xl" : "text-3xl",
                "font-black tracking-tight text-white",
              )}
            >
              {completed}
            </span>
            <span className="text-sm font-semibold text-zinc-500">
              / {target} ({efficiency}%)
            </span>
          </div>
          <span className="text-xs text-zinc-500 tabular-nums">
            Осталось: {Math.max(0, target - completed)}
          </span>
        </div>

        {steps.length > 0 ? (
          <SteppedScale
            currentValue={efficiency}
            steps={steps}
            unit="percent"
            showLegend={!isCompact}
            gridW={w}
          />
        ) : (
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden shrink-0">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                efficiency >= 100 ? "bg-emerald-400" : "bg-white",
              )}
              style={{ width: `${Math.min(100, Math.max(0, efficiency))}%` }}
            />
          </div>
        )}

        {showBreakdown && breakdown.length > 0 && !isCompact && (
          <div
            className={cn(
              "grid gap-2 pt-1",
              w <= 5 ? "grid-cols-1" : w <= 8 ? "grid-cols-2" : "grid-cols-3",
            )}
          >
            {breakdown.map((b, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-white truncate">
                    {b.type}
                  </span>
                  <span className="font-bold text-zinc-200 tabular-nums shrink-0">
                    {toNum(b.count)} шт.
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                  <span className="text-zinc-500">
                    {toNum(b.rate) > 0
                      ? `${formatCurrency(toNum(b.rate))} / зад.`
                      : "По тарифу"}
                  </span>
                  <div className="flex items-center gap-2">
                    {toNum(b.penalty) > 0 && (
                      <span className="text-rose-400 font-semibold">
                        -{formatCurrency(toNum(b.penalty))}
                      </span>
                    )}
                    <span className="text-emerald-400 font-bold">
                      +{formatCurrency(toNum(b.gross))}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer status + links */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06] text-xs shrink-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
          <span
            className={cn(
              "font-semibold",
              pendingTasksCount > 0 ? "text-amber-300" : "text-emerald-400",
            )}
          >
            {pendingTasksCount > 0
              ? `На смену: ${pendingTasksCount}`
              : "На смену: чисто"}
          </span>
          {overdue > 0 && (
            <span className="font-semibold text-rose-400">
              Просрочено: {overdue}
            </span>
          )}
          {rework > 0 && (
            <span className="font-semibold text-rose-300">
              Доработка: {rework}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {breakdown.length > 0 && !isCompact && (
            <button
              type="button"
              onClick={() => setShowBreakdown((v) => !v)}
              className="font-medium text-zinc-400 hover:text-white transition-colors"
            >
              {showBreakdown ? "Скрыть" : `Типы (${breakdown.length})`}
            </button>
          )}
          <Link
            href={`/employee/clubs/${clubId}/tasks`}
            className="font-semibold text-white hover:text-zinc-300 transition-colors"
          >
            Задачи →
          </Link>
          {w >= 6 && (
            <Link
              href={`/employee/clubs/${clubId}/equipment`}
              className="font-medium text-zinc-400 hover:text-white transition-colors"
            >
              Места →
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export function PerUnitBonusCard({
  item,
  formatCurrency,
  gridSize,
}: {
  item: any;
  formatCurrency: (amount: number) => string;
  gridSize?: WidgetGridSize;
}) {
  const w = gridSize?.w ?? 6;
  const h = gridSize?.h ?? 4;
  const isMini = h <= 2 || w <= 3;

  const breakdown: any[] = Array.isArray(item.metric_breakdown)
    ? item.metric_breakdown
    : [];
  const rules: any[] = Array.isArray(item.rules) ? item.rules : [];
  const isVirtual = item.payout_type === "VIRTUAL_BALANCE";

  if (isMini) {
    const totalCount = breakdown.reduce((acc, b) => acc + toNum(b.count ?? b.value), 0);
    return (
      <div className="h-full rounded-2xl border border-white/[0.07] bg-[#111113] p-3.5 sm:p-4 flex flex-col justify-between gap-2 overflow-hidden">
        <span className="text-[11px] font-semibold text-zinc-300 truncate">
          {item.name}
        </span>
        <div className="flex items-baseline justify-between gap-2">
          <span
            className={cn(
              "text-xl sm:text-2xl font-black tracking-tight tabular-nums leading-none",
              isVirtual ? "text-sky-400" : "text-emerald-400",
            )}
          >
            +{formatCurrency(toNum(item.bonus_amount))}
          </span>
          {totalCount > 0 && (
            <span className="text-[10px] text-zinc-500 tabular-nums shrink-0">
              {Math.round(totalCount)} ед.
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full rounded-2xl border border-white/[0.07] bg-[#111113] p-5 flex flex-col justify-between gap-3 overflow-hidden">
      <div className="flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
              По показателю
            </span>
            {isVirtual && (
              <span className="text-[10px] font-semibold uppercase tracking-widest text-sky-400">
                · Вирт. баланс
              </span>
            )}
          </div>
          <h3 className="text-base font-bold tracking-tight text-white truncate">
            {item.name}
          </h3>
        </div>
        <div className="text-right shrink-0">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            Премия
          </div>
          <div
            className={cn(
              "text-base font-black tabular-nums",
              isVirtual ? "text-sky-400" : "text-emerald-400",
            )}
          >
            +{formatCurrency(toNum(item.bonus_amount))}
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        {breakdown.length > 0 ? (
          <div className="space-y-2 border-t border-white/[0.06] pt-3">
            {breakdown.map((b, idx) => {
              const isSum =
                b.source === "promo_topup_total_sum" ||
                String(b.source || "").includes("(sum)");
              const val = toNum(b.count ?? b.value);
              return (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-3 text-xs"
                >
                  <span className="text-zinc-400 truncate">
                    {getReadableSourceLabel(b.source)}
                  </span>
                  <span className="font-semibold text-white tabular-nums shrink-0">
                    {isSum ? formatCurrency(val) : Math.round(val)}{" "}
                    <span
                      className={cn(
                        isVirtual ? "text-sky-400" : "text-emerald-400",
                      )}
                    >
                      (+{formatCurrency(toNum(b.earned ?? b.bonus))})
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        ) : rules.length > 0 ? (
          <div className="space-y-2 border-t border-white/[0.06] pt-3">
            {rules.map((r, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-3 text-xs"
              >
                <span className="text-zinc-400 truncate">
                  {getReadableSourceLabel(r.source)}
                </span>
                <span className="font-semibold text-zinc-200 tabular-nums shrink-0">
                  {r.reward_type === "PERCENT"
                    ? `${toNum(r.percent)}% от суммы`
                    : `+${formatCurrency(toNum(r.amount ?? r.rate))} / ед.`}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
