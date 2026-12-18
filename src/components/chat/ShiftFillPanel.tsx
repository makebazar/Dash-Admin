"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Send,
  Sparkles,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Crown,
  Monitor,
  Clock,
  CheckCircle2,
  AlertCircle,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { applyGuestNameToTemplate } from "@/lib/guest-name";

interface Candidate {
  guestToken: string;
  name: string;
  firstName?: string | null;
  phoneDisplay: string;
  status: string;
  isWhale: boolean;
  valueCategory: string;
  favoriteZone: string;
  favoriteSeat: string;
  favoriteTariff: string;
  preferredTime: string;
  favoriteDay: string;
  topZones?: Array<{ zone: string; hours: number; sessions: number }>;
  topSeatsDetailed?: Array<{ seat: string; zone?: string; count: number }>;
  topDays?: string[];
  daysSince: number | null;
  lastVisitDate?: string | null;
  visits: number;
  playedHours?: number;
  totalSpent?: number;
  avgCheck?: number;
  balanceMain?: number;
  balanceBonus?: number;
  balanceTotal: number;
  hasTelegram: boolean | null;
  hasWhatsApp: boolean | null;
  hasMax: boolean | null;
  matchScore: number;
  matchReasons: string[];
  onCooldown?: boolean;
}

interface ShiftFillTemplate {
  id: string;
  title: string;
  text: string;
}

interface CandidatesResponse {
  enabled: boolean;
  error?: string;
  snapshotName: string | null;
  availableZones: string[];
  candidates: Candidate[];
  totalMatched: number;
  cooldownSkipped: number;
  sentTodayByEmployee: number;
  dailyLimitPerEmployee: number;
  remainingToday: number;
  canEditText: boolean;
  hidePhones: boolean;
  settings?: {
    guestCooldownDays: number;
    maxBatchSize: number;
    useAiRewrite: boolean;
    channelPriority?: Array<"TELEGRAM" | "WHATSAPP" | "MAX">;
    templates: ShiftFillTemplate[];
  };
}

const DAYS = [
  "Понедельник",
  "Вторник",
  "Среда",
  "Четверг",
  "Пятница",
  "Суббота",
  "Воскресенье",
];

const SHORT_DAY: Record<string, string> = {
  Понедельник: "Пн",
  Вторник: "Вт",
  Среда: "Ср",
  Четверг: "Чт",
  Пятница: "Пт",
  Суббота: "Сб",
  Воскресенье: "Вс",
};

const TIME_SHORT: Record<string, string> = {
  morning: "Утро",
  day: "День",
  evening: "Вечер",
  night: "Ночь",
};

type AudienceFilter =
  | "all"
  | "hot"
  | "cooling"
  | "returning"
  | "vip"
  | "with_balance"
  | "regular"
  | "newbie";

function getTodayDayName(): string {
  const jsDay = new Date().getDay(); // 0=Sun..6=Sat
  const map = [
    "Воскресенье",
    "Понедельник",
    "Вторник",
    "Среда",
    "Четверг",
    "Пятница",
    "Суббота",
  ];
  return map[jsDay] || "all";
}

