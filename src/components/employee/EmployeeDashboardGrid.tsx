"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import GridLayout, { type Layout } from "react-grid-layout";
import { cn } from "@/lib/utils";
import {
  DASHBOARD_GRID_COLS,
  DASHBOARD_GRID_MARGIN,
  DASHBOARD_ROW_HEIGHT,
  sortItemsForMobile,
  type DashboardGridItem,
  type DashboardWidgetSpec,
} from "@/lib/employee-dashboard-layout";
import "./dashboard-grid.css";

interface EmployeeDashboardGridProps {
  items: DashboardGridItem[];
  specMap: Map<string, DashboardWidgetSpec>;
  isEditing: boolean;
  onLayoutCommit: (
    nextRglItems: ReadonlyArray<{ i: string; x: number; y: number; w: number; h: number }>,
  ) => void;
  onRemove: (id: string) => void;
  onMoveMobile: (id: string, direction: "up" | "down") => void;
  renderWidget: (id: string, size: { w: number; h: number }) => ReactNode;
}

export function EmployeeDashboardGrid({
  items,
  specMap,
  isEditing,
  onLayoutCommit,
  onRemove,
  onMoveMobile,
  renderWidget,
}: EmployeeDashboardGridProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [liveSizes, setLiveSizes] = useState<Record<string, { w: number; h: number }>>({});

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setContainerWidth(Math.floor(rect.width));
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isDesktop = containerWidth >= 768;

  const rglLayout: Layout[] = useMemo(
    () =>
      items.map((item) => {
        const spec = specMap.get(item.id);
        return {
          i: item.id,
          x: item.x,
          y: item.y,
          w: item.w,
          h: item.h,
          minW: spec?.minW ?? 2,
          minH: spec?.minH ?? 2,
          maxW: spec?.maxW ?? DASHBOARD_GRID_COLS,
          maxH: spec?.maxH ?? 20,
        };
      }),
    [items, specMap],
  );

  const mobileItems = useMemo(() => sortItemsForMobile(items), [items]);

  const handleResize = (
    _layout: Layout[],
    _oldItem: Layout,
    newItem: Layout,
  ) => {
    setLiveSizes((prev) => {
      const curr = prev[newItem.i];
      if (curr && curr.w === newItem.w && curr.h === newItem.h) return prev;
      return { ...prev, [newItem.i]: { w: newItem.w, h: newItem.h } };
    });
  };

  const handleCommit = (nextLayout: Layout[]) => {
    setLiveSizes({});
    onLayoutCommit(nextLayout);
  };

  return (
    <div ref={containerRef} className="w-full min-h-[120px]">
      {containerWidth === 0 ? null : isDesktop ? (
        <GridLayout
          className={cn("employee-rgl", isEditing && "is-editing")}
          layout={rglLayout}
          cols={DASHBOARD_GRID_COLS}
          rowHeight={DASHBOARD_ROW_HEIGHT}
          width={containerWidth}
          margin={DASHBOARD_GRID_MARGIN}
          containerPadding={[0, 0]}
          isDraggable={isEditing}
          isResizable={isEditing}
          resizeHandles={["e", "s", "se"]}
          draggableCancel=".employee-widget-no-drag,button,a,input,select,textarea"
          compactType="vertical"
          preventCollision={false}
          useCSSTransforms
          onResize={handleResize}
          onResizeStop={handleCommit}
          onDragStop={handleCommit}
        >
          {items.map((item) => {
            const spec = specMap.get(item.id);
            const liveSize = liveSizes[item.id] ?? { w: item.w, h: item.h };
            const removable = spec?.removable !== false;

            return (
              <div
                key={item.id}
                className={cn(
                  "h-full w-full min-w-0",
                  isEditing && "cursor-grab active:cursor-grabbing select-none",
                )}
              >
                <div
                  className={cn(
                    "h-full w-full min-w-0",
                    isEditing &&
                      "flex flex-col rounded-2xl ring-1 ring-white/15 bg-white/[0.02] overflow-hidden",
                  )}
                >
                  {isEditing && (
                    <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.04] px-3 py-1.5 select-none shrink-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] text-zinc-400 shrink-0">
                          ⋮⋮
                        </span>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-200 truncate">
                          {spec?.label || item.id}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-500 tabular-nums shrink-0">
                          {liveSize.w}×{liveSize.h}
                        </span>
                      </div>

                      {removable ? (
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={() => onRemove(item.id)}
                          className="employee-widget-no-drag rounded-md border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 transition-colors shrink-0 cursor-pointer"
                        >
                          Убрать
                        </button>
                      ) : (
                        <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-zinc-500 shrink-0">
                          Обязательный
                        </span>
                      )}
                    </div>
                  )}

                  <div
                    className={cn(
                      "min-h-0 flex-1 h-full",
                      isEditing && "p-1.5 pointer-events-none select-none",
                    )}
                  >
                    {renderWidget(item.id, liveSize)}
                  </div>
                </div>
              </div>
            );
          })}
        </GridLayout>
      ) : (
        /* Mobile single-column stack preserving (y, x) visual order */
        <div className="space-y-3.5">
          {mobileItems.map((item, idx) => {
            const spec = specMap.get(item.id);
            const removable = spec?.removable !== false;
            const mobileSize = { w: 6, h: Math.max(item.h, 4) };

            if (!isEditing) {
              return (
                <div key={item.id} className="min-w-0">
                  {renderWidget(item.id, mobileSize)}
                </div>
              );
            }

            return (
              <div
                key={item.id}
                className="min-w-0 rounded-2xl ring-1 ring-white/15 bg-white/[0.02] overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-white/[0.04] px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveMobile(item.id, "up")}
                        className="h-6 w-6 rounded-md border border-white/[0.08] bg-white/[0.03] text-[11px] text-zinc-300 disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === mobileItems.length - 1}
                        onClick={() => onMoveMobile(item.id, "down")}
                        className="h-6 w-6 rounded-md border border-white/[0.08] bg-white/[0.03] text-[11px] text-zinc-300 disabled:opacity-30"
                      >
                        ↓
                      </button>
                    </div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-200 truncate">
                      {spec?.label || item.id}
                    </span>
                  </div>

                  {removable ? (
                    <button
                      type="button"
                      onClick={() => onRemove(item.id)}
                      className="rounded-md border border-rose-500/25 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300 shrink-0"
                    >
                      Убрать
                    </button>
                  ) : (
                    <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 shrink-0">
                      Обязательный
                    </span>
                  )}
                </div>

                <div className="p-2">{renderWidget(item.id, mobileSize)}</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
