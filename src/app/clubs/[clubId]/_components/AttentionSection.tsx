import { WarehouseColumn } from "./WarehouseColumn";
import { EquipmentIssuesColumn } from "./EquipmentIssuesColumn";
import { MaintenanceColumn } from "./MaintenanceColumn";
import type { AttentionSnapshot } from "../_types";

interface AttentionSectionProps {
  snapshot: AttentionSnapshot;
  clubId: string;
}

export function AttentionSection({ snapshot, clubId }: AttentionSectionProps) {
  return (
    <section className="w-full space-y-4">
      <div className="flex items-baseline justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">
            Обратить внимание
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Критичные остатки на складе, активные поломки и просроченное обслуживание
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <WarehouseColumn
          snapshot={{
            criticalStockCount: snapshot.criticalStockCount,
            criticalItems: snapshot.criticalItems,
          }}
          clubId={clubId}
        />
        <EquipmentIssuesColumn
          snapshot={{
            activeIssuesCount: snapshot.activeIssuesCount,
            zoneIssues: snapshot.zoneIssues,
          }}
          clubId={clubId}
        />
        <MaintenanceColumn
          snapshot={{
            overdueTasksCount: snapshot.overdueTasksCount,
            zoneTasks: snapshot.zoneTasks,
          }}
          clubId={clubId}
        />
      </div>
    </section>
  );
}
