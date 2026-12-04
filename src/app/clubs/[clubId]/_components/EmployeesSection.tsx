import { formatShiftType } from "../_formatters";
import { AdminPerformanceCard } from "./AdminPerformanceCard";
import type { ActiveShift, NextScheduledShift, AdminPerformanceItem } from "../_types";

interface EmployeesSectionProps {
  activeShifts: ActiveShift[];
  nextScheduledShift: NextScheduledShift;
  adminPerformance: AdminPerformanceItem[];
}

export function EmployeesSection({
  activeShifts,
  nextScheduledShift,
  adminPerformance,
}: EmployeesSectionProps) {
  return (
    <section className="w-full space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-slate-900">
          Сотрудники
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Текущие и ближайшие смены, а также сравнительная эффективность за период
        </p>
      </div>

      <div className="space-y-6">
        {/* Duty Employees (Compact Layout) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
              Сейчас на смене
            </p>
            {activeShifts.length > 0 ? (
              <div className="space-y-2">
                {activeShifts.slice(0, 2).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between bg-white rounded-2xl border border-slate-200 p-4"
                  >
                    <div>
                      <p className="font-semibold text-sm text-slate-900 leading-tight">
                        {item.userName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {item.role}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-medium text-slate-700">
                        {formatShiftType(item.shiftType)}
                      </p>
                      <p className="text-[11px] text-emerald-700 font-medium mt-0.5">
                        В процессе
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-white rounded-2xl p-4 text-xs text-slate-500 border border-slate-200 border-dashed">
                Сейчас активных смен нет
              </div>
            )}
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2.5">
              Следующая смена
            </p>
            {nextScheduledShift ? (
              <div className="flex items-center justify-between bg-white rounded-2xl border border-slate-200 p-4">
                <div>
                  <p className="font-semibold text-sm text-slate-900 leading-tight">
                    {nextScheduledShift.userName}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Администратор
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-slate-700">
                    {formatShiftType(nextScheduledShift.shiftType)}
                  </p>
                  <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                    Ожидается
                  </p>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-2xl p-4 text-xs text-slate-500 border border-slate-200 border-dashed">
                График не заполнен
              </div>
            )}
          </div>
        </div>

        {/* Admin Performance Comparison List (2-column Grid) */}
        {adminPerformance.length > 0 && (
          <div className="space-y-3 pt-4 border-t border-slate-200/80">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Эффективность администраторов (за период)
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {adminPerformance.map((admin) => (
                <AdminPerformanceCard key={admin.userId} admin={admin} />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
