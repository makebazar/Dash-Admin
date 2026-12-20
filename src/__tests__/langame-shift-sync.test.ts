import { describe, it, expect } from "vitest";
import { extractLangameShiftValues } from "@/lib/langame-shift-sync";

describe("extractLangameShiftValues", () => {
  it("extracts exact shift metrics and expense items from LANGAME archive", () => {
    const sampleArchive = {
      total_revenue: 30565,
      nal: 22865,
      income_nal: 22865,
      beznal: 7700,
      income_beznal: 7700,
      online_payments: { total: 4208, items: [{ name: "AlfaBank СБП", sum: 4208 }] },
      food: { total: 4290, items: new Array(12).fill({ sum: 100 }) },
      balance_refills: { total: 26275, items: new Array(33).fill({ sum: 100 }) },
      services: { total: 0, items: [] },
      other_incomes: { total: 0, items: [] },
      expenses: {
        total: 2740,
        items: [
          { name: "Расход", sum: 1090, comment: "еда" },
          { name: "Расход", sum: 500, comment: "рентал" },
          { name: "Расход", sum: 150, comment: "кассовая лента" },
          { name: "Расход", sum: 1000, comment: "Стас" },
        ],
      },
      incass: { total: 20125, items: [] },
      refunds_nal: 100,
      refunds_beznal: 200,
      withdraw_sum: 12228,
      accrued_bonus: 350,
      withdraw_bonus: 2520,
      start_sum: 0,
      end_sum: 2960,
    };

    const values = extractLangameShiftValues(sampleArchive);
    expect(values.nal).toBe(22865);
    expect(values.beznal).toBe(7700);
    expect(values["online_payments.total"]).toBe(4208);
    expect(values["food.total"]).toBe(4290);
    expect(values["balance_refills.total"]).toBe(26275);
    expect(values.total_revenue).toBe(30565);
    expect(values.total_with_online).toBe(34773);
    expect(values["expenses.total"]).toBe(2740);
    expect(values["expenses.items"]).toEqual([
      { amount: "1090", comment: "еда" },
      { amount: "500", comment: "рентал" },
      { amount: "150", comment: "кассовая лента" },
      { amount: "1000", comment: "Стас" },
    ]);
    expect(values["incass.total"]).toBe(20125);
    expect(values.refunds_total).toBe(300);
    expect(values.receipts_count).toBe(45);
  });
});
