// Update interface to match actual DB JSON structure
interface SalaryScheme {
  id?: number;
  standard_monthly_shifts?: number;
  base?: {
    type: "hourly" | "fixed" | "per_shift" | "percent_revenue" | "none";
    amount?: number;
    percent?: number;
    full_shift_hours?: number;
    overtime_grace_hours?: number;
    payout_timing?: "SHIFT" | "MONTH";
    rate_tiers?: {
      metric_key?: string;
      period?: "SHIFT" | "MONTH";
      scope?: "EMPLOYEE" | "CLUB";
      tiers?: { from: number; rate: number }[];
    };
  };
  // Support legacy/flat structure for backward compatibility if needed
  type?: "hourly" | "fixed" | "per_shift" | "percent_revenue" | "none";
  amount?: number;
  percent?: number;
  full_shift_hours?: number;

  bonuses?: any[];
  period_bonuses?: any[]; // Added period_bonuses
  // For checklist bonus
  checklist_template_id?: number;
  min_score?: number;
  mode?: "SHIFT" | "MONTH";
}

interface ShiftData {
  id: string;
  total_hours: number;
  report_data?: any;
  evaluations?: any[]; // Added to support checklist bonuses
  bar_purchases?: number; // Added to support bar deductions
  shift_type?: "DAY" | "NIGHT";
  day_of_week?: "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
  lateness_penalty?: number;
  lateness_minutes?: number;
}

