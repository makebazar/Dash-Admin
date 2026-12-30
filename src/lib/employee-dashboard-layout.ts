export const DASHBOARD_GRID_COLS = 12;
export const DASHBOARD_ROW_HEIGHT = 44;
export const DASHBOARD_GRID_MARGIN: [number, number] = [14, 14];

export const NON_REMOVABLE_WIDGET_IDS = new Set<string>(["rework", "expiration"]);

export interface DashboardGridItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  hidden: boolean;
}

export interface DashboardWidgetSpec {
  id: string;
  label: string;
  removable: boolean;
  defaultW: number;
  defaultH: number;
  minW: number;
  minH: number;
  maxW?: number;
  maxH?: number;
}

export function isWidgetRemovable(id: string): boolean {
  return !NON_REMOVABLE_WIDGET_IDS.has(id);
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function toSafeInt(val: unknown, fallback: number): number {
  const n = Math.round(Number(val));
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Packs widget specs cleanly into a 12-column 2D grid without overlaps.
 */
export function buildDefaultGridLayout(
  specs: DashboardWidgetSpec[],
  cols: number = DASHBOARD_GRID_COLS,
): DashboardGridItem[] {
  const items: DashboardGridItem[] = [];
  let cursorX = 0;
  let cursorY = 0;
  let rowMaxH = 0;

  for (const spec of specs) {
    const w = clamp(spec.defaultW, spec.minW, Math.min(spec.maxW ?? cols, cols));
    const h = clamp(spec.defaultH, spec.minH, spec.maxH ?? 24);

    if (cursorX + w > cols) {
      cursorX = 0;
      cursorY += rowMaxH;
      rowMaxH = 0;
    }

    items.push({
      id: spec.id,
      x: cursorX,
      y: cursorY,
      w,
      h,
      hidden: false,
    });

    cursorX += w;
    rowMaxH = Math.max(rowMaxH, h);
    if (cursorX >= cols) {
      cursorX = 0;
      cursorY += rowMaxH;
      rowMaxH = 0;
    }
  }

  return items;
}

/**
 * Server-side trust-boundary sanitizer for persisted 2D dashboard layouts.
 * Drops malformed or legacy 1D entries and enforces hidden=false for critical widgets.
 */
export function sanitizeGridLayout(
  saved: unknown,
  cols: number = DASHBOARD_GRID_COLS,
): DashboardGridItem[] {
  if (!Array.isArray(saved)) return [];
  const seen = new Set<string>();
  const result: DashboardGridItem[] = [];

  for (const raw of saved) {
    if (!raw || typeof raw !== "object") continue;
    const obj = raw as Record<string, unknown>;
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    if (!id || id.length > 120 || seen.has(id)) continue;

    // Must have explicit numeric 2D coordinates (ignores legacy 1D { id, size, hidden })
    if (
      typeof obj.w !== "number" ||
      typeof obj.h !== "number" ||
      typeof obj.x !== "number" ||
      typeof obj.y !== "number"
    ) {
      continue;
    }

    const w = clamp(toSafeInt(obj.w, 6), 2, cols);
    const h = clamp(toSafeInt(obj.h, 3), 2, 24);
    const x = clamp(toSafeInt(obj.x, 0), 0, Math.max(0, cols - w));
    const y = Math.max(0, toSafeInt(obj.y, 0));

    result.push({
      id,
      x,
      y,
      w,
      h,
      hidden: isWidgetRemovable(id) ? Boolean(obj.hidden) : false,
    });
    seen.add(id);
  }

  return result;
}

/**
 * Merges saved 2D layout items with the current dynamic widget specs.
 * Preserves inactive saved widgets (e.g. signage when shift is closed) so their positions aren't lost,
 * clamps active widgets to their spec min/max bounds, and places newly introduced widgets cleanly.
 */
export function mergeGridLayout(
  saved: unknown,
  specs: DashboardWidgetSpec[],
  cols: number = DASHBOARD_GRID_COLS,
): DashboardGridItem[] {
  const sanitized = sanitizeGridLayout(saved, cols);
  if (sanitized.length === 0) {
    return buildDefaultGridLayout(specs, cols);
  }

  const specMap = new Map(specs.map((s) => [s.id, s]));
  const result: DashboardGridItem[] = [];
  const seen = new Set<string>();

  for (const item of sanitized) {
    const spec = specMap.get(item.id);
    if (spec) {
      const w = clamp(item.w, spec.minW, Math.min(spec.maxW ?? cols, cols));
      const h = clamp(item.h, spec.minH, spec.maxH ?? 24);
      const x = clamp(item.x, 0, Math.max(0, cols - w));
      result.push({
        id: item.id,
        x,
        y: item.y,
        w,
        h,
        hidden: spec.removable ? item.hidden : false,
      });
    } else {
      // Keep inactive widget's saved position for when it becomes available again
      result.push(item);
    }
    seen.add(item.id);
  }

  // Place missing specs cleanly: critical alerts at y=0 (shifted), others appended below
  const missingSpecs = specs.filter((s) => !seen.has(s.id));
  if (missingSpecs.length > 0) {
    const maxBottom = result.reduce(
      (max, item) => (item.hidden ? max : Math.max(max, item.y + item.h)),
      0,
    );
    const packedMissing = buildDefaultGridLayout(missingSpecs, cols);
    for (const m of packedMissing) {
      const spec = specMap.get(m.id);
      if (spec && !spec.removable) {
        result.unshift({ ...m, y: 0, hidden: false });
      } else {
        result.push({ ...m, y: m.y + maxBottom });
      }
    }
  }

  return result;
}

/**
 * Applies react-grid-layout drag/resize coordinate updates onto the full layout array
 * while preserving hidden or currently inactive items.
 */
export function applyRglLayout(
  current: DashboardGridItem[],
  rglItems: ReadonlyArray<{ i: string; x: number; y: number; w: number; h: number }>,
  cols: number = DASHBOARD_GRID_COLS,
): DashboardGridItem[] {
  const byId = new Map(rglItems.map((it) => [it.i, it]));
  return current.map((item) => {
    const updated = byId.get(item.id);
    if (!updated) return item;
    const w = clamp(Math.round(updated.w), 2, cols);
    const h = clamp(Math.round(updated.h), 2, 24);
    const x = clamp(Math.round(updated.x), 0, Math.max(0, cols - w));
    const y = Math.max(0, Math.round(updated.y));
    return { ...item, x, y, w, h };
  });
}

export function setGridItemHidden(
  layout: DashboardGridItem[],
  id: string,
  hidden: boolean,
): DashboardGridItem[] {
  if (hidden && !isWidgetRemovable(id)) return layout;
  return layout.map((item) => (item.id === id ? { ...item, hidden } : item));
}

export function sortItemsForMobile(items: DashboardGridItem[]): DashboardGridItem[] {
  return [...items].sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
}

export function stepMoveGridItem(
  layout: DashboardGridItem[],
  id: string,
  direction: "up" | "down",
  visibleIds: Set<string>,
): DashboardGridItem[] {
  const visible = sortItemsForMobile(
    layout.filter((item) => !item.hidden && visibleIds.has(item.id)),
  );
  const idx = visible.findIndex((item) => item.id === id);
  if (idx === -1) return layout;

  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= visible.length) return layout;

  const currentItem = visible[idx];
  const neighborItem = visible[targetIdx];

  return layout.map((item) => {
    if (item.id === currentItem.id) {
      return { ...item, x: neighborItem.x, y: neighborItem.y };
    }
    if (item.id === neighborItem.id) {
      return { ...item, x: currentItem.x, y: currentItem.y };
    }
    return item;
  });
}
