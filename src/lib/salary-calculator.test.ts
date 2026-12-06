import { describe, it, expect } from "vitest";
import { calculateSalary } from "./salary-calculator";

describe("calculateSalary percent_revenue & progressive_percent Day/Night + tiers", () => {
  const baseScheme = {
    base: { type: "per_shift" as const, amount: 1000, full_shift_hours: 12 },
  };

  it("keeps backward-compatible flat percent_revenue", async () => {
    const res = await calculateSalary(
      { id: "s1", total_hours: 12, shift_type: "DAY" },
      {
        ...baseScheme,
        bonuses: [
          { name: "Выручка", type: "percent_revenue", source: "total_revenue", percent: 2 },
        ],
      },
      { total_revenue: 20000 },
    );
    expect(res.breakdown.bonuses[0].amount).toBe(400);
    expect(res.total).toBe(1400);
  });

  it("splits flat percent_revenue automatically by shift_type (DAY vs NIGHT)", async () => {
    const scheme = {
      ...baseScheme,
      bonuses: [
        {
          name: "Выручка",
          type: "percent_revenue",
          source: "total_revenue",
          split_by_shift_type: true,
          day_percent: 2,
          night_percent: 3,
        },
      ],
    };

    const dayRes = await calculateSalary(
      { id: "d1", total_hours: 12, shift_type: "DAY" },
      scheme,
      { total_revenue: 20000 },
    );
    const nightRes = await calculateSalary(
      { id: "n1", total_hours: 12, shift_type: "NIGHT" },
      scheme,
      { total_revenue: 20000 },
    );

    expect(dayRes.breakdown.bonuses[0].amount).toBe(400);
    expect(nightRes.breakdown.bonuses[0].amount).toBe(600);
  });

  it("calculates tiered percent_revenue with Day/Night split automatically", async () => {
    const scheme = {
      ...baseScheme,
      bonuses: [
        {
          name: "Выручка",
          type: "percent_revenue",
          source: "total_revenue",
          use_thresholds: true,
          split_by_shift_type: true,
          day_thresholds: [
            { from: 20000, percent: 2 },
            { from: 24000, percent: 3 },
          ],
          night_thresholds: [
            { from: 14000, percent: 2 },
            { from: 17000, percent: 3 },
          ],
        },
      ],
    };

    // 18000 in DAY -> below 20000 threshold -> 0 bonus
    const dayLow = await calculateSalary(
      { id: "d1", total_hours: 12, shift_type: "DAY" },
      scheme,
      { total_revenue: 18000 },
    );
    expect(dayLow.breakdown.bonuses).toHaveLength(0);

    // Same 18000 in NIGHT -> hits 17000 (3%) -> 540
    const nightHigh = await calculateSalary(
      { id: "n1", total_hours: 12, shift_type: "NIGHT" },
      scheme,
      { total_revenue: 18000 },
    );
    expect(nightHigh.breakdown.bonuses[0].amount).toBe(540);
    expect(nightHigh.breakdown.bonuses[0].applied_rate).toBe(3);
    expect(nightHigh.breakdown.bonuses[0].met_threshold_label).toBe("Ночь · Ступень 2");

    // 25000 in DAY -> hits 24000 (3%) -> 750
    const dayHigh = await calculateSalary(
      { id: "d2", total_hours: 12, shift_type: "DAY" },
      scheme,
      { total_revenue: 25000 },
    );
    expect(dayHigh.breakdown.bonuses[0].amount).toBe(750);
    expect(dayHigh.breakdown.bonuses[0].met_threshold_label).toBe("День · Ступень 2");
  });

  it("splits per-shift progressive_percent thresholds by DAY/NIGHT", async () => {
    const scheme = {
      ...baseScheme,
      bonuses: [
        {
          name: "Бар",
          type: "progressive_percent",
          source: "Bar",
          reward_type: "PERCENT",
          split_by_shift_type: true,
          day_thresholds: [{ from: 1500, percent: 10 }],
          night_thresholds: [{ from: 2000, percent: 12 }],
        },
      ],
    };

    const dayRes = await calculateSalary(
      { id: "d1", total_hours: 12, shift_type: "DAY" },
      scheme,
      { Bar: 1800 },
    );
    const nightRes = await calculateSalary(
      { id: "n1", total_hours: 12, shift_type: "NIGHT" },
      scheme,
      { Bar: 1800 },
    );

    expect(dayRes.breakdown.bonuses[0].amount).toBe(180);
    expect(nightRes.breakdown.bonuses).toHaveLength(0);
  });
});
