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

interface Candidate {
  guestToken: string;
  name: string;
  phoneDisplay: string;
  status: string;
  isWhale: boolean;
  valueCategory: string;
  favoriteZone: string;
  favoriteSeat: string;
  favoriteTariff: string;
  preferredTime: string;
  favoriteDay: string;
  daysSince: number | null;
  visits: number;
  balanceTotal: number;
  hasTelegram: boolean | null;
  hasWhatsApp: boolean | null;
  hasMax: boolean | null;
  matchScore: number;
  matchReasons: string[];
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
  const firstName = (c.name || "").trim().split(/\s+/)[0] || "друг";
  const bal = c.balanceTotal || 0;
  const balCat =
    bal >= 500
      ? "более 500 ₽"
      : bal >= 300
        ? "более 300 ₽"
        : bal >= 100
          ? "более 100 ₽"
          : `${bal} ₽`;
  return tpl
    .replace(/\{Имя\}/g, firstName)
    .replace(/\{Любимая_Зона\}/g, c.favoriteZone || "зале")
    .replace(/\{Любимый_ПК\}/g, c.favoriteSeat || "любимом ПК")
    .replace(/\{Любимый_Тариф\}/g, c.favoriteTariff || "игровом тарифе")
    .replace(/\{Категория_Баланса\}/g, balCat)
    .replace(/\{Общий_Баланс\}/g, `${bal} ₽`);
}

