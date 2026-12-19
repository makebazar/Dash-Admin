"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calculator,
  Clock,
  Copy,
  Check,
  Loader2,
  RefreshCw,
  Sparkles,
  Tag,
  X,
  Monitor,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  calculateSessionQuote,
  formatMinutesToHHMM,
  getCurrentZoneSnapshot,
  parseTimeToMinutes,
  type LangamePriceMatrix,
} from "@/lib/langame-price-matrix";

const WEEKDAYS = [
  { id: 1, short: "Пн" },
  { id: 2, short: "Вт" },
  { id: 3, short: "Ср" },
  { id: 4, short: "Чт" },
  { id: 5, short: "Пт" },
  { id: 6, short: "Сб" },
  { id: 0, short: "Вс" },
];

const DURATION_PRESETS = [
  { label: "1 ч", minutes: 60 },
  { label: "2 ч", minutes: 120 },
  { label: "3 ч", minutes: 180 },
  { label: "4 ч", minutes: 240 },
  { label: "5 ч", minutes: 300 },
  { label: "6 ч", minutes: 360 },
  { label: "Ночь 10 ч", minutes: 600 },
];

function getNowInTimezone(tz: string): { weekday: number; minutes: number } {
  try {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: tz || "Europe/Moscow",
      weekday: "short",
      hour: "numeric",
      minute: "numeric",
      hour12: false,
    });
    const parts = fmt.formatToParts(new Date());
    const wdStr = parts.find((p) => p.type === "weekday")?.value || "Mon";
    const h = Number(parts.find((p) => p.type === "hour")?.value || 0) % 24;
    const m = Number(parts.find((p) => p.type === "minute")?.value || 0);
    const map: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    return { weekday: map[wdStr] ?? new Date().getDay(), minutes: h * 60 + m };
  } catch {
    const d = new Date();
    return { weekday: d.getDay(), minutes: d.getHours() * 60 + d.getMinutes() };
  }
}

interface PriceCalculatorButtonProps {
  clubId: string | number;
  timezone?: string;
  variant?: "header" | "utility";
}

