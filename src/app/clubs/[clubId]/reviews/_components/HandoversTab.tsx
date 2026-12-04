"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, PillTabs } from "@/components/layout/PageShell";
import { cn } from "@/lib/utils";
import type {
  HandoverDiscrepancyItem,
  UseHandoversReturn,
} from "../_hooks/useHandovers";

interface HandoversTabProps extends UseHandoversReturn {
  clubId: string;
}

function formatDateTime(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatMonthLabel(monthStr: string) {
  const [yearStr, monthNum] = monthStr.split("-");
  const date = new Date(Number(yearStr), Number(monthNum) - 1);
  const label = date.toLocaleString("ru-RU", {
    month: "long",
    year: "numeric",
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function formatMoney(amount: number) {
  return `${Math.round(amount).toLocaleString("ru-RU")} ₽`;
}

function getStatusBadge(status: string, hasDiscrepancy: boolean) {
  if (status === "COMPLETE") {
    if (hasDiscrepancy) {
      return (
        <Badge
          variant="outline"
          className="border-amber-200 bg-amber-50 text-amber-700 font-medium"
        >
          С расхождениями
        </Badge>
      );
    }
    return (
      <Badge
        variant="outline"
        className="border-slate-200 bg-slate-50 text-slate-700 font-medium"
      >
        Сдал чисто
      </Badge>
    );
  }
  if (status === "OPEN_ONLY") {
    return (
      <Badge
        variant="outline"
        className="border-slate-200 bg-slate-50 text-slate-700 font-medium"
      >
        Смена в работе
      </Badge>
    );
  }
  if (status === "CLOSE_ONLY") {
    return (
      <Badge
        variant="outline"
        className="border-rose-200 bg-rose-50 text-rose-700 font-medium"
      >
        Сдал без приёмки
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="border-slate-200 bg-slate-50 text-slate-500 font-medium"
    >
      Не завершена
    </Badge>
  );
}

function getResolutionLabel(type: "SALARY_DEDUCTION" | "LOSS" | "NO_DEDUCTION") {
  if (type === "SALARY_DEDUCTION") return "Удержание с ЗП";
  if (type === "LOSS") return "Списано на убыток";
  return "Без списания";
}

export function HandoversTab({
  clubId,
  overview,
  isLoading,
  handoversTab,
  setHandoversTab,
  filterMonth,
  navigateMonth,
  activeShifts,
  historyShifts,
  refreshOverview,
  selectedShiftId,
  shiftDetails,
  isDetailsLoading,
  detailsError,
  isSavingResolution,
  openShiftReview,
  closeShiftReview,
  resolveDiscrepancy,
  unresolveDiscrepancy,
}: HandoversTabProps) {
  const displayedShifts =
    handoversTab === "active" ? activeShifts : historyShifts;

  // Inline resolution editor inside the shift modal
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [resolutionType, setResolutionType] = useState<
    "SALARY_DEDUCTION" | "LOSS" | "NO_DEDUCTION"
  >("SALARY_DEDUCTION");
  const [amountInput, setAmountInput] = useState("");
  const [noteInput, setNoteInput] = useState("");

  const startResolve = (
    item: HandoverDiscrepancyItem,
    type: "SALARY_DEDUCTION" | "LOSS" | "NO_DEDUCTION",
  ) => {
    const maxAmount = Number(
      (
        Math.abs(Number(item.difference_quantity || 0)) *
        Number(item.selling_price || 0)
      ).toFixed(2),
    );
    setEditingKey(`${item.warehouse_id}-${item.product_id}`);
    setResolutionType(type);
    setAmountInput(String(maxAmount));
    setNoteInput("");
  };

  const cancelResolve = () => {
    setEditingKey(null);
    setAmountInput("");
    setNoteInput("");
  };

  const submitResolve = async (item: HandoverDiscrepancyItem) => {
    const maxAmount = Number(
      (
        Math.abs(Number(item.difference_quantity || 0)) *
        Number(item.selling_price || 0)
      ).toFixed(2),
    );
    let parsedAmount: number | undefined;
    if (resolutionType === "SALARY_DEDUCTION") {
      parsedAmount = Number(amountInput);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        alert("Укажите корректную сумму удержания");
        return;
      }
      if (parsedAmount > maxAmount) {
        alert("Сумма удержания не может превышать полную стоимость недостачи");
        return;
      }
    }

    const ok = await resolveDiscrepancy({
      warehouse_id: item.warehouse_id,
      product_id: item.product_id,
      resolution_type: resolutionType,
      amount: parsedAmount,
      note: noteInput.trim() || undefined,
    });
    if (ok) {
      cancelResolve();
    }
  };

  const activeCountInWork =
    overview?.recent_shifts.filter((s) => s.status === "OPEN_ONLY").length ?? 0;
  const discrepancyCount = overview?.summary.discrepancy_shifts_count ?? 0;

  return (
    <div className="space-y-6">
      <PillTabs
        items={[
          {
            value: "active",
            label: "Ожидают решения",
            count: activeShifts.length > 0 ? activeShifts.length : undefined,
          },
          { value: "history", label: "История" },
        ]}
        value={handoversTab}
        onChange={(v) => setHandoversTab(v as "active" | "history")}
      />

      {/* Filters */}
      <div className="mb-6 flex flex-col gap-4 border-b border-slate-100 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center justify-between rounded-xl bg-white border border-slate-200 px-2 h-10 w-[230px]">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900"
                onClick={() => navigateMonth("prev")}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-slate-400 shrink-0" />
                <span className="text-sm font-medium text-slate-700 truncate">
                  {formatMonthLabel(filterMonth)}
                </span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-900"
                onClick={() => navigateMonth("next")}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <div className="flex items-center gap-4 text-xs text-slate-500 px-1">
              <span>
                С расхождениями:{" "}
                <strong className="text-slate-900">{discrepancyCount}</strong>
              </span>
              <span>
                В работе:{" "}
                <strong className="text-slate-900">{activeCountInWork}</strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
            <div className="text-sm font-medium text-slate-500">
              Показано:{" "}
              <span className="text-slate-900">{displayedShifts.length}</span>{" "}
              смен
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={refreshOverview}
              disabled={isLoading}
              className="h-9 w-9 rounded-xl hover:bg-slate-100 text-slate-500 hover:text-slate-900 shrink-0"
            >
              <RotateCcw
                className={cn("h-4 w-4", isLoading && "animate-spin")}
              />
            </Button>
          </div>
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
        </div>
      ) : displayedShifts.length === 0 ? (
        <EmptyState
          title={
            handoversTab === "active"
              ? "Все передачи склада разобраны"
              : "Нет записей за выбранный месяц"
          }
          description={
            handoversTab === "active"
              ? "Смен с нерешёнными расхождениями или нарушенным циклом сдачи нет."
              : "Попробуйте переключить месяц в фильтре выше."
          }
        />
      ) : (
        <div className="space-y-3">
          {displayedShifts.map((shift) => {
            const hasDiscrepancy = shift.discrepancy_items_count > 0;
            const acceptedFrom = shift.accepted_from_employee_name || "—";
            const handedOverTo =
              shift.handed_over_to_employee_name ||
              (shift.status === "OPEN_ONLY" || shift.status === "PARTIAL"
                ? "Смена идёт"
                : "—");

            return (
              <div
                key={shift.shift_id}
                className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 transition-colors hover:border-slate-300"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-base font-semibold text-slate-900">
                      {shift.employee_name}
                    </span>
                    {getStatusBadge(shift.status, hasDiscrepancy)}
                    {shift.unresolved_discrepancy_count > 0 && (
                      <Badge className="bg-slate-900 text-white hover:bg-slate-900">
                        Нерешено: {shift.unresolved_discrepancy_count}
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>Смена: {formatDateTime(shift.check_in)}</span>
                    <span>
                      Принял от:{" "}
                      <strong className="font-medium text-slate-700">
                        {acceptedFrom}
                      </strong>
                    </span>
                    <span>
                      Передал:{" "}
                      <strong className="font-medium text-slate-700">
                        {handedOverTo}
                      </strong>
                    </span>
                  </div>

                  {hasDiscrepancy ? (
                    <p className="text-xs font-medium text-rose-600">
                      Расхождения: {shift.discrepancy_items_count} поз. (
                      {shift.discrepancy_total_abs} шт)
                    </p>
                  ) : shift.status === "CLOSE_ONLY" ? (
                    <p className="text-xs font-medium text-amber-600">
                      Смена сдана без фиксации приёмки в начале смены
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant={
                      shift.unresolved_discrepancy_count > 0 ||
                      shift.status === "CLOSE_ONLY"
                        ? "default"
                        : "outline"
                    }
                    size="sm"
                    onClick={() => openShiftReview(shift.shift_id)}
                    className={cn(
                      "rounded-xl",
                      shift.unresolved_discrepancy_count > 0 ||
                        shift.status === "CLOSE_ONLY"
                        ? "bg-slate-900 text-white hover:bg-slate-800"
                        : "border-slate-200 text-slate-700 hover:bg-slate-50",
                    )}
                  >
                    {shift.unresolved_discrepancy_count > 0
                      ? "Принять решение"
                      : "Детали"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Handover Review & Resolution Dialog */}
      <Dialog
        open={Boolean(selectedShiftId)}
        onOpenChange={(open) => {
          if (!open) {
            cancelResolve();
            closeShiftReview();
          }
        }}
      >
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
              <div>
                <DialogTitle className="text-lg font-semibold text-slate-900">
                  {shiftDetails?.shift.employee_name || "Передача склада"}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 mt-1">
                  {shiftDetails
                    ? `Смена: ${formatDateTime(shiftDetails.shift.check_in)}${
                        shiftDetails.handover_source
                          ?.accepted_from_employee_name
                          ? ` · Принял от: ${shiftDetails.handover_source.accepted_from_employee_name}`
                          : ""
                      }`
                    : "Загрузка детализации расхождений…"}
                </DialogDescription>
              </div>

              {selectedShiftId && (
                <Link
                  href={`/clubs/${clubId}/inventory/handovers/${selectedShiftId}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                >
                  Полный отчёт
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </DialogHeader>

          {isDetailsLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </div>
          ) : detailsError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              {detailsError}
            </div>
          ) : !shiftDetails ||
            shiftDetails.shift_zone_discrepancies.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <CheckCircle2 className="h-8 w-8 text-slate-400 mb-2" />
              <p className="text-sm font-medium text-slate-900">
                Расхождений по товарам не зафиксировано
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Вы можете открыть полный отчёт, чтобы просмотреть совпавшие
                позиции.
              </p>
            </div>
          ) : (
            <div className="space-y-3 mt-2">
              {shiftDetails.shift_zone_discrepancies.map((item) => {
                const rowKey = `${item.warehouse_id}-${item.product_id}`;
                const diff = Number(item.difference_quantity || 0);
                const isShortage = diff < 0;
                const maxLossAmount =
                  Math.abs(diff) * Number(item.selling_price || 0);
                const isEditingThis = editingKey === rowKey;

                return (
                  <div
                    key={rowKey}
                    className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant="outline"
                            className="border-slate-200 bg-slate-50 text-slate-700 text-[11px]"
                          >
                            {item.shift_zone_label} · {item.warehouse_name}
                          </Badge>
                          <span className="text-sm font-semibold text-slate-900">
                            {item.product_name}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          Приёмка:{" "}
                          <strong className="text-slate-700">
                            {item.opening_counted_quantity ?? "—"}
                          </strong>{" "}
                          · Ожидалось:{" "}
                          <strong className="text-slate-700">
                            {item.expected_closing_quantity ?? "—"}
                          </strong>{" "}
                          · Факт:{" "}
                          <strong className="text-slate-700">
                            {item.actual_closing_quantity ?? "—"}
                          </strong>
                        </p>
                        {item.explanation && (
                          <p className="text-xs text-slate-500">
                            {item.explanation}
                          </p>
                        )}
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <div
                          className={cn(
                            "text-sm font-bold tabular-nums",
                            isShortage ? "text-rose-600" : "text-emerald-600",
                          )}
                        >
                          {diff > 0 ? `+${diff}` : diff} шт
                        </div>
                        {isShortage && maxLossAmount > 0 && (
                          <div className="text-xs text-slate-500 tabular-nums">
                            {formatMoney(maxLossAmount)}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Resolution status or decision controls */}
                    {item.resolution ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs">
                        <div className="space-y-0.5">
                          <span className="font-semibold text-slate-900">
                            {getResolutionLabel(item.resolution.resolution_type)}
                            {item.resolution.resolution_type ===
                              "SALARY_DEDUCTION" &&
                              ` · ${formatMoney(item.resolution.resolution_amount)}`}
                          </span>
                          {item.resolution.notes && (
                            <p className="text-slate-500">
                              {item.resolution.notes}
                            </p>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isSavingResolution}
                          onClick={() =>
                            unresolveDiscrepancy(
                              item.warehouse_id,
                              item.product_id,
                            )
                          }
                          className="h-7 px-2.5 text-xs text-slate-600 hover:text-slate-900"
                        >
                          Отменить
                        </Button>
                      </div>
                    ) : isShortage ? (
                      isEditingThis ? (
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-3">
                          <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                            <span>{getResolutionLabel(resolutionType)}</span>
                            <button
                              type="button"
                              onClick={cancelResolve}
                              className="text-slate-500 hover:text-slate-900"
                            >
                              Отмена
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {resolutionType === "SALARY_DEDUCTION" && (
                              <div>
                                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                  Сумма удержания (макс.{" "}
                                  {formatMoney(maxLossAmount)})
                                </label>
                                <Input
                                  type="number"
                                  min={1}
                                  max={maxLossAmount}
                                  step="1"
                                  value={amountInput}
                                  onChange={(e) =>
                                    setAmountInput(e.target.value)
                                  }
                                  className="h-9 bg-white rounded-lg text-sm"
                                />
                              </div>
                            )}
                            <div
                              className={cn(
                                resolutionType !== "SALARY_DEDUCTION" &&
                                  "sm:col-span-2",
                              )}
                            >
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Комментарий (необязательно)
                              </label>
                              <Input
                                value={noteInput}
                                onChange={(e) => setNoteInput(e.target.value)}
                                placeholder="Причина или пояснение…"
                                className="h-9 bg-white rounded-lg text-sm"
                              />
                            </div>
                          </div>

                          <div className="flex justify-end">
                            <Button
                              type="button"
                              size="sm"
                              disabled={isSavingResolution}
                              onClick={() => submitResolve(item)}
                              className="bg-slate-900 text-white hover:bg-slate-800 rounded-lg h-8 px-4 text-xs"
                            >
                              {isSavingResolution
                                ? "Сохранение…"
                                : "Подтвердить решение"}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              startResolve(item, "SALARY_DEDUCTION")
                            }
                            className="h-8 rounded-lg border-slate-200 text-xs font-medium text-slate-900 hover:bg-slate-50"
                          >
                            Удержать с ЗП
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => startResolve(item, "LOSS")}
                            className="h-8 rounded-lg border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Списать на убыток
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => startResolve(item, "NO_DEDUCTION")}
                            className="h-8 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900"
                          >
                            Без списания
                          </Button>
                        </div>
                      )
                    ) : (
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <AlertTriangle className="h-3.5 w-3.5 text-slate-400" />
                        Излишек по товару — решение не требуется
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