export function ShiftFillPanel({ clubId }: { clubId: string }) {
  const [zone, setZone] = useState<string>("all");
  const [seat, setSeat] = useState<string>("");
  const [day, setDay] = useState<string>(() => getTodayDayName());
  const [time, setTime] = useState<string>(() => getCurrentTimeSlot());
  const [audience, setAudience] = useState<"all" | "vip" | "regular" | "returning">("all");
  const [strictDay, setStrictDay] = useState(false);
  const [strictTime, setStrictTime] = useState(false);

  const [data, setData] = useState<CandidatesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTokens, setSelectedTokens] = useState<string[]>([]);
  const [templateId, setTemplateId] = useState<string>("");
  const [customText, setCustomText] = useState<string>("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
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
  }, [clubId, zone, seat, day, time, audience, strictDay, strictTime, templateId]);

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
      <div className="flex-1 flex items-center justify-center p-8 text-center">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-xs text-slate-500">
          {data.error || "Инструмент отключён владельцем в настройках Маркетинга."}
        </div>
      </div>
    );
  }

  const firstPreviewGuest =
    data?.candidates.find((c) => selectedTokens.includes(c.guestToken)) || data?.candidates[0];

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[#FAFAFA]">
      <div className="mx-auto max-w-6xl space-y-4">
        {/* Top Filters Bar */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Заполнение зала — пригласить гостей на смену
              </h2>
              <p className="text-[11px] text-slate-500">
                Выберите пустующую зону, день и время — система подберёт топ-30 гостей с максимальным совпадением привычек
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {data && (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Лимит сегодня: {data.sentTodayByEmployee}/{data.dailyLimitPerEmployee}
                </span>
              )}
              <button
                type="button"
                onClick={loadCandidates}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
                Обновить
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
            {/* Zone */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Зона клуба</label>
              <select
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium"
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
              <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>День недели</span>
                <label className="inline-flex items-center gap-1 text-[10px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={strictDay}
                    onChange={(e) => setStrictDay(e.target.checked)}
                    className="accent-slate-900"
                  />
                  строго
                </label>
              </label>
              <select
                value={day}
                onChange={(e) => setDay(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium"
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
              <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>Время суток</span>
                <label className="inline-flex items-center gap-1 text-[10px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={strictTime}
                    onChange={(e) => setStrictTime(e.target.checked)}
                    className="accent-slate-900"
                  />
                  строго
                </label>
              </label>
              <select
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium"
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
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Категория</label>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as any)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium"
              >
                <option value="all">Все подходящие</option>
                <option value="vip">Только VIP / Киты</option>
                <option value="regular">Постоянники (≥3 виз.)</option>
                <option value="returning">Давно не были (7–60 дн.)</option>
              </select>
            </div>

            {/* PC filter */}
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Конкретный ПК</label>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={seat}
                  onChange={(e) => setSeat(e.target.value)}
                  placeholder="Напр. PC34"
                  className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-2"
                />
              </div>
            </div>
          </div>

          {data && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 border-t border-slate-100 pt-3">
              <span>
                Подобрано: <b className="text-slate-900">{data.candidates.length}</b> (из {data.totalMatched} подходящих)
              </span>
              {data.cooldownSkipped > 0 && (
                <span>
                  · Скрыто по анти-спам кулдауну ({data.settings?.guestCooldownDays} дн.):{" "}
                  <b>{data.cooldownSkipped}</b>
                </span>
              )}
              {data.hidePhones && <span>· Номера скрыты в целях приватности</span>}
            </div>
          )}
        </div>

        {/* Main 2-column layout */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left: Ranked Candidates */}
          <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            {loading ? (
              <div className="flex items-center justify-center py-14 text-xs text-slate-400 gap-2">
                <Loader2 className="h-4 w-4 animate-spin" /> Подбираем лучших гостей...
              </div>
            ) : !data || data.candidates.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                Нет подходящих гостей под выбранные фильтры (или всем недавно уже писали). Попробуйте
                снять галочку «строго» или выбрать другую зону.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                {data.candidates.map((c) => {
                  const checked = selectedTokens.includes(c.guestToken);
                  return (
                    <div
                      key={c.guestToken}
                      className={cn(
                        "flex flex-wrap items-center justify-between gap-3 p-3.5 transition",
                        checked ? "bg-indigo-50/50" : "hover:bg-slate-50/70"
                      )}
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleToken(c.guestToken)}
                          className="mt-1 h-4 w-4 accent-slate-900 cursor-pointer"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-900">{c.name}</span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {c.phoneDisplay}
                            </span>
                            <span
                              className={cn(
                                "rounded-md px-1.5 py-0.5 text-[10px] font-bold",
                                c.matchScore >= 75
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : c.matchScore >= 50
                                    ? "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                    : "bg-slate-100 text-slate-600"
                              )}
                            >
                              {c.matchScore}% совпад.
                            </span>
                            {c.isWhale && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 border border-amber-200">
                                <Crown className="h-2.5 w-2.5" /> VIP
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              <Monitor className="h-3 w-3 text-slate-400" />
                              {c.favoriteZone || "—"}
                              {c.favoriteSeat ? ` · ${c.favoriteSeat}` : ""}
                            </span>
                            {c.daysSince !== null && (
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                <Clock className="h-3 w-3 text-slate-400" />
                                Не был {c.daysSince} дн.
                              </span>
                            )}
                            {c.balanceTotal > 0 && (
                              <span className="text-emerald-700 font-medium">
                                Баланс: {c.balanceTotal} ₽
                              </span>
                            )}
                          </div>

                          {c.matchReasons.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {c.matchReasons.map((r, i) => (
                                <span
                                  key={i}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600"
                                >
                                  {r}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={sending || data.remainingToday <= 0}
                        onClick={() => handleSend([c.guestToken])}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 shrink-0"
                      >
                        <Send className="h-3 w-3" />
                        Пригласить
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Template & Batch Send */}
          <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4 h-fit">
            <h3 className="text-sm font-bold text-slate-900">Шаблон приглашения</h3>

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
                      ? "border-slate-900 bg-slate-900 text-white font-semibold"
                      : "border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100"
                  )}
                >
                  {tpl.title}
                </button>
              ))}
            </div>

            {data?.canEditText ? (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Текст (можно отредактировать)
                </label>
                <textarea
                  rows={4}
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs outline-none focus:border-slate-900"
                />
              </div>
            ) : (
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700">
                <div className="text-[10px] font-semibold text-slate-400 mb-1">
                  Пример сообщения{firstPreviewGuest ? ` (${firstPreviewGuest.name})` : ""}:
                </div>
                <div className="whitespace-pre-wrap">
                  {previewText(activeTemplate?.text || "", firstPreviewGuest)}
                </div>
              </div>
            )}

            {data?.settings?.useAiRewrite && (
              <div className="flex items-center gap-1.5 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-[11px] text-indigo-800">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>AI-перефразирование включено — каждый гость получит живой уникальный текст</span>
              </div>
            )}

            {notice && (
              <div
                className={cn(
                  "flex items-start gap-2 rounded-xl border px-3 py-2 text-xs",
                  notice.ok
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-rose-200 bg-rose-50 text-rose-700"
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

            <button
              type="button"
              disabled={sending || selectedTokens.length === 0 || (data?.remainingToday ?? 0) <= 0}
              onClick={() => handleSend(selectedTokens)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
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
