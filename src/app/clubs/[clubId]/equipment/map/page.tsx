"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  ArrowRight,
  Armchair,
  DoorOpen,
  Download,
  Flame,
  Minus,
  Monitor,
  MousePointer2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCw,
  Save,
  Trash2,
  Type,
  Copy,
  AlertTriangle,
  TrendingUp,
} from "lucide-react";
import { PageHeader, PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DEFAULT_CLUB_MAP_LAYOUT,
  FURNITURE_META,
  extractPcNumber,
  normalizePcKey,
  type ClubMapLayout,
  type FurnitureKind,
  type MapAnalyticsPayload,
  type MapElement,
  type MapFurniture,
  type MapSeat,
} from "@/lib/club-map";
import {
  ClubMapCanvas,
  type EditorTool,
  type HeatmapMetricMode,
  type SeatHeatmapData,
  type SelectedItem,
} from "./ClubMapCanvas";

interface WorkstationOption {
  id: string;
  name: string;
  zone: string | null;
  isActive: boolean;
}

type DayFilter = "all" | "weekdays" | "weekends";

function formatRub(val: number): string {
  return `${Math.round(val).toLocaleString("ru-RU")} ₽`;
}

function isWeekendDate(ymd: string): boolean {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return false;
  const dow = new Date(y, m - 1, d).getDay();
  return dow === 0 || dow === 6;
}

