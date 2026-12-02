"use client";

import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Layers, Plus, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { StatusDot } from "@/components/layout/PageShell";
import { cn } from "@/lib/utils";
import { getMaintenanceProgress } from "@/lib/maintenance-progress";
import { MaintenanceSegmentedBar } from "@/components/equipment/MaintenanceSegmentedBar";
import { COMPONENT_TYPES } from "@/lib/equipment-status";
import type { ZoneSectionProps } from "./types";

const WORKSTATION_CARD_PLACEHOLDER_HEIGHT = 320;
const VIEWPORT_ROOT_MARGIN = "900px 0px";
const EQUIPMENT_TYPE_SORT_ORDER = [
  "PC",
  "CONSOLE",
  "TV",
  "MONITOR",
  "CHAIR",
  "HEADSET",
  "KEYBOARD",
  "MOUSE",
  "MOUSEPAD",
];

const DeferredViewportItem = memo(function DeferredViewportItem({
  children,
}: {
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
      },
      {
        root: null,
        rootMargin: VIEWPORT_ROOT_MARGIN,
        threshold: 0,
      },
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <div ref={containerRef} className="min-h-0">
      {isVisible ? (
        children
      ) : (
        <div
          className="rounded-2xl border border-slate-200 bg-white/70"
          style={{
            height: WORKSTATION_CARD_PLACEHOLDER_HEIGHT,
            contain: "layout paint style",
          }}
        />
      )}
    </div>
  );
});

