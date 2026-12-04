import { describe, expect, it } from "vitest";
import { formatShiftClosePushBody } from "@/lib/push-notifications";
import {
  computeLowStockTransition,
  formatLowStockChatMessage,
  formatLowStockPushBody,
} from "@/lib/low-stock-alerts";

describe("formatShiftClosePushBody", () => {
  it("renders all configured INCOME, EXPENSE, and OTHER template fields", () => {
    const body = formatShiftClosePushBody({
      employeeName: "Алексей",
      reportMode: "FULL_REPORT",
      fields: [
        { metric_key: "cash_income", custom_label: "Касса Бар", field_type: "INCOME" },
        { metric_key: "card_income", custom_label: "Терминал", field_type: "INCOME" },
        { metric_key: "sbp_income", custom_label: "СБП", field_type: "INCOME" },
        { metric_key: "expenses_cash", custom_label: "Расходы", field_type: "EXPENSE_LIST" },
        { metric_key: "checks_count", custom_label: "Чеков", field_type: "OTHER" },
        { metric_key: "shift_comment", custom_label: "Комментарий", field_type: "OTHER" },
      ],
      reportData: {
        cash_income: 12000,
        card_income: 25000,
        sbp_income: 8200,
        expenses_cash: [
          { amount: 1000, comment: "Вода" },
          { amount: 500, comment: "Лёд" },
        ],
        checks_count: 42,
        shift_comment: "Смена прошла спокойно",
      },
    });

    expect(body).toContain("Алексей");
    expect(body).toContain("45");
    expect(body).toContain("200");
    expect(body).toContain("Касса Бар");
    expect(body).toContain("Терминал");
    expect(body).toContain("СБП");
    expect(body).toContain("Расходы");
    expect(body).toContain("500");
    expect(body).toContain("Чеков 42");
    expect(body).not.toContain("Смена прошла спокойно");
  });

  it("handles NO_REPORT mode cleanly without zero revenue", () => {
    const body = formatShiftClosePushBody({
      employeeName: "Мария",
      reportMode: "NO_REPORT",
      fields: [],
      reportData: {},
    });
    expect(body).toBe("Мария закрыл(а) смену");
  });

  it("falls back to cash/card/expenses when club has no active template", () => {
    const body = formatShiftClosePushBody({
      employeeName: "Иван",
      fields: [],
      reportData: {},
      cashIncomeFallback: 3000,
      cardIncomeFallback: 7000,
      expensesFallback: 500,
    });
    expect(body).toContain("Выручка 10");
    expect(body).toContain("Нал 3");
    expect(body).toContain("Безнал 7");
    expect(body).toContain("Расходы 500 ₽");
  });
});

describe("computeLowStockTransition (anti-spam state machine)", () => {
  it("fires once on threshold crossing, stays silent on further drops, fires once on zero, and resets after restock", () => {
    // Above threshold -> silent
    expect(
      computeLowStockTransition({ totalStock: 10, threshold: 5, enabled: true, prevState: null }),
    ).toEqual({ nextState: null, notifyKind: null });

    // Crosses threshold -> fires "low"
    expect(
      computeLowStockTransition({ totalStock: 5, threshold: 5, enabled: true, prevState: null }),
    ).toEqual({ nextState: "low", notifyKind: "low" });

    // Drops further 5 -> 4 -> 1 -> silent
    expect(
      computeLowStockTransition({ totalStock: 4, threshold: 5, enabled: true, prevState: "low" }),
    ).toEqual({ nextState: "low", notifyKind: null });
    expect(
      computeLowStockTransition({ totalStock: 1, threshold: 5, enabled: true, prevState: "low" }),
    ).toEqual({ nextState: "low", notifyKind: null });

    // Hits 0 -> fires "zero"
    expect(
      computeLowStockTransition({ totalStock: 0, threshold: 5, enabled: true, prevState: "low" }),
    ).toEqual({ nextState: "zero", notifyKind: "zero" });

    // Stays at 0 -> silent
    expect(
      computeLowStockTransition({ totalStock: 0, threshold: 5, enabled: true, prevState: "zero" }),
    ).toEqual({ nextState: "zero", notifyKind: null });

    // Partial restock still <= threshold -> moves to "low" without spam
    expect(
      computeLowStockTransition({ totalStock: 3, threshold: 5, enabled: true, prevState: "zero" }),
    ).toEqual({ nextState: "low", notifyKind: null });

    // Full restock above threshold -> resets to null silently
    expect(
      computeLowStockTransition({ totalStock: 12, threshold: 5, enabled: true, prevState: "low" }),
    ).toEqual({ nextState: null, notifyKind: null });

    // Next drop after restock -> fires "low" again
    expect(
      computeLowStockTransition({ totalStock: 5, threshold: 5, enabled: true, prevState: null }),
    ).toEqual({ nextState: "low", notifyKind: "low" });
  });

  it("fires zero immediately if stock drops straight from above threshold to 0", () => {
    expect(
      computeLowStockTransition({ totalStock: 0, threshold: 5, enabled: true, prevState: null }),
    ).toEqual({ nextState: "zero", notifyKind: "zero" });
  });

  it("resets state silently when alert is disabled or threshold is 0", () => {
    expect(
      computeLowStockTransition({ totalStock: 2, threshold: 5, enabled: false, prevState: "low" }),
    ).toEqual({ nextState: null, notifyKind: null });
    expect(
      computeLowStockTransition({ totalStock: 2, threshold: 0, enabled: true, prevState: "low" }),
    ).toEqual({ nextState: null, notifyKind: null });
  });
});

describe("low-stock chat & push formatting", () => {
  it("formats single item and consolidated batch messages", () => {
    const singleLow = formatLowStockChatMessage([
      { productId: 1, name: "Кола 0.5", totalStock: 4, threshold: 5, kind: "low" },
    ]);
    expect(singleLow).toContain("Заканчивается товар");
    expect(singleLow).toContain("Кола 0.5");
    expect(singleLow).toContain("4 шт.");

    const batch = formatLowStockChatMessage([
      { productId: 1, name: "Кола 0.5", totalStock: 0, threshold: 5, kind: "zero" },
      { productId: 2, name: "Вода 0.5", totalStock: 3, threshold: 5, kind: "low" },
    ]);
    expect(batch).toContain("Низкий остаток товаров (2 поз.)");
    expect(batch).toContain("Кола 0.5");
    expect(batch).toContain("Вода 0.5");

    const pushBatch = formatLowStockPushBody([
      { productId: 1, name: "Кола 0.5", totalStock: 0, threshold: 5, kind: "zero" },
      { productId: 2, name: "Вода 0.5", totalStock: 3, threshold: 5, kind: "low" },
    ]);
    expect(pushBatch).toContain("Заканчивается 2 поз.");
  });
});