function getCurrentTimeSlot(): "morning" | "day" | "evening" | "night" {
  const h = new Date().getHours();
  if (h >= 22 || h < 6) return "night";
  if (h >= 6 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "day";
  return "evening";
}

function previewText(tpl: string, c?: Candidate): string {
  if (!c) return tpl;
  const bal = c.balanceTotal || 0;
  const balCat =
    bal >= 500
      ? "более 500 ₽"
      : bal >= 300
        ? "более 300 ₽"
        : bal >= 100
          ? "более 100 ₽"
          : `${bal} ₽`;
  return applyGuestNameToTemplate(tpl, c.name)
    .replace(/\{Любимая_Зона\}/g, c.favoriteZone || "зале")
    .replace(/\{Любимый_ПК\}/g, c.favoriteSeat || "любимом ПК")
    .replace(/\{Любимый_Тариф\}/g, c.favoriteTariff || "игровом тарифе")
    .replace(/\{Категория_Баланса\}/g, balCat)
    .replace(/\{Общий_Баланс\}/g, `${bal} ₽`);
}

export function ShiftFillPanel({ clubId }: { clubId: string }) {
  const [guestSearch, setGuestSearch] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [zone, setZone] = useState<string>("all");
  const [seat, setSeat] = useState<string>("");
  const [day, setDay] = useState<string>(() => getTodayDayName());
  const [time, setTime] = useState<string>(() => getCurrentTimeSlot());
  const [audience, setAudience] = useState<AudienceFilter>("all");
  const [strictDay, setStrictDay] = useState(false);
  const [strictTime, setStrictTime] = useState(false);

  const [data, setData] = useState<CandidatesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTokens, setSelectedTokens] = useState<string[]>([]);
  const [templateId, setTemplateId] = useState<string>("");
  const [customText, setCustomText] = useState<string>("");
  const [channelMode, setChannelMode] = useState<"AUTO" | "TELEGRAM" | "WHATSAPP" | "MAX">("AUTO");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(guestSearch.trim()), 280);
    return () => clearTimeout(t);
  }, [guestSearch]);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (debouncedSearch) qs.set("q", debouncedSearch);
      if (zone !== "all") qs.set("zone", zone);
      if (seat.trim()) qs.set("seat", seat.trim());
      if (day !== "all") qs.set("day", day);
      if (time !== "all") qs.set("time", time);
      if (audience !== "all") qs.set("audience", audience);
      if (strictDay) qs.set("strictDay", "true");
      if (strictTime) qs.set("strictTime", "true");

      const res = await fetch(
        `/api/clubs/${clubId}/messenger/shift-fill/candidates?${qs.toString()}`,
        { cache: "no-store" }
      );
      const json: CandidatesResponse = await res.json();
      setData(json);
      setSelectedTokens([]);
      if (json.settings?.templates?.length && !templateId) {
        setTemplateId(json.settings.templates[0].id);
        setCustomText(json.settings.templates[0].text);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [clubId, debouncedSearch, zone, seat, day, time, audience, strictDay, strictTime, templateId]);

  useEffect(() => {
    loadCandidates();
  }, [loadCandidates]);

  const activeTemplate = useMemo(() => {
    const list = data?.settings?.templates || [];
    return list.find((t) => t.id === templateId) || list[0] || null;
  }, [data, templateId]);

  const maxBatch = data?.settings?.maxBatchSize ?? 10;

  const toggleToken = (token: string) => {
    setSelectedTokens((prev) => {
      if (prev.includes(token)) return prev.filter((x) => x !== token);
      if (prev.length >= maxBatch) return prev;
      return [...prev, token];
    });
  };

  const handleSend = async (tokensToSend: string[]) => {
    if (tokensToSend.length === 0 || sending) return;
    setSending(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/shift-fill/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestTokens: tokensToSend,
          templateId: activeTemplate?.id,
          customText: data?.canEditText ? customText : undefined,
          zoneLabel: zone !== "all" ? zone : undefined,
          channelMode,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || "Не удалось отправить приглашения");
      setNotice({
        ok: true,
        text: `Отправлено приглашений: ${json.sent}${
          json.skippedCooldown ? ` (пропущено по кулдауну: ${json.skippedCooldown})` : ""
        }. Ответы гостей придут во вкладку «Гости».`,
      });
      await loadCandidates();
    } catch (err: any) {
      setNotice({ ok: false, text: err?.message || "Ошибка отправки" });
    } finally {
      setSending(false);
    }
  };

  if (data && data.enabled === false) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center bg-background">
        <div className="max-w-md rounded-2xl border border-border bg-card p-8 text-xs text-muted-foreground">
          {data.error || "Инструмент отключён владельцем в настройках Маркетинга."}
        </div>
      </div>
    );
  }

  const firstPreviewGuest =
    data?.candidates.find((c) => selectedTokens.includes(c.guestToken)) || data?.candidates[0];

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-background text-foreground">
      <div className="mx-auto max-w-6xl space-y-4">
        {/* Top Filters Bar */}
        <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-foreground">
                Заполнение зала — пригласить гостей на смену
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Выберите пустующую зону, день и время — система подберёт топ-30 гостей с максимальным совпадением привычек
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {data && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 px-3 py-1 font-semibold">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Лимит сегодня: {data.sentTodayByEmployee}/{data.dailyLimitPerEmployee}
                </span>
              )}
              <button
                type="button"
                onClick={loadCandidates}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1 font-medium text-foreground hover:bg-muted"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                Обновить
              </button>
            </div>
          </div>

          {/* Direct Guest Search */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={guestSearch}
                onChange={(e) => setGuestSearch(e.target.value)}
                placeholder="Найти конкретного гостя по имени, фамилии, последним 4 цифрам телефона или ПК..."
                className="w-full rounded-xl border border-border bg-background pl-9 pr-16 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
              />
              {guestSearch && (
                <button
                  type="button"
                  onClick={() => setGuestSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-0.5 text-[10px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  Сбросить
                </button>
              )}
            </div>
            {data && data.candidates.some((c) => !c.onCooldown) && (
              <button
                type="button"
                onClick={() => {
                  const eligible = data.candidates
                    .filter((c) => !c.onCooldown)
                    .slice(0, maxBatch)
                    .map((c) => c.guestToken);
                  setSelectedTokens(
                    selectedTokens.length === eligible.length ? [] : eligible
                  );
                }}
                className="rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-muted shrink-0"
              >
                {selectedTokens.length > 0
                  ? `Снять выбор (${selectedTokens.length})`
                  : `Выбрать топ-${Math.min(maxBatch, data.candidates.filter((c) => !c.onCooldown).length)}`}
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
            {/* Zone */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Зона клуба</label>
              <select
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                className="w-full rounded-xl border border-border bg-background text-foreground px-3 py-2 font-medium outline-none focus:border-primary"
              >
                <option value="all">Все зоны</option>
                {(data?.availableZones || []).map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>

            {/* Day */}
            <div>
              <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span>День недели</span>
                <label className="inline-flex items-center gap-1 text-[10px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={strictDay}
                    onChange={(e) => setStrictDay(e.target.checked)}
                    className="accent-primary"
                  />
                  строго
                </label>
              </label>
              <select
                value={day}
                onChange={(e) => setDay(e.target.value)}
                className="w-full rounded-xl border border-border bg-background text-foreground px-3 py-2 font-medium outline-none focus:border-primary"
              >
                <option value="all">Любой день</option>
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d} ({SHORT_DAY[d]})
                  </option>
                ))}
              </select>
            </div>

            {/* Time */}
            <div>
              <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span>Время суток</span>
                <label className="inline-flex items-center gap-1 text-[10px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={strictTime}
                    onChange={(e) => setStrictTime(e.target.checked)}
                    className="accent-primary"
                  />
                  строго
                </label>
              </label>
              <select
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-xl border border-border bg-background text-foreground px-3 py-2 font-medium outline-none focus:border-primary"
              >
                <option value="all">Любое время</option>
                <option value="morning">Утро (06–12)</option>
                <option value="day">День (12–17)</option>
                <option value="evening">Вечер (17–22)</option>
                <option value="night">Ночь (22–06)</option>
              </select>
            </div>

            {/* Audience */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Категория</label>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as AudienceFilter)}
                className="w-full rounded-xl border border-border bg-background text-foreground px-3 py-2 font-medium outline-none focus:border-primary"
              >
                <option value="all">Все подходящие</option>
                <option value="hot">Горячие (был 1–7 дн.)</option>
                <option value="cooling">Остывающие (7–21 дн.)</option>
                <option value="returning">В оттоке (21–60 дн.)</option>
                <option value="with_balance">С балансом (≥100 ₽)</option>
                <option value="vip">VIP / Киты</option>
                <option value="regular">Постоянники (≥3 виз.)</option>
                <option value="newbie">Новички (1–2 виз.)</option>
              </select>
            </div>

            {/* PC filter */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Конкретный ПК</label>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={seat}
                  onChange={(e) => setSeat(e.target.value)}
                  placeholder="Напр. PC34"
                  className="w-full rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground pl-8 pr-3 py-2 outline-none focus:border-primary"
                />
              </div>
            </div>
          </div>

          {/* Quick Audience Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", "Все"],
                ["hot", "🔥 Горячие (1–7 дн.)"],
                ["with_balance", "💰 С балансом"],
                ["vip", "👑 VIP"],
                ["cooling", "😴 Остывающие (7–21 дн.)"],
                ["returning", "↩️ Возврат (21–60 дн.)"],
                ["regular", "⭐ Постоянники"],
                ["newbie", "🆕 Новички"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setAudience(val)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[11px] font-medium transition",
                  audience === val
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {data && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground border-t border-border pt-3">
              <span>
                Подобрано: <b className="text-foreground">{data.candidates.length}</b> (из {data.totalMatched} подходящих)
              </span>
              {data.cooldownSkipped > 0 && (
                <span>
                  · Скрыто по анти-спам кулдауну ({data.settings?.guestCooldownDays} дн.):{" "}
                  <b className="text-foreground">{data.cooldownSkipped}</b>
                </span>
              )}
              {data.hidePhones && <span>· Номера скрыты в целях приватности</span>}
            </div>
          )}
        </div>

        {/* Main 2-column layout */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left: Ranked Candidates */}
          <div className="lg:col-span-8 rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
            {loading ? (
              <div className="flex items-center justify-center py-14 text-xs text-muted-foreground gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Подбираем лучших гостей...
              </div>
            ) : !data || data.candidates.length === 0 ? (
              <div className="p-10 text-center text-xs text-muted-foreground">
                Нет подходящих гостей под выбранные фильтры (или всем недавно уже писали). Попробуйте
                снять галочку «строго» или выбрать другую зону.
              </div>
            ) : (
              <div className="divide-y divide-border/60 max-h-[540px] overflow-y-auto">
                {data.candidates.map((c) => {
                  const checked = selectedTokens.includes(c.guestToken);
                  return (
                    <div
                      key={c.guestToken}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-3 p-3.5 transition",
                        checked
                          ? "bg-indigo-50/50 dark:bg-indigo-500/10"
                          : "hover:bg-muted/40"
                      )}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={Boolean(c.onCooldown)}
                          onChange={() => toggleToken(c.guestToken)}
                          className="mt-1 h-4 w-4 accent-primary cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        />
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-foreground">
                              {c.firstName ? `${c.firstName}` : c.name}
                            </span>
                            {c.firstName && c.name && c.name !== c.firstName && (
                              <span className="text-[11px] text-muted-foreground truncate max-w-[160px]">
                                ({c.name})
                              </span>
                            )}
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {c.phoneDisplay}
                            </span>
                            {c.onCooldown && (
                              <span className="rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                                На кулдауне
                              </span>
                            )}
                            <span
                              className={cn(
                                "rounded-md px-1.5 py-0.5 text-[10px] font-bold border",
                                c.matchScore >= 75
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                                  : c.matchScore >= 50
                                    ? "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30"
                                    : "bg-muted text-muted-foreground border-border"
                              )}
                            >
                              {c.matchScore}% совпад.
                            </span>
                            {c.isWhale && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                                <Crown className="h-2.5 w-2.5" /> VIP
                              </span>
                            )}
                            {c.hasTelegram && (
                              <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[9px] font-bold text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300">
                                TG
                              </span>
                            )}
                            {c.hasWhatsApp && (
                              <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                                WA
                              </span>
                            )}
                            {c.hasMax && (
                              <span className="rounded border border-purple-200 bg-purple-50 px-1.5 py-0.5 text-[9px] font-bold text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300">
                                MAX
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1 text-foreground/90 font-medium">
                              <Monitor className="h-3 w-3 text-muted-foreground shrink-0" />
                              {c.topZones && c.topZones.length > 0
                                ? c.topZones
                                    .map((z) =>
                                      z.hours > 0 ? `${z.zone} (${z.hours}ч)` : z.zone
                                    )
                                    .join(" · ")
                                : c.favoriteZone || "—"}
                            </span>
                            {c.daysSince !== null && (
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                Не был {c.daysSince} дн.
                              </span>
                            )}
                            {c.visits > 0 && (
                              <span>
                                {c.visits} виз.{c.playedHours ? ` · ${c.playedHours} ч` : ""}
                              </span>
                            )}
                            {c.avgCheck && c.avgCheck > 0 ? (
                              <span>Ср. чек: <b className="text-foreground">{c.avgCheck} ₽</b></span>
                            ) : null}
                            {c.balanceTotal > 0 && (
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                Баланс: {c.balanceMain ?? c.balanceTotal} ₽
                                {(c.balanceBonus ?? 0) > 0 ? ` + ${c.balanceBonus} б.` : ""}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                            {c.topSeatsDetailed && c.topSeatsDetailed.length > 0 ? (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-foreground/85">
                                ПК:{" "}
                                {c.topSeatsDetailed
                                  .map((s) =>
                                    s.count > 1 ? `${s.seat} (${s.count})` : s.seat
                                  )
                                  .join(", ")}
                              </span>
                            ) : c.favoriteSeat ? (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-foreground/85">
                                ПК: {c.favoriteSeat}
                              </span>
                            ) : null}
                            {c.topDays && c.topDays.length > 0 ? (
                              <span className="rounded bg-muted px-1.5 py-0.5">
                                Дни: {c.topDays.map((d) => SHORT_DAY[d] || d).join(", ")}
                              </span>
                            ) : c.favoriteDay ? (
                              <span className="rounded bg-muted px-1.5 py-0.5">
                                День: {SHORT_DAY[c.favoriteDay] || c.favoriteDay}
                              </span>
                            ) : null}
                            {c.preferredTime && (
                              <span className="rounded bg-muted px-1.5 py-0.5">
                                Время: {TIME_SHORT[c.preferredTime] || c.preferredTime}
                              </span>
                            )}
                            {c.favoriteTariff && (
                              <span className="rounded bg-muted px-1.5 py-0.5 truncate max-w-[200px]">
                                Тариф: {c.favoriteTariff}
                              </span>
                            )}
                            {c.matchReasons
                              .filter(
                                (r) =>
                                  !/^(Обычно играет|Любит:|Играет в зоне|VIP\b|Крупный клиент)/i.test(
                                    r.trim()
                                  )
                              )
                              .map((r, i) => (
                                <span
                                  key={i}
                                  className="rounded bg-muted/70 px-1.5 py-0.5 text-muted-foreground"
                                >
                                  {r}
                                </span>
                              ))}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={sending || data.remainingToday <= 0 || Boolean(c.onCooldown)}
                        onClick={() => handleSend([c.guestToken])}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 shrink-0"
                      >
                        <Send className="h-3 w-3" />
                        {c.onCooldown ? "Кулдаун" : "Пригласить"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Template & Batch Send */}
          <div className="lg:col-span-4 rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4 h-fit">
            <h3 className="text-sm font-bold text-foreground">Шаблон приглашения</h3>

            <div className="space-y-1.5">
              {(data?.settings?.templates || []).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setTemplateId(tpl.id);
                    setCustomText(tpl.text);
                  }}
                  className={cn(
                    "w-full rounded-xl border p-2.5 text-left text-xs transition",
                    activeTemplate?.id === tpl.id
                      ? "border-primary bg-primary text-primary-foreground font-semibold"
                      : "border-border bg-background/60 text-foreground hover:bg-muted"
                  )}
                >
                  {tpl.title}
                </button>
              ))}
            </div>

            {data?.canEditText ? (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                  Текст (можно отредактировать)
                </label>
                <textarea
                  rows={4}
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background p-2.5 text-xs text-foreground outline-none focus:border-primary"
                />
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs text-foreground">
                <div className="text-[10px] font-semibold text-muted-foreground mb-1">
                  Пример сообщения{firstPreviewGuest ? ` (${firstPreviewGuest.name})` : ""}:
                </div>
                <div className="whitespace-pre-wrap">
                  {previewText(activeTemplate?.text || "", firstPreviewGuest)}
                </div>
              </div>
            )}

            {data?.settings?.useAiRewrite && (
              <div className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/60 text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300 px-3 py-2 text-[11px]">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>AI-перефразирование включено — каждый гость получит живой уникальный текст</span>
              </div>
            )}

            {notice && (
              <div
                className={cn(
                  "flex items-start gap-2 rounded-xl border px-3 py-2 text-xs",
                  notice.ok
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                )}
              >
                {notice.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                )}
                <span>{notice.text}</span>
              </div>
            )}

            {/* Channel mode selector */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-muted-foreground">
                Куда отправлять
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ["AUTO", "Авто"],
                    ["TELEGRAM", "TG"],
                    ["WHATSAPP", "WA"],
                    ["MAX", "MAX"],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setChannelMode(val)}
                    className={cn(
                      "rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition",
                      channelMode === val
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-muted-foreground leading-snug">
                {channelMode === "AUTO" ? (
                  <>
                    Каскад:{" "}
                    <b className="text-foreground">
                      {(data?.settings?.channelPriority &&
                      data.settings.channelPriority.length > 0
                        ? data.settings.channelPriority
                        : (["TELEGRAM", "WHATSAPP", "MAX"] as const)
                      )
                        .map((c) => (c === "TELEGRAM" ? "TG" : c === "WHATSAPP" ? "WA" : "MAX"))
                        .join(" → ")}
                    </b>
                    . Если не дойдёт — автоматически уйдёт в следующий мессенджер.
                  </>
                ) : (
                  <>
                    Отправка строго в{" "}
                    <b className="text-foreground">
                      {channelMode === "TELEGRAM"
                        ? "Telegram"
                        : channelMode === "WHATSAPP"
                          ? "WhatsApp"
                          : "MAX"}
                    </b>{" "}
                    без переключения на другие каналы.
                  </>
                )}
              </p>
            </div>

            <button
              type="button"
              disabled={sending || selectedTokens.length === 0 || (data?.remainingToday ?? 0) <= 0}
              onClick={() => handleSend(selectedTokens)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Отправить выбранным ({selectedTokens.length}/{maxBatch})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
