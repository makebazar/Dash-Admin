"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  getExpiringProducts,
  writeOffExpiredBatches,
} from "@/app/clubs/[clubId]/inventory/actions/expiration";
import type {
  ExpirationSummary,
  ExpiringBatchItem,
} from "@/app/clubs/[clubId]/inventory/actions/expiration";
import { useUiDialogs } from "@/app/clubs/[clubId]/inventory/_components/useUiDialogs";
import { cn } from "@/lib/utils";

function formatDateOnly(dateStr: string): string {
  const [y, m, d] = dateStr.split("T")[0].split("-");
  if (y && m && d) return `${d}.${m}.${y}`;
  return new Date(dateStr).toLocaleDateString("ru-RU");
}

function formatExpiringSoonLabel(item: ExpiringBatchItem): string {
  const dateStr = formatDateOnly(item.expiration_date);
  if (item.days_until_expiration === 0) {
    return `Истекает сегодня (${dateStr})`;
  }
  return `Годен до ${dateStr} (осталось ${item.days_until_expiration} дн.)`;
}

interface EmployeeExpirationWidgetProps {
  clubId: string;
  userId: string;
  activeShiftId?: string;
  onSuccess?: () => void;
  onHasItemsChange?: (hasItems: boolean) => void;
  showEmptyPlaceholder?: boolean;
}

