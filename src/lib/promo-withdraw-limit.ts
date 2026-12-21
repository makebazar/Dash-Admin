export type WithdrawLimitStep = {
  threshold: number;
  percent: number;
  isActive: boolean;
  isAchieved: boolean;
};

export type ActiveStepInfo = {
  percent: number;
  steps: WithdrawLimitStep[];
  nextTierAt: number | null;
  nextPercent: number | null;
};

export type WithdrawLimitResult = ActiveStepInfo & {
  baseLimit: number;
  monthlyBaseWithdrawn: number;
  baseRemaining: number;
  extraLimit: number;
  allowedLimit: number;
  remainingLimit: number;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function normalizeLimitGroupId(limitGroupId?: string | null): string | null {
  if (!limitGroupId) return null;
  const trimmed = String(limitGroupId).trim();
  if (!trimmed || trimmed === "NaN" || trimmed === "null" || trimmed === "undefined") {
    return null;
  }
  return trimmed;
}

export function getStepThreshold(step: any, limitGroupId?: string | null): number {
  const groupId = normalizeLimitGroupId(limitGroupId);
  if (groupId && step?.group_amounts && step.group_amounts[groupId] !== undefined && step.group_amounts[groupId] !== null) {
    const val = parseFloat(String(step.group_amounts[groupId]));
    if (Number.isFinite(val)) return val;
  }
  const raw = step?.amount ?? step?.threshold ?? 0;
  const val = parseFloat(String(raw));
  return Number.isFinite(val) ? val : 0;
}

export function getActiveStepInfo(
  monthlyTopups: number,
  settings: any,
  limitGroupId?: string | null,
  limitGroups?: any[],
  hasPremiumBp = false,
): ActiveStepInfo {
  const topups = Math.max(0, Number(monthlyTopups) || 0);
  const groupId = normalizeLimitGroupId(limitGroupId);
  const groups = limitGroups ?? settings?.limit_groups;
  const rawSteps: any[] = Array.isArray(settings?.withdraw_limit_steps)
    ? settings.withdraw_limit_steps
    : [];

  if (rawSteps.length > 0) {
    const sorted = rawSteps
      .map((s) => {
        const basePct = parseFloat(String(s?.percent)) || 0;
        const bpPct = s?.percent_bp !== undefined && s?.percent_bp !== null
          ? parseFloat(String(s.percent_bp))
          : NaN;
        const percent = hasPremiumBp && Number.isFinite(bpPct) ? bpPct : basePct;
        return {
          threshold: getStepThreshold(s, groupId),
          percent,
        };
      })
      .sort((a, b) => a.threshold - b.threshold);

    let activeIdx = -1;
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (topups >= sorted[i].threshold) {
        activeIdx = i;
        break;
      }
    }

    const activeStep = activeIdx >= 0 ? sorted[activeIdx] : null;
    const nextStep = activeIdx < sorted.length - 1 ? sorted[activeIdx + 1] : null;
    const fallbackPct =
      settings?.withdraw_limit_percent !== undefined && settings?.withdraw_limit_percent !== null
        ? parseFloat(String(settings.withdraw_limit_percent)) || 0
        : (sorted[0]?.percent || 0);

    return {
      percent: activeStep ? activeStep.percent : fallbackPct,
      steps: sorted.map((s, i) => ({
        ...s,
        isActive: i === activeIdx,
        isAchieved: i <= activeIdx,
      })),
      nextTierAt: nextStep ? nextStep.threshold : null,
      nextPercent: nextStep ? nextStep.percent : null,
    };
  }

  // Legacy fallback: t1/t2/t3 from group or defaults
  let t1 = 1000;
  let t2 = 3000;
  let t3 = 5000;

  if (groupId && Array.isArray(groups)) {
    const group = groups.find((g: any) => g.id === groupId);
    if (group) {
      t1 = parseFloat(group.t1) || t1;
      t2 = parseFloat(group.t2) || t2;
      t3 = parseFloat(group.t3) || t3;
    }
  }

  let bpBoost = 0;
  if (hasPremiumBp) {
    if (
      settings?.withdraw_limit_percent_bp !== undefined &&
      settings?.withdraw_limit_percent !== undefined
    ) {
      bpBoost = Math.max(
        0,
        parseFloat(settings.withdraw_limit_percent_bp) - parseFloat(settings.withdraw_limit_percent),
      );
    } else {
      bpBoost = 15;
    }
  }

  const legacySteps = [
    { threshold: 0, percent: Math.min(100, 30 + bpBoost) },
    { threshold: t1, percent: Math.min(100, 50 + bpBoost) },
    { threshold: t2, percent: Math.min(100, 70 + bpBoost) },
    { threshold: t3, percent: Math.min(100, 90 + bpBoost) },
  ];

  let activeIdx = 0;
  for (let i = legacySteps.length - 1; i >= 0; i--) {
    if (topups >= legacySteps[i].threshold) {
      activeIdx = i;
      break;
    }
  }

  const nextStep = activeIdx < legacySteps.length - 1 ? legacySteps[activeIdx + 1] : null;
  return {
    percent: legacySteps[activeIdx].percent,
    steps: legacySteps.map((s, i) => ({
      ...s,
      isActive: i === activeIdx,
      isAchieved: i <= activeIdx,
    })),
    nextTierAt: nextStep ? nextStep.threshold : null,
    nextPercent: nextStep ? nextStep.percent : null,
  };
}