export function PriceCalculatorButton({
  clubId,
  timezone = "Europe/Moscow",
  variant = "header",
}: PriceCalculatorButtonProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"prices" | "calc">("prices");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matrix, setMatrix] = useState<LangamePriceMatrix | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [clubTz, setClubTz] = useState(timezone);
  const [notConfigured, setNotConfigured] = useState(false);

  // Price & calculator controls
  const initialNow = useMemo(() => getNowInTimezone(clubTz), [clubTz]);
  const [selectedWeekday, setSelectedWeekday] = useState<number>(initialNow.weekday);
  const [calcZoneId, setCalcZoneId] = useState<number>(0);
  const [calcPcCount, setCalcPcCount] = useState<number>(1);
  const [calcStartTime, setCalcStartTime] = useState<string>(
    formatMinutesToHHMM(initialNow.minutes)
  );
  const [calcDurationMinutes, setCalcDurationMinutes] = useState<number>(180);
  const [copied, setCopied] = useState(false);

  const loadMatrix = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/clubs/${clubId}/price-matrix${forceRefresh ? "?refresh=1" : ""}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Не удалось загрузить прайс");
        if (data.timezone) setClubTz(data.timezone);
        if (!data.configured || !data.enabled) {
          setNotConfigured(true);
          setMatrix(null);
          return;
        }
        setNotConfigured(false);
        setMatrix(data.matrix || null);
        setUpdatedAt(data.updatedAt || null);
        if (data.matrix?.zones?.length > 0) {
          setCalcZoneId((prev) =>
            data.matrix.zones.some((z: any) => z.id === prev) ? prev : data.matrix.zones[0].id
          );
        }
      } catch (e: any) {
        setError(e?.message || "Ошибка загрузки прайса");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [clubId]
  );

  useEffect(() => {
    if (open) {
      const now = getNowInTimezone(clubTz);
      setSelectedWeekday(now.weekday);
      setCalcStartTime(formatMinutesToHHMM(now.minutes));
      if (!matrix && !loading) {
        loadMatrix(false);
      }
    }
  }, [open, clubTz, matrix, loading, loadMatrix]);

  const nowInfo = useMemo(() => getNowInTimezone(clubTz), [clubTz, open]);

  const snapshots = useMemo(() => {
    if (!matrix) return [];
    return matrix.zones
      .map((z) => getCurrentZoneSnapshot(matrix, z.id, selectedWeekday, nowInfo.minutes))
      .filter(Boolean);
  }, [matrix, selectedWeekday, nowInfo.minutes]);

  const quote = useMemo(() => {
    if (!matrix || !calcZoneId) return null;
    return calculateSessionQuote(matrix, {
      zoneId: calcZoneId,
      pcCount: calcPcCount,
      weekday: selectedWeekday,
      startMinutes: parseTimeToMinutes(calcStartTime),
      durationMinutes: calcDurationMinutes,
    });
  }, [matrix, calcZoneId, calcPcCount, selectedWeekday, calcStartTime, calcDurationMinutes]);

  const handleCopyQuote = () => {
    if (!quote) return;
    const hrs = Math.round((quote.durationMinutes / 60) * 10) / 10;
    const wdLabel = WEEKDAYS.find((w) => w.id === selectedWeekday)?.short || "";
    const endStr = formatMinutesToHHMM(
      parseTimeToMinutes(calcStartTime) + quote.durationMinutes
    );
    const lines: string[] = [
      `Зона: ${quote.zoneName} · ${quote.pcCount} ПК`,
      `Время: ${wdLabel}, ${calcStartTime}–${endStr} (${hrs} ч)`,
    ];
    if (quote.hourlyAllPcs !== null) {
      lines.push(
        `Почасовой: ${quote.hourlyAllPcs.toLocaleString("ru-RU")} ₽${
          quote.pcCount > 1 ? ` (${quote.hourlyPerPc} ₽/ПК)` : ""
        }`
      );
    }
    if (quote.bestPackage) {
      const bp = quote.bestPackage;
      lines.push(
        `Выгоднее пакет «${bp.name}»: ${bp.totalAllPcs.toLocaleString("ru-RU")} ₽${
          bp.savingsAllPcs > 0 ? ` (экономия ${bp.savingsAllPcs.toLocaleString("ru-RU")} ₽)` : ""
        }`
      );
    }
    navigator.clipboard?.writeText(lines.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      {variant === "utility" ? (
        <Button
          variant="outline"
          className="h-10 text-xs shadow-none border-border bg-card hover:bg-accent hover:text-accent-foreground gap-1.5"
          onClick={() => setOpen(true)}
        >
          <Calculator className="h-3.5 w-3.5 text-emerald-600" />
          Прайс
        </Button>
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="h-9 rounded-xl border-slate-200 bg-white text-slate-800 hover:bg-slate-50 gap-1.5 shadow-xs"
          onClick={() => setOpen(true)}
        >
          <Calculator className="h-4 w-4 text-emerald-600" />
          <span>Прайс и калькулятор</span>
        </Button>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-5"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Tag className="h-4 w-4 text-emerald-600" />
                  Прайс-лист и калькулятор
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {updatedAt
                    ? `Актуально из LANGAME · обновлено ${new Date(updatedAt).toLocaleString("ru-RU")}`
                    : "Тарифы и пакеты клуба по зонам"}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {!notConfigured && (
                  <button
                    type="button"
                    onClick={() => loadMatrix(true)}
                    disabled={refreshing || loading}
                    title="Обновить прайс из LANGAME"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                    <span className="hidden sm:inline">Обновить</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Tabs + Weekday switcher */}
            {!notConfigured && matrix && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-2.5">
                <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5">
                  <button
                    type="button"
                    onClick={() => setTab("prices")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                      tab === "prices"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Текущий прайс
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("calc")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all flex items-center gap-1.5 ${
                      tab === "calc"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Calculator className="h-3.5 w-3.5" />
                    Калькулятор
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  {WEEKDAYS.map((w) => {
                    const isToday = w.id === nowInfo.weekday;
                    const active = selectedWeekday === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setSelectedWeekday(w.id)}
                        className={`relative rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                          active
                            ? "bg-slate-900 text-white"
                            : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                        }`}
                      >
                        {w.short}
                        {isToday && (
                          <span
                            className={`absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full ${
                              active ? "bg-emerald-400" : "bg-emerald-500"
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5">
              {loading ? (
                <div className="flex flex-col items-center justify-center py-16 text-xs text-slate-500 gap-2">
                  <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
                  Загружаем актуальный прайс из LANGAME...
                </div>
              ) : error ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
                  {error}
                </div>
              ) : notConfigured || !matrix ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 space-y-2">
                  <p className="font-semibold text-slate-800">Прайс из LANGAME ещё не подключён</p>
                  <p>
                    Подключите LANGAME MCP в «Настройки клуба → Общие» и включите опцию «Кнопка Прайс и калькулятор».
                  </p>
                </div>
              ) : tab === "prices" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {snapshots.map((snap) => {
                    if (!snap) return null;
                    return (
                      <div
                        key={snap.zoneId}
                        className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3 hover:border-slate-300 transition-colors"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                                {snap.zoneName}
                                {snap.pcCount > 0 && (
                                  <span className="text-[10px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                    {snap.pcCount} ПК
                                  </span>
                                )}
                              </div>
                              {snap.dayGroupName && (
                                <div className="text-[11px] text-slate-400 mt-0.5">
                                  {snap.dayGroupName}
                                </div>
                              )}
                            </div>

                            {snap.currentHourlyPrice !== null && (
                              <div className="text-right">
                                <div className="text-lg font-black text-slate-900 leading-none">
                                  {snap.currentHourlyPrice} ₽
                                  <span className="text-[11px] font-semibold text-slate-400">/ч</span>
                                </div>
                                {snap.currentSlot && (
                                  <div className="text-[10px] text-emerald-700 font-medium mt-1">
                                    {snap.currentSlot.from}–{snap.currentSlot.to}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {snap.nextChange && (
                            <div className="mt-2 inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200/70 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                              <Clock className="h-3 w-3" />
                              с {snap.nextChange.at} → {snap.nextChange.price} ₽/ч
                            </div>
                          )}

                          {snap.packages.length > 0 && (
                            <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5">
                              {snap.packages.map((pkg) => (
                                <div
                                  key={pkg.id}
                                  className="flex items-center justify-between text-xs gap-2"
                                >
                                  <div className="min-w-0 truncate text-slate-700 flex items-center gap-1.5">
                                    <span
                                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                        pkg.availableNow ? "bg-emerald-500" : "bg-slate-300"
                                      }`}
                                      title={pkg.availableNow ? "Доступен сейчас" : pkg.windowLabel}
                                    />
                                    <span className="truncate font-medium">{pkg.name}</span>
                                    {pkg.stopTime && (
                                      <span className="text-[10px] text-slate-400 shrink-0">
                                        до {pkg.stopTime}
                                      </span>
                                    )}
                                  </div>
                                  <span className="font-bold text-slate-900 shrink-0">
                                    {pkg.price} ₽
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setCalcZoneId(snap.zoneId);
                            setTab("calc");
                          }}
                          className="w-full inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Посчитать в калькуляторе
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* Calculator Tab */
                <div className="space-y-4">
                  {/* Zone picker */}
                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5 block">
                      1. Зона
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {matrix.zones.map((z) => (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() => setCalcZoneId(z.id)}
                          className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all border ${
                            calcZoneId === z.id
                              ? "bg-slate-900 text-white border-slate-900"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                          }`}
                        >
                          {z.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Controls grid */}
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5 block">
                        2. Кол-во ПК
                      </label>
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setCalcPcCount(n)}
                            className={`h-9 w-9 rounded-lg text-xs font-bold border ${
                              calcPcCount === n
                                ? "bg-slate-900 text-white border-slate-900"
                                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={calcPcCount}
                          onChange={(e) =>
                            setCalcPcCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                          }
                          className="h-9 w-14 rounded-lg border border-slate-200 px-2 text-center text-xs font-bold outline-none focus:border-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5 block">
                        3. Время старта
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="time"
                          value={calcStartTime}
                          onChange={(e) => setCalcStartTime(e.target.value)}
                          className="h-9 flex-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold outline-none focus:border-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const n = getNowInTimezone(clubTz);
                            setSelectedWeekday(n.weekday);
                            setCalcStartTime(formatMinutesToHHMM(n.minutes));
                          }}
                          className="h-9 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Сейчас
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5 block">
                        4. Длительность (ч)
                      </label>
                      <input
                        type="number"
                        min={0.5}
                        max={24}
                        step={0.5}
                        value={Math.round((calcDurationMinutes / 60) * 10) / 10}
                        onChange={(e) =>
                          setCalcDurationMinutes(
                            Math.max(30, Math.min(1440, Math.round((Number(e.target.value) || 1) * 60)))
                          )
                        }
                        className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs font-bold outline-none focus:border-slate-900"
                      />
                    </div>
                  </div>

                  {/* Duration presets */}
                  <div className="flex flex-wrap gap-1.5">
                    {DURATION_PRESETS.map((p) => (
                      <button
                        key={p.minutes}
                        type="button"
                        onClick={() => setCalcDurationMinutes(p.minutes)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors ${
                          calcDurationMinutes === p.minutes
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {/* Calculation Result */}
                  {quote && (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                          <Monitor className="h-4 w-4 text-slate-500" />
                          <span>
                            {quote.zoneName} · {quote.pcCount} ПК · {calcStartTime}–
                            {formatMinutesToHHMM(
                              parseTimeToMinutes(calcStartTime) + quote.durationMinutes
                            )}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyQuote}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {copied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              Скопировано
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Скопировать
                            </>
                          )}
                        </button>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        {/* Hourly */}
                        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                          <div className="text-[11px] font-semibold text-slate-500">
                            Почасовой тариф
                          </div>
                          <div className="mt-1 text-2xl font-black text-slate-900">
                            {quote.hourlyAllPcs !== null
                              ? `${quote.hourlyAllPcs.toLocaleString("ru-RU")} ₽`
                              : "—"}
                          </div>
                          {quote.pcCount > 1 && quote.hourlyPerPc !== null && (
                            <div className="text-[11px] text-slate-500">
                              {quote.hourlyPerPc.toLocaleString("ru-RU")} ₽ за 1 ПК
                            </div>
                          )}
                          {quote.segments.length > 0 && (
                            <div className="mt-2 space-y-0.5 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                              {quote.segments.map((seg, i) => (
                                <div key={i} className="flex justify-between">
                                  <span>
                                    {seg.from}–{seg.to} ({Math.round((seg.minutes / 60) * 10) / 10}ч ×{" "}
                                    {seg.hourlyRate} ₽)
                                  </span>
                                  <span className="font-semibold">{seg.cost} ₽</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Best package */}
                        <div
                          className={`rounded-xl border p-3.5 ${
                            quote.bestPackage
                              ? "border-emerald-300 bg-emerald-50/70"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1">
                              <Sparkles className="h-3.5 w-3.5" />
                              Лучший пакет
                            </span>
                            {quote.bestPackage && quote.bestPackage.savingsAllPcs > 0 && (
                              <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                −{quote.bestPackage.savingsAllPcs.toLocaleString("ru-RU")} ₽
                              </span>
                            )}
                          </div>

                          {quote.bestPackage ? (
                            <>
                              <div className="mt-1 text-2xl font-black text-emerald-950">
                                {quote.bestPackage.totalAllPcs.toLocaleString("ru-RU")} ₽
                              </div>
                              <div className="text-xs font-semibold text-emerald-900 mt-0.5">
                                {quote.bestPackage.name}
                                {quote.bestPackage.stopTime
                                  ? ` (до ${quote.bestPackage.stopTime})`
                                  : ""}
                              </div>
                              <div className="text-[11px] text-emerald-800/80 mt-1">
                                {quote.pcCount > 1 && (
                                  <span>
                                    {quote.bestPackage.totalPerPc.toLocaleString("ru-RU")} ₽/ПК ·{" "}
                                  </span>
                                )}
                                {quote.bestPackage.extraHourlyMinutes > 0
                                  ? `пакет ${quote.bestPackage.packagePricePerPc} ₽ + доплата ${
                                      Math.round((quote.bestPackage.extraHourlyMinutes / 60) * 10) / 10
                                    }ч (${quote.bestPackage.extraHourlyCostPerPc} ₽)`
                                  : `полностью покрывает время`}
                              </div>
                            </>
                          ) : (
                            <div className="mt-2 text-xs text-slate-500">
                              Для выбранного времени почасовой тариф выгоднее пакетов.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