export default memo(function ZoneSection({
  zone,
  workstations,
  zoneAssignedUserName,
  equipmentByWorkstationId,
  activeIssueCountByWorkstationId,
  activeIssueCountByEquipmentId,
  maintenanceStatusByEquipmentId,
  overdueDaysByEquipmentId,
  overdueMaintenanceCountByWorkstationId,
  servicedMaintenanceCountByWorkstationId,
  disabledMaintenanceCountByWorkstationId,
  zoneIssuesCount,
  zoneRepairCount,
  zoneEmptyCount,
  zoneUnassignedCount,
  zoneOverdueMaintenanceCount,
  zoneServicedMaintenanceCount,
  zoneDisabledMaintenanceCount,
  onOpenDetails,
  onOpenAssignDialog,
  onCreate,
}: ZoneSectionProps) {
  const [expandedPcIds, setExpandedPcIds] = useState<string[]>([]);

  const togglePcExpansion = (e: React.MouseEvent, pcId: string) => {
    e.stopPropagation();
    setExpandedPcIds((prev) =>
      prev.includes(pcId) ? prev.filter((id) => id !== pcId) : [...prev, pcId],
    );
  };

  return (
    <section className="space-y-4">
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] md:top-0 z-10 flex flex-col gap-2 border-b border-slate-200/80 bg-[#FAFAFA]/95 py-2.5 backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2.5">
          <h2 className="flex items-center gap-2 truncate text-sm sm:text-base font-bold uppercase tracking-widest text-slate-900">
            <Layers className="h-4 w-4 shrink-0 text-slate-500" />
            {zone}
          </h2>
          <span className="shrink-0 text-xs font-medium tabular-nums text-slate-400">
            {workstations.length} мест
          </span>
          {zoneAssignedUserName ? (
            <span className="hidden items-center gap-1 truncate text-xs text-slate-500 sm:inline-flex">
              <User className="h-3 w-3 shrink-0" /> {zoneAssignedUserName}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          {zoneIssuesCount > 0 && (
            <StatusDot tone="warning">{zoneIssuesCount} проблем</StatusDot>
          )}
          {zoneOverdueMaintenanceCount > 0 && (
            <StatusDot tone="danger">{zoneOverdueMaintenanceCount} просрочено</StatusDot>
          )}
          {zoneServicedMaintenanceCount > 0 && (
            <StatusDot tone="success">{zoneServicedMaintenanceCount} в норме</StatusDot>
          )}
          {zoneDisabledMaintenanceCount > 0 && (
            <StatusDot tone="neutral">{zoneDisabledMaintenanceCount} без ТО</StatusDot>
          )}
          {zoneRepairCount > 0 && (
            <StatusDot tone="danger">{zoneRepairCount} ремонт</StatusDot>
          )}
          {zoneEmptyCount > 0 && (
            <StatusDot tone="neutral">{zoneEmptyCount} пустых</StatusDot>
          )}
          {zoneUnassignedCount > 0 && (
            <StatusDot tone="warning">{zoneUnassignedCount} без отв.</StatusDot>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {workstations.map((ws) => {
          const wsEquipment = equipmentByWorkstationId.get(ws.id) ?? [];
          const wsIssueCount = activeIssueCountByWorkstationId.get(ws.id) ?? 0;
          const wsOverdueMaintenanceCount =
            overdueMaintenanceCountByWorkstationId.get(ws.id) ?? 0;
          const wsServicedMaintenanceCount =
            servicedMaintenanceCountByWorkstationId.get(ws.id) ?? 0;
          const wsDisabledMaintenanceCount =
            disabledMaintenanceCountByWorkstationId.get(ws.id) ?? 0;

          const sortedEquipment = [...wsEquipment].sort((a, b) => {
            const aType = a.base_type_code || a.type;
            const bType = b.base_type_code || b.type;
            const aIndex = EQUIPMENT_TYPE_SORT_ORDER.indexOf(aType);
            const bIndex = EQUIPMENT_TYPE_SORT_ORDER.indexOf(bType);
            const aRank = aIndex === -1 ? Number.MAX_SAFE_INTEGER : aIndex;
            const bRank = bIndex === -1 ? Number.MAX_SAFE_INTEGER : bIndex;

            if (aRank !== bRank) return aRank - bRank;
            return a.name.localeCompare(b.name, "ru");
          });

          const pcItem = sortedEquipment.find(
            (i) => i.type === "PC" || i.base_type_code === "PC",
          );
          const componentItems = sortedEquipment.filter(
            (i) =>
              i.id !== pcItem?.id &&
              i.type !== "PC" &&
              i.base_type_code !== "PC" &&
              ((pcItem?.id && i.parent_equipment_id === pcItem.id) ||
                COMPONENT_TYPES.includes(i.type)),
          );
          const peripheralItems = sortedEquipment.filter(
            (i) =>
              i.id !== pcItem?.id && !componentItems.find((c) => c.id === i.id),
          );

          const mainDeviceCount =
            sortedEquipment.length - componentItems.length;

          const progressByItemId = new Map(
            sortedEquipment.map((item) => [
              item.id,
              getMaintenanceProgress(item),
            ]),
          );

          const wsPenaltyCount = sortedEquipment.filter(
            (item) => progressByItemId.get(item.id)?.stage === "penalty",
          ).length;
          const wsGraceCount = sortedEquipment.filter(
            (item) => progressByItemId.get(item.id)?.stage === "grace",
          ).length;
          const wsNormalCount = sortedEquipment.filter(
            (item) => progressByItemId.get(item.id)?.stage === "normal",
          ).length;

          void wsOverdueMaintenanceCount;
          void wsServicedMaintenanceCount;
          void maintenanceStatusByEquipmentId;
          void overdueDaysByEquipmentId;

          return (
            <DeferredViewportItem key={ws.id}>
              <Card
                className={cn(
                  "group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-all hover:border-slate-300 active:scale-[0.995]",
                  wsIssueCount > 0 && "border-amber-200/90",
                )}
                style={{
                  contentVisibility: "auto",
                  containIntrinsicSize: "320px",
                }}
                onClick={() => onOpenDetails(ws.id)}
              >
                <CardHeader className="border-b border-slate-100 bg-[#FAFAFA]/70 px-4 py-3 flex flex-col gap-1 space-y-0">
                  {/* Строка 1: Имя ПК слева <----> Статус ТО справа */}
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="flex items-center gap-2 font-bold text-sm leading-tight text-slate-900 truncate">
                      {ws.name}
                      {wsIssueCount > 0 && (
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
                          title={`Проблем: ${wsIssueCount}`}
                        />
                      )}
                    </h4>
                    {wsPenaltyCount > 0 ? (
                      <span className="shrink-0 text-xs font-semibold text-rose-600 tabular-nums">
                        Штраф: {wsPenaltyCount}
                      </span>
                    ) : wsGraceCount > 0 ? (
                      <span className="shrink-0 text-xs font-semibold text-amber-600 tabular-nums">
                        ТО: {wsGraceCount}
                      </span>
                    ) : wsNormalCount > 0 ? (
                      <span className="shrink-0 text-xs font-medium text-emerald-600">
                        В норме
                      </span>
                    ) : wsDisabledMaintenanceCount > 0 ? (
                      <span className="shrink-0 text-xs font-medium text-slate-400">
                        Без ТО
                      </span>
                    ) : null}
                  </div>

                  {/* Строка 2: Девайсы слева <----> Ответственный справа */}
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-400 font-medium tabular-nums">
                      {mainDeviceCount}{" "}
                      {mainDeviceCount === 1
                        ? "устройство"
                        : mainDeviceCount > 1 && mainDeviceCount < 5
                          ? "устройства"
                          : "устройств"}
                    </span>
                    <span
                      className={cn(
                        "max-w-[120px] truncate font-medium",
                        ws.assigned_user_name
                          ? "text-slate-600"
                          : "text-slate-400",
                      )}
                      title={ws.assigned_user_name || "Не назначено"}
                    >
                      {ws.assigned_user_name || "Не назначено"}
                    </span>
                  </div>
                </CardHeader>

                <CardContent className="flex-1 bg-white p-3">
                  {wsEquipment.length === 0 ? (
                    <div className="flex h-full min-h-24 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 p-4 text-center">
                      <p className="text-xs font-medium text-slate-500">
                        Оборудование не назначено
                      </p>
                      <Button
                        variant="link"
                        size="sm"
                        className="mt-1 h-auto p-0 text-xs text-slate-900"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenAssignDialog(ws.id);
                        }}
                      >
                        Назначить сейчас
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {(() => {
                        const renderItemRow = (
                          item: any,
                          isSubItem = false,
                          componentCount = 0,
                        ) => {
                          const itemIssueCount =
                            activeIssueCountByEquipmentId.get(item.id) ?? 0;
                          const itemProgress =
                            progressByItemId.get(item.id) ??
                            getMaintenanceProgress(item);
                          const isExpandable = componentCount > 0;
                          const isExpanded = expandedPcIds.includes(item.id);
                          const hasIssue = itemIssueCount > 0;
                          const isPenalty = !hasIssue && itemProgress.stage === "penalty";
                          const isGrace = !hasIssue && itemProgress.stage === "grace";
                          const isDisabled = !hasIssue && itemProgress.stage === "disabled";

                          return (
                            <div
                              key={item.id}
                              onClick={(e) => {
                                if (isExpandable) {
                                  togglePcExpansion(e, item.id);
                                }
                              }}
                              className={cn(
                                "group/item relative flex items-center justify-between overflow-hidden rounded-xl border border-slate-200/80 bg-[#FAFAFA]/70 px-3 py-2 transition-colors hover:border-slate-300 hover:bg-slate-50",
                                isExpandable && "cursor-pointer",
                                hasIssue &&
                                  "border-amber-200/90 bg-amber-50/40",
                                isPenalty &&
                                  "border-rose-200/90 bg-rose-50/35",
                                isGrace &&
                                  "border-amber-200/70 bg-amber-50/20",
                                isDisabled &&
                                  "border-slate-200/60 bg-slate-50/50 opacity-80",
                                isSubItem && "ml-3 bg-white",
                              )}
                            >
                              <div className="relative z-10 min-w-0 flex-1 overflow-hidden">
                                <p
                                  className={cn(
                                    "truncate text-xs font-semibold text-slate-900",
                                    hasIssue && "text-amber-800",
                                    isPenalty && "text-rose-700",
                                    isGrace && "text-amber-700",
                                    isDisabled && "text-slate-500",
                                  )}
                                >
                                  {item.name}
                                </p>
                                <div className="mt-0.5 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                                    <span>{item.type_name || item.type}</span>
                                    {item.identifier ? (
                                      <span className="truncate font-mono text-slate-400">
                                        · {item.identifier}
                                      </span>
                                    ) : null}
                                    {isExpandable ? (
                                      <span className="truncate text-slate-400">
                                        · Комплектующие: {componentCount}
                                      </span>
                                    ) : null}
                                  </div>

                                  {!hasIssue && (
                                    <MaintenanceSegmentedBar
                                      progress={itemProgress}
                                    />
                                  )}
                                </div>
                              </div>
                              {isExpandable && (
                                <ChevronRight
                                  className={cn(
                                    "ml-2 h-4 w-4 shrink-0 text-slate-400 transition-transform",
                                    isExpanded && "rotate-90",
                                  )}
                                />
                              )}
                            </div>
                          );
                        };

                        return (
                          <>
                            {pcItem && (
                              <div className="space-y-1.5">
                                {renderItemRow(
                                  pcItem,
                                  false,
                                  componentItems.length,
                                )}
                                {componentItems.length > 0 &&
                                  expandedPcIds.includes(pcItem.id) && (
                                    <div className="ml-2 animate-in fade-in slide-in-from-top-1 space-y-1.5 border-l-2 border-slate-100 duration-200">
                                      {componentItems.map((item) =>
                                        renderItemRow(item, true),
                                      )}
                                    </div>
                                  )}
                              </div>
                            )}
                            {peripheralItems.map((item) => renderItemRow(item))}
                          </>
                        );
                      })()}
                    </div>
                  )}
                </CardContent>

                <CardFooter className="border-t border-border/50 bg-muted p-3">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 w-full bg-card text-xs transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenAssignDialog(ws.id);
                    }}
                  >
                    <Plus className="mr-1.5 h-3 w-3" /> Добавить оборудование
                  </Button>
                </CardFooter>
              </Card>
            </DeferredViewportItem>
          );
        })}

        <DeferredViewportItem>
          <button
            onClick={() => onCreate(zone)}
            className="group flex min-h-55 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 p-6 text-slate-500 transition-colors hover:border-slate-400 hover:bg-white hover:text-slate-900 sm:min-h-62.5"
          >
            <span className="text-xs font-bold uppercase tracking-widest">
              + Новое место в {zone}
            </span>
          </button>
        </DeferredViewportItem>
      </div>
    </section>
  );
});