export default function ClubFloorMapPage() {
  const { clubId } = useParams<{ clubId: string }>();

  const [layout, setLayout] = useState<ClubMapLayout>(DEFAULT_CLUB_MAP_LAYOUT);
  const [workstations, setWorkstations] = useState<WorkstationOption[]>([]);
  const [hasLangame, setHasLangame] = useState(false);
  const [loadingMap, setLoadingMap] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Mode & editor state
  const [mode, setMode] = useState<"heatmap" | "editor">("heatmap");
  const [activeTool, setActiveTool] = useState<EditorTool>("select");
  const [selected, setSelected] = useState<SelectedItem>(null);
  const [showFurnitureMenu, setShowFurnitureMenu] = useState(false);
  const [showAddSeatMenu, setShowAddSeatMenu] = useState(false);

  // Analytics state
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [dayFilter, setDayFilter] = useState<DayFilter>("all");
  const [metricMode, setMetricMode] = useState<HeatmapMetricMode>("load");
  const [analytics, setAnalytics] = useState<MapAnalyticsPayload | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [highlightedSeatId, setHighlightedSeatId] = useState<string | null>(null);

  // Mobile sheet open state for seat details in heatmap mode
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const loadMap = useCallback(async () => {
    setLoadingMap(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/equipment/map`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Ошибка загрузки карты");
      setLayout(data.layout || DEFAULT_CLUB_MAP_LAYOUT);
      setWorkstations(data.workstations || []);
      setHasLangame(Boolean(data.hasLangame));
      if (!data.layout?.seats?.length) {
        setMode("editor");
      }
    } catch (e: any) {
      setErrorMsg(e?.message || "Не удалось загрузить карту");
    } finally {
      setLoadingMap(false);
    }
  }, [clubId]);

  const loadAnalytics = useCallback(
    async (periodDays: number, force = false) => {
      setLoadingAnalytics(true);
      setAnalyticsError(null);
      try {
        const res = await fetch(
          `/api/clubs/${clubId}/equipment/map/analytics?days=${periodDays}${force ? "&force=1" : ""}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Не удалось загрузить аналитику");
        setAnalytics(data);
      } catch (e: any) {
        setAnalyticsError(e?.message || "Ошибка аналитики LANGAME");
      } finally {
        setLoadingAnalytics(false);
      }
    },
    [clubId]
  );

  useEffect(() => {
    loadMap();
  }, [loadMap]);

  useEffect(() => {
    if (hasLangame) {
      loadAnalytics(days, false);
    }
  }, [hasLangame, days, loadAnalytics]);

  const handleLayoutChange = (next: ClubMapLayout) => {
    setLayout(next);
    setDirty(true);
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/equipment/map`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layout }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Ошибка сохранения");
      setDirty(false);
      setStatusMsg("Карта сохранена");
      setTimeout(() => setStatusMsg(null), 2500);
    } catch (e: any) {
      setErrorMsg(e?.message || "Не удалось сохранить");
    } finally {
      setSaving(false);
    }
  };

  const handleImportLangame = async () => {
    setImporting(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/equipment/map`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "import_langame" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось импортировать схему");
      setLayout(data.layout);
      setDirty(false);
      setStatusMsg(`Импортировано мест из LANGAME: ${data.importedCount}`);
      setTimeout(() => setStatusMsg(null), 3500);
      if (!analytics) loadAnalytics(days, false);
    } catch (e: any) {
      setErrorMsg(e?.message || "Ошибка импорта");
    } finally {
      setImporting(false);
    }
  };

  // Compute heatmap metrics per seat from daily LANGAME loading_detailed
  const { heatmapBySeatId, metricBounds, summary, rankedSeats } = useMemo(() => {
    const empty = {
      heatmapBySeatId: {} as Record<string, SeatHeatmapData>,
      metricBounds: { min: 0, max: 100 },
      summary: {
        avgLoad: 0,
        avgHours: 0,
        totalMoney: 0,
        seatsWithData: 0,
        bestSeat: null as { seat: MapSeat; data: SeatHeatmapData } | null,
        coldestSeat: null as { seat: MapSeat; data: SeatHeatmapData } | null,
      },
      rankedSeats: [] as Array<{ seat: MapSeat; data: SeatHeatmapData }>,
    };

    if (!analytics?.daily?.length || !layout.seats.length) return empty;

    const filteredDays = analytics.daily.filter((d) => {
      if (dayFilter === "weekdays") return !isWeekendDate(d.date);
      if (dayFilter === "weekends") return isWeekendDate(d.date);
      return true;
    });
    const daysCount = filteredDays.length;
    if (daysCount === 0) return empty;

    // Aggregate per device UUID and normalized name
    const byUuid = new Map<
      string,
      {
        totalHours: number;
        totalMoney: number;
        zoneName: string;
        name: string;
        daily: Array<{ date: string; hours: number; money: number }>;
      }
    >();
    const byNormName = new Map<string, string>(); // normName -> uuid
    const byNum = new Map<string, string>(); // trailing number -> uuid

    for (const day of filteredDays) {
      for (const dev of day.devices) {
        const uuid = dev.uuid.toUpperCase();
        let entry = byUuid.get(uuid);
        if (!entry) {
          entry = {
            totalHours: 0,
            totalMoney: 0,
            zoneName: dev.zoneName || "",
            name: dev.name || "",
            daily: [],
          };
          byUuid.set(uuid, entry);
        }
        entry.totalHours += dev.hours;
        entry.totalMoney += dev.money;
        if (!entry.zoneName && dev.zoneName) entry.zoneName = dev.zoneName;
        entry.daily.push({ date: day.date, hours: dev.hours, money: dev.money });

        if (dev.name) {
          byNormName.set(normalizePcKey(dev.name), uuid);
          const num = extractPcNumber(dev.name);
          if (num && !byNum.has(num)) byNum.set(num, uuid);
        }
      }
    }

    // Match each map seat to analytics entry
    const rawSeatEntries: Array<{
      seat: MapSeat;
      totalHours: number;
      totalMoney: number;
      zoneName: string;
      daily: Array<{ date: string; hours: number; money: number }>;
      sessions?: number;
      uniqueGuests?: number;
    }> = [];

    for (const seat of layout.seats) {
      const matchedUuid =
        (seat.langameUuid && byUuid.has(seat.langameUuid.toUpperCase())
          ? seat.langameUuid.toUpperCase()
          : undefined) ||
        byNormName.get(normalizePcKey(seat.label)) ||
        (extractPcNumber(seat.label) ? byNum.get(extractPcNumber(seat.label)!) : undefined);

      const agg = matchedUuid ? byUuid.get(matchedUuid) : undefined;
      if (!agg) continue;

      const snap =
        analytics.snapshotByPc?.[normalizePcKey(agg.name)] ||
        analytics.snapshotByPc?.[normalizePcKey(seat.label)];

      rawSeatEntries.push({
        seat,
        totalHours: agg.totalHours,
        totalMoney: agg.totalMoney,
        zoneName: agg.zoneName || seat.zone || "Без зоны",
        daily: agg.daily,
        sessions: snap?.sessions,
        uniqueGuests: snap?.uniqueGuests,
      });
    }

    if (rawSeatEntries.length === 0) return empty;

    // Zone averages
    const zoneAgg = new Map<string, { hours: number; money: number; count: number }>();
    for (const r of rawSeatEntries) {
      const z = zoneAgg.get(r.zoneName) || { hours: 0, money: 0, count: 0 };
      z.hours += r.totalHours;
      z.money += r.totalMoney;
      z.count += 1;
      zoneAgg.set(r.zoneName, z);
    }

    const heatmapBySeatId: Record<string, SeatHeatmapData> = {};
    const ranked: Array<{ seat: MapSeat; data: SeatHeatmapData }> = [];

    let sumLoad = 0;
    let sumHoursPerDay = 0;
    let totalMoney = 0;
    let minVal = Infinity;
    let maxVal = -Infinity;

    for (const r of rawSeatEntries) {
      const avgHoursPerDay = r.totalHours / daysCount;
      const loadPercent = Math.min((avgHoursPerDay / 24) * 100, 100);
      const avgMoneyPerDay = r.totalMoney / daysCount;
      const z = zoneAgg.get(r.zoneName)!;
      const zoneAvgHours = z.hours / Math.max(z.count, 1) / daysCount;
      const zoneAvgMoney = z.money / Math.max(z.count, 1);

      const diffVsZonePercent =
        metricMode === "money"
          ? zoneAvgMoney > 0
            ? ((r.totalMoney - zoneAvgMoney) / zoneAvgMoney) * 100
            : 0
          : zoneAvgHours > 0
            ? ((avgHoursPerDay - zoneAvgHours) / zoneAvgHours) * 100
            : 0;

      const data: SeatHeatmapData = {
        avgHoursPerDay,
        loadPercent,
        totalHours: r.totalHours,
        totalMoney: r.totalMoney,
        avgMoneyPerDay,
        zoneName: r.zoneName,
        zoneAvgHours,
        zoneAvgMoney,
        diffVsZonePercent,
        daysCount,
        daily: r.daily,
        sessions: r.sessions,
        uniqueGuests: r.uniqueGuests,
      };

      heatmapBySeatId[r.seat.id] = data;
      ranked.push({ seat: r.seat, data });

      sumLoad += loadPercent;
      sumHoursPerDay += avgHoursPerDay;
      totalMoney += r.totalMoney;

      const metricVal =
        metricMode === "load"
          ? loadPercent
          : metricMode === "money"
            ? r.totalMoney
            : diffVsZonePercent;
      if (metricVal < minVal) minVal = metricVal;
      if (metricVal > maxVal) maxVal = metricVal;
    }

    ranked.sort((a, b) => {
      if (metricMode === "money") return b.data.totalMoney - a.data.totalMoney;
      if (metricMode === "zone_diff") return b.data.diffVsZonePercent - a.data.diffVsZonePercent;
      return b.data.loadPercent - a.data.loadPercent;
    });

    return {
      heatmapBySeatId,
      metricBounds: {
        min: Number.isFinite(minVal) ? minVal : 0,
        max: Number.isFinite(maxVal) ? maxVal : 100,
      },
      summary: {
        avgLoad: sumLoad / ranked.length,
        avgHours: sumHoursPerDay / ranked.length,
        totalMoney,
        seatsWithData: ranked.length,
        bestSeat: ranked[0] || null,
        coldestSeat: ranked[ranked.length - 1] || null,
      },
      rankedSeats: ranked,
    };
  }, [analytics, layout.seats, dayFilter, metricMode]);

  // Editor helpers
  const selectedSeat =
    selected?.kind === "seat"
      ? layout.seats.find((s) => s.id === selected.id) || null
      : null;
  const selectedElement =
    selected?.kind === "element"
      ? layout.elements.find((el) => el.id === selected.id) || null
      : null;

  const updateSelectedSeat = (patch: Partial<MapSeat>) => {
    if (!selectedSeat) return;
    handleLayoutChange({
      ...layout,
      seats: layout.seats.map((s) => (s.id === selectedSeat.id ? { ...s, ...patch } : s)),
    });
  };

  const updateSelectedElement = (patch: Partial<MapElement>) => {
    if (!selectedElement) return;
    handleLayoutChange({
      ...layout,
      elements: layout.elements.map((el) =>
        el.id === selectedElement.id ? ({ ...el, ...patch } as MapElement) : el
      ),
    });
  };

  const deleteSelected = () => {
    if (!selected) return;
    if (selected.kind === "seat") {
      handleLayoutChange({
        ...layout,
        seats: layout.seats.filter((s) => s.id !== selected.id),
      });
    } else {
      handleLayoutChange({
        ...layout,
        elements: layout.elements.filter((el) => el.id !== selected.id),
      });
    }
    setSelected(null);
  };

  const duplicateSelected = () => {
    if (selectedSeat) {
      const id = `seat-${Date.now()}`;
      const copy: MapSeat = {
        ...selectedSeat,
        id,
        x: selectedSeat.x + 20,
        y: selectedSeat.y + 20,
        langameUuid: undefined,
        workstationId: undefined,
      };
      handleLayoutChange({ ...layout, seats: [...layout.seats, copy] });
      setSelected({ kind: "seat", id });
    } else if (selectedElement) {
      const id = `${selectedElement.type}-${Date.now()}`;
      let copy: MapElement;
      if (selectedElement.type === "wall" || selectedElement.type === "arrow") {
        copy = {
          ...selectedElement,
          id,
          x1: selectedElement.x1 + 20,
          y1: selectedElement.y1 + 20,
          x2: selectedElement.x2 + 20,
          y2: selectedElement.y2 + 20,
        };
      } else {
        copy = {
          ...selectedElement,
          id,
          x: selectedElement.x + 20,
          y: selectedElement.y + 20,
        };
      }
      handleLayoutChange({ ...layout, elements: [...layout.elements, copy] });
      setSelected({ kind: "element", id });
    }
  };

  const addSeat = (ws?: WorkstationOption) => {
    const id = `seat-${Date.now()}`;
    const seat: MapSeat = {
      id,
      x: 460,
      y: 280,
      w: 64,
      h: 44,
      label: ws ? ws.name : `ПК ${layout.seats.length + 1}`,
      zone: ws?.zone || undefined,
      workstationId: ws?.id,
      rotation: 0,
    };
    handleLayoutChange({ ...layout, seats: [...layout.seats, seat] });
    setSelected({ kind: "seat", id });
    setActiveTool("select");
    setShowAddSeatMenu(false);
  };

  const addFurnitureCenter = (kind: FurnitureKind) => {
    const meta = FURNITURE_META[kind];
    const id = `furn-${Date.now()}`;
    const el: MapFurniture = {
      id,
      type: "furniture",
      kind,
      x: Math.round(layout.canvasWidth / 2 - meta.defaultW / 2),
      y: Math.round(layout.canvasHeight / 2 - meta.defaultH / 2),
      w: meta.defaultW,
      h: meta.defaultH,
      rotation: 0,
      label: meta.short,
    };
    handleLayoutChange({ ...layout, elements: [...layout.elements, el] });
    setSelected({ kind: "element", id });
    setActiveTool("select");
    setShowFurnitureMenu(false);
  };

  const unplacedWorkstations = useMemo(() => {
    const placedIds = new Set(layout.seats.map((s) => s.workstationId).filter(Boolean));
    return workstations.filter((w) => !placedIds.has(w.id));
  }, [workstations, layout.seats]);

  const handleSelectOnCanvas = (sel: SelectedItem) => {
    setSelected(sel);
    if (mode === "heatmap" && sel?.kind === "seat") {
      setHighlightedSeatId(sel.id);
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        setMobileSheetOpen(true);
      }
    }
  };

  const selectedHeatmap = selectedSeat ? heatmapBySeatId[selectedSeat.id] : undefined;

  const renderSeatDetailsContent = () => {
    if (!selectedSeat) {
      return (
        <div className="flex flex-col items-center justify-center py-8 text-center text-sm text-slate-400">
          <Monitor className="mb-2 h-7 w-7 text-slate-300" />
          Нажмите на любое место на карте, чтобы увидеть его загрузку и выручку.
        </div>
      );
    }

    if (!selectedHeatmap) {
      return (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">{selectedSeat.label}</h3>
            {selectedSeat.zone && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {selectedSeat.zone}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            Нет данных аналитики за выбранный период. Проверьте привязку к LANGAME.
          </p>
        </div>
      );
    }

    const diffPositive = selectedHeatmap.diffVsZonePercent >= 0;
    const maxDayVal = Math.max(
      ...selectedHeatmap.daily.map((d) => (metricMode === "money" ? d.money : d.hours)),
      1
    );

    return (
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{selectedSeat.label}</h3>
            <p className="text-xs text-slate-500">{selectedHeatmap.zoneName}</p>
          </div>
          <span
            className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
              diffPositive
                ? "bg-emerald-50 text-emerald-700"
                : "bg-rose-50 text-rose-700"
            }`}
          >
            {diffPositive ? "+" : ""}
            {Math.round(selectedHeatmap.diffVsZonePercent)}% к зоне
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
            <div className="text-[11px] font-medium text-slate-500">Загрузка</div>
            <div className="mt-0.5 text-xl font-bold text-slate-900">
              {Math.round(selectedHeatmap.loadPercent)}%
            </div>
            <div className="text-xs text-slate-500">
              {selectedHeatmap.avgHoursPerDay.toFixed(1)} ч/день (зона: {selectedHeatmap.zoneAvgHours.toFixed(1)} ч)
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
            <div className="text-[11px] font-medium text-slate-500">Выручка</div>
            <div className="mt-0.5 text-xl font-bold text-slate-900">
              {formatRub(selectedHeatmap.totalMoney)}
            </div>
            <div className="text-xs text-slate-500">
              {formatRub(selectedHeatmap.avgMoneyPerDay)} / день
            </div>
          </div>
        </div>

        {(selectedHeatmap.sessions != null || selectedHeatmap.uniqueGuests != null) && (
          <div className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs text-slate-600">
            <span>Сессий (по снапшоту): <b>{selectedHeatmap.sessions ?? "—"}</b></span>
            <span>Уников: <b>{selectedHeatmap.uniqueGuests ?? "—"}</b></span>
          </div>
        )}

        {/* Simple daily bar chart */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs text-slate-500">
            <span>По дням ({selectedHeatmap.daily.length} дн.)</span>
            <span>{metricMode === "money" ? "Выручка ₽" : "Часы"}</span>
          </div>
          <div className="flex h-20 items-end gap-1 rounded-xl border border-slate-100 bg-slate-50/50 p-2">
            {selectedHeatmap.daily.map((d) => {
              const val = metricMode === "money" ? d.money : d.hours;
              const pct = Math.max(6, Math.round((val / maxDayVal) * 100));
              const weekend = isWeekendDate(d.date);
              return (
                <div
                  key={d.date}
                  className="group relative flex h-full flex-1 flex-col justify-end"
                  title={`${d.date}: ${d.hours.toFixed(1)} ч · ${formatRub(d.money)}`}
                >
                  <div
                    style={{ height: `${pct}%` }}
                    className={`w-full rounded-t transition-all ${
                      weekend ? "bg-indigo-500" : "bg-slate-400"
                    } group-hover:bg-indigo-600`}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
            <span>{selectedHeatmap.daily[0]?.date.slice(5)}</span>
            <span>Синие — выходные</span>
            <span>{selectedHeatmap.daily[selectedHeatmap.daily.length - 1]?.date.slice(5)}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <PageShell maxWidth="7xl">
      <PageHeader
        title="Карта и тепловая карта клуба"
        description="Схема зала, расстановка мест и загрузка каждого ПК из LANGAME"
        backHref={`/clubs/${clubId}/equipment`}
        backLabel="Оборудование"
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("heatmap");
                setActiveTool("select");
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === "heatmap"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Flame className="h-3.5 w-3.5 text-rose-500" />
              Тепловая карта
            </button>
            <button
              type="button"
              onClick={() => setMode("editor")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === "editor"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Pencil className="h-3.5 w-3.5 text-indigo-600" />
              Редактор
            </button>
          </div>

          {mode === "editor" && (
            <Button
              size="sm"
              onClick={handleSave}
              disabled={saving}
              className="gap-1.5"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Сохранение..." : dirty ? "Сохранить*" : "Сохранить"}
            </Button>
          )}
        </div>
      </PageHeader>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          {statusMsg}
        </div>
      )}

      {/* HEATMAP CONTROLS + KPI STRIP */}
      {mode === "heatmap" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              {/* Period */}
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {([7, 14, 30] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      days === d ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                    }`}
                  >
                    {d} дн
                  </button>
                ))}
              </div>

              {/* Day type */}
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {(
                  [
                    ["all", "Все"],
                    ["weekdays", "Будни"],
                    ["weekends", "Выходные"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDayFilter(key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      dayFilter === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Metric */}
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {(
                  [
                    ["load", "Загрузка %"],
                    ["money", "Выручка ₽"],
                    ["zone_diff", "К зоне %"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMetricMode(key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                      metricMode === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {hasLangame && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadAnalytics(days, true)}
                disabled={loadingAnalytics}
                className="gap-1.5 text-xs"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingAnalytics ? "animate-spin" : ""}`} />
                Обновить
              </Button>
            )}
          </div>

          {analyticsError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
              {analyticsError}
            </div>
          )}

          {/* 4 Simple KPI Cards */}
          {summary.seatsWithData > 0 && (
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Средняя загрузка
                </div>
                <div className="mt-1 text-2xl font-bold text-slate-900">
                  {Math.round(summary.avgLoad)}%
                </div>
                <div className="text-xs text-slate-500">
                  {summary.avgHours.toFixed(1)} ч/день на ПК
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Выручка за период
                </div>
                <div className="mt-1 text-2xl font-bold text-slate-900">
                  {formatRub(summary.totalMoney)}
                </div>
                <div className="text-xs text-slate-500">
                  по {summary.seatsWithData} местам
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (summary.bestSeat) {
                    handleSelectOnCanvas({ kind: "seat", id: summary.bestSeat.seat.id });
                  }
                }}
                className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 text-left transition hover:bg-emerald-50"
              >
                <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                  <TrendingUp className="h-3.5 w-3.5" />
                  Лидер
                </div>
                <div className="mt-1 truncate text-xl font-bold text-slate-900">
                  {summary.bestSeat?.seat.label}
                </div>
                <div className="text-xs text-emerald-700">
                  {Math.round(summary.bestSeat?.data.loadPercent || 0)}% ·{" "}
                  {formatRub(summary.bestSeat?.data.totalMoney || 0)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (summary.coldestSeat) {
                    handleSelectOnCanvas({ kind: "seat", id: summary.coldestSeat.seat.id });
                  }
                }}
                className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-3.5 text-left transition hover:bg-blue-50"
              >
                <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Самое холодное
                </div>
                <div className="mt-1 truncate text-xl font-bold text-slate-900">
                  {summary.coldestSeat?.seat.label}
                </div>
                <div className="text-xs text-blue-700">
                  {Math.round(summary.coldestSeat?.data.loadPercent || 0)}% ·{" "}
                  {Math.round(summary.coldestSeat?.data.diffVsZonePercent || 0)}% к зоне
                </div>
              </button>
            </div>
          )}
        </div>
      )}

      {/* EDITOR TOOLBAR */}
      {mode === "editor" && (
        <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {hasLangame && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleImportLangame}
                disabled={importing}
                className="gap-1.5 border-indigo-200 bg-indigo-50/60 text-indigo-700 hover:bg-indigo-100"
              >
                <Download className="h-3.5 w-3.5" />
                {importing ? "Импорт..." : "Импорт из LANGAME"}
              </Button>
            )}

            <div className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" />

            <Button
              variant={activeTool === "select" ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveTool("select")}
              className="gap-1.5"
            >
              <MousePointer2 className="h-3.5 w-3.5" />
              Выбор
            </Button>

            {/* Add seat */}
            <div className="relative">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowAddSeatMenu((v) => !v);
                  setShowFurnitureMenu(false);
                }}
                className="gap-1.5"
              >
                <Monitor className="h-3.5 w-3.5" />
                + Место
              </Button>
              {showAddSeatMenu && (
                <div className="absolute left-0 top-10 z-30 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                  <button
                    type="button"
                    onClick={() => addSeat()}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Новое место вручную
                  </button>
                  {unplacedWorkstations.length > 0 && (
                    <div className="mt-1 max-h-52 overflow-y-auto border-t border-slate-100 pt-1">
                      <div className="px-2 py-1 text-[10px] font-bold uppercase text-slate-400">
                        Из рабочих мест ({unplacedWorkstations.length})
                      </div>
                      {unplacedWorkstations.map((ws) => (
                        <button
                          key={ws.id}
                          type="button"
                          onClick={() => addSeat(ws)}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                        >
                          <span className="font-medium">{ws.name}</span>
                          {ws.zone && (
                            <span className="truncate pl-2 text-[10px] text-slate-400">
                              {ws.zone}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <Button
              variant={activeTool === "wall" ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveTool(activeTool === "wall" ? "select" : "wall")}
              className="gap-1.5"
            >
              <Minus className="h-3.5 w-3.5 stroke-[3]" />
              Стена
            </Button>

            <Button
              variant={activeTool === "door" ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveTool(activeTool === "door" ? "select" : "door")}
              className="gap-1.5"
            >
              <DoorOpen className="h-3.5 w-3.5" />
              Дверь
            </Button>

            <Button
              variant={activeTool === "arrow" ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveTool(activeTool === "arrow" ? "select" : "arrow")}
              className="gap-1.5"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              Стрелка
            </Button>

            <Button
              variant={activeTool === "label" ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveTool(activeTool === "label" ? "select" : "label")}
              className="gap-1.5"
            >
              <Type className="h-3.5 w-3.5" />
              Надпись
            </Button>

            {/* Furniture dropdown */}
            <div className="relative">
              <Button
                variant={activeTool.startsWith("furniture:") ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setShowFurnitureMenu((v) => !v);
                  setShowAddSeatMenu(false);
                }}
                className="gap-1.5"
              >
                <Armchair className="h-3.5 w-3.5" />
                Мебель
              </Button>
              {showFurnitureMenu && (
                <div className="absolute left-0 top-10 z-30 grid w-64 grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                  {(Object.keys(FURNITURE_META) as FurnitureKind[]).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => addFurnitureCenter(kind)}
                      className="rounded-lg border border-slate-100 px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                    >
                      {FURNITURE_META[kind].label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Selected item properties bar */}
          {(selectedSeat || selectedElement) && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
              {selectedSeat && (
                <>
                  <Input
                    value={selectedSeat.label}
                    onChange={(e) => updateSelectedSeat({ label: e.target.value })}
                    placeholder="Название ПК"
                    className="h-8 w-36 text-xs"
                  />
                  <Input
                    value={selectedSeat.zone || ""}
                    onChange={(e) => updateSelectedSeat({ zone: e.target.value })}
                    placeholder="Зона"
                    className="h-8 w-32 text-xs"
                  />
                  <div className="flex items-center gap-1 text-xs text-slate-500">
                    <span>Ш:</span>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() =>
                        updateSelectedSeat({ w: Math.max(32, selectedSeat.w - 8) })
                      }
                    >
                      -
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() =>
                        updateSelectedSeat({ w: Math.min(180, selectedSeat.w + 8) })
                      }
                    >
                      +
                    </Button>
                    <span className="ml-1">В:</span>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() =>
                        updateSelectedSeat({ h: Math.max(24, selectedSeat.h - 6) })
                      }
                    >
                      -
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() =>
                        updateSelectedSeat({ h: Math.min(140, selectedSeat.h + 6) })
                      }
                    >
                      +
                    </Button>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1 text-xs"
                    onClick={() =>
                      updateSelectedSeat({ rotation: ((selectedSeat.rotation || 0) + 90) % 360 })
                    }
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    90°
                  </Button>
                </>
              )}

              {selectedElement && selectedElement.type === "label" && (
                <>
                  <Input
                    value={selectedElement.text}
                    onChange={(e) => updateSelectedElement({ text: e.target.value })}
                    placeholder="Текст надписи"
                    className="h-8 w-44 text-xs"
                  />
                  <div className="flex items-center gap-1 text-xs text-slate-500">
                    <span>Размер:</span>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() =>
                        updateSelectedElement({
                          fontSize: Math.max(10, (selectedElement.fontSize || 15) - 2),
                        })
                      }
                    >
                      -
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() =>
                        updateSelectedElement({
                          fontSize: Math.min(32, (selectedElement.fontSize || 15) + 2),
                        })
                      }
                    >
                      +
                    </Button>
                  </div>
                </>
              )}

              {selectedElement && selectedElement.type === "arrow" && (
                <Input
                  value={selectedElement.label || ""}
                  onChange={(e) => updateSelectedElement({ label: e.target.value })}
                  placeholder="Подпись стрелки (опц.)"
                  className="h-8 w-44 text-xs"
                />
              )}

              {selectedElement && selectedElement.type === "door" && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1 text-xs"
                  onClick={() =>
                    updateSelectedElement({
                      rotation: ((selectedElement.rotation || 0) + 90) % 360,
                    })
                  }
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Повернуть 90°
                </Button>
              )}

              {selectedElement && selectedElement.type === "furniture" && (
                <>
                  <Input
                    value={selectedElement.label || ""}
                    onChange={(e) => updateSelectedElement({ label: e.target.value })}
                    placeholder="Подпись"
                    className="h-8 w-36 text-xs"
                  />
                  <div className="flex items-center gap-1 text-xs text-slate-500">
                    <span>Ш:</span>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() =>
                        updateSelectedElement({ w: Math.max(32, selectedElement.w - 12) })
                      }
                    >
                      -
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() =>
                        updateSelectedElement({ w: Math.min(280, selectedElement.w + 12) })
                      }
                    >
                      +
                    </Button>
                    <span className="ml-1">В:</span>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() =>
                        updateSelectedElement({ h: Math.max(20, selectedElement.h - 10) })
                      }
                    >
                      -
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() =>
                        updateSelectedElement({ h: Math.min(200, selectedElement.h + 10) })
                      }
                    >
                      +
                    </Button>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1 text-xs"
                    onClick={() =>
                      updateSelectedElement({
                        rotation: ((selectedElement.rotation || 0) + 90) % 360,
                      })
                    }
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    90°
                  </Button>
                </>
              )}

              <div className="ml-auto flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1 text-xs"
                  onClick={duplicateSelected}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Копия
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1 border-rose-200 text-xs text-rose-600 hover:bg-rose-50"
                  onClick={deleteSelected}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Удалить
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MAIN CANVAS + DESKTOP SIDEBAR */}
      {loadingMap ? (
        <div className="flex h-80 items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-400">
          Загрузка карты клуба...
        </div>
      ) : (
        <div
          className={
            mode === "heatmap"
              ? "grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]"
              : "block"
          }
        >
          <ClubMapCanvas
            layout={layout}
            mode={mode}
            activeTool={activeTool}
            selected={selected}
            onSelect={handleSelectOnCanvas}
            onChangeLayout={handleLayoutChange}
            onFinishTool={() => setActiveTool("select")}
            heatmapBySeatId={heatmapBySeatId}
            metricMode={metricMode}
            metricBounds={metricBounds}
            highlightedSeatId={highlightedSeatId}
          />

          {/* Desktop Seat Detail Panel */}
          {mode === "heatmap" && (
            <div className="hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:block">
              {renderSeatDetailsContent()}
            </div>
          )}
        </div>
      )}

      {/* COMPACT TOP-5 & COLD-5 IN HEATMAP MODE */}
      {mode === "heatmap" && rankedSeats.length > 0 && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
              Топ-5 самых загруженных мест
            </h3>
            <div className="space-y-1.5">
              {rankedSeats.slice(0, 5).map(({ seat, data }) => (
                <button
                  key={seat.id}
                  type="button"
                  onClick={() => handleSelectOnCanvas({ kind: "seat", id: seat.id })}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-slate-900">{seat.label}</span>
                    <span className="ml-2 text-slate-400">{data.zoneName}</span>
                  </div>
                  <div className="flex items-center gap-3 font-semibold">
                    <span className="text-slate-700">{Math.round(data.loadPercent)}%</span>
                    <span className="text-emerald-700">{formatRub(data.totalMoney)}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-blue-700">
              Хвост-5 — требуют внимания
            </h3>
            <div className="space-y-1.5">
              {rankedSeats
                .slice(-5)
                .reverse()
                .map(({ seat, data }) => (
                  <button
                    key={seat.id}
                    type="button"
                    onClick={() => handleSelectOnCanvas({ kind: "seat", id: seat.id })}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-slate-900">{seat.label}</span>
                      <span className="ml-2 text-slate-400">{data.zoneName}</span>
                    </div>
                    <div className="flex items-center gap-3 font-semibold">
                      <span className="text-slate-700">{Math.round(data.loadPercent)}%</span>
                      <span className="text-rose-600">
                        {data.diffVsZonePercent > 0 ? "+" : ""}
                        {Math.round(data.diffVsZonePercent)}% к зоне
                      </span>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Sheet for Seat Analytics */}
      <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl pb-8">
          <SheetHeader className="mb-3 text-left">
            <SheetTitle>Аналитика места</SheetTitle>
          </SheetHeader>
          {renderSeatDetailsContent()}
        </SheetContent>
      </Sheet>
    </PageShell>
  );
}