export function EmployeeExpirationWidget({
  clubId,
  userId,
  activeShiftId,
  onSuccess,
  onHasItemsChange,
  showEmptyPlaceholder = false,
}: EmployeeExpirationWidgetProps) {
  const { showMessage, confirmAction, Dialogs } = useUiDialogs();
  const [data, setData] = useState<ExpirationSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const loadData = async () => {
    try {
      const res = await getExpiringProducts(clubId, 3);
      setData(res);
      const hasAny =
        Boolean(res) && (res.expired_count > 0 || res.expiring_soon_count > 0);
      onHasItemsChange?.(hasAny);
    } catch (err) {
      console.error("Error loading expiring products:", err);
      onHasItemsChange?.(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [clubId]);

  const hasExpired = Boolean(data && data.expired_count > 0);
  const hasExpiringSoon = Boolean(data && data.expiring_soon_count > 0);

  if (loading || !data || (!hasExpired && !hasExpiringSoon)) {
    if (showEmptyPlaceholder) {
      return (
        <div className="rounded-2xl border border-dashed border-white/[0.1] bg-[#111113] px-5 py-4">
          <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            Контроль свежести
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Сейчас просроченных и истекающих товаров нет. Блок появится здесь автоматически, когда они появятся.
          </p>
        </div>
      );
    }
    return null;
  }

  const expiredBatches = data.items.filter((i) => i.status === "EXPIRED");
  const expiringSoonBatches = data.items.filter(
    (i) => i.status === "EXPIRING_SOON"
  );

  const handleWriteOffBatches = async (batches: ExpiringBatchItem[]) => {
    if (batches.length === 0) return;

    const totalQty = batches.reduce((sum, b) => sum + b.quantity, 0);
    const totalCost = Math.round(
      batches.reduce((sum, b) => sum + b.cost_price * b.quantity, 0) * 100
    ) / 100;

    const confirmed = await confirmAction({
      title:
        batches.length === 1
          ? `Списать «${batches[0].product_name}»?`
          : "Списать просроченные товары?",
      description: `Будет списано ${totalQty} шт. на сумму ${totalCost.toLocaleString("ru-RU")} ₽ по причине истечения срока годности.`,
      confirmText: "Да, списать",
      cancelText: "Отмена",
    });

    if (!confirmed) return;

    startTransition(async () => {
      try {
        const batchIds = batches.map((b) => b.batch_id);
        const res = await writeOffExpiredBatches(
          clubId,
          userId,
          batchIds,
          "Списание просроченного товара сотрудником смены",
          activeShiftId
        );

        if (res.success) {
          showMessage({
            title: "Успешно списано",
            description: `Списано ${batches.length} поз. (${totalQty} шт.)`,
          });
          if (batches.length === expiredBatches.length) {
            setIsDialogOpen(false);
          }
          await loadData();
          onSuccess?.();
        }
      } catch (err: any) {
        showMessage({
          title: "Ошибка списания",
          description: err.message || "Не удалось списать товары",
        });
      }
    });
  };

  return (
    <>
      <div
        className={cn(
          "rounded-2xl border bg-[#111113] p-5 sm:p-6 space-y-4",
          hasExpired ? "border-rose-500/30" : "border-amber-500/25",
        )}
      >
        {/* Header & Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.06]">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "text-[10px] font-bold uppercase tracking-widest",
                  hasExpired ? "text-rose-400" : "text-amber-400",
                )}
              >
                Контроль свежести
              </span>
            </div>
            <p className="text-sm font-semibold text-white tabular-nums">
              {hasExpired && `Просрочено: ${data.expired_items_qty} шт.`}
              {hasExpired && hasExpiringSoon && " · "}
              {hasExpiringSoon &&
                `Скоро истекает: ${data.expiring_soon_items_qty} шт.`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-stretch sm:self-center">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsDialogOpen(true)}
              className="border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.07] text-zinc-200 hover:text-white h-9 px-3.5 rounded-xl text-xs shadow-none"
            >
              Подробнее
            </Button>
            {hasExpired && (
              <Button
                size="sm"
                onClick={() => handleWriteOffBatches(expiredBatches)}
                disabled={isPending}
                className="bg-rose-500 hover:bg-rose-400 text-white font-semibold h-9 px-4 rounded-xl text-xs shadow-none"
              >
                {isPending
                  ? "Списание..."
                  : `Списать всё (${data.expired_items_qty} шт)`}
              </Button>
            )}
          </div>
        </div>

        {/* Expired Items List */}
        {expiredBatches.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-rose-400/90">
              Просрочено
            </div>
            <div className="grid grid-cols-1 gap-2">
              {expiredBatches.map((item) => {
                const isPartiallyExpired =
                  item.current_warehouse_stock > item.quantity;
                const expirationDateStr = formatDateOnly(item.expiration_date);

                return (
                  <div
                    key={item.batch_id}
                    className="rounded-xl border border-rose-500/20 bg-white/[0.02] p-3.5 sm:p-4 space-y-2.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-white truncate">
                          {item.product_name}
                        </div>
                        <div className="text-xs text-zinc-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span>{item.warehouse_name}</span>
                          <span className="text-zinc-600">·</span>
                          <span className="text-rose-400">
                            Истёк {expirationDateStr}
                            {item.days_until_expiration < 0 &&
                              ` (${Math.abs(item.days_until_expiration)} дн. назад)`}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <div className="text-left sm:text-right tabular-nums">
                          <div className="text-sm font-bold text-rose-400">
                            {item.quantity} шт.
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {(item.cost_price * item.quantity).toLocaleString(
                              "ru-RU",
                            )}{" "}
                            ₽
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleWriteOffBatches([item])}
                          disabled={isPending}
                          className="border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 hover:text-rose-200 h-8 px-3 rounded-lg text-xs shadow-none"
                        >
                          Списать
                        </Button>
                      </div>
                    </div>

                    {isPartiallyExpired ? (
                      <div className="text-xs rounded-lg px-3 py-2 bg-amber-500/[0.07] border border-amber-500/20 text-amber-200/90">
                        Проверьте даты на упаковках: на остатке{" "}
                        <span className="font-semibold text-white tabular-nums">
                          {item.current_warehouse_stock} шт.
                        </span>
                        , просрочено по партии{" "}
                        <span className="font-semibold text-rose-300 tabular-nums">
                          {item.quantity} шт.
                        </span>
                      </div>
                    ) : (
                      <div className="text-[11px] text-zinc-500 tabular-nums">
                        Остаток на складе: {item.current_warehouse_stock} шт. (весь остаток к списанию)
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Expiring Soon Items List */}
        {expiringSoonBatches.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-amber-400/90">
              Истекает в ближайшие 3 дня
            </div>
            <div className="grid grid-cols-1 gap-2">
              {expiringSoonBatches.map((item) => (
                <div
                  key={item.batch_id}
                  className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-white truncate">
                      {item.product_name}
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                      <span>{item.warehouse_name}</span>
                      <span className="text-zinc-600">·</span>
                      <span
                        className={cn(
                          item.days_until_expiration === 0
                            ? "font-semibold text-amber-300"
                            : "text-amber-400/90",
                        )}
                      >
                        {formatExpiringSoonLabel(item)}
                      </span>
                    </div>
                  </div>
                  <div className="text-left sm:text-right shrink-0 tabular-nums">
                    <div className="text-sm font-bold text-amber-300">
                      {item.quantity} шт.
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {(item.cost_price * item.quantity).toLocaleString("ru-RU")}{" "}
                      ₽
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Details Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="bg-[#111113] border-white/[0.08] text-white max-w-2xl max-h-[85vh] flex flex-col rounded-2xl p-0 overflow-hidden">
          <DialogHeader className="p-5 pb-3 border-b border-white/[0.06]">
            <DialogTitle className="text-base font-bold">
              Контроль сроков годности
            </DialogTitle>
            <DialogDescription className="text-zinc-400 text-xs">
              Проверьте витрину и склады клуба. Просроченные товары подлежат
              своевременному списанию.
            </DialogDescription>
          </DialogHeader>

          <div className="p-5 overflow-y-auto space-y-5 flex-1">
            {expiredBatches.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-rose-400">
                    Просрочено ({expiredBatches.length} поз.,{" "}
                    {data.expired_items_qty} шт.)
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-rose-300">
                    {data.expired_total_cost.toLocaleString("ru-RU")} ₽
                  </span>
                </div>

                <div className="space-y-2">
                  {expiredBatches.map((b) => {
                    const isPartiallyExpired =
                      b.current_warehouse_stock > b.quantity;
                    return (
                      <div
                        key={b.batch_id}
                        className="p-3.5 rounded-xl bg-white/[0.02] border border-rose-500/20 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-white truncate">
                              {b.product_name}
                            </div>
                            <div className="text-xs text-zinc-400 flex items-center gap-1.5 flex-wrap mt-0.5">
                              <span>{b.warehouse_name}</span>
                              <span className="text-zinc-600">·</span>
                              <span className="text-rose-400">
                                Истёк {formatDateOnly(b.expiration_date)} (
                                {Math.abs(b.days_until_expiration)} дн. назад)
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <div className="text-sm font-bold text-rose-400">
                              {b.quantity} шт.
                            </div>
                            <div className="text-xs text-zinc-500">
                              {(b.cost_price * b.quantity).toLocaleString(
                                "ru-RU",
                              )}{" "}
                              ₽
                            </div>
                          </div>
                        </div>

                        {isPartiallyExpired && (
                          <div className="text-xs rounded-lg px-2.5 py-1.5 bg-amber-500/[0.07] border border-amber-500/20 text-amber-200">
                            Проверьте даты: на остатке{" "}
                            <span className="font-semibold text-white">
                              {b.current_warehouse_stock} шт.
                            </span>
                            , просрочено по партии{" "}
                            <span className="font-semibold text-rose-300">
                              {b.quantity} шт.
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {expiringSoonBatches.length > 0 && (
              <div className="space-y-3 pt-2">
                <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                  Истекает в течение 3 дней ({expiringSoonBatches.length} поз.)
                </span>

                <div className="space-y-2">
                  {expiringSoonBatches.map((b) => (
                    <div
                      key={b.batch_id}
                      className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-white truncate">
                          {b.product_name}
                        </div>
                        <div className="text-xs text-zinc-400 flex items-center gap-1.5 flex-wrap mt-0.5">
                          <span>{b.warehouse_name}</span>
                          <span className="text-zinc-600">·</span>
                          <span className="text-amber-400">
                            {formatExpiringSoonLabel(b)}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-sm font-bold text-amber-300">
                          {b.quantity} шт.
                        </div>
                        <div className="text-xs text-zinc-500">
                          {(b.cost_price * b.quantity).toLocaleString("ru-RU")}{" "}
                          ₽
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="p-4 bg-white/[0.02] border-t border-white/[0.06] flex-row gap-3">
            <Button
              variant="outline"
              onClick={() => setIsDialogOpen(false)}
              className="flex-1 border-white/[0.1] bg-transparent hover:bg-white/[0.06] h-10 rounded-xl text-zinc-300 shadow-none"
              disabled={isPending}
            >
              Закрыть
            </Button>
            {hasExpired && (
              <Button
                onClick={() => handleWriteOffBatches(expiredBatches)}
                disabled={isPending}
                className="flex-1 bg-rose-500 hover:bg-rose-400 text-white font-semibold h-10 rounded-xl shadow-none"
              >
                {isPending
                  ? "Списание..."
                  : `Списать все ${data.expired_items_qty} шт.`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {Dialogs}
    </>
  );
}
