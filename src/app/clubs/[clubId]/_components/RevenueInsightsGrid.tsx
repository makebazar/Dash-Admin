import type { RevenueInsightsSnapshot } from "../_types";

interface RevenueInsightsGridProps {
  insights: RevenueInsightsSnapshot["insights"];
}

export function RevenueInsightsGrid({ insights }: RevenueInsightsGridProps) {
  if (insights.length === 0) return null;

  return (
    <div className="mt-6">
      <div className="mb-3">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
          Инсайты по выручке
        </h3>
        <p className="text-xs text-slate-400 mt-0.5">
          Автоматические выводы на основе данных клуба за последние 12 недель
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {insights.map((insight, index) => {
          const titleColor =
            insight.tone === "success"
              ? "text-emerald-700"
              : insight.tone === "warning"
                ? "text-amber-700"
                : "text-slate-500";

          return (
            <div
              key={index}
              className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-2"
            >
              <div>
                <p
                  className={`text-[11px] font-semibold uppercase tracking-wider mb-1.5 ${titleColor}`}
                >
                  {insight.title}
                </p>
                <p className="text-base font-bold leading-snug text-slate-900">
                  {insight.value}
                </p>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                {insight.description}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
