"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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

const MINUTE_PRESETS = [
  { label: "30 мин", minutes: 30 },
  { label: "60 мин", minutes: 60 },
  { label: "90 мин", minutes: 90 },
  { label: "120 мин", minutes: 120 },
  { label: "180 мин", minutes: 180 },
  { label: "300 мин", minutes: 300 },
  { label: "600 мин", minutes: 600 },
];

interface StoredPricePayload {
  matrix: LangamePriceMatrix;
  updatedAt: string | null;
  timezone: string;
}

function getStorageKey(clubId: string | number) {
  return `dashadmin_price_matrix_v1_${clubId}`;
}

function readCachedMatrix(clubId: string | number): StoredPricePayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getStorageKey(clubId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.matrix && Array.isArray(parsed.matrix.zones) && parsed.matrix.zones.length > 0) {
      return parsed as StoredPricePayload;
    }
  } catch {
    // ignore corrupted cache
  }
  return null;
}

function writeCachedMatrix(clubId: string | number, payload: StoredPricePayload) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getStorageKey(clubId), JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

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

function formatMinutesHuman(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes));
  if (m < 60) return `${m} мин`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${m} мин (${h} ч)` : `${m} мин (${h} ч ${rem} м)`;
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

  const initialNow = useMemo(() => getNowInTimezone(clubTz), [clubTz]);
  const [selectedWeekday, setSelectedWeekday] = useState<number>(initialNow.weekday);
  const [calcZoneId, setCalcZoneId] = useState<number>(0);
  const [calcPcInput, setCalcPcInput] = useState<string>("1");
  const [calcStartTime, setCalcStartTime] = useState<string>(
    formatMinutesToHHMM(initialNow.minutes)
  );
  const [calcDurationInput, setCalcDurationInput] = useState<string>("180");
  const [copied, setCopied] = useState(false);

  const calcPcCount = Math.max(1, Math.min(50, parseInt(calcPcInput, 10) || 1));
  const calcDurationMinutes = parseInt(calcDurationInput, 10) || 0;

  const applyMatrix = useCallback((payload: StoredPricePayload) => {
    setMatrix(payload.matrix);
    setUpdatedAt(payload.updatedAt);
    if (payload.timezone) setClubTz(payload.timezone);
    setNotConfigured(false);
    if (payload.matrix.zones.length > 0) {
      setCalcZoneId((prev) =>
        payload.matrix.zones.some((z) => z.id === prev) ? prev : payload.matrix.zones[0].id
      );
    }
  }, []);

  const loadMatrix = useCallback(
    async (forceRefresh = false) => {
      // One-time load: use localStorage cache unless explicitly refreshed
      if (!forceRefresh) {
        const local = readCachedMatrix(clubId);
        if (local) {
          applyMatrix(local);
          return;
        }
      }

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
        if (!data.configured || !data.enabled) {
          setNotConfigured(true);
          setMatrix(null);
          return;
        }
        if (data.matrix) {
          const payload: StoredPricePayload = {
            matrix: data.matrix,
            updatedAt: data.updatedAt || data.matrix.fetchedAt || null,
            timezone: data.timezone || timezone,
          };
          writeCachedMatrix(clubId, payload);
          applyMatrix(payload);
        }
      } catch (e: any) {
        setError(e?.message || "Ошибка загрузки прайса");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [clubId, timezone, applyMatrix]
  );

  // Hydrate once from localStorage on mount so modal opens with zero flicker
  useEffect(() => {
    const local = readCachedMatrix(clubId);
    if (local) applyMatrix(local);
  }, [clubId, applyMatrix]);

  useEffect(() => {
    if (!open) return;
    const now = getNowInTimezone(clubTz);
    setSelectedWeekday(now.weekday);
    setCalcStartTime(formatMinutesToHHMM(now.minutes));
    if (!matrix && !loading) {
      loadMatrix(false);
    }
  }, [open, clubTz, matrix, loading, loadMatrix]);

  const nowInfo = useMemo(() => getNowInTimezone(clubTz), [clubTz, open]);

  const snapshots = useMemo(() => {
    if (!matrix) return [];
    return matrix.zones
      .map((z) => getCurrentZoneSnapshot(matrix, z.id, selectedWeekday, nowInfo.minutes))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
  }, [matrix, selectedWeekday, nowInfo.minutes]);

  // Earliest upcoming tariff shift across all zones (for instant top-line glance)
  const globalNextShift = useMemo(() => {
    const times = snapshots
      .map((s) => s.nextChange?.at)
      .filter((t): t is string => Boolean(t));
    if (times.length === 0) return null;
    const curMin = nowInfo.minutes;
    let bestTime: string | null = null;
    let bestDelta = Infinity;
    for (const t of times) {
      let delta = parseTimeToMinutes(t) - curMin;
      if (delta <= 0) delta += 1440;
      if (delta < bestDelta) {
        bestDelta = delta;
        bestTime = t;
      }
    }
    return bestTime;
  }, [snapshots, nowInfo.minutes]);

  const currentDayGroupName = snapshots[0]?.dayGroupName || null;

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
    const wdLabel = WEEKDAYS.find((w) => w.id === selectedWeekday)?.short || "";
    const endStr = formatMinutesToHHMM(
      parseTimeToMinutes(calcStartTime) + quote.durationMinutes
    );
    const lines: string[] = [
      `${quote.zoneName} · ${quote.pcCount} ПК`,
      `${wdLabel}, ${calcStartTime}–${endStr} (${formatMinutesHuman(quote.durationMinutes)})`,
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
        `Пакет «${bp.name}»: ${bp.totalAllPcs.toLocaleString("ru-RU")} ₽${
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
          className="h-10 text-xs shadow-none border-border bg-card hover:bg-accent hover:text-accent-foreground"
          onClick={() => setOpen(true)}
        >
          Прайс
        </Button>
      ) : (
        <Button
          variant="outline"
          className="h-11 md:h-10 rounded-xl border-border bg-card text-foreground hover:bg-accent"
          onClick={() => setOpen(true)}
        >
          Прайс
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          style={
            variant === "utility"
              ? ({
                  ["--background" as any]: "oklch(0.12 0.01 250)",
                  ["--foreground" as any]: "oklch(0.96 0.005 250)",
                  ["--card" as any]: "oklch(0.20 0.01 250)",
                  ["--card-foreground" as any]: "oklch(0.96 0.005 250)",
                  ["--popover" as any]: "oklch(0.20 0.01 250)",
                  ["--border" as any]: "oklch(0.30 0.01 250)",
                  ["--input" as any]: "oklch(0.30 0.01 250)",
                  ["--muted" as any]: "oklch(0.25 0.01 250)",
                  ["--muted-foreground" as any]: "oklch(0.68 0.01 250)",
                  ["--accent" as any]: "oklch(0.28 0.01 250)",
                  ["--accent-foreground" as any]: "oklch(0.96 0.005 250)",
                  ["--primary" as any]: "oklch(0.95 0.005 250)",
                  ["--primary-foreground" as any]: "oklch(0.12 0.01 250)",
                  colorScheme: "dark",
                } as React.CSSProperties)
              : undefined
          }
          className={`max-w-2xl p-0 gap-0 overflow-hidden bg-card text-foreground border-border rounded-2xl max-h-[90vh] flex flex-col ${
            variant === "utility" ? "dark" : ""
          }`}
        >
          {/* Header */}
          <DialogHeader className="px-5 py-4 border-b border-border flex-row items-center justify-between space-y-0 text-left">
            <div className="min-w-0 pr-8">
              <DialogTitle className="text-base font-bold tracking-tight text-foreground">
                Прайс и калькулятор
              </DialogTitle>
              <div className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                {currentDayGroupName ? `${currentDayGroupName} · ` : ""}
                сейчас {formatMinutesToHHMM(nowInfo.minutes)}
                {globalNextShift ? ` · смена тарифа в ${globalNextShift}` : ""}
              </div>
            </div>
            {!notConfigured && (
              <button
                type="button"
                onClick={() => loadMatrix(true)}
                disabled={refreshing || loading}
                className="mr-6 shrink-0 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-50 transition-colors"
              >
                {refreshing ? "Обновление..." : "Обновить"}
              </button>
            )}
          </DialogHeader>

          {/* Navigation bar: PillTabs + Weekdays */}
          {!notConfigured && matrix && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b border-border bg-background/50">
              <div className="inline-flex rounded-xl border border-border bg-card p-1">
                <button
                  type="button"
                  onClick={() => setTab("prices")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    tab === "prices"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Текущий прайс
                </button>
                <button
                  type="button"
                  onClick={() => setTab("calc")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    tab === "calc"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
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
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-card text-muted-foreground hover:text-foreground"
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
          <div className="flex-1 overflow-y-auto px-5 py-4">
            {loading ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                Загрузка прайса...
              </div>
            ) : error ? (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive">
                {error}
              </div>
            ) : notConfigured || !matrix ? (
              <div className="py-10 text-center text-xs text-muted-foreground space-y-1.5">
                <div className="font-semibold text-foreground">Прайс не подключён</div>
                <div>Включите LANGAME MCP в Общих настройках клуба.</div>
              </div>
            ) : tab === "prices" ? (
              /* Scannable flat list (1 card deep, divide-y, active packages only) */
              <div className="divide-y divide-border">
                {snapshots.map((snap) => {
                  const activePackages = snap.packages.filter((p) => p.availableNow);
                  return (
                    <div key={snap.zoneId} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex items-baseline justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="text-sm font-bold text-foreground">
                              {snap.zoneName}
                            </span>
                            {snap.nextChange && (
                              <span className="text-xs text-muted-foreground tabular-nums">
                                с {snap.nextChange.at} → {snap.nextChange.price} ₽/ч
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-baseline gap-3 shrink-0">
                          {snap.currentHourlyPrice !== null && (
                            <div className="text-base font-bold text-foreground tabular-nums">
                              {snap.currentHourlyPrice} ₽
                              <span className="text-xs font-normal text-muted-foreground">/ч</span>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setCalcZoneId(snap.zoneId);
                              setTab("calc");
                            }}
                            className="text-xs font-semibold text-muted-foreground hover:text-foreground underline underline-offset-4"
                          >
                            Расчёт
                          </button>
                        </div>
                      </div>

                      {activePackages.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {activePackages.map((pkg) => (
                            <button
                              key={pkg.id}
                              type="button"
                              onClick={() => {
                                setCalcZoneId(snap.zoneId);
                                if (pkg.durationMinutes > 0) {
                                  setCalcDurationInput(String(pkg.durationMinutes));
                                }
                                setTab("calc");
                              }}
                              className="inline-flex items-baseline gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-xs hover:bg-accent transition-colors tabular-nums"
                            >
                              <span className="text-muted-foreground">
                                {pkg.name}
                                {pkg.stopTime ? ` до ${pkg.stopTime}` : ""}
                              </span>
                              <span className="font-semibold text-foreground">{pkg.price} ₽</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Calculator Tab — minutes-based, flat & monochrome */
              <div className="space-y-5">
                {/* 1. Zone */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Зона
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {matrix.zones.map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        onClick={() => setCalcZoneId(z.id)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors ${
                          calcZoneId === z.id
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-foreground border-border hover:bg-accent"
                        }`}
                      >
                        {z.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. PC count, Start time, Minutes */}
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      ПК
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCalcPcInput(String(n))}
                          className={`h-9 w-9 rounded-lg text-xs font-semibold border tabular-nums transition-colors ${
                            calcPcInput === String(n)
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-background text-foreground border-border hover:bg-accent"
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                      <input
                        type="text"
                        inputMode="numeric"
                        value={calcPcInput}
                        onChange={(e) => setCalcPcInput(e.target.value.replace(/\D/g, "").slice(0, 2))}
                        placeholder="1"
                        className="h-9 w-14 rounded-lg border border-border bg-background px-2 text-center text-xs font-semibold text-foreground tabular-nums outline-none focus:border-foreground"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Старт
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        value={calcStartTime}
                        onChange={(e) => setCalcStartTime(e.target.value)}
                        className="h-9 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs font-semibold text-foreground tabular-nums outline-none focus:border-foreground"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const n = getNowInTimezone(clubTz);
                          setSelectedWeekday(n.weekday);
                          setCalcStartTime(formatMinutesToHHMM(n.minutes));
                        }}
                        className="h-9 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent"
                      >
                        Сейчас
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Минуты
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={calcDurationInput}
                      onChange={(e) => setCalcDurationInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      placeholder="Например, 90"
                      className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground tabular-nums outline-none focus:border-foreground"
                    />
                  </div>
                </div>

                {/* Minute presets */}
                <div className="flex flex-wrap gap-1.5">
                  {MINUTE_PRESETS.map((p) => (
                    <button
                      key={p.minutes}
                      type="button"
                      onClick={() => setCalcDurationInput(String(p.minutes))}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold border tabular-nums transition-colors ${
                        calcDurationInput === String(p.minutes)
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background text-muted-foreground border-border hover:text-foreground hover:bg-accent"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                {/* Quote Result — flat, 1 level deep */}
                {quote && (
                  <div className="rounded-xl border border-border bg-background divide-y divide-border">
                    <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                      <span className="text-muted-foreground tabular-nums">
                        {quote.zoneName} · {quote.pcCount} ПК · {calcStartTime}–
                        {formatMinutesToHHMM(
                          parseTimeToMinutes(calcStartTime) + quote.durationMinutes
                        )}{" "}
                        ({formatMinutesHuman(quote.durationMinutes)})
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyQuote}
                        className="shrink-0 font-semibold text-foreground hover:opacity-75"
                      >
                        {copied ? "Скопировано" : "Копировать"}
                      </button>
                    </div>

                    <div className="grid sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border">
                      {/* Hourly */}
                      <div className="p-4 space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Почасовой
                        </div>
                        <div className="text-2xl font-bold text-foreground tabular-nums">
                          {quote.hourlyAllPcs !== null
                            ? `${quote.hourlyAllPcs.toLocaleString("ru-RU")} ₽`
                            : "—"}
                        </div>
                        {quote.pcCount > 1 && quote.hourlyPerPc !== null && (
                          <div className="text-xs text-muted-foreground tabular-nums">
                            {quote.hourlyPerPc.toLocaleString("ru-RU")} ₽ за 1 ПК
                          </div>
                        )}
                        {quote.segments.length > 0 && (
                          <div className="pt-2 border-t border-border space-y-1 text-xs text-muted-foreground tabular-nums">
                            {quote.segments.map((seg, i) => (
                              <div key={i} className="flex justify-between gap-2">
                                <span>
                                  {seg.from}–{seg.to} · {seg.minutes} мин × {seg.hourlyRate} ₽/ч
                                </span>
                                <span className="font-semibold text-foreground">{seg.cost} ₽</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Best package */}
                      <div className="p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Выгодный пакет
                          </span>
                          {quote.bestPackage && quote.bestPackage.savingsAllPcs > 0 && (
                            <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-500 tabular-nums">
                              −{quote.bestPackage.savingsAllPcs.toLocaleString("ru-RU")} ₽
                            </span>
                          )}
                        </div>

                        {quote.bestPackage ? (
                          <>
                            <div className="text-2xl font-bold text-emerald-500 tabular-nums">
                              {quote.bestPackage.totalAllPcs.toLocaleString("ru-RU")} ₽
                            </div>
                            <div className="text-xs font-semibold text-foreground">
                              {quote.bestPackage.name}
                              {quote.bestPackage.stopTime ? ` (до ${quote.bestPackage.stopTime})` : ""}
                            </div>
                            <div className="text-xs text-muted-foreground tabular-nums">
                              {quote.pcCount > 1 && (
                                <span>
                                  {quote.bestPackage.totalPerPc.toLocaleString("ru-RU")} ₽/ПК ·{" "}
                                </span>
                              )}
                              {quote.bestPackage.extraHourlyMinutes > 0
                                ? `пакет ${quote.bestPackage.packagePricePerPc} ₽ + доплата ${quote.bestPackage.extraHourlyMinutes} мин (${quote.bestPackage.extraHourlyCostPerPc} ₽)`
                                : "полностью покрывает время"}
                            </div>
                          </>
                        ) : (
                          <div className="text-xs text-muted-foreground pt-1">
                            Почасовой тариф выгоднее пакетов.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Subtle footer with cache date */}
          {updatedAt && (
            <div className="px-5 py-2.5 border-t border-border bg-background/50 text-[11px] text-muted-foreground tabular-nums">
              Прайс загружен: {new Date(updatedAt).toLocaleString("ru-RU")}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
