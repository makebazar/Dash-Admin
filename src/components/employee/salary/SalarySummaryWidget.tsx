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
}

export function SalarySummaryWidget({
  stats,
  formatCurrency,
  clubId,
  className,
  isBlurred: controlledBlurred,
  onToggleBlur,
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

  // Determine base label
  let baseLabel = "Базовая ставка";
  if (stats.is_hourly_rate !== false && (stats.total_hours || 0) > 0) {
    baseLabel = `Ставка (${Number(stats.total_hours).toFixed(1)} ч)`;
  } else if (stats.completed_shifts_count) {
    baseLabel = `Ставка (${stats.completed_shifts_count} выходов)`;
  }

  return (
    <Card
      className={cn(
        "rounded-2xl border border-white/[0.07] shadow-none bg-[#111113] text-white overflow-hidden",
        className,
      )}
    >
      <CardContent className="p-5 sm:p-6 space-y-5">
        {/* Header */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
              Зарплата за месяц
            </h3>
            <button
              type="button"
              onClick={handleToggleBlur}
              className="text-[11px] font-medium text-zinc-400 hover:text-white transition-colors"
            >
              {isBlurred ? "Показать" : "Скрыть"}
            </button>
          </div>
          <button
            type="button"
            onClick={handleToggleBlur}
            title={isBlurred ? "Нажмите, чтобы показать сумму" : "Нажмите, чтобы скрыть сумму"}
            className="block text-left"
          >
            <p
              className={cn(
                "text-4xl font-black tracking-tight tabular-nums text-white",
                blurClass,
              )}
            >
              {formatCurrency(stats.month_earnings)}
            </p>
          </button>
          <p className="text-xs text-zinc-500">
            Ориентировочный расчёт
          </p>
        </div>

        {/* Breakdown List */}
        <div className="space-y-2.5 pt-4 border-t border-white/[0.06]">
          {/* Base */}
          <div className="flex justify-between items-center text-sm gap-3 w-full min-w-0">
            <span className="text-zinc-400 truncate" title={baseLabel}>
              {baseLabel}
            </span>
            <span
              className={cn(
                "font-semibold tabular-nums text-white whitespace-nowrap shrink-0",
                blurClass,
              )}
            >
              {formatCurrency(bd.base_salary)}
            </span>
          </div>

          {/* All Additions (Shift Bonuses, KPIs, Promo, etc.) */}
          {bd.additions?.map((item, idx) => (
            <div
              key={`add-${idx}`}
              className="flex justify-between items-center text-sm gap-3 w-full min-w-0"
            >
              <span className="text-zinc-400 truncate" title={item.name}>
                {item.name}
              </span>
              <span
                className={cn(
                  "font-bold tabular-nums text-emerald-400 whitespace-nowrap shrink-0",
                  blurClass,
                )}
              >
                +{formatCurrency(item.amount)}
              </span>
            </div>
          ))}

          {/* All Deductions (Maintenance Penalty, Bar, Discrepancies) */}
          {bd.deductions?.map((item, idx) => (
            <div
              key={`ded-${idx}`}
              className="flex justify-between items-center text-sm gap-3 w-full min-w-0"
            >
              <span className="text-zinc-400 truncate" title={item.name}>
                {item.name}
              </span>
              <span
                className={cn(
                  "font-bold tabular-nums text-rose-400 whitespace-nowrap shrink-0",
                  blurClass,
                )}
              >
                -{formatCurrency(item.amount)}
              </span>
            </div>
          ))}

          {/* Virtual Balance Info (Optional) */}
          {bd.virtual_total && bd.virtual_total > 0 ? (
            <div className="pt-2.5 mt-2 border-t border-white/[0.06]">
              <div className="flex justify-between items-center text-[10px] uppercase tracking-wider text-zinc-500 font-semibold gap-2 w-full min-w-0">
                <span className="truncate" title="На виртуальный баланс">
                  На виртуальный баланс
                </span>
                <span
                  className={cn(
                    "text-sky-400 whitespace-nowrap shrink-0 text-right font-bold tabular-nums",
                    blurClass,
                  )}
                >
                  {formatCurrency(bd.virtual_total)}
                </span>
              </div>
            </div>
          ) : null}

          {/* Link to full salary report page */}
          {clubId && (
            <div className="pt-3.5 mt-2 border-t border-white/[0.06]">
              <Link
                href={`/employee/clubs/${clubId}/salary`}
                className="flex items-center justify-between text-xs font-medium text-zinc-400 hover:text-white transition-colors"
              >
                <span>Полный отчёт по зарплате</span>
                <span className="text-zinc-500">→</span>
              </Link>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
