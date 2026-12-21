import { describe, it, expect } from "vitest";
import {
  calculateWithdrawLimit,
  normalizeLimitGroupId,
  splitWithdrawLimitUsage,
} from "./promo-withdraw-limit";

const CLUB_1_SETTINGS = {
  withdraw_limit_enabled: true,
  limit_groups: [{ id: "group_2q1a43t", name: "Студенты" }],
  withdraw_limit_steps: [
    { id: "step_khaaguv", amount: 3000, percent: 50, percent_bp: 60, group_amounts: { group_2q1a43t: 1000 } },
    { id: "step_fo1u13f", amount: 5000, percent: 60, percent_bp: 70, group_amounts: { group_2q1a43t: 3000 } },
    { id: "step_eg87amp", amount: 8000, percent: 70, percent_bp: 80, group_amounts: { group_2q1a43t: 6000 } },
    { id: "step_ntll7lf", amount: 16000, percent: 80, percent_bp: 100, group_amounts: { group_2q1a43t: 12000 } },
    { id: "step_cap4sjn", amount: 1000, percent: 40, percent_bp: 50, group_amounts: { group_2q1a43t: 0 } },
  ],
};

describe("promo-withdraw-limit", () => {
  it("resolves club 1 steps by amount (Farid case: 8200 topups + 550 extra)", () => {
    const res = calculateWithdrawLimit({
      monthlyTopups: 8200,
      monthlyWithdrawn: 0,
      monthlyExtraWithdrawn: 0,
      extraLimit: 550,
      settings: CLUB_1_SETTINGS,
      limitGroupId: null,
    });

    expect(res.percent).toBe(70);
    expect(res.baseLimit).toBe(5740);
    expect(res.allowedLimit).toBe(6290);
    expect(res.remainingLimit).toBe(6290);
  });

  it("applies group_amounts override for Students group and ignores NaN", () => {
    const student = calculateWithdrawLimit({
      monthlyTopups: 6000,
      monthlyWithdrawn: 0,
      extraLimit: 0,
      settings: CLUB_1_SETTINGS,
      limitGroupId: "group_2q1a43t",
    });
    expect(student.percent).toBe(70);

    const corrupted = calculateWithdrawLimit({
      monthlyTopups: 6000,
      monthlyWithdrawn: 0,
      extraLimit: 0,
      settings: CLUB_1_SETTINGS,
      limitGroupId: "NaN",
    });
    expect(corrupted.percent).toBe(60);
    expect(normalizeLimitGroupId("NaN")).toBeNull();
    expect(normalizeLimitGroupId("group_2q1a43t")).toBe("group_2q1a43t");
  });

  it("deducts extra_withdraw_limit on withdraw without double-counting in the same month", () => {
    // Before withdraw: base=5740, extra=550, total=6290
    const before = calculateWithdrawLimit({
      monthlyTopups: 8200,
      monthlyWithdrawn: 0,
      monthlyExtraWithdrawn: 0,
      extraLimit: 550,
      settings: CLUB_1_SETTINGS,
    });

    // Withdraw 6000 -> uses 5740 base + 260 extra
    const split = splitWithdrawLimitUsage(6000, before.baseRemaining, before.extraLimit);
    expect(split).toEqual({ usedFromBase: 5740, usedFromExtra: 260 });

    // After withdraw in same month: extraLimit=290, monthlyWithdrawn=6000, monthlyExtraWithdrawn=260
    const afterSameMonth = calculateWithdrawLimit({
      monthlyTopups: 8200,
      monthlyWithdrawn: 6000,
      monthlyExtraWithdrawn: 260,
      extraLimit: 550 - 260,
      settings: CLUB_1_SETTINGS,
    });
    expect(afterSameMonth.baseRemaining).toBe(0);
    expect(afterSameMonth.remainingLimit).toBe(290);
    expect(afterSameMonth.allowedLimit).toBe(6290);

    // Next month: topups=0, withdrawn=0, only unspent 290 extra remains
    const nextMonth = calculateWithdrawLimit({
      monthlyTopups: 0,
      monthlyWithdrawn: 0,
      monthlyExtraWithdrawn: 0,
      extraLimit: 290,
      settings: CLUB_1_SETTINGS,
    });
    expect(nextMonth.remainingLimit).toBe(290);
    expect(nextMonth.allowedLimit).toBe(290);
  });
});
