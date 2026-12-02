import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Moon,
  Sun,
  ArrowUpDown,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Shift } from "../_types";
import {
  formatDate,
  formatTime,
  formatMoney,
  getMetricValue,
  isWeekendDate,
} from "../_utils";

interface ShiftsDesktopTableProps {
  sortedShifts: Shift[];
  activeColumns: string[];
  clubTimezone: string;
  hasReceiptsCount: boolean;
  reportFields: any[];
  calculateShiftTotalIncome: (s: Shift) => number;
  onRowClick: (shift: Shift) => void;
  onSort: (column: string) => void;
}

export function ShiftsDesktopTable({
  sortedShifts,
  activeColumns,
  clubTimezone,
  hasReceiptsCount,
  reportFields,
  calculateShiftTotalIncome,
  onRowClick,
  onSort,
}: ShiftsDesktopTableProps) {
  // Drag & Wheel Horizontal Scroll Hooks
  const containerRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const scrollTrackRef = useRef<HTMLDivElement>(null);
  const scrollThumbRef = useRef<HTMLDivElement>(null);
  const thumbDragRef = useRef<{ startX: number; startScrollLeft: number } | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const dragStartRef = useRef({ x: 0, scrollLeft: 0, hasMoved: false });
  const draggedRef = useRef(false);

  // UI Navigation Scroll State
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);

  const syncScrollMetrics = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const { scrollLeft, scrollWidth, clientWidth } = container;
    const maxScroll = Math.max(0, scrollWidth - clientWidth);
    setHasOverflow(maxScroll > 2);
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(scrollLeft < maxScroll - 4);

    const track = scrollTrackRef.current;
    const thumb = scrollThumbRef.current;
    if (track && thumb && maxScroll > 0) {
      const trackWidth = track.clientWidth;
      const thumbWidth = Math.max(40, Math.round((clientWidth / scrollWidth) * trackWidth));
      const maxThumbOffset = Math.max(0, trackWidth - thumbWidth);
      const offset = (scrollLeft / maxScroll) * maxThumbOffset;
      thumb.style.width = `${thumbWidth}px`;
      thumb.style.transform = `translate3d(${offset}px, 0, 0)`;
    }
  }, []);

  const scrollTable = (direction: "left" | "right") => {
    const container = containerRef.current;
    if (!container) return;
    const amount = Math.max(220, container.clientWidth * 0.45);
    container.scrollBy({
      left: direction === "left" ? -amount : amount,
      behavior: "smooth",
    });
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      if (container.scrollWidth > container.clientWidth && e.deltaY !== 0) {
        e.preventDefault();
        container.scrollLeft += e.deltaY;
      }
    };

    const handleScroll = () => {
      if (scrollRafRef.current !== null) return;
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        syncScrollMetrics();
      });
    };

    container.addEventListener("wheel", handleWheel, { passive: false });
    container.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", syncScrollMetrics);

    const resizeObserver = new ResizeObserver(syncScrollMetrics);
    resizeObserver.observe(container);
    if (tableRef.current) resizeObserver.observe(tableRef.current);
    const rafId = requestAnimationFrame(syncScrollMetrics);

    return () => {
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
      cancelAnimationFrame(rafId);
      container.removeEventListener("wheel", handleWheel);
      container.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", syncScrollMetrics);
      resizeObserver.disconnect();
    };
  }, [sortedShifts, activeColumns, syncScrollMetrics]);

  const handleThumbMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const container = containerRef.current;
    const track = scrollTrackRef.current;
    const thumb = scrollThumbRef.current;
    if (!container || !track || !thumb) return;

    thumbDragRef.current = { startX: e.clientX, startScrollLeft: container.scrollLeft };

    const handleMove = (moveEvent: MouseEvent) => {
      const drag = thumbDragRef.current;
      if (!drag) return;
      const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
      const maxThumbOffset = Math.max(1, track.clientWidth - thumb.clientWidth);
      const dx = moveEvent.clientX - drag.startX;
      container.scrollLeft = drag.startScrollLeft + (dx / maxThumbOffset) * maxScroll;
    };

    const handleUp = () => {
      thumbDragRef.current = null;
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
    };

    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === scrollThumbRef.current) return;
    const container = containerRef.current;
    const track = scrollTrackRef.current;
    if (!container || !track) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    container.scrollTo({ left: ratio * maxScroll, behavior: "smooth" });
  };

  // Mouse drag-to-scroll handlers
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const container = containerRef.current;
    if (!container) return;

    dragStartRef.current = {
      x: e.clientX,
      scrollLeft: container.scrollLeft,
      hasMoved: false,
    };
    container.setAttribute("data-dragging", "true");
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container || container.getAttribute("data-dragging") !== "true") return;

    e.preventDefault();

    const start = dragStartRef.current;
    const dx = e.clientX - start.x;

    if (Math.abs(dx) > 5) {
      start.hasMoved = true;
      draggedRef.current = true;
    }

    container.scrollLeft = start.scrollLeft - dx * 1.2;
  };

  const handleMouseUpOrLeave = () => {
    const container = containerRef.current;
    if (!container) return;
    container.removeAttribute("data-dragging");
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (draggedRef.current) {
      e.stopPropagation();
      e.preventDefault();
      draggedRef.current = false;
    }
  };

  const getStatusBadge = (shift: Shift) => {
    if (!shift.check_out) {
      return (
        <Badge className="bg-yellow-500/10 text-yellow-500 border-yellow-500/20">
          Активна
        </Badge>
      );
    }
    if (shift.status === "VERIFIED") {
      if (shift.has_owner_corrections) {
        return (
          <Badge
            className="bg-orange-500/10 text-orange-500 border-orange-500/20"
            aria-label="Подтверждена, есть правки"
            title="Подтверждена, есть правки"
          >
            <AlertTriangle className="mr-1 h-3.5 w-3.5" />
            Подтверждена
          </Badge>
        );
      }
      return (
        <Badge className="bg-green-500/10 text-green-500 border-green-500/20">
          ✓ Подтверждена
        </Badge>
      );
    }
    const hasDiscrepancy = shift.report_data?.has_discrepancies === true;
    if (hasDiscrepancy) {
      return (
        <Badge className="bg-rose-500/10 text-rose-500 border-rose-500/20" title="В кассе обнаружены расхождения!">
          <AlertTriangle className="mr-1 h-3.5 w-3.5" />
          Закрыта
        </Badge>
      );
    }
    return (
      <Badge className="bg-blue-500/10 text-blue-500 border-blue-500/20">
        Закрыта
      </Badge>
    );
  };

  return (
    <div className="hidden md:block bg-white rounded-2xl border border-slate-200 relative group">
      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUpOrLeave}
        onMouseLeave={handleMouseUpOrLeave}
        onClickCapture={handleClickCapture}
        className="overflow-x-auto rounded-2xl select-none cursor-grab active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <table ref={tableRef} className="w-full caption-bottom text-sm">
          <TableHeader className="bg-slate-50 border-b border-slate-200">
            <TableRow className="hover:bg-transparent">
              {activeColumns.map((colKey: string) => {
                switch (colKey) {
                  case "check_in":
                    return (
                      <TableHead
                        key="check_in"
                        className="h-11 px-3 cursor-pointer select-none text-xs uppercase tracking-wider text-slate-400 font-semibold whitespace-nowrap"
                        onClick={() => onSort("check_in")}
                      >
                        <div className="flex items-center gap-1.5">
                          Дата <ArrowUpDown className="h-3 w-3 opacity-60" />
                        </div>
                      </TableHead>
                    );
                  case "shift_type":
                    return (
                      <TableHead
                        key="shift_type"
                        className="h-11 px-3 text-xs uppercase tracking-wider text-slate-400 font-semibold whitespace-nowrap"
                      >
                        Смена
                      </TableHead>
                    );
                  case "employee_name":
                    return (
                      <TableHead
                        key="employee_name"
                        className="h-11 px-3 cursor-pointer select-none text-xs uppercase tracking-wider text-slate-400 font-semibold whitespace-nowrap"
                        onClick={() => onSort("employee_name")}
                      >
                        <div className="flex items-center gap-1.5">
                          Сотрудник <ArrowUpDown className="h-3 w-3 opacity-60" />
                        </div>
                      </TableHead>
                    );
                  case "total_income":
                    return (
                      <TableHead
                        key="total_income"
                        className="h-11 px-3 text-right cursor-pointer select-none text-xs uppercase tracking-wider text-slate-400 font-semibold whitespace-nowrap"
                        onClick={() => onSort("total_income")}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          Выручка <ArrowUpDown className="h-3 w-3 opacity-60" />
                        </div>
                      </TableHead>
                    );
                  case "cash_income":
                    return (
                      <TableHead
                        key="cash_income"
                        className="h-11 px-3 text-right text-xs uppercase tracking-wider text-slate-400 font-semibold whitespace-nowrap"
                      >
                        Наличные
                      </TableHead>
                    );
                  case "card_income":
                    return (
                      <TableHead
                        key="card_income"
                        className="h-11 px-3 text-right text-xs uppercase tracking-wider text-slate-400 font-semibold whitespace-nowrap"
                      >
                        Безнал
                      </TableHead>
                    );
                  case "expenses":
                    return (
                      <TableHead
                        key="expenses"
                        className="h-11 px-3 text-right text-xs uppercase tracking-wider text-slate-400 font-semibold whitespace-nowrap"
                      >
                        Расходы
                      </TableHead>
                    );
                  case "average_check":
                    return (
                      <TableHead
                        key="average_check"
                        className="h-11 px-3 text-right text-xs uppercase tracking-wider text-slate-400 font-semibold whitespace-nowrap"
                      >
                        Средний чек
                      </TableHead>
                    );
                  case "status":
                    return (
                      <TableHead
                        key="status"
                        className="h-11 px-3 text-right text-xs uppercase tracking-wider text-slate-400 font-semibold whitespace-nowrap"
                      >
                        Статус
                      </TableHead>
                    );
                  default: {
                    const field = reportFields.find((f) => f.metric_key === colKey);
                    if (!field) return null;
                    return (
                      <TableHead
                        key={field.metric_key}
                        className="h-11 px-3 text-right text-xs uppercase tracking-wider text-slate-400 font-semibold whitespace-nowrap min-w-24 max-w-36 truncate"
                        title={field.custom_label || field.label || field.metric_key}
                      >
                        {field.custom_label || field.label || field.metric_key}
                      </TableHead>
                    );
                  }
                }
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedShifts.map((shift) => {
              const isWeekend = isWeekendDate(shift.check_in, clubTimezone);
              return (
                <TableRow
                  key={shift.id}
                  className={cn(
                    "hover:bg-slate-50 cursor-pointer transition-colors border-b border-slate-100 last:border-0",
                    isWeekend && "bg-rose-50/30",
                  )}
                  onClick={() => onRowClick(shift)}
                >
                  {activeColumns.map((colKey: string) => {
                    switch (colKey) {
                      case "check_in":
                        return (
                          <TableCell key="check_in" className="py-3 px-3 whitespace-nowrap">
                            <div
                              className={cn(
                                "font-medium",
                                isWeekend ? "text-rose-600" : "text-slate-900",
                              )}
                            >
                              {formatDate(shift.check_in, clubTimezone)}
                            </div>
                            <div
                              className={cn(
                                "text-xs mt-0.5",
                                isWeekend ? "text-rose-500" : "text-slate-500",
                              )}
                            >
                              {formatTime(shift.check_in, clubTimezone)} —{" "}
                              {shift.check_out ? formatTime(shift.check_out, clubTimezone) : "..."}
                            </div>
                          </TableCell>
                        );
                      case "shift_type":
                        return (
                          <TableCell key="shift_type" className="py-3 px-3 whitespace-nowrap">
                            {(() => {
                              const hours = Number(shift.total_hours) || 0;
                              const isSutki = hours >= 20;
                              const isLongShift = !isSutki && hours >= 13;

                              return (
                                <div className="flex items-center gap-2">
                                  {shift.shift_type === "NIGHT" ? (
                                    <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-blue-50 text-blue-700 text-xs font-medium">
                                      <Moon className="h-3 w-3" /> Ночь
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-orange-50 text-orange-700 text-xs font-medium">
                                      <Sun className="h-3 w-3" /> День
                                    </span>
                                  )}
                                  {isSutki && (
                                    <Badge
                                      variant="secondary"
                                      className="bg-violet-100 text-violet-700 border border-violet-200 h-5 px-2 text-[10px]"
                                    >
                                      Сутки
                                    </Badge>
                                  )}
                                  {!isSutki && isLongShift && (
                                    <Badge
                                      variant="secondary"
                                      className="bg-slate-100 text-slate-700 border border-slate-200 h-5 px-2 text-[10px]"
                                    >
                                      Длинная смена
                                    </Badge>
                                  )}
                                </div>
                              );
                            })()}
                          </TableCell>
                        );
                      case "employee_name":
                        return (
                          <TableCell
                            key="employee_name"
                            className="py-3 px-3 whitespace-nowrap font-medium text-slate-900"
                          >
                            <div>{shift.employee_name || "Неизвестно"}</div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {shift.total_hours ? `${Number(shift.total_hours).toFixed(1)} ч` : "-"}
                            </div>
                            {shift.report_mode === "NO_REPORT" && (
                              <div className="mt-1">
                                <Badge
                                  variant="secondary"
                                  className="bg-zinc-800 text-zinc-200 border border-zinc-700 h-5 px-2 text-[10px]"
                                >
                                  {shift.actor_role_name_snapshot || "Без отчёта"}
                                </Badge>
                              </div>
                            )}
                          </TableCell>
                        );
                      case "total_income":
                        return (
                          <TableCell key="total_income" className="py-3 px-3 text-right whitespace-nowrap">
                            {shift.report_mode === "NO_REPORT" ? (
                              <span className="font-bold text-slate-400 tabular-nums text-base">
                                —
                              </span>
                            ) : (
                              <span className="font-bold text-emerald-600 tabular-nums text-base">
                                {formatMoney(calculateShiftTotalIncome(shift))}
                              </span>
                            )}
                          </TableCell>
                        );
                      case "cash_income":
                        return (
                          <TableCell
                            key="cash_income"
                            className="py-3 px-3 text-right font-medium text-slate-600 tabular-nums whitespace-nowrap"
                          >
                            {shift.report_mode === "NO_REPORT"
                              ? "-"
                              : formatMoney(getMetricValue(shift, "cash_income"))}
                          </TableCell>
                        );
                      case "card_income":
                        return (
                          <TableCell
                            key="card_income"
                            className="py-3 px-3 text-right font-medium text-slate-600 tabular-nums whitespace-nowrap"
                          >
                            {shift.report_mode === "NO_REPORT"
                              ? "-"
                              : formatMoney(getMetricValue(shift, "card_income"))}
                          </TableCell>
                        );
                      case "expenses":
                        return (
                          <TableCell
                            key="expenses"
                            className="py-3 px-3 text-right font-medium text-rose-600 tabular-nums whitespace-nowrap"
                          >
                            {shift.report_mode === "NO_REPORT"
                              ? "-"
                              : formatMoney(getMetricValue(shift, "expenses"))}
                          </TableCell>
                        );
                      case "average_check":
                        return (
                          <TableCell
                            key="average_check"
                            className="py-3 px-3 text-right font-medium text-slate-900 tabular-nums whitespace-nowrap"
                          >
                            {shift.report_mode === "NO_REPORT" ? (
                              "—"
                            ) : (
                              (() => {
                                const totalRevenue = calculateShiftTotalIncome(shift);
                                const receiptsCount = Number(
                                  shift.report_data?.receipts_count || 0,
                                );
                                return receiptsCount > 0
                                  ? formatMoney(totalRevenue / receiptsCount)
                                  : "—";
                              })()
                            )}
                          </TableCell>
                        );
                      case "status":
                        return (
                          <TableCell key="status" className="py-3 px-3 text-right whitespace-nowrap">
                            {getStatusBadge(shift)}
                          </TableCell>
                        );
                      default: {
                        const field = reportFields.find((f) => f.metric_key === colKey);
                        if (!field) return null;
                        return (
                          <TableCell
                            key={field.metric_key}
                            className="py-3 px-3 text-right text-slate-500 tabular-nums whitespace-nowrap"
                          >
                            {shift.report_mode === "NO_REPORT"
                              ? "-"
                              : shift.report_data &&
                                  shift.report_data[field.metric_key] !== undefined
                                ? field.field_type === "OTHER" ||
                                  field.metric_key === "receipts_count"
                                  ? getMetricValue(shift, field.metric_key).toLocaleString()
                                  : formatMoney(getMetricValue(shift, field.metric_key))
                                : "-"}
                          </TableCell>
                        );
                      }
                    }
                  })}
                </TableRow>
              );
            })}
          </TableBody>
        </table>
      </div>

      {/* UI Horizontal Scrollbar (sticky so always visible while table is in view) */}
      {hasOverflow && (
        <div className="sticky bottom-2 z-20 mx-4 mb-2 flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/95 backdrop-blur-sm px-2 py-1">
          <button
            type="button"
            disabled={!canScrollLeft}
            onClick={() => scrollTable("left")}
            aria-label="Прокрутить таблицу влево"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30 disabled:pointer-events-none"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <div
            ref={scrollTrackRef}
            onClick={handleTrackClick}
            className="relative h-1.5 flex-1 cursor-pointer rounded-full bg-slate-100"
          >
            <div
              ref={scrollThumbRef}
              onMouseDown={handleThumbMouseDown}
              className="absolute left-0 top-0 h-full cursor-grab rounded-full bg-slate-300 transition-colors hover:bg-slate-500 active:cursor-grabbing active:bg-slate-700"
            />
          </div>
          <button
            type="button"
            disabled={!canScrollRight}
            onClick={() => scrollTable("right")}
            aria-label="Прокрутить таблицу вправо"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30 disabled:pointer-events-none"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
