import { describe, expect, it } from "vitest";
import {
  DEFAULT_EMPLOYEE_LAYOUT,
  mergeDashboardLayout,
  reorderWidgets,
  setWidgetHidden,
  setWidgetSize,
  stepMoveVisibleWidget,
  type EmployeeWidgetId,
} from "../employee-dashboard-layout";

describe("employee-dashboard-layout", () => {
  it("falls back to defaults on invalid saved input", () => {
    expect(mergeDashboardLayout(null)).toEqual(DEFAULT_EMPLOYEE_LAYOUT);
    expect(mergeDashboardLayout("broken")).toEqual(DEFAULT_EMPLOYEE_LAYOUT);
    expect(mergeDashboardLayout({})).toEqual(DEFAULT_EMPLOYEE_LAYOUT);
  });

  it("merges saved order, sanitizes invalid sizes/unknown ids, and appends missing defaults", () => {
    const merged = mergeDashboardLayout([
      { id: "salary", size: "half", hidden: false },
      { id: "shift", size: "compact", hidden: true }, // compact is not allowed for shift -> falls back to default wide
      { id: "rework", size: "half", hidden: true }, // critical widget cannot be hidden -> forced false
      { id: "unknown_widget", size: "full", hidden: false },
      { id: "salary", size: "full", hidden: true }, // duplicate ignored
    ]);

    // Missing non-removable default ('expiration') is inserted at top
    expect(merged[0]).toEqual({ id: "expiration", size: "full", hidden: false });
    expect(merged[1]).toEqual({ id: "salary", size: "half", hidden: false });
    expect(merged[2]).toEqual({ id: "shift", size: "wide", hidden: true });
    expect(merged[3]).toEqual({ id: "rework", size: "half", hidden: false });
    expect(merged.map((w) => w.id)).toHaveLength(DEFAULT_EMPLOYEE_LAYOUT.length);
    expect(merged.some((w) => (w.id as string) === "unknown_widget")).toBe(false);
  });

  it("resizes only within allowed sizes", () => {
    const resized = setWidgetSize(DEFAULT_EMPLOYEE_LAYOUT, "salary", "full");
    expect(resized.find((w) => w.id === "salary")?.size).toBe("full");

    // Critical widgets can be resized within their allowed sizes
    const resizedCritical = setWidgetSize(DEFAULT_EMPLOYEE_LAYOUT, "expiration", "half");
    expect(resizedCritical.find((w) => w.id === "expiration")?.size).toBe("half");

    // 'compact' is not allowed for 'goals'
    const unchanged = setWidgetSize(DEFAULT_EMPLOYEE_LAYOUT, "goals", "compact");
    expect(unchanged).toBe(DEFAULT_EMPLOYEE_LAYOUT);
  });

  it("hides and restores regular widgets, but blocks hiding critical widgets", () => {
    const hidden = setWidgetHidden(DEFAULT_EMPLOYEE_LAYOUT, "promo", true);
    expect(hidden.find((w) => w.id === "promo")?.hidden).toBe(true);

    const restored = setWidgetHidden(hidden, "promo", false);
    expect(restored.find((w) => w.id === "promo")?.hidden).toBe(false);

    // Critical widgets cannot be hidden
    expect(setWidgetHidden(DEFAULT_EMPLOYEE_LAYOUT, "rework", true)).toBe(DEFAULT_EMPLOYEE_LAYOUT);
    expect(setWidgetHidden(DEFAULT_EMPLOYEE_LAYOUT, "expiration", true)).toBe(DEFAULT_EMPLOYEE_LAYOUT);
  });

  it("reorders widgets via drag-and-drop including critical widgets", () => {
    const next = reorderWidgets(DEFAULT_EMPLOYEE_LAYOUT, "expiration", "goals");
    const ids = next.map((w) => w.id);
    expect(ids.indexOf("expiration")).toBeGreaterThan(ids.indexOf("shift"));
  });

  it("step-moves widgets skipping hidden or unavailable widgets", () => {
    const withHidden = setWidgetHidden(DEFAULT_EMPLOYEE_LAYOUT, "salary", true);
    const available = new Set<EmployeeWidgetId>(["shift", "salary", "goals", "signage"]);

    // Visible order: shift, goals, signage -> moving signage up swaps it before goals
    const movedUp = stepMoveVisibleWidget(withHidden, "signage", "up", available);
    const visibleIds = movedUp
      .filter((w) => !w.hidden && available.has(w.id))
      .map((w) => w.id);
    expect(visibleIds).toEqual(["shift", "signage", "goals"]);

    // Moving first visible widget up is a no-op
    expect(stepMoveVisibleWidget(movedUp, "shift", "up", available)).toBe(movedUp);
  });
});
