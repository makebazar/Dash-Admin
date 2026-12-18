"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Send,
  Users,
  Sparkles,
  CheckCircle2,
  SlidersHorizontal,
  Search,
  Loader2,
  Play,
  Pause,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { applyGuestNameToTemplate } from "@/lib/guest-name";
import type { ClientProfile, ClubAnalytics } from "./segmentation";
import type { BaselineProfileEntry, MarketingCampaignRecord } from "./types";

interface Props {
  clubId: string;
  analytics: ClubAnalytics | null;
  excludedPhones: string[];
  onGoToAttribution: () => void;
  onGoToSettings: () => void;
}

interface DashChatContact {
  id: string;
  phone: string;
  hasTelegram: boolean | null;
  hasWhatsApp: boolean | null;
  hasMax: boolean | null;
}

interface DashChatCampaign {
  id: string;
  name: string;
  status: "DRAFT" | "RUNNING" | "PAUSED" | "COMPLETED";
  totalCount: number;
  sentCount: number;
  failedCount: number;
  repliedCount: number;
  createdAt: string;
}

const TEMPLATE_TAGS = [
  { tag: "{Имя}", desc: "Имя гостя" },
  { tag: "{Любимая_Зона}", desc: "Любимая зона" },
  { tag: "{Любимый_ПК}", desc: "Любимый ПК" },
  { tag: "{Любимый_Тариф}", desc: "Любимый тариф" },
  { tag: "{Категория_Баланса}", desc: "Примерный баланс" },
  { tag: "{Общий_Баланс}", desc: "Рубли + бонусы" },
  { tag: "{Бонус_В_Подарок}", desc: "Бонус по шкале трат" },
  { tag: "{Промокод}", desc: "Промокод акции" },
];

function calcGiftBonus(spent: number): number {
  if (spent >= 10000) return 1000;
  if (spent >= 5000) return 500;
  if (spent >= 3000) return 300;
  if (spent >= 1000) return 200;
  return 100;
}

function calcBalanceCategory(totalBal: number): string {
  if (totalBal >= 500) return "более 500 ₽";
  if (totalBal >= 300) return "более 300 ₽";
  if (totalBal >= 100) return "более 100 ₽";
  return `${Math.round(totalBal)} ₽`;
}

function renderGuestTemplate(template: string, g: ClientProfile, promoCode: string): string {
  const totalBal = Math.round((g.balance || 0) + (g.bonusBalance || 0));
  return applyGuestNameToTemplate(template, g.name)
    .replace(/\{Любимая_Зона\}/g, g.favoriteZone || "основном зале")
    .replace(/\{Любимый_ПК\}/g, g.favoriteSeat || "любимом ПК")
    .replace(/\{Любимый_Тариф\}/g, g.favoriteTariff || "игровом тарифе")
    .replace(/\{Категория_Баланса\}/g, calcBalanceCategory(totalBal))
    .replace(/\{Общий_Баланс\}/g, `${totalBal} ₽`)
    .replace(/\{Бонус_В_Подарок\}/g, `${calcGiftBonus(g.totalSpent || 0)} бонусов`)
    .replace(/\{Промокод\}/g, promoCode.trim() || "CLUB");
}

function norm10(raw: string): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
}

type PresetId =
  | "all"
  | "churned_balance"
  | "cooling_loyal"
  | "whales"
  | "night_owls"
  | "newbies_1"
  | "bonus_burn"
  | "booking_no_show";