export async function calculateSalary(
  shift: ShiftData,
  scheme: SalaryScheme,
  reportMetrics: Record<string, number> = {},
) {
  let baseAmount = 0;
  const breakdown: any = {
    base: 0,
    bonuses: [],
    deductions: [], // Added for bar purchases
    total: 0, // Только REAL_MONEY (для зарплаты)
    virtual_balance_total: 0, // Только VIRTUAL_BALANCE (отдельно)
    instant_payout: 0, // К выдаче сразу (ежедневно)
    accrued_payout: 0, // В накопление (зарплата)
  };

  // ... (existing base normalization) ...
  const type = scheme.base?.type || scheme.type || "hourly";
  const dayRate = (scheme.base as any)?.day_rate;
  const nightRate = (scheme.base as any)?.night_rate;
  let amountRaw =
    shift.shift_type === "NIGHT" && nightRate !== undefined
      ? Number(nightRate)
      : dayRate !== undefined
        ? Number(dayRate)
        : (scheme.base?.amount ?? scheme.amount ?? 0);
  const percent = scheme.base?.percent ?? scheme.percent ?? 0;
  const fullShiftHours =
    scheme.base?.full_shift_hours ?? scheme.full_shift_hours ?? 12;
  const basePayoutTiming = scheme.base?.payout_timing || "MONTH";
  const rateTiers = scheme.base?.rate_tiers;

  const resolveTierMetricValue = (args: {
    metricKey: string;
    period: "SHIFT" | "MONTH";
    scope: "EMPLOYEE" | "CLUB";
  }) => {
    const { metricKey, period, scope } = args;
    if (period === "MONTH") {
      const key =
        scope === "CLUB"
          ? `month_club_${metricKey}`
          : `month_employee_${metricKey}`;
      return Number(reportMetrics[key] || 0);
    }
    return Number(reportMetrics[metricKey] || 0);
  };

  const resolveTierRate = () => {
    if (
      !rateTiers?.tiers ||
      !Array.isArray(rateTiers.tiers) ||
      rateTiers.tiers.length === 0
    )
      return null;
    const metricKey = rateTiers.metric_key || "total_revenue";
    const period = (rateTiers.period ||
      (metricKey.includes("revenue") || metricKey.includes("income")
        ? "MONTH"
        : "SHIFT")) as "SHIFT" | "MONTH";
    const scope = (rateTiers.scope || "EMPLOYEE") as "EMPLOYEE" | "CLUB";
    const metricValue = resolveTierMetricValue({ metricKey, period, scope });
    const sorted = [...rateTiers.tiers].sort(
      (a, b) => (Number(b.from) || 0) - (Number(a.from) || 0),
    );
    const tier = sorted.find((t) => metricValue >= (Number(t.from) || 0));
    if (!tier || tier.rate === undefined || tier.rate === null) return null;
    const parsedRate = Number(tier.rate);
    return Number.isFinite(parsedRate) ? parsedRate : null;
  };

  // 1. Base Salary (всегда REAL_MONEY)
  if (type === "hourly") {
    let hourlyRate = amountRaw;
    const tierRate = resolveTierRate();
    if (tierRate !== null) hourlyRate = tierRate;

    baseAmount = hourlyRate * (shift.total_hours || 0);
  } else if (type === "fixed" || type === "per_shift") {
    const tierRate = resolveTierRate();
    if (tierRate !== null) amountRaw = tierRate;

    const hours = shift.total_hours || 0;
    const graceHoursRaw =
      (scheme.base as any)?.overtime_grace_hours ??
      (scheme as any).overtime_grace_hours ??
      0;
    const graceHours = Number.isFinite(Number(graceHoursRaw))
      ? Number(graceHoursRaw)
      : 0;

    if (hours <= 0) {
      baseAmount = 0;
    } else if (hours < fullShiftHours) {
      baseAmount = (amountRaw / fullShiftHours) * hours;
    } else if (hours <= fullShiftHours + graceHours) {
      baseAmount = amountRaw;
    } else {
      const hourlyRate = fullShiftHours > 0 ? amountRaw / fullShiftHours : 0;
      baseAmount =
        amountRaw + (hours - (fullShiftHours + graceHours)) * hourlyRate;
    }
  } else if (type === "percent_revenue") {
    const sourceValue = reportMetrics["total_revenue"] || 0;
    baseAmount = sourceValue * (percent / 100);
  }

  breakdown.base = parseFloat(baseAmount.toFixed(2));
  let total = baseAmount; // Зарплата (REAL_MONEY)
  let virtualBalanceTotal = 0; // Виртуальный баланс (отдельно)

  // Distribute base amount
  if (basePayoutTiming === "SHIFT") {
    breakdown.instant_payout += breakdown.base;
  } else {
    breakdown.accrued_payout += breakdown.base;
  }

  // 2. Per-Shift Bonuses (from scheme.bonuses)
  if (scheme.bonuses && Array.isArray(scheme.bonuses)) {
    for (const bonus of scheme.bonuses) {
      let bonusAmount = 0;
      const sourceKey = bonus.source || "total";
      let metricValue = 0;
      let metThresholdLabel: string | null = null;
      let appliedRate: number | null = null;
      let appliedRateType: "PERCENT" | "FIXED" = "PERCENT";
      let matchedThresholdFrom: number | null = null;
      if (sourceKey === "total")
        metricValue = reportMetrics["total_revenue"] || 0;
      else if (sourceKey === "cash")
        metricValue = reportMetrics["revenue_cash"] || 0;
      else if (sourceKey === "card")
        metricValue = reportMetrics["revenue_card"] || 0;
      else metricValue = reportMetrics[sourceKey] || 0;

      if (bonus.type === "fixed") {
        bonusAmount = Number(bonus.amount) || 0;
        appliedRate = bonusAmount;
        appliedRateType = "FIXED";
      } else if (bonus.type === "per_unit") {
        if (Array.isArray(bonus.rules) && bonus.rules.length > 0) {
          bonusAmount = bonus.rules.reduce((sum: number, rule: any) => {
            const rMetricValue = Number(reportMetrics[rule.source] || 0);
            if (rule.reward_type === "PERCENT") {
              return sum + rMetricValue * ((Number(rule.percent) || 0) / 100);
            }
            return sum + rMetricValue * (Number(rule.amount) || 0);
          }, 0);
        } else {
          bonusAmount =
            metricValue *
            (Number(bonus.amount_per_unit) || Number(bonus.amount) || 0);
        }
      } else if (bonus.type === "percent_revenue") {
        const isNight =
          String(shift.shift_type || "DAY").toUpperCase() === "NIGHT";
        const activeThresholds = bonus.split_by_shift_type
          ? isNight
            ? bonus.night_thresholds || bonus.thresholds
            : bonus.day_thresholds || bonus.thresholds
          : bonus.thresholds;

        if (
          bonus.use_thresholds &&
          Array.isArray(activeThresholds) &&
          activeThresholds.length > 0
        ) {
          const sortedAsc = [...activeThresholds].sort(
            (a, b) => (Number(a.from) || 0) - (Number(b.from) || 0),
          );
          const sorted = [...activeThresholds].sort(
            (a, b) => (Number(b.from) || 0) - (Number(a.from) || 0),
          );
          for (const t of sorted) {
            if (metricValue >= (Number(t.from) || 0)) {
              const idx = sortedAsc.indexOf(t);
              const baseLabel = t.label || `Ступень ${idx + 1}`;
              metThresholdLabel = bonus.split_by_shift_type
                ? `${isNight ? "Ночь" : "День"} · ${baseLabel}`
                : baseLabel;
              matchedThresholdFrom = Number(t.from) || 0;
              appliedRate = Number(t.percent) || 0;
              appliedRateType = "PERCENT";
              bonusAmount = metricValue * (appliedRate / 100);
              break;
            }
          }
        } else {
          appliedRate = bonus.split_by_shift_type
            ? Number(
                isNight
                  ? (bonus.night_percent ?? bonus.percent)
                  : (bonus.day_percent ?? bonus.percent),
              ) || 0
            : Number(bonus.percent) || 0;
          appliedRateType = "PERCENT";
          bonusAmount = metricValue * (appliedRate / 100);
        }
      } else if (bonus.type === "progressive_percent") {
        if (bonus.mode === "MONTH") {
          // Handle as period bonus contribution (if reward value is provided)
          const rewardValue = bonus.current_reward_value ?? 0;
          const rewardType = bonus.current_reward_type ?? "PERCENT";

          if (rewardType === "PERCENT") {
            appliedRate = rewardValue;
            appliedRateType = "PERCENT";
            bonusAmount = metricValue * (rewardValue / 100);
          } else {
            appliedRate = rewardValue;
            appliedRateType = "FIXED";
          }
          // For FIXED monthly bonuses, we don't add per-shift contribution usually
        } else {
          const isNight =
            String(shift.shift_type || "DAY").toUpperCase() === "NIGHT";
          const activeThresholds = bonus.split_by_shift_type
            ? isNight
              ? bonus.night_thresholds || bonus.thresholds
              : bonus.day_thresholds || bonus.thresholds
            : bonus.thresholds;

          if (Array.isArray(activeThresholds) && activeThresholds.length > 0) {
            // Daily progressive logic
            const sortedAsc = [...activeThresholds].sort(
              (a, b) => (Number(a.from) || 0) - (Number(b.from) || 0),
            );
            const sorted = [...activeThresholds].sort(
              (a, b) => (Number(b.from) || 0) - (Number(a.from) || 0),
            );
            for (const t of sorted) {
              if (metricValue >= (Number(t.from) || 0)) {
                const idx = sortedAsc.indexOf(t);
                const baseLabel = t.label || `Ступень ${idx + 1}`;
                metThresholdLabel = bonus.split_by_shift_type
                  ? `${isNight ? "Ночь" : "День"} · ${baseLabel}`
                  : baseLabel;
                matchedThresholdFrom = Number(t.from) || 0;
                if (bonus.reward_type === "FIXED") {
                  bonusAmount = Number(t.amount) || 0;
                  appliedRate = bonusAmount;
                  appliedRateType = "FIXED";
                } else {
                  appliedRate = Number(t.percent) || 0;
                  appliedRateType = "PERCENT";
                  bonusAmount = metricValue * (appliedRate / 100);
                }
                break;
              }
            }
          }
        }
      } else if (bonus.type === "personal_overplan") {
        const dayOfWeek = (shift as any).day_of_week || "MON";
        const shiftType = (shift as any).shift_type || "DAY";
        const planByDay = (bonus as any).plan_by_day_of_week || {};
        const planByGroup = (bonus as any).plan_by_day_group || {};
        const standardMonthlyShiftsRaw =
          (scheme as any).standard_monthly_shifts ?? 15;
        const standardMonthlyShifts = Number.isFinite(
          Number(standardMonthlyShiftsRaw),
        )
          ? Math.max(1, Number(standardMonthlyShiftsRaw))
          : 15;
        const monthlyPlan = Number((bonus as any).monthly_plan || 0) || 0;

        const group =
          dayOfWeek === "FRI"
            ? "FRIDAY"
            : dayOfWeek === "SAT" || dayOfWeek === "SUN"
              ? "WEEKEND"
              : "WEEKDAY";

        const derivedPlanPerShift =
          monthlyPlan > 0 ? monthlyPlan / standardMonthlyShifts : 0;
        const planPerShift =
          Number(planByDay?.[dayOfWeek]?.[shiftType]) ||
          Number(planByGroup?.[group]?.[shiftType]) ||
          Number((bonus as any).plan_per_shift) ||
          derivedPlanPerShift ||
          0;

        const kpiPercent =
          planPerShift > 0 ? (metricValue / planPerShift) * 100 : 0;
        const overPercent = Math.max(0, kpiPercent - 100);

        const tiers = Array.isArray(bonus.tiers) ? bonus.tiers : [];
        const sorted = [...tiers].sort(
          (a, b) =>
            (Number(b.from_over_percent) || 0) -
            (Number(a.from_over_percent) || 0),
        );
        const tier = sorted.find(
          (t) => overPercent >= (Number(t.from_over_percent) || 0),
        );
        const bonusPercent = tier ? Number(tier.bonus_percent) || 0 : 0;

        const rewardBase = String(
          (bonus as any).reward_base || "BASE",
        ).toUpperCase();
        const rewardBaseValue =
          rewardBase === "METRIC" ? metricValue : baseAmount;
        bonusAmount = rewardBaseValue * (bonusPercent / 100);

        if (bonusAmount > 0) {
          const payoutType = bonus.payout_type || "REAL_MONEY";

          breakdown.bonuses.push({
            name: bonus.name || "Личный бонус",
            type: "PERSONAL_OVERPLAN",
            amount: parseFloat(bonusAmount.toFixed(2)),
            source_key: sourceKey,
            source_value: metricValue,
            payout_type: payoutType,
            day_of_week: dayOfWeek,
            shift_type: shiftType,
            plan_per_shift: parseFloat(planPerShift.toFixed(2)),
            kpi_percent: parseFloat(kpiPercent.toFixed(2)),
            over_percent: parseFloat(overPercent.toFixed(2)),
            bonus_percent: parseFloat(bonusPercent.toFixed(2)),
            base_amount: parseFloat(baseAmount.toFixed(2)),
            reward_base: rewardBase,
            reward_base_value: parseFloat(
              Number(rewardBaseValue || 0).toFixed(2),
            ),
          });

          if (payoutType === "VIRTUAL_BALANCE") {
            virtualBalanceTotal += bonusAmount;
          } else {
            total += bonusAmount;
            const payoutTiming = bonus.payout_timing || "MONTH";
            if (payoutTiming === "SHIFT") {
              breakdown.instant_payout += bonusAmount;
            } else {
              breakdown.accrued_payout += bonusAmount;
            }
          }
        }
        continue;
      } else if (bonus.type === "checklist") {
        // Handle checklist bonus (Per Shift mode)
        if (
          bonus.mode !== "MONTH" &&
          shift.evaluations &&
          Array.isArray(shift.evaluations)
        ) {
          const hasTemplateFilter =
            bonus.checklist_template_id !== undefined &&
            bonus.checklist_template_id !== null &&
            Number(bonus.checklist_template_id) > 0;
          const matchingEvaluations = hasTemplateFilter
            ? shift.evaluations.filter(
                (e) =>
                  Number(e.template_id) === Number(bonus.checklist_template_id),
              )
            : shift.evaluations;

          if (matchingEvaluations.length > 0) {
            const score =
              matchingEvaluations.reduce(
                (sum, e) => sum + (Number(e.score_percent) || 0),
                0,
              ) / matchingEvaluations.length;

            // Check if we use thresholds (new logic) or simple min_score (old logic)
            if (
              bonus.checklist_thresholds &&
              Array.isArray(bonus.checklist_thresholds) &&
              bonus.checklist_thresholds.length > 0
            ) {
              // Sort descending by score to find the highest met threshold
              const sorted = [...bonus.checklist_thresholds].sort(
                (a, b) =>
                  (Number(b.min_score) || 0) - (Number(a.min_score) || 0),
              );
              const metThreshold = sorted.find(
                (t) => score >= (Number(t.min_score) || 0),
              );

              if (metThreshold) {
                bonusAmount = Number(metThreshold.amount) || 0;
              }
            } else {
              // Legacy simple logic
              const minScore = Number(bonus.min_score) || 0;
              if (score >= minScore) {
                bonusAmount = Number(bonus.amount) || 0;
              }
            }

            if (bonusAmount > 0) {
              const payoutType = bonus.payout_type || "REAL_MONEY";

              // Add metadata to breakdown for UI to show which checklist triggered this
              breakdown.bonuses.push({
                name: bonus.name || "Бонус за чек-лист",
                type: "CHECKLIST_BONUS",
                amount: parseFloat(bonusAmount.toFixed(2)),
                source_key: "checklist_score",
                source_value: score,
                template_id: bonus.checklist_template_id,
                payout_type: payoutType,
              });

              // Разделяем по типу выплаты
              if (payoutType === "VIRTUAL_BALANCE") {
                virtualBalanceTotal += bonusAmount;
              } else {
                total += bonusAmount;
                const payoutTiming = bonus.payout_timing || "MONTH";
                if (payoutTiming === "SHIFT") {
                  breakdown.instant_payout += bonusAmount;
                } else {
                  breakdown.accrued_payout += bonusAmount;
                }
              }
              continue; // Skip the default push below
            }
          }
        }
      } else if (bonus.type === "maintenance_kpi") {
        // Handle maintenance bonus

        const rawSum = reportMetrics["maintenance_raw_sum"] || 0;

        // Determine mode:
        // - MONTHLY/MONTHLY_TIERS: tier-based monthly bonus
        // - PER_TASK: per-task bonus (sum of completed tasks)
        const isMonthlyTiers =
          bonus.calculation_mode === "MONTHLY" ||
          bonus.calculation_mode === "MONTHLY_TIERS";

        let bonusAmount = 0;

        if (isMonthlyTiers) {
          // Mode: Monthly Tiers - calculate based on efficiency
          const completed = reportMetrics["maintenance_tasks_completed"] || 0;
          const assigned = reportMetrics["maintenance_tasks_assigned"] || 0;

          let efficiencyPercent = 0;
          if (assigned > 0) {
            efficiencyPercent = (completed / assigned) * 100;
          } else if (completed > 0) {
            efficiencyPercent = 100;
          }

          const thresholds = bonus.efficiency_thresholds || [];
          const sortedTiers = [...thresholds].sort(
            (a, b) =>
              (Number(b.from_percent) || 0) - (Number(a.from_percent) || 0),
          );
          const achievedTier = sortedTiers.find(
            (t) => efficiencyPercent >= (Number(t.from_percent) || 0),
          );

          if (achievedTier) {
            bonusAmount = Number(achievedTier.amount) || 0;
          }

          // For monthly tiers, penalty calculation is handled in salary summary
          // We just store the base amount here
          if (bonusAmount > 0) {
            breakdown.bonuses.push({
              name: bonus.name || "KPI Обслуживания",
              type: "MAINTENANCE_KPI",
              amount: parseFloat(bonusAmount.toFixed(2)),
              source_key: "maintenance_tiers",
              source_value: efficiencyPercent,
              detail: `Эффективность: ${efficiencyPercent.toFixed(0)}%`,
              payout_type: bonus.payout_type || "REAL_MONEY",
            });

            const payoutType = bonus.payout_type || "REAL_MONEY";
            if (payoutType === "VIRTUAL_BALANCE") {
              virtualBalanceTotal += bonusAmount;
            } else {
              total += bonusAmount;
              breakdown.accrued_payout += bonusAmount;
            }
          }
        } else {
          // Mode: Per Task
          bonusAmount = rawSum;

          if (bonusAmount > 0) {
            const payoutType = bonus.payout_type || "REAL_MONEY";
            const completedCount =
              reportMetrics["maintenance_tasks_completed"] || 0;

            breakdown.bonuses.push({
              name: bonus.name || "Обслуживание",
              type: "MAINTENANCE_KPI",
              amount: parseFloat(bonusAmount.toFixed(2)),
              source_key: "maintenance_tasks",
              source_value: bonusAmount,
              detail: `Задач выполнено: ${completedCount}`,
              payout_type: payoutType,
            });

            if (payoutType === "VIRTUAL_BALANCE") {
              virtualBalanceTotal += bonusAmount;
            } else {
              total += bonusAmount;
              const payoutTiming = bonus.payout_timing || "MONTH";
              if (payoutTiming === "SHIFT") {
                breakdown.instant_payout += bonusAmount;
              } else {
                breakdown.accrued_payout += bonusAmount;
              }
            }
          }
        }
        continue;
      }

      if (
        bonus.type !== "checklist" &&
        bonus.type !== "maintenance_kpi" &&
        bonus.type !== "leaderboard_rank" &&
        bonus.type !== "personal_overplan" &&
        bonusAmount > 0
      ) {
        const payoutType = bonus.payout_type || "REAL_MONEY";
        const isMonthly = bonus.mode === "MONTH";

        breakdown.bonuses.push({
          name: bonus.name || bonus.type,
          type: isMonthly ? "PERIOD_BONUS_CONTRIBUTION" : "SHIFT_BONUS",
          original_type: bonus.type,
          amount: parseFloat(bonusAmount.toFixed(2)),
          source_key: sourceKey,
          source_value: metricValue,
          payout_type: payoutType,
          mode: bonus.mode,
          met_threshold_label: metThresholdLabel,
          applied_rate: appliedRate,
          rate_type: appliedRateType,
          threshold_from: matchedThresholdFrom,
        });

        // Разделяем по типу выплаты
        if (payoutType === "VIRTUAL_BALANCE") {
          virtualBalanceTotal += bonusAmount;
        } else {
          total += bonusAmount;
          const payoutTiming = bonus.payout_timing || "MONTH";
          if (payoutTiming === "SHIFT") {
            breakdown.instant_payout += bonusAmount;
          } else {
            breakdown.accrued_payout += bonusAmount;
          }
        }
      }
    }
  }

  // 3. Period-based Bonuses contribution (passed as reportMetrics keys or periodKPILevels)
  // If the caller (route.ts) has pre-calculated the percentage/reward level, they can pass it
  // in reportMetrics with keys starting with 'kpi_reward_' or we can process period_bonuses if reward info is attached.
  if (scheme.period_bonuses && Array.isArray(scheme.period_bonuses)) {
    for (const bonus of scheme.period_bonuses) {
      const rewardValue = bonus.current_reward_value ?? 0;
      const rewardType = bonus.current_reward_type ?? "PERCENT";
      const metricKey = bonus.metric_key || "total_revenue";
      const metricValue = reportMetrics[metricKey] || 0;

      let bonusAmount = 0;
      if (rewardType === "PERCENT") {
        bonusAmount = metricValue * (rewardValue / 100);
      } else if (rewardType === "FIXED" && bonus.target_per_shift) {
        // If it's a fixed bonus per target, we can show a portion or the full amount
        // if the shift met some local target. But usually fixed monthly are just one-off.
        // However, "per-shift" targets might be different.
        // For now, only apply percentage-based period bonuses per shift as they are clearly tied to metric value.
      }

      if (bonusAmount > 0) {
        const payoutType = bonus.payout_type || "REAL_MONEY";

        breakdown.bonuses.push({
          name: bonus.name || "KPI",
          type: "PERIOD_BONUS_CONTRIBUTION",
          amount: parseFloat(bonusAmount.toFixed(2)),
          source_key: metricKey,
          source_value: metricValue,
          reward_value: rewardValue,
          reward_type: rewardType,
          payout_type: payoutType,
        });

        // Разделяем по типу выплаты
        if (payoutType === "VIRTUAL_BALANCE") {
          virtualBalanceTotal += bonusAmount;
        } else {
          total += bonusAmount;
          const payoutTiming = bonus.payout_timing || "MONTH";
          if (payoutTiming === "SHIFT") {
            breakdown.instant_payout += bonusAmount;
          } else {
            breakdown.accrued_payout += bonusAmount;
          }
        }
      }
    }
  }

  // 4. Equipment Maintenance & Issue Bonuses
  // Legacy support: if 'maintenance_bonus' is passed directly but NO maintenance_kpi bonus is configured in the scheme
  // This prevents double counting if we switched to the new system
  const hasNewKpiBonus = scheme.bonuses?.some(
    (b) => b.type === "maintenance_kpi",
  );

  if (
    !hasNewKpiBonus &&
    reportMetrics["maintenance_bonus"] &&
    reportMetrics["maintenance_bonus"] > 0
  ) {
    let amount = reportMetrics["maintenance_bonus"];
    amount = parseFloat(amount.toFixed(2));

    breakdown.bonuses.push({
      name: "Обслуживание оборудования",
      type: "EQUIPMENT_MAINTENANCE",
      amount: amount,
      source_key: "maintenance_bonus",
      payout_type: "REAL_MONEY", // Legacy bonus всегда REAL_MONEY
    });

    // Добавляем только к зарплате (REAL_MONEY)
    total += amount;
    breakdown.accrued_payout += amount;
  }

  const maintenancePenalty = Number(
    reportMetrics["maintenance_overdue_penalty_applied"] ??
      reportMetrics["maintenance_overdue_penalty"] ??
      0,
  );
  if (maintenancePenalty > 0) {
    const deduction = parseFloat(maintenancePenalty.toFixed(2));
    breakdown.deductions.push({
      name: "Штраф за просрочку обслуживания",
      amount: deduction,
    });
    total -= deduction;
    breakdown.accrued_payout -= deduction;
  }

  // 5. Bar Deductions (from shift.bar_purchases)
  if (shift.bar_purchases && shift.bar_purchases > 0) {
    const deduction = parseFloat(shift.bar_purchases.toFixed(2));
    breakdown.deductions.push({
      name: "Бар (в счёт зарплаты)",
      amount: deduction,
    });
    total -= deduction;
    breakdown.accrued_payout -= deduction;
  }

  // 6. Lateness Penalty (from shift.lateness_penalty)
  const latenessPenalty = (shift as any).lateness_penalty;
  if (latenessPenalty && latenessPenalty > 0) {
    const penalty = parseFloat(latenessPenalty.toFixed(2));
    breakdown.deductions.push({
      name: `Штраф за опоздание (${(shift as any).lateness_minutes || 0} мин)`,
      amount: penalty,
    });
    total -= penalty;
    breakdown.accrued_payout -= penalty;
  }

  breakdown.total = parseFloat(total.toFixed(2));
  breakdown.virtual_balance_total = parseFloat(virtualBalanceTotal.toFixed(2));
  breakdown.instant_payout = parseFloat(breakdown.instant_payout.toFixed(2));
  breakdown.accrued_payout = parseFloat(breakdown.accrued_payout.toFixed(2));

  return {
    total: breakdown.total,
    instant_payout: breakdown.instant_payout,
    accrued_payout: breakdown.accrued_payout,
    breakdown,
  };
}
