import { describe, expect, it } from "vitest";
import {
  applyRglLayout,
  buildDefaultGridLayout,
  mergeGridLayout,
  sanitizeGridLayout,
  setGridItemHidden,
  sortItemsForMobile,
  stepMoveGridItem,
  type DashboardWidgetSpec,
} from "../employee-dashboard-layout";

const SAMPLE_SPECS: DashboardWidgetSpec[] = [
  { id: "rework", label: "Доработка", removable: false, defaultW: 12, defaultH: 2, minW: 3, minH: 2 },
  { id: "expiration", label: "Контроль свежести", removable: false, defaultW: 12, defaultH: 3, minW: 3, minH: 2 },
  { id: "shift", label: "Смена", removable: true, defaultW: 7, defaultH: 6, minW: 3, minH: 3 },
  { id: "salary", label: "Зарплата", removable: true, defaultW: 5, defaultH: 6, minW: 3, minH: 2 },
  { id: "kpi_shift:bar", label: "Бар", removable: true, defaultW: 6, defaultH: 5, minW: 3, minH: 2 },
  { id: "kpi_period:rev", label: "Выручка", removable: true, defaultW: 6, defaultH: 5, minW: 3, minH: 2 },
];

describe("employee-dashboard-layout (2D grid)", () => {
  it("packs default specs cleanly into 12 columns without overlap", () => {
    const layout = buildDefaultGridLayout(SAMPLE_SPECS);
    const shift = layout.find((i) => i.id === "shift")!;
    const salary = layout.find((i) => i.id === "salary")!;
    expect(shift.x).toBe(0);
    expect(salary.x).toBe(7);
    expect(shift.y).toBe(salary.y);

    const bar = layout.find((i) => i.id === "kpi_shift:bar")!;
    const rev = layout.find((i) => i.id === "kpi_period:rev")!;
    expect(bar.x).toBe(0);
    expect(rev.x).toBe(6);
    expect(bar.y).toBe(rev.y);
  });

  it("sanitizes 2D layouts, ignores legacy 1D entries, and forces hidden=false on critical widgets", () => {
    // Legacy 1D payload is dropped cleanly
    expect(sanitizeGridLayout([{ id: "shift", size: "wide", hidden: false }])).toEqual([]);

    const sanitized = sanitizeGridLayout([
      { id: "rework", x: 0, y: 0, w: 12, h: 2, hidden: true },
      { id: "shift", x: 20, y: -5, w: 99, h: 1, hidden: false },
      { id: "kpi_shift:bar", x: 0, y: 4, w: 3, h: 2, hidden: true },
    ]);

    expect(sanitized.find((i) => i.id === "rework")?.hidden).toBe(false);
    expect(sanitized.find((i) => i.id === "shift")).toEqual({
      id: "shift",
      x: 0,
      y: 0,
      w: 12,
      h: 2,
      hidden: false,
    });
    expect(sanitized.find((i) => i.id === "kpi_shift:bar")?.hidden).toBe(true);
  });

  it("merges saved layout with dynamic KPI specs, preserves inactive items, and clamps bounds", () => {
    const merged = mergeGridLayout(
      [
        { id: "shift", x: 0, y: 0, w: 2, h: 2, hidden: false }, // below minW=3, minH=3 -> clamped
        { id: "signage", x: 0, y: 10, w: 6, h: 5, hidden: false }, // inactive right now -> preserved
      ],
      SAMPLE_SPECS,
    );

    expect(merged.find((i) => i.id === "shift")).toMatchObject({ w: 3, h: 3 });
    expect(merged.find((i) => i.id === "signage")).toMatchObject({ w: 6, h: 5 });
    expect(merged.some((i) => i.id === "kpi_shift:bar")).toBe(true);
    expect(merged.find((i) => i.id === "rework")?.hidden).toBe(false);
  });

  it("blocks hiding critical widgets while allowing regular and KPI widgets to be hidden", () => {
    const base = buildDefaultGridLayout(SAMPLE_SPECS);
    expect(setGridItemHidden(base, "rework", true)).toBe(base);
    expect(setGridItemHidden(base, "expiration", true)).toBe(base);

    const hidden = setGridItemHidden(base, "kpi_shift:bar", true);
    expect(hidden.find((i) => i.id === "kpi_shift:bar")?.hidden).toBe(true);
  });

  it("applies react-grid-layout drag/resize updates while preserving hidden items", () => {
    const base = setGridItemHidden(buildDefaultGridLayout(SAMPLE_SPECS), "salary", true);
    const updated = applyRglLayout(base, [
      { i: "kpi_shift:bar", x: 9, y: 0, w: 3, h: 2 },
    ]);

    expect(updated.find((i) => i.id === "kpi_shift:bar")).toEqual({
      id: "kpi_shift:bar",
      x: 9,
      y: 0,
      w: 3,
      h: 2,
      hidden: false,
    });
    expect(updated.find((i) => i.id === "salary")?.hidden).toBe(true);
  });

  it("step-moves visible items on mobile in visual (y, x) order", () => {
    const base = buildDefaultGridLayout(SAMPLE_SPECS);
    const visibleIds = new Set(["shift", "salary", "kpi_shift:bar"]);
    const moved = stepMoveGridItem(base, "kpi_shift:bar", "up", visibleIds);
    const ordered = sortItemsForMobile(moved.filter((i) => visibleIds.has(i.id))).map((i) => i.id);
    expect(ordered).toEqual(["shift", "kpi_shift:bar", "salary"]);
  });
});
