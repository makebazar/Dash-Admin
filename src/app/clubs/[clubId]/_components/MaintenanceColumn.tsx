import Link from "next/link";
import { Clock, ChevronRight, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatEquipmentType, formatTaskType } from "../_formatters";
import type { AttentionSnapshot } from "../_types";

interface MaintenanceColumnProps {
  snapshot: Pick<AttentionSnapshot, "overdueTasksCount" | "zoneTasks">;
  clubId: string;
}

export function MaintenanceColumn({ snapshot, clubId }: MaintenanceColumnProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between min-h-[340px]">
      <div>
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-slate-500" />
            <span className="font-semibold text-sm text-slate-900">
              Обслуживание
            </span>
          </div>
          {snapshot.overdueTasksCount > 0 ? (
            <span className="border border-amber-200 bg-amber-50 text-amber-700 text-[11px] font-medium px-2 py-0.5 rounded-full">
              {snapshot.overdueTasksCount} просрочено
            </span>
          ) : (
            <span className="border border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px] font-medium px-2 py-0.5 rounded-full">
              В срок
            </span>
          )}
        </div>

        {snapshot.zoneTasks.length > 0 ? (
          <div className="space-y-2">
            {snapshot.zoneTasks.map((zone) => (
              <details
                key={zone.zoneName}
                className="group [&_summary::-webkit-details-marker]:hidden bg-slate-50/70 border border-slate-200/70 rounded-xl overflow-hidden"
              >
                <summary className="flex justify-between items-center p-3 cursor-pointer select-none hover:bg-slate-100/60 transition-colors">
                  <span className="font-semibold text-xs text-slate-900">
                    {zone.zoneName}
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "text-[11px] font-medium px-2 py-0.5 rounded-full border",
                        zone.maxDaysOverdue > 7
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-white text-slate-600 border-slate-200",
                      )}
                    >
                      {zone.tasksCount}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400 transition-transform group-open:rotate-90 shrink-0" />
                  </div>
                </summary>
                <div className="px-3 pb-3 pt-2 border-t border-slate-200/60 space-y-2.5 bg-white">
                  {zone.tasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex justify-between items-center gap-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-900 text-xs truncate">
                          {task.equipmentName}{" "}
                          <span className="text-[10px] text-slate-400 font-normal">
                            ({formatEquipmentType(task.equipmentType)})
                          </span>
                        </p>
                        <p className="text-slate-500 text-[11px] mt-0.5">
                          {formatTaskType(task.taskType)}
                        </p>
                      </div>
                      <span className="text-[10px] text-rose-700 font-semibold shrink-0 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200 tabular-nums">
                        +{task.daysOverdue} дн.
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <p className="text-xs text-slate-400">
              Все регламентные работы выполняются вовремя
            </p>
          </div>
        )}
      </div>

      <div className="pt-4 mt-auto">
        <Link
          href={`/clubs/${clubId}/equipment/workplaces`}
          className="flex items-center justify-center text-xs font-medium text-slate-700 hover:text-slate-900 transition-colors w-full border border-slate-200 bg-white hover:bg-slate-50 rounded-xl py-2 gap-1"
        >
          Рабочие места
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
