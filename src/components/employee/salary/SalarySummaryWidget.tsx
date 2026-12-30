"use client";

import React from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface SalarySummaryStats {
  month_earnings: number;
  total_hours?: number;
  completed_shifts_count?: number;
  is_hourly_rate?: boolean;
  breakdown: {
    base_salary: number;
    additions: Array<{
      name: string;
      amount: number;
      type: string;
      original_type?: string;
    }>;
    deductions: Array<{
      name: string;
      amount: number;
      type: string;
    }>;
    virtual_bonuses?: Array<{
      name: string;
      amount: number;
    }>;
    virtual_total?: number;
  };
}

export interface SalarySummaryWidgetProps {
  stats: SalarySummaryStats;
  formatCurrency: (amount: number) => string;
  clubId?: string | number;
  className?: string;
  isBlurred?: boolean;
  onToggleBlur?: () => void;
  gridSize?: { w: number; h: number };
}

export function SalarySummaryWidget({
  stats,
  formatCurrency,
  clubId,
  className,
  isBlurred: controlledBlurred,
  onToggleBlur,
  gridSize,
}: SalarySummaryWidgetProps) {
  const [internalBlurred, setInternalBlurred] = React.useState(true);
  const isBlurred =
    controlledBlurred !== undefined ? controlledBlurred : internalBlurred;
  const handleToggleBlur =
    onToggleBlur || (() => setInternalBlurred((prev) => !prev));
  const blurClass = isBlurred
    ? "blur-md select-none transition-[filter] duration-200"
    : "blur-0 transition-[filter] duration-200";
  const bd = stats.breakdown;

  const isMini = Boolean(gridSize && gridSize.h <= 2);
  const isCompact = Boolean(gridSize && !isMini && gridSize.h <= 3);

  // Determine base label
  let baseLabel = "Базовая ставка";
  if (stats.is_hourly_rate !== false && (stats.total_hours || 0) > 0) {
    baseLabel = `Ставка (${Number(stats.total_hours).toFixed(1)} ч)`;
  } else if (stats.completed_shifts_count) {
    baseLabel = `Ставка (${stats.completed_shifts_count} выходов)`;
  }

  if (isMini) {
    return (
      <Card
        className={cn(
          "h-full rounded-2xl border border-white/[0.07] shadow-none bg-[#111113] text-white overflow-hidden",
          className,
        )}
      >
        <CardContent className="h-full p-3.5 sm:p-4 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500 truncate">
              Зарплата
            </h3>
            <button
              type="button"
              onClick={handleToggleBlur}
              className="text-[10px] font-medium text-zinc-400 hover:text-white transition-colors shrink-0"
            >
              {isBlurred ? "Показать" : "Скрыть"}
            </button>
          </div>
          <button
            type="button"
            onClick={handleToggleBlur}
            className="block text-left"
          >
            <p
              className={cn(
                "text-2xl sm:text-3xl font-black tracking-tight tabular-nums text-white leading-none",
                blurClass,
              )}
            >
              {formatCurrency(stats.month_earnings)}
            </p>
          </button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      className={cn(
        "h-full rounded-2xl border border-white/[0.07] shadow-none bg-[#111113] text-white overflow-hidden",
        className,
      )}
    >
      <CardContent
        className={cn(
          "h-full flex flex-col justify-between",
          isCompact ? "p-4 gap-3" : "p-5 sm:p-6 gap-4",
        )}
      >
        {/* Header */}
        <div className="space-y-1 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500 truncate">
              Зарплата за месяц
            </h3>
            <button
              type="button"
              onClick={handleToggleBlur}
              className="text-[11px] font-medium text-zinc-400 hover:text-white transition-colors shrink-0"
            >
              {isBlurred ? "Показать" : "Скрыть"}
            </button>
          </div>
          <button
            type="button"
            onClick={handleToggleBlur}
            title={
              isBlurred
                ? "Нажмите, чтобы показать сумму"
                : "Нажмите, чтобы скрыть сумму"
            }
            className="block text-left"
          >
            <p
              className={cn(
                isCompact ? "text-3xl" : "text-3xl sm:text-4xl",
                "font-black tracking-tight tabular-nums text-white",
                blurClass,
              )}
            >
              {formatCurrency(stats.month_earnings)}
            </p>
          </button>
          <p className="text-xs text-zinc-500">Ориентировочный расчёт</p>
        </div>

        {/* Breakdown List (height-adaptive, zero scrollbars) */}
        {!isCompact && (() => {
          const h = gridSize?.h ?? 6;
          const allLines: Array<{ key: string; name: string; amount: string; tone: string }> = [
            {
              key: "base",
              name: baseLabel,
              amount: formatCurrency(bd.base_salary),
              tone: "text-white font-semibold",
            },
            ...(bd.additions || []).map((item, idx) => ({
              key: `add-${idx}`,
              name: item.name,
              amount: `+${formatCurrency(item.amount)}`,
              tone: "text-emerald-400 font-bold",
            })),
            ...(bd.deductions || []).map((item, idx) => ({
              key: `ded-${idx}`,
              name: item.name,
              amount: `-${formatCurrency(item.amount)}`,
              tone: "text-rose-400 font-bold",
            })),
          ];

          const hasVirtual = Boolean(bd.virtual_total && bd.virtual_total > 0);
          // Reserve space for header, footer link, and optional virtual line
          const maxVisibleLines = Math.max(1, (h - 4) * 2 - (hasVirtual ? 1 : 0));
          const visibleLines = allLines.slice(0, maxVisibleLines);
          const hiddenCount = Math.max(0, allLines.length - visibleLines.length);

          return (
            <div className="space-y-2 pt-3 border-t border-white/[0.06] overflow-hidden min-h-0 flex-1">
              {visibleLines.map((line) => (
                <div
                  key={line.key}
                  className="flex justify-between items-center text-xs sm:text-sm gap-3 w-full min-w-0"
                >
                  <span className="text-zinc-400 truncate" title={line.name}>
                    {line.name}
                  </span>
                  <span
                    className={cn(
                      "tabular-nums whitespace-nowrap shrink-0",
                      line.tone,
                      blurClass,
                    )}
                  >
                    {line.amount}
                  </span>
                </div>
              ))}

              {hiddenCount > 0 && (
                <div className="text-[11px] text-zinc-500">
                  + ещё {hiddenCount} поз. в отчёте
                </div>
              )}

              {hasVirtual && (
                <div className="pt-2 border-t border-white/[0.06]">
                  <div className="flex justify-between items-center text-[10px] uppercase tracking-wider text-zinc-500 font-semibold gap-2 w-full min-w-0">
                    <span className="truncate" title="На виртуальный баланс">
                      Вирт. баланс
                    </span>
                    <span
                      className={cn(
                        "text-sky-400 whitespace-nowrap shrink-0 text-right font-bold tabular-nums",
                        blurClass,
                      )}
                    >
                      {formatCurrency(bd.virtual_total || 0)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Link to full salary report page */}
        {clubId && (
          <div className="pt-3 border-t border-white/[0.06] shrink-0">
            <Link
              href={`/employee/clubs/${clubId}/salary`}
              className="flex items-center justify-between text-xs font-medium text-zinc-400 hover:text-white transition-colors"
            >
              <span>Полный отчёт по зарплате</span>
              <span className="text-zinc-500">→</span>
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
