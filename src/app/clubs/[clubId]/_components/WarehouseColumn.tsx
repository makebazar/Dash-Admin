import Link from "next/link";
import { Package, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AttentionSnapshot } from "../_types";

interface WarehouseColumnProps {
  snapshot: Pick<
    AttentionSnapshot,
    "criticalStockCount" | "criticalItems"
  >;
  clubId: string;
}

export function WarehouseColumn({ snapshot, clubId }: WarehouseColumnProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between min-h-[340px]">
      <div>
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-slate-500" />
            <span className="font-semibold text-sm text-slate-900">Склад</span>
          </div>
          {snapshot.criticalStockCount > 0 ? (
            <span className="border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-medium px-2 py-0.5 rounded-full">
              {snapshot.criticalStockCount} проблемных
            </span>
          ) : (
            <span className="border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-medium px-2 py-0.5 rounded-full">
              В норме
            </span>
          )}
        </div>

        {snapshot.criticalItems.length > 0 ? (
          <div className="space-y-2">
            {snapshot.criticalItems.map((item) => (
              <div
                key={item.id}
                className="bg-slate-50/70 border border-slate-200/70 rounded-xl p-3 flex flex-col gap-2"
              >
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p
                      className="font-medium text-xs text-slate-900 truncate"
                      title={item.name}
                    >
                      {item.name}
                    </p>
                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                      {item.abcCategory === "A" && (
                        <span className="text-[10px] font-medium px-1.5 py-0.2 bg-slate-900 text-white rounded">
                          Ходовой
                        </span>
                      )}
                      {item.abcCategory === "B" && (
                        <span className="text-[10px] font-medium px-1.5 py-0.2 bg-slate-200 text-slate-700 rounded">
                          Популярный
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400">
                        Мин: {item.minStockLevel} шт.
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-slate-900 leading-none tabular-nums">
                      {item.currentStock} шт.
                    </p>
                  </div>
                </div>

                <div className="flex justify-between items-center text-[11px] border-t border-slate-200/60 pt-1.5">
                  {item.currentStock <= 0 ? (
                    <span className="text-rose-600 font-semibold">
                      Закончился
                    </span>
                  ) : item.daysLeft !== null ? (
                    <span
                      className={cn(
                        "font-semibold",
                        item.daysLeft < 1 ? "text-rose-600" : "text-amber-700",
                      )}
                    >
                      {item.daysLeft < 1
                        ? "Закончится сегодня"
                        : `Запас: на ${item.daysLeft.toFixed(1)} дн.`}
                    </span>
                  ) : (
                    <span className="text-amber-700 font-medium">
                      Мало на складе
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <p className="text-xs text-slate-400">
              Все критически важные товары в достаточном количестве
            </p>
          </div>
        )}
      </div>

      <div className="pt-4 mt-auto">
        <Link
          href={`/clubs/${clubId}/inventory`}
          className="flex items-center justify-center text-xs font-medium text-slate-700 hover:text-slate-900 transition-colors w-full border border-slate-200 bg-white hover:bg-slate-50 rounded-xl py-2 gap-1"
        >
          Управление складом
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
