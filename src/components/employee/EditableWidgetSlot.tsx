"use client";

import type { ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import {
  EMPLOYEE_WIDGET_META,
  WIDGET_SIZE_LABELS,
  WIDGET_SIZE_SPAN_CLASS,
  isWidgetRemovable,
  type EmployeeWidgetConfig,
  type EmployeeWidgetId,
  type EmployeeWidgetSize,
} from "@/lib/employee-dashboard-layout";

interface EditableWidgetSlotProps {
  config: EmployeeWidgetConfig;
  isEditing: boolean;
  visuallyHidden?: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onResize: (id: EmployeeWidgetId, size: EmployeeWidgetSize) => void;
  onRemove: (id: EmployeeWidgetId) => void;
  onMove: (id: EmployeeWidgetId, direction: "up" | "down") => void;
  children: ReactNode;
}

export function EditableWidgetSlot({
  config,
  isEditing,
  visuallyHidden = false,
  canMoveUp,
  canMoveDown,
  onResize,
  onRemove,
  onMove,
  children,
}: EditableWidgetSlotProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: config.id, disabled: !isEditing });

  const meta = EMPLOYEE_WIDGET_META[config.id];
  const removable = isWidgetRemovable(config.id);
  const spanClass = WIDGET_SIZE_SPAN_CLASS[config.size];

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  if (!isEditing) {
    return (
      <div className={cn("min-w-0", spanClass, visuallyHidden && "hidden")}>
        {children}
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "min-w-0 rounded-2xl ring-1 ring-white/15 bg-white/[0.02] transition-shadow",
        spanClass,
        isDragging && "z-30 opacity-80 ring-white/40 shadow-2xl",
      )}
    >
      {/* Minimal typographic edit toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.03] px-3.5 py-2 rounded-t-2xl">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            {...attributes}
            {...listeners}
            title="Перетащить виджет"
            className="cursor-grab active:cursor-grabbing touch-none rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[11px] font-mono text-zinc-400 hover:text-white select-none shrink-0"
          >
            ⋮⋮
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!canMoveUp}
              onClick={() => onMove(config.id, "up")}
              title="Выше"
              className="h-6 w-6 rounded-md border border-white/[0.08] bg-white/[0.03] text-[11px] text-zinc-300 hover:bg-white/[0.08] hover:text-white disabled:opacity-30"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              onClick={() => onMove(config.id, "down")}
              title="Ниже"
              className="h-6 w-6 rounded-md border border-white/[0.08] bg-white/[0.03] text-[11px] text-zinc-300 hover:bg-white/[0.08] hover:text-white disabled:opacity-30"
            >
              ↓
            </button>
          </div>

          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300 truncate">
            {meta.label}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Desktop width switcher */}
          <div className="hidden lg:inline-flex items-center rounded-lg border border-white/[0.08] bg-black/30 p-0.5 text-[10px] font-semibold">
            {meta.allowedSizes.map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => onResize(config.id, sz)}
                className={cn(
                  "rounded-md px-2 py-0.5 transition-colors tabular-nums",
                  config.size === sz
                    ? "bg-white text-black"
                    : "text-zinc-400 hover:text-white",
                )}
              >
                {WIDGET_SIZE_LABELS[sz]}
              </button>
            ))}
          </div>

          {removable ? (
            <button
              type="button"
              onClick={() => onRemove(config.id)}
              className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 transition-colors"
            >
              Убрать
            </button>
          ) : (
            <span className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Обязательный
            </span>
          )}
        </div>
      </div>

      <div className="p-2">{children}</div>
    </div>
  );
}