export function calculateWithdrawLimit(params: {
  monthlyTopups: number;
  monthlyWithdrawn: number;
  monthlyExtraWithdrawn?: number;
  extraLimit: number;
  settings: any;
  limitGroupId?: string | null;
  hasPremiumBp?: boolean;
}): WithdrawLimitResult {
  const monthlyTopups = Math.max(0, Number(params.monthlyTopups) || 0);
  const monthlyWithdrawn = Math.max(0, Number(params.monthlyWithdrawn) || 0);
  const monthlyExtraWithdrawn = Math.max(0, Number(params.monthlyExtraWithdrawn) || 0);
  const extraLimit = Math.max(0, Number(params.extraLimit) || 0);

  const stepInfo = getActiveStepInfo(
    monthlyTopups,
    params.settings,
    params.limitGroupId,
    params.settings?.limit_groups,
    Boolean(params.hasPremiumBp),
  );

  const baseLimit = round2(monthlyTopups * (stepInfo.percent / 100));
  const monthlyBaseWithdrawn = round2(Math.max(0, monthlyWithdrawn - monthlyExtraWithdrawn));
  const baseRemaining = round2(Math.max(0, baseLimit - monthlyBaseWithdrawn));
  const remainingLimit = round2(baseRemaining + extraLimit);
  // Display total monthly allowance consistent with (withdrawn + remaining)
  const allowedLimit = round2(Math.max(monthlyWithdrawn + remainingLimit, baseLimit + extraLimit));

  return {
    ...stepInfo,
    baseLimit,
    monthlyBaseWithdrawn,
    baseRemaining,
    extraLimit: round2(extraLimit),
    allowedLimit,
    remainingLimit,
  };
}

/**
 * Consumes monthly base limit first (since it resets next month),
 * and spends extra_withdraw_limit only for the portion above baseRemaining.
 */
export function splitWithdrawLimitUsage(
  withdrawAmount: number,
  baseRemaining: number,
  extraLimit: number,
): { usedFromBase: number; usedFromExtra: number } {
  const amount = Math.max(0, Number(withdrawAmount) || 0);
  const base = Math.max(0, Number(baseRemaining) || 0);
  const extra = Math.max(0, Number(extraLimit) || 0);

  const usedFromBase = round2(Math.min(amount, base));
  const usedFromExtra = round2(Math.min(extra, Math.max(0, amount - usedFromBase)));
  return { usedFromBase, usedFromExtra };
}