export function BroadcastsTab({
  clubId,
  analytics,
  excludedPhones,
  onGoToAttribution,
  onGoToSettings,
}: Props) {
  const [preset, setPreset] = useState<PresetId>("churned_balance");
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Advanced filters
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [loyaltyFilter, setLoyaltyFilter] = useState<"all" | "no_bonus_hunters" | "loyal_only">("no_bonus_hunters");
  const [zoneFilter, setZoneFilter] = useState<string>("all");
  const [pcSearch, setPcSearch] = useState<string>("");
  const [timeFilter, setTimeFilter] = useState<string>("all");
  const [dayFilter, setDayFilter] = useState<string>("all");
  const [daysMin, setDaysMin] = useState<string>("");
  const [daysMax, setDaysMax] = useState<string>("");
  const [spentMin, setSpentMin] = useState<string>("");
  const [balanceMin, setBalanceMin] = useState<string>("");
  const [antiSpamDays, setAntiSpamDays] = useState<number>(7);
  const [excludeActiveBookings, setExcludeActiveBookings] = useState<boolean>(true);
  const [messengerFilter, setMessengerFilter] = useState<"all" | "any" | "tg" | "wa" | "max">("all");

  // Template & Launch settings
  const [campaignName, setCampaignName] = useState("");
  const [promoCode, setPromoCode] = useState("COMEBACK");
  const [template, setTemplate] = useState(
    "Привет, {Имя}! Давно не видели тебя в {Любимая_Зона} — на счёте ещё лежит {Категория_Баланса}. Приходи на этой неделе, начислим {Бонус_В_Подарок} по промокоду {Промокод}!"
  );
  const [channels, setChannels] = useState<("TELEGRAM" | "WHATSAPP" | "MAX")[]>([
    "TELEGRAM",
    "WHATSAPP",
    "MAX",
  ]);
  const [useAiRewrite, setUseAiRewrite] = useState(true);
  const [delayMin, setDelayMin] = useState(15);
  const [delayMax, setDelayMax] = useState(45);

  // External data from DashChat & DB
  const [dcContacts, setDcContacts] = useState<Map<string, DashChatContact>>(new Map());
  const [dcCampaigns, setDcCampaigns] = useState<DashChatCampaign[]>([]);
  const [pastDbCampaigns, setPastDbCampaigns] = useState<MarketingCampaignRecord[]>([]);
  const [checking, setChecking] = useState(false);
  const [pollingCheck, setPollingCheck] = useState(false);
  const [checkNotice, setCheckNotice] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

  const loadExternalData = useCallback(async () => {
    try {
      const [cRes, campRes, dbCampRes] = await Promise.all([
        fetch(`/api/clubs/${clubId}/messenger/contacts`, { cache: "no-store" }),
        fetch(`/api/clubs/${clubId}/messenger/campaigns`, { cache: "no-store" }),
        fetch(`/api/clubs/${clubId}/marketing/campaigns`, { cache: "no-store" }),
      ]);
      if (cRes.ok) {
        const list = await cRes.json();
        if (Array.isArray(list)) {
          const m = new Map<string, DashChatContact>();
          for (const item of list) {
            const k = norm10(item.phone);
            if (k.length === 10) m.set(k, item);
          }
          setDcContacts(m);
        }
      }
      if (campRes.ok) {
        const list = await campRes.json();
        if (Array.isArray(list)) setDcCampaigns(list);
      }
      if (dbCampRes.ok) {
        const list = await dbCampRes.json();
        if (Array.isArray(list)) setPastDbCampaigns(list);
      }
    } catch {
      // DashChat may not be configured yet
    }
  }, [clubId]);

  useEffect(() => {
    loadExternalData();
  }, [loadExternalData]);

  // All real club zones from current snapshot (zero hardcode)
  const availableZones = useMemo(() => {
    const set = new Set<string>();
    for (const p of analytics?.profiles || []) {
      if (p.favoriteZone && p.favoriteZone !== "Не определена") set.add(p.favoriteZone);
    }
    return Array.from(set).sort();
  }, [analytics]);

  // Phones contacted within antiSpamDays
  const recentlyContacted = useMemo(() => {
    const set = new Set<string>();
    if (!antiSpamDays || antiSpamDays <= 0) return set;
    const cutoff = Date.now() - antiSpamDays * 86_400_000;
    for (const c of pastDbCampaigns) {
      if (new Date(c.createdAt).getTime() >= cutoff) {
        for (const p of c.targetPhones || []) {
          set.add(norm10(p));
        }
      }
    }
    return set;
  }, [pastDbCampaigns, antiSpamDays]);

  const baseProfiles = useMemo(() => {
    const excl = new Set(excludedPhones.map(norm10));
    return (analytics?.profiles || []).filter((p) => {
      const k = norm10(p.phone);
      return k.length === 10 && !excl.has(k);
    });
  }, [analytics, excludedPhones]);

  const applyPresetPredicate = useCallback((p: ClientProfile, id: PresetId): boolean => {
    const bal = (p.balance || 0) + (p.bonusBalance || 0);
    const days = p.daysSince ?? 999;
    switch (id) {
      case "churned_balance":
        return days >= 14 && days <= 90 && bal >= 100 && p.valueCategory !== "bonus_heavy";
      case "cooling_loyal":
        return p.status === "cooling" && (p.visits || 0) >= 2;
      case "whales":
        return Boolean(p.isWhale || p.valueCategory === "diamond");
      case "night_owls":
        return p.gamerPersona === "night_owl" || p.preferredTime === "night";
      case "newbies_1":
        return (p.visits || 0) === 1 && days >= 3 && days <= 21;
      case "bonus_burn":
        return (p.bonusBalance || 0) >= 200 && days >= 7;
      case "booking_no_show":
        return (
          (Number(p.noShowCount || 0) > 0 || p.lastBookingStatus === "no_show") &&
          !p.activeBooking
        );
      default:
        return true;
    }
  }, []);

  const presetCounts = useMemo(() => {
    const ids: PresetId[] = [
      "churned_balance",
      "cooling_loyal",
      "whales",
      "night_owls",
      "newbies_1",
      "bonus_burn",
      "booking_no_show",
      "all",
    ];
    const out: Record<PresetId, number> = {
      all: 0,
      churned_balance: 0,
      cooling_loyal: 0,
      whales: 0,
      night_owls: 0,
      newbies_1: 0,
      bonus_burn: 0,
      booking_no_show: 0,
    };
    for (const id of ids) {
      out[id] = baseProfiles.filter((p) => applyPresetPredicate(p, id)).length;
    }
    return out;
  }, [baseProfiles, applyPresetPredicate]);

  const filteredGuests = useMemo(() => {
    const pcQ = pcSearch.trim().toLowerCase();
    return baseProfiles.filter((p) => {
      if (!applyPresetPredicate(p, preset)) return false;
      if (excludeActiveBookings && p.activeBooking) return false;
      const k = norm10(p.phone);
      if (recentlyContacted.has(k)) return false;

      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (loyaltyFilter === "no_bonus_hunters" && p.valueCategory === "bonus_heavy") return false;
      if (
        loyaltyFilter === "loyal_only" &&
        p.valueCategory !== "diamond" &&
        p.valueCategory !== "loyal"
      )
        return false;
      if (zoneFilter !== "all" && p.favoriteZone !== zoneFilter) return false;
      if (pcQ) {
        const seats = [p.favoriteSeat || "", ...(p.topSeats || [])].join(" ").toLowerCase();
        if (!seats.includes(pcQ)) return false;
      }
      if (timeFilter !== "all" && p.preferredTime !== timeFilter) return false;
      if (dayFilter !== "all" && p.favoriteDay !== dayFilter) return false;
      if (daysMin !== "" && (p.daysSince ?? -1) < Number(daysMin)) return false;
      if (daysMax !== "" && (p.daysSince ?? 9999) > Number(daysMax)) return false;
      if (spentMin !== "" && (p.totalSpent || 0) < Number(spentMin)) return false;
      if (balanceMin !== "" && (p.balance || 0) + (p.bonusBalance || 0) < Number(balanceMin))
        return false;

      if (messengerFilter !== "all") {
        const dc = dcContacts.get(k);
        if (!dc) return false;
        if (messengerFilter === "tg" && !dc.hasTelegram) return false;
        if (messengerFilter === "wa" && !dc.hasWhatsApp) return false;
        if (messengerFilter === "max" && !dc.hasMax) return false;
        if (messengerFilter === "any" && !dc.hasTelegram && !dc.hasWhatsApp && !dc.hasMax)
          return false;
      }

      return true;
    });
  }, [
    baseProfiles,
    preset,
    applyPresetPredicate,
    excludeActiveBookings,
    recentlyContacted,
    statusFilter,
    loyaltyFilter,
    zoneFilter,
    pcSearch,
    timeFilter,
    dayFilter,
    daysMin,
    daysMax,
    spentMin,
    balanceMin,
    messengerFilter,
    dcContacts,
  ]);

  const checkerStats = useMemo(() => {
    let checked = 0;
    let tg = 0;
    let wa = 0;
    let max = 0;
    for (const g of filteredGuests) {
      const dc = dcContacts.get(norm10(g.phone));
      if (!dc) continue;
      if (dc.hasTelegram !== null || dc.hasWhatsApp !== null || dc.hasMax !== null) checked++;
      if (dc.hasTelegram) tg++;
      if (dc.hasWhatsApp) wa++;
      if (dc.hasMax) max++;
    }
    return { checked, tg, wa, max };
  }, [filteredGuests, dcContacts]);

  useEffect(() => {
    if (!pollingCheck) return;
    const interval = setInterval(() => {
      loadExternalData();
    }, 5000);
    const stopTimer = setTimeout(() => setPollingCheck(false), 180_000);
    return () => {
      clearInterval(interval);
      clearTimeout(stopTimer);
    };
  }, [pollingCheck, loadExternalData]);

  const handleRunChecker = async (recheckFalse = false) => {
    if (filteredGuests.length === 0 || checking) return;
    setChecking(true);
    setCheckNotice(null);
    try {
      const batch = filteredGuests.slice(0, 5000).map((g) => ({
        phone: `7${norm10(g.phone)}`,
        name: g.name || undefined,
      }));
      const res = await fetch(`/api/clubs/${clubId}/messenger/contacts/check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contacts: batch, channels, recheckFalse }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Ошибка запуска чекера");

      const queuedSummary = Object.entries(data?.queued || {})
        .filter(([, cnt]) => Number(cnt) > 0)
        .map(([ch, cnt]) => `${ch}: ${cnt}`)
        .join(", ");

      const errNote =
        Array.isArray(data?.errors) && data.errors.length > 0
          ? ` (${data.errors.join("; ")})`
          : "";

      if (queuedSummary) {
        setCheckNotice(
          `Проверка запущена в бережном режиме (с паузами против лимитов) — в очереди: ${queuedSummary}.${errNote} Счётчики обновляются автоматически.`
        );
        setPollingCheck(true);
      } else {
        setCheckNotice(
          `Все номера уже проверены и взяты из кэша.${errNote} Нажмите «Перепроверить», чтобы сбросить старые отрицательные статусы.`
        );
      }
      await loadExternalData();
    } catch (err: any) {
      alert(
        err?.message ||
          "Не удалось запустить чекер. Проверьте, подключены ли аккаунты в «Маркетинг → Настройки»."
      );
    } finally {
      setChecking(false);
    }
  };

  const toggleChannel = (ch: "TELEGRAM" | "WHATSAPP" | "MAX") => {
    setChannels((prev) =>
      prev.includes(ch) ? (prev.length > 1 ? prev.filter((x) => x !== ch) : prev) : [...prev, ch]
    );
  };

  const handleLaunchCampaign = async () => {
    if (filteredGuests.length === 0 || !template.trim() || launching) return;
    setLaunching(true);
    setLaunchError(null);
    try {
      const presetTitles: Record<PresetId, string> = {
        all: "Вся база",
        churned_balance: "Ушедшие с балансом",
        cooling_loyal: "Остывающие постоянники",
        whales: "VIP-киты",
        night_owls: "Ночники",
        newbies_1: "Новички (1 визит)",
        bonus_burn: "С бонусами",
        booking_no_show: "Не дошли / отмена брони",
      };

      const finalName =
        campaignName.trim() ||
        `${presetTitles[preset]} (${new Date().toLocaleDateString("ru-RU")})`;

      const recipients = filteredGuests.map((g) => ({
        phone: `7${norm10(g.phone)}`,
        name: g.name || undefined,
        text: renderGuestTemplate(template, g, promoCode),
      }));

      const baselineMap: Record<string, BaselineProfileEntry> = {};
      for (const g of filteredGuests) {
        const k = norm10(g.phone);
        baselineMap[k] = {
          spent: Math.round(g.totalSpent || 0),
          visits: g.visits || 0,
          lastAuth: g.lastAuth
            ? g.lastAuth instanceof Date
              ? g.lastAuth.toISOString()
              : String(g.lastAuth)
            : null,
        };
      }

      const res = await fetch(`/api/clubs/${clubId}/messenger/campaigns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: finalName,
          template,
          useAiRewrite,
          channelPriority: channels,
          delayMinSec: delayMin,
          delayMaxSec: Math.max(delayMin, delayMax),
          recipients,
          autoStart: true,
          segmentLabel: `${presetTitles[preset]} · ${filteredGuests.length} гостей`,
          baselineMap,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось запустить рассылку");

      setCampaignName("");
      await loadExternalData();
      alert(`Рассылка «${finalName}» запущена на ${recipients.length} гостей и добавлена в Сквозную аналитику!`);
    } catch (err: any) {
      setLaunchError(err?.message || "Ошибка запуска рассылки");
    } finally {
      setLaunching(false);
    }
  };

  const handleCampaignControl = async (id: string, action: "start" | "pause") => {
    try {
      await fetch(`/api/clubs/${clubId}/messenger/campaigns/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      await loadExternalData();
    } catch {
      // ignore
    }
  };

  if (!analytics) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        Сначала загрузите отчёты Langame во вкладке «Загрузка».
      </div>
    );
  }

  const PRESETS: Array<{ id: PresetId; title: string; sub: string }> = [
    { id: "churned_balance", title: "Ушедшие с остатком", sub: "14–90 дн., ≥100 ₽, без бонусхантеров" },
    { id: "cooling_loyal", title: "Остывающие постоянники", sub: "15–30 дн., ≥2 визитов" },
    { id: "whales", title: "VIP-киты", sub: "Высокий LTV / Diamond" },
    { id: "night_owls", title: "Ночники", sub: "Ночные сессии и тарифы" },
    { id: "newbies_1", title: "Новички (1 визит)", sub: "Дожим на 2-й визит" },
    { id: "bonus_burn", title: "С бонусами ≥200 ₽", sub: "Не были ≥7 дней" },
    { id: "booking_no_show", title: "Не дошли / отмена брони", sub: "Бронировали, но не пришли" },
    { id: "all", title: "Вся база", sub: "Ручная фильтрация" },
  ];

  return (
    <div className="space-y-6">
      {/* Step 1: Audience & Presets */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">1. Сегмент аудитории</h2>
            <p className="text-xs text-slate-500">
              Выберите готовый сценарий в 1 клик или настройте точный фильтр по зонам, ПК и привычкам
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={excludeActiveBookings}
                onChange={(e) => setExcludeActiveBookings(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900"
              />
              Без активной брони
            </label>
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">
              <Users className="h-3.5 w-3.5" />
              Выбрано: {filteredGuests.length.toLocaleString("ru")}
            </span>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Фильтры
              {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Presets */}
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {PRESETS.map((item) => {
            const active = preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreset(item.id)}
                className={cn(
                  "rounded-xl border p-3 text-left transition-all",
                  active
                    ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                    : "border-slate-200 bg-slate-50/60 text-slate-800 hover:bg-slate-100"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">{item.title}</span>
                  <span
                    className={cn(
                      "rounded-md px-1.5 py-0.5 text-[11px] font-bold",
                      active ? "bg-white/15 text-white" : "bg-white text-slate-700 border border-slate-200"
                    )}
                  >
                    {presetCounts[item.id]}
                  </span>
                </div>
                <div className={cn("mt-1 text-[11px]", active ? "text-slate-300" : "text-slate-500")}>
                  {item.sub}
                </div>
              </button>
            );
          })}
        </div>

        {/* Anti-spam & Quick Zone filter bar */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span className="font-medium text-slate-700">Анти-спам: не писать, если писали за</span>
            <input
              type="number"
              min={0}
              max={90}
              value={antiSpamDays}
              onChange={(e) => setAntiSpamDays(Number(e.target.value))}
              className="w-14 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center text-xs font-semibold"
            />
            <span className="text-slate-500">дн.</span>
          </div>

          {availableZones.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Зона:</span>
              <select
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium"
              >
                <option value="all">Все зоны</option>
                {availableZones.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              value={pcSearch}
              onChange={(e) => setPcSearch(e.target.value)}
              placeholder="Любимый ПК (напр. PC-15)"
              className="w-40 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
            />
          </div>
        </div>

        {/* Collapsible Advanced Filters */}
        {showAdvanced && (
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 rounded-xl border border-slate-200 bg-white p-4 text-xs">
            <div>
              <label className="mb-1 block text-[11px] text-slate-500">Статус гостя</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
              >
                <option value="all">Любой</option>
                <option value="active">Активный (≤14 дн.)</option>
                <option value="cooling">Остывающий (15–30 дн.)</option>
                <option value="churned">В оттоке (31+ дн.)</option>
                <option value="newbie">Новичок</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-500">Лояльность</label>
              <select
                value={loyaltyFilter}
                onChange={(e) => setLoyaltyFilter(e.target.value as any)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
              >
                <option value="all">Все гости</option>
                <option value="no_bonus_hunters">Исключить бонусхантеров</option>
                <option value="loyal_only">Только Diamond и Loyal</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-500">Время игры</label>
              <select
                value={timeFilter}
                onChange={(e) => setTimeFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
              >
                <option value="all">Любое</option>
                <option value="morning">Утро</option>
                <option value="day">День</option>
                <option value="evening">Вечер</option>
                <option value="night">Ночь</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-500">Любимый день</label>
              <select
                value={dayFilter}
                onChange={(e) => setDayFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
              >
                <option value="all">Любой</option>
                {["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"].map(
                  (d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-500">Дней не был (от)</label>
              <input
                type="number"
                value={daysMin}
                onChange={(e) => setDaysMin(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-500">Дней не был (до)</label>
              <input
                type="number"
                value={daysMax}
                onChange={(e) => setDaysMax(e.target.value)}
                placeholder="365"
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-500">LTV траты от (₽)</label>
              <input
                type="number"
                value={spentMin}
                onChange={(e) => setSpentMin(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-500">Баланс + бонусы от (₽)</label>
              <input
                type="number"
                value={balanceMin}
                onChange={(e) => setBalanceMin(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
              />
            </div>
          </div>
        )}

        {/* Step 2: Messenger Checker Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
          <div className="space-y-1">
            <div className="text-xs font-bold text-slate-900">
              2. Чекер мессенджеров (TG / WA / MAX)
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
              <span>Проверено: <b>{checkerStats.checked}</b> из {filteredGuests.length}</span>
              <span className="rounded bg-sky-100 px-1.5 py-0.5 font-semibold text-sky-700">
                TG: {checkerStats.tg}
              </span>
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-700">
                WA: {checkerStats.wa}
              </span>
              <span className="rounded bg-purple-100 px-1.5 py-0.5 font-semibold text-purple-700">
                MAX: {checkerStats.max}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={messengerFilter}
              onChange={(e) => setMessengerFilter(e.target.value as any)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="all">Все из сегмента</option>
              <option value="any">Только найденные в мессенджерах</option>
              <option value="tg">Только с Telegram</option>
              <option value="wa">Только с WhatsApp</option>
              <option value="max">Только с MAX</option>
            </select>
            <button
              type="button"
              onClick={() => handleRunChecker(false)}
              disabled={checking || filteredGuests.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              Проверить номера
            </button>
            <button
              type="button"
              onClick={() => handleRunChecker(true)}
              disabled={checking || filteredGuests.length === 0}
              title="Сбросить старые отрицательные статусы (кэш) и перепроверить ненайденных"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", pollingCheck && "animate-spin")} />
              Перепроверить
            </button>
          </div>
        </div>
        {checkNotice && <div className="text-xs text-indigo-700">{checkNotice}</div>}
      </div>

      {/* Step 3: Template & Launch */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">3. Текст сообщения и запуск</h2>
            <button
              type="button"
              onClick={onGoToSettings}
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              Аккаунты и AI →
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Название кампании</label>
              <input
                value={campaignName}
                onChange={(e) => setCampaignName(e.target.value)}
                placeholder="Например: Возврат VIP на выходные"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Промокод (для тега {"{Промокод}"})</label>
              <input
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap gap-1.5">
              {TEMPLATE_TAGS.map((t) => (
                <button
                  key={t.tag}
                  type="button"
                  title={t.desc}
                  onClick={() => setTemplate((prev) => `${prev}${prev.endsWith(" ") ? "" : " "}${t.tag}`)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  {t.tag}
                </button>
              ))}
            </div>
            <textarea
              rows={4}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 p-3 text-sm text-slate-900 outline-none focus:border-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-medium text-slate-600">Каналы:</span>
            {(["TELEGRAM", "WHATSAPP", "MAX"] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => toggleChannel(ch)}
                className={cn(
                  "rounded-lg px-3 py-1 font-semibold border transition",
                  channels.includes(ch)
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-500 border-slate-200"
                )}
              >
                {ch}
              </button>
            ))}

            <div className="flex items-center gap-1.5 ml-auto">
              <span className="text-slate-500">Пауза (сек):</span>
              <input
                type="number"
                min={5}
                value={delayMin}
                onChange={(e) => setDelayMin(Number(e.target.value))}
                className="w-14 rounded-lg border border-slate-200 px-2 py-1 text-center"
              />
              <span>–</span>
              <input
                type="number"
                min={5}
                value={delayMax}
                onChange={(e) => setDelayMax(Number(e.target.value))}
                className="w-14 rounded-lg border border-slate-200 px-2 py-1 text-center"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={useAiRewrite}
              onChange={(e) => setUseAiRewrite(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
            <div>
              <div className="font-semibold text-slate-900 flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600" /> AI-перефразирование каждого сообщения
              </div>
              <div className="text-[11px] text-slate-500">
                Сохраняет смысл, цифры и промокод, но делает тексты уникальными — защищает аккаунты от спам-блока
              </div>
            </div>
          </label>

          {launchError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {launchError}
            </div>
          )}

          <button
            type="button"
            onClick={handleLaunchCampaign}
            disabled={launching || filteredGuests.length === 0 || !template.trim()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Запустить рассылку на {filteredGuests.length.toLocaleString("ru")} гостей
          </button>
        </div>

        {/* Right: Live Preview + Active Campaigns */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Предпросмотр персонализации</h3>
            {filteredGuests.length === 0 ? (
              <p className="text-xs text-slate-400">Нет гостей под текущие фильтры</p>
            ) : (
              <div className="space-y-2.5">
                {filteredGuests.slice(0, 3).map((g) => (
                  <div
                    key={g.phone}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-800">{g.name || "Без имени"}</span>
                      <span>
                        {g.favoriteZone || "—"} {g.favoriteSeat ? `· ${g.favoriteSeat}` : ""}
                      </span>
                    </div>
                    <p className="text-slate-700 whitespace-pre-wrap">
                      {renderGuestTemplate(template, g, promoCode)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Активные и прошлые рассылки ({dcCampaigns.length})
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadExternalData}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                  title="Обновить"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onGoToAttribution}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline"
                >
                  Сквозная →
                </button>
              </div>
            </div>

            {dcCampaigns.length === 0 ? (
              <p className="text-xs text-slate-400">Пока нет запущенных кампаний</p>
            ) : (
              <div className="space-y-2 max-h-[260px] overflow-y-auto">
                {dcCampaigns.slice(0, 8).map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{c.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {c.status} · Отпр: {c.sentCount}/{c.totalCount} · Ответов: {c.repliedCount}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {c.status === "RUNNING" ? (
                        <button
                          onClick={() => handleCampaignControl(c.id, "pause")}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-amber-600 hover:bg-amber-50"
                          title="Пауза"
                        >
                          <Pause className="h-3.5 w-3.5" />
                        </button>
                      ) : c.status === "PAUSED" || c.status === "DRAFT" ? (
                        <button
                          onClick={() => handleCampaignControl(c.id, "start")}
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-emerald-600 hover:bg-emerald-50"
                          title="Запустить"
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
