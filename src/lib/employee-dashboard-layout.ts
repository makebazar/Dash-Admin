export type EmployeeWidgetId =
  | "rework"
  | "expiration"
  | "shift"
  | "salary"
  | "goals"
  | "assignments"
  | "tasks_fallback"
  | "signage"
  | "promo"
  | "equipment_transfer"
  | "restock";

export type EmployeeWidgetSize = "compact" | "half" | "wide" | "full";

export interface EmployeeWidgetConfig {
  id: EmployeeWidgetId;
  size: EmployeeWidgetSize;
  hidden: boolean;
}

export const EMPLOYEE_WIDGET_META: Record<
  EmployeeWidgetId,
  { label: string; allowedSizes: EmployeeWidgetSize[]; removable?: boolean }
> = {
  rework: { label: "Доработка", allowedSizes: ["half", "wide", "full"], removable: false },
  expiration: { label: "Контроль свежести", allowedSizes: ["half", "wide", "full"], removable: false },
  shift: { label: "Смена", allowedSizes: ["half", "wide", "full"] },
  salary: { label: "Зарплата", allowedSizes: ["compact", "half", "wide", "full"] },
  goals: { label: "Цели и бонусы", allowedSizes: ["half", "wide", "full"] },
  assignments: { label: "Поручения", allowedSizes: ["compact", "half", "wide", "full"] },
  tasks_fallback: { label: "Обслуживание на смену", allowedSizes: ["compact", "half", "wide", "full"] },
  signage: { label: "Экраны и слайды", allowedSizes: ["compact", "half", "wide", "full"] },
  promo: { label: "Лояльность и промо", allowedSizes: ["compact", "half", "wide", "full"] },
  equipment_transfer: { label: "Оборудование к приёмке", allowedSizes: ["half", "wide", "full"] },
  restock: { label: "Пополнение склада", allowedSizes: ["half", "wide", "full"] },
};

export const WIDGET_SIZE_LABELS: Record<EmployeeWidgetSize, string> = {
  compact: "⅓",
  half: "½",
  wide: "⅔",
  full: "100%",
};

export const WIDGET_SIZE_SPAN_CLASS: Record<EmployeeWidgetSize, string> = {
  compact: "lg:col-span-4",
  half: "lg:col-span-6",
  wide: "lg:col-span-8",
  full: "lg:col-span-12",
};

export const DEFAULT_EMPLOYEE_LAYOUT: EmployeeWidgetConfig[] = [
  { id: "rework", size: "full", hidden: false },
  { id: "expiration", size: "full", hidden: false },
  { id: "shift", size: "wide", hidden: false },
  { id: "salary", size: "compact", hidden: false },
  { id: "goals", size: "full", hidden: false },
  { id: "assignments", size: "half", hidden: false },
  { id: "tasks_fallback", size: "half", hidden: false },
  { id: "signage", size: "half", hidden: false },
  { id: "promo", size: "half", hidden: false },
  { id: "equipment_transfer", size: "full", hidden: false },
  { id: "restock", size: "full", hidden: false },
];

const VALID_SIZES = new Set<EmployeeWidgetSize>(["compact", "half", "wide", "full"]);

export function isWidgetRemovable(id: EmployeeWidgetId): boolean {
  return EMPLOYEE_WIDGET_META[id]?.removable !== false;
}

export function mergeDashboardLayout(
  saved: unknown,
  defaults: EmployeeWidgetConfig[] = DEFAULT_EMPLOYEE_LAYOUT,
): EmployeeWidgetConfig[] {
  if (!Array.isArray(saved)) {
    return defaults.map((d) => ({ ...d }));
  }

  const defaultMap = new Map(defaults.map((d) => [d.id, d]));
  const seen = new Set<EmployeeWidgetId>();
  const result: EmployeeWidgetConfig[] = [];

  for (const raw of saved) {
    if (!raw || typeof raw !== "object") continue;
    const id = (raw as any).id as EmployeeWidgetId;
    const def = defaultMap.get(id);
    if (!def || seen.has(id)) continue;

    const rawSize = (raw as any).size as EmployeeWidgetSize;
    const allowed = EMPLOYEE_WIDGET_META[id].allowedSizes;
    const size =
      VALID_SIZES.has(rawSize) && allowed.includes(rawSize) ? rawSize : def.size;

    result.push({
      id,
      size,
      hidden: isWidgetRemovable(id) ? Boolean((raw as any).hidden) : false,
    });
    seen.add(id);
  }

  // Insert newly introduced non-removable defaults at the top, others at the end
  const missingTop: EmployeeWidgetConfig[] = [];
  const missingBottom: EmployeeWidgetConfig[] = [];
  for (const def of defaults) {
    if (!seen.has(def.id)) {
      if (!isWidgetRemovable(def.id)) {
        missingTop.push({ ...def, hidden: false });
      } else {
        missingBottom.push({ ...def });
      }
    }
  }

  return [...missingTop, ...result, ...missingBottom];
}

export function setWidgetSize(
  layout: EmployeeWidgetConfig[],
  id: EmployeeWidgetId,
  size: EmployeeWidgetSize,
): EmployeeWidgetConfig[] {
  const allowed = EMPLOYEE_WIDGET_META[id]?.allowedSizes || [];
  if (!allowed.includes(size)) return layout;
  return layout.map((w) => (w.id === id ? { ...w, size } : w));
}

export function setWidgetHidden(
  layout: EmployeeWidgetConfig[],
  id: EmployeeWidgetId,
  hidden: boolean,
): EmployeeWidgetConfig[] {
  if (hidden && !isWidgetRemovable(id)) return layout;
  return layout.map((w) => (w.id === id ? { ...w, hidden } : w));
}

export function reorderWidgets(
  layout: EmployeeWidgetConfig[],
  activeId: EmployeeWidgetId,
  overId: EmployeeWidgetId,
): EmployeeWidgetConfig[] {
  const oldIndex = layout.findIndex((w) => w.id === activeId);
  const newIndex = layout.findIndex((w) => w.id === overId);
  if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return layout;

  const next = [...layout];
  const [moved] = next.splice(oldIndex, 1);
  next.splice(newIndex, 0, moved);
  return next;
}

export function stepMoveVisibleWidget(
  layout: EmployeeWidgetConfig[],
  id: EmployeeWidgetId,
  direction: "up" | "down",
  availableIds: Set<EmployeeWidgetId>,
): EmployeeWidgetConfig[] {
  const visibleIndices = layout
    .map((w, idx) => (!w.hidden && availableIds.has(w.id) ? idx : -1))
    .filter((idx) => idx !== -1);

  const currentIdx = layout.findIndex((w) => w.id === id);
  const posInVisible = visibleIndices.indexOf(currentIdx);
  if (posInVisible === -1) return layout;

  const targetPos = direction === "up" ? posInVisible - 1 : posInVisible + 1;
  if (targetPos < 0 || targetPos >= visibleIndices.length) return layout;

  const targetIdx = visibleIndices[targetPos];
  const next = [...layout];
  const [moved] = next.splice(currentIdx, 1);
  next.splice(targetIdx, 0, moved);
  return next;
}
