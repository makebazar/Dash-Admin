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
  Shield,
  Clock,
  CalendarClock,
  Bookmark,
  Trash2,
  ArrowUp,
  ArrowDown,
  Wand2,
  PhoneOutgoing,
  AlertTriangle,
  Eye,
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

interface DashChatAccount {
  id: string;
  channel: ChannelType;
  label: string;
  status: string;
  dailyLimit?: number;
  sentToday?: number;
}

interface SavedTemplate {
  id: string;
  title: string;
  goal: string;
  body: string;
  promo_code: string;
}

interface AiVariant {
  title: string;
  styleHint: string;
  text: string;
}

type ChannelType = "TELEGRAM" | "WHATSAPP" | "MAX";
type SpeedPreset = "safe" | "balanced" | "fast";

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

const AI_GOALS = [
  "Вернуть ушедшего с балансом",
  "Заполнить будни / дневные часы",
  "Пригласить на ночной пакет",
  "Дожать новичка на 2-й визит",
  "Вернуть не дошедшего по брони",
  "Анонс турнира / акции",
];

const SPEED_PRESETS: Record<
  SpeedPreset,
  {
    label: string;
    sub: string;
    delayMin: number;
    delayMax: number;
    maxPerHour: number;
    breakEvery: number;
    badge: string;
  }
> = {
  safe: {
    label: "Осторожный (Антибан)",
    sub: "45–90 сек · до 20/ч · перекур каждые 15",
    delayMin: 45,
    delayMax: 90,
    maxPerHour: 20,
    breakEvery: 15,
    badge: "Рекомендуется для WA",
  },
  balanced: {
    label: "Обычный",
    sub: "25–50 сек · до 30/ч · перекур каждые 20",
    delayMin: 25,
    delayMax: 50,
    maxPerHour: 30,
    breakEvery: 20,
    badge: "Оптимум",
  },
  fast: {
    label: "Быстрый",
    sub: "12–25 сек · до 50/ч · перекур каждые 25",
    delayMin: 12,
    delayMax: 25,
    maxPerHour: 50,
    breakEvery: 25,
    badge: "Только для TG",
  },
};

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

function formatDurationEstimate(count: number, delayMin: number, delayMax: number, breakEvery: number): string {
  if (count <= 0) return "0 мин";
  const avgDelay = (delayMin + delayMax) / 2;
  const breaks = breakEvery > 0 ? Math.floor(count / breakEvery) : 0;
  const totalSec = count * avgDelay + breaks * 270;
  const mins = Math.max(1, Math.round(totalSec / 60));
  if (mins < 60) return `~${mins} мин`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `~${h} ч ${m} мин` : `~${h} ч`;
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
  const [showRecipientsList, setShowRecipientsList] = useState(false);

  // Audience filters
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
  const [batchLimit, setBatchLimit] = useState<number>(0); // 0 = no limit
  const [manuallyExcluded, setManuallyExcluded] = useState<Set<string>>(new Set());

  // AI Copywriter state
  const [aiGoal, setAiGoal] = useState<string>(AI_GOALS[0]);
  const [aiIdea, setAiIdea] = useState<string>("");
  const [aiTone, setAiTone] = useState<"gamer" | "friendly_vy" | "short">("gamer");
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiVariants, setAiVariants] = useState<AiVariant[]>([]);
  const [aiGenError, setAiGenError] = useState<string | null>(null);

  // Rewrite preview state
  const [previewingRewrite, setPreviewingRewrite] = useState(false);
  const [rewritePreviews, setRewritePreviews] = useState<
    Array<{ name: string; phone: string; original: string; rewritten: string }>
  >([]);

  // Saved templates
  const [savedTemplates, setSavedTemplates] = useState<SavedTemplate[]>([]);
  const [savingTpl, setSavingTpl] = useState(false);
  const [tplTitle, setTplTitle] = useState("");
  const [showSaveTpl, setShowSaveTpl] = useState(false);

  // Template & Launch settings
  const [campaignName, setCampaignName] = useState("");
  const [promoCode, setPromoCode] = useState("COMEBACK");
  const [template, setTemplate] = useState(
    "Привет, {Имя}! Давно не видели тебя в {Любимая_Зона} — на счёте ещё лежит {Категория_Баланса}. Заскочишь на этой неделе? Начислим {Бонус_В_Подарок} по промокоду {Промокод}!"
  );

  // Ordered cascade channel priority
  const [channelOrder, setChannelOrder] = useState<ChannelType[]>(["TELEGRAM", "WHATSAPP", "MAX"]);
  const [enabledChannels, setEnabledChannels] = useState<Set<ChannelType>>(
    new Set(["TELEGRAM", "WHATSAPP", "MAX"])
  );

  // Anti-ban & schedule settings (default = Safe anti-ban!)
  const [speedPreset, setSpeedPreset] = useState<SpeedPreset>("safe");
  const [delayMin, setDelayMin] = useState(45);
  const [delayMax, setDelayMax] = useState(90);
  const [maxPerHour, setMaxPerHour] = useState(20);
  const [breakEvery, setBreakEvery] = useState(15);
  const [quietHoursEnabled, setQuietHoursEnabled] = useState(true);
  const [sendWindowStart, setSendWindowStart] = useState(10);
  const [sendWindowEnd, setSendWindowEnd] = useState(22);
  const [useSchedule, setUseSchedule] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const [useAiRewrite, setUseAiRewrite] = useState(true);

  // Test send to owner's phone
  const [testPhone, setTestPhone] = useState("");
  const [testingSend, setTestingSend] = useState(false);
  const [testSendMsg, setTestSendMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // External data from DashChat & DB
  const [dcContacts, setDcContacts] = useState<Map<string, DashChatContact>>(new Map());
  const [dcCampaigns, setDcCampaigns] = useState<DashChatCampaign[]>([]);
  const [dcAccounts, setDcAccounts] = useState<DashChatAccount[]>([]);
  const [pastDbCampaigns, setPastDbCampaigns] = useState<MarketingCampaignRecord[]>([]);
  const [checking, setChecking] = useState(false);
  const [pollingCheck, setPollingCheck] = useState(false);
  const [checkNotice, setCheckNotice] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [launchSuccess, setLaunchSuccess] = useState<string | null>(null);

  const activeChannelPriority = useMemo(
    () => channelOrder.filter((c) => enabledChannels.has(c)),
    [channelOrder, enabledChannels]
  );

  const applySpeedPreset = (p: SpeedPreset) => {
    setSpeedPreset(p);
    const cfg = SPEED_PRESETS[p];
    setDelayMin(cfg.delayMin);
    setDelayMax(cfg.delayMax);
    setMaxPerHour(cfg.maxPerHour);
    setBreakEvery(cfg.breakEvery);
  };

  const loadExternalData = useCallback(async () => {
    try {
      const [cRes, campRes, dbCampRes, accRes, tplRes] = await Promise.all([
        fetch(`/api/clubs/${clubId}/messenger/contacts`, { cache: "no-store" }),
        fetch(`/api/clubs/${clubId}/messenger/campaigns`, { cache: "no-store" }),
        fetch(`/api/clubs/${clubId}/marketing/campaigns`, { cache: "no-store" }),
        fetch(`/api/clubs/${clubId}/messenger/accounts`, { cache: "no-store" }),
        fetch(`/api/clubs/${clubId}/marketing/templates`, { cache: "no-store" }),
      ]);
      if (cRes.ok) {
        const list = await cRes.json();
        if (Array.isArray(list)) {
          const map = new Map<string, DashChatContact>();
          for (const c of list) {
            const k = norm10(c.phone);
            if (k) map.set(k, c);
          }
          setDcContacts(map);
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
      if (accRes.ok) {
        const list = await accRes.json();
        if (Array.isArray(list)) setDcAccounts(list);
      }
      if (tplRes.ok) {
        const list = await tplRes.json();
        if (Array.isArray(list)) setSavedTemplates(list);
      }
    } catch {
      // non-fatal
    }
  }, [clubId]);

  useEffect(() => {
    loadExternalData();
  }, [loadExternalData]);

  const availableZones = useMemo(() => {
    const s = new Set<string>();
    for (const p of analytics?.profiles || []) {
      if (p.favoriteZone && p.favoriteZone !== "Не определена") s.add(p.favoriteZone);
    }
    return Array.from(s).sort();
  }, [analytics]);

  const recentlyContacted = useMemo(() => {
    const set = new Set<string>();
    if (antiSpamDays <= 0) return set;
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

  // Funnel breakdown for full transparency
  const funnel = useMemo(() => {
    const totalInDb = analytics?.profiles?.length || 0;
    const afterBlacklist = baseProfiles.length;
    const afterPreset = baseProfiles.filter((p) => applyPresetPredicate(p, preset));
    const afterSafety = afterPreset.filter((p) => {
      if (excludeActiveBookings && p.activeBooking) return false;
      if (recentlyContacted.has(norm10(p.phone))) return false;
      return true;
    });

    const pcQ = pcSearch.trim().toLowerCase();
    const afterFilters = afterSafety.filter((p) => {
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
        const dc = dcContacts.get(norm10(p.phone));
        if (!dc) return false;
        if (messengerFilter === "tg" && !dc.hasTelegram) return false;
        if (messengerFilter === "wa" && !dc.hasWhatsApp) return false;
        if (messengerFilter === "max" && !dc.hasMax) return false;
        if (messengerFilter === "any" && !dc.hasTelegram && !dc.hasWhatsApp && !dc.hasMax)
          return false;
      }
      return true;
    });

    // Sort highest LTV first so batch limit always targets most valuable guests
    const sorted = [...afterFilters].sort((a, b) => (b.totalSpent || 0) - (a.totalSpent || 0));
    const afterManual = sorted.filter((p) => !manuallyExcluded.has(norm10(p.phone)));
    const finalGuests = batchLimit > 0 ? afterManual.slice(0, batchLimit) : afterManual;

    return {
      totalInDb,
      afterBlacklist,
      afterPresetCount: afterPreset.length,
      afterSafetyCount: afterSafety.length,
      afterFiltersList: sorted,
      finalGuests,
    };
  }, [
    analytics,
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
    manuallyExcluded,
    batchLimit,
  ]);

  const filteredGuests = funnel.finalGuests;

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
    const t = setInterval(() => {
      loadExternalData();
    }, 3500);
    const stop = setTimeout(() => setPollingCheck(false), 60000);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [pollingCheck, loadExternalData]);

  const toggleChannel = (ch: ChannelType) => {
    setEnabledChannels((prev) => {
      const next = new Set(prev);
      if (next.has(ch)) {
        if (next.size <= 1) return prev;
        next.delete(ch);
      } else {
        next.add(ch);
      }
      return next;
    });
  };

  const moveChannel = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= channelOrder.length) return;
    const next = [...channelOrder];
    [next[idx], next[target]] = [next[target], next[idx]];
    setChannelOrder(next);
  };

  const handleRunChecker = async (force = false) => {
    if (filteredGuests.length === 0 || checking) return;
    setChecking(true);
    setCheckNotice(null);
    try {
      const contacts = filteredGuests.map((g) => ({
        phone: `7${norm10(g.phone)}`,
        name: g.name || undefined,
      }));
      const res = await fetch(`/api/clubs/${clubId}/messenger/contacts/check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contacts, force }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Ошибка запуска чекера");
      const activeCh = Array.isArray(data?.channels) ? data.channels.join(", ") : "";
      const skippedCount = Number(data?.skipped || 0);
      setCheckNotice(
        `Проверка запущена для ${data.queued || 0} номеров${activeCh ? ` (${activeCh})` : ""}${skippedCount > 0 ? ` · ${skippedCount} из кэша` : ""}. Статусы обновятся автоматически.`
      );
      setPollingCheck(true);
      await loadExternalData();
    } catch (e: any) {
      setCheckNotice(e?.message || "Не удалось запустить чекер");
    } finally {
      setChecking(false);
    }
  };

  const PRESET_TITLES: Record<PresetId, string> = {
    all: "Вся база",
    churned_balance: "Ушедшие с остатком",
    cooling_loyal: "Остывающие постоянники",
    whales: "VIP-киты",
    night_owls: "Ночники",
    newbies_1: "Новички (1 визит)",
    bonus_burn: "С бонусами ≥200 ₽",
    booking_no_show: "Не дошли / отмена брони",
  };

  const handleGenerateAiVariants = async () => {
    setAiGenerating(true);
    setAiGenError(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/generate-campaign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: aiGoal,
          idea: aiIdea,
          tone: aiTone,
          segmentLabel: PRESET_TITLES[preset],
          promoCode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Не удалось сгенерировать варианты");
      }
      setAiVariants(Array.isArray(data.variants) ? data.variants : []);
    } catch (e: any) {
      setAiGenError(e?.message || "Ошибка генерации через AI");
    } finally {
      setAiGenerating(false);
    }
  };

  const handlePreviewAiRewrite = async () => {
    if (filteredGuests.length === 0 || !template.trim()) return;
    setPreviewingRewrite(true);
    try {
      const samples = filteredGuests.slice(0, 3).map((g) => ({
        name: g.name || "Гость",
        phone: g.phone,
        renderedText: renderGuestTemplate(template, g, promoCode),
      }));
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/preview-rewrite`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ samples }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data?.previews)) {
        setRewritePreviews(data.previews);
      }
    } finally {
      setPreviewingRewrite(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!tplTitle.trim() || !template.trim()) return;
    setSavingTpl(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/marketing/templates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: tplTitle.trim(),
          goal: aiGoal,
          body: template,
          promoCode,
        }),
      });
      if (res.ok) {
        setTplTitle("");
        setShowSaveTpl(false);
        await loadExternalData();
      }
    } finally {
      setSavingTpl(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    await fetch(`/api/clubs/${clubId}/marketing/templates?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    setSavedTemplates((prev) => prev.filter((t) => t.id !== id));
  };

  const handleTestSend = async () => {
    const clean = norm10(testPhone);
    if (clean.length !== 10 || !template.trim()) {
      setTestSendMsg({ ok: false, text: "Введите корректный 10-значный номер телефона" });
      return;
    }
    setTestingSend(true);
    setTestSendMsg(null);
    try {
      const sampleGuest = filteredGuests[0] || baseProfiles[0];
      const text = sampleGuest
        ? renderGuestTemplate(template, sampleGuest, promoCode)
        : template;
      const res = await fetch(`/api/clubs/${clubId}/messenger/campaigns/test-send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: `7${clean}`,
          text,
          channelPriority: activeChannelPriority,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Не удалось отправить тест");
      }
      setTestSendMsg({
        ok: true,
        text: `Тест отправлен на +7${clean} через ${data.channel} (${data.accountLabel})!`,
      });
    } catch (e: any) {
      setTestSendMsg({ ok: false, text: e?.message || "Ошибка тестовой отправки" });
    } finally {
      setTestingSend(false);
    }
  };

  // Text spam-risk linter
  const spamWarnings = useMemo(() => {
    const w: string[] = [];
    if (template.length > 450) {
      w.push("Текст длиннее 450 символов — короткие сообщения (2–4 строки) реже попадают в спам.");
    }
    if (/[А-ЯA-Z]{6,}/.test(template.replace(/\{[^}]+\}/g, ""))) {
      w.push("В тексте есть слова КАПСОМ — лучше писать обычным регистром.");
    }
    if (/!{2,}/.test(template)) {
      w.push("Много восклицательных знаков подряд (!!) повышают риск спам-фильтра.");
    }
    if (template.includes("{Промокод}") && !promoCode.trim()) {
      w.push("В тексте есть тег {Промокод}, но поле промокода пустое.");
    }
    return w;
  }, [template, promoCode]);

  // Connected accounts check
  const connectedAccounts = useMemo(
    () => dcAccounts.filter((a) => a.status === "CONNECTED"),
    [dcAccounts]
  );
  const connectedInSelected = useMemo(
    () => connectedAccounts.filter((a) => enabledChannels.has(a.channel)),
    [connectedAccounts, enabledChannels]
  );

  const handleLaunchCampaign = async () => {
    if (filteredGuests.length === 0 || !template.trim() || launching) return;
    setLaunching(true);
    setLaunchError(null);
    setLaunchSuccess(null);
    try {
      const finalName =
        campaignName.trim() ||
        `${PRESET_TITLES[preset]} (${new Date().toLocaleDateString("ru-RU")})`;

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
          lastAuth: g.lastAuth ? new Date(g.lastAuth).toISOString() : null,
        };
      }

      const res = await fetch(`/api/clubs/${clubId}/messenger/campaigns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: finalName,
          template,
          useAiRewrite,
          channelPriority: activeChannelPriority,
          delayMinSec: delayMin,
          delayMaxSec: delayMax,
          quietHoursEnabled,
          sendWindowStart,
          sendWindowEnd,
          maxPerHour,
          breakEvery,
          scheduledAt: useSchedule && scheduledAt ? new Date(scheduledAt).toISOString() : null,
          recipients,
          autoStart: true,
          segmentLabel: PRESET_TITLES[preset],
          baselineMap,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Ошибка запуска рассылки");

      setCampaignName("");
      setLaunchSuccess(
        useSchedule && scheduledAt
          ? `Рассылка «${finalName}» запланирована на ${new Date(scheduledAt).toLocaleString("ru-RU")} (${recipients.length} гостей).`
          : `Рассылка «${finalName}» запущена на ${recipients.length} гостей с антибан-защитой!`
      );
      await loadExternalData();
    } catch (e: any) {
      setLaunchError(e?.message || "Не удалось запустить рассылку");
    } finally {
      setLaunching(false);
    }
  };

  const handleToggleCampaign = async (c: DashChatCampaign) => {
    const action = c.status === "RUNNING" ? "pause" : "start";
    try {
      await fetch(`/api/clubs/${clubId}/messenger/campaigns/${c.id}`, {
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
        Сначала загрузите отчёты Langame во вкладке «Загрузка» или запустите автосинк LANGAME.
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

  const estDuration = formatDurationEstimate(filteredGuests.length, delayMin, delayMax, breakEvery);

  return (
    <div className="space-y-6">
      {/* STEP 1: AUDIENCE */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">1. Кому пишем — аудитория</h2>
            <p className="text-xs text-slate-500">
              Выберите готовый сценарий или настройте точный фильтр по зонам, ПК и привычкам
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
            <button
              type="button"
              onClick={() => setShowRecipientsList((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Users className="h-3.5 w-3.5" />
              Выбрано: {filteredGuests.length.toLocaleString("ru")}
              <Eye className="h-3 w-3 opacity-80" />
            </button>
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

        {/* Transparent Audience Funnel */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-[11px] text-slate-600">
          <span>
            Вся база: <b className="text-slate-900">{funnel.totalInDb.toLocaleString("ru")}</b>
          </span>
          <span className="text-slate-300">→</span>
          <span>
            Сегмент: <b className="text-slate-900">{funnel.afterPresetCount.toLocaleString("ru")}</b>
          </span>
          <span className="text-slate-300">→</span>
          <span>
            Без ЧС / броней / анти-спама:{" "}
            <b className="text-slate-900">{funnel.afterSafetyCount.toLocaleString("ru")}</b>
          </span>
          <span className="text-slate-300">→</span>
          <span>
            К отправке:{" "}
            <b className="text-violet-700">{filteredGuests.length.toLocaleString("ru")}</b>
            {batchLimit > 0 && funnel.afterFiltersList.length > batchLimit && (
              <span className="text-slate-400"> (лимит партии: {batchLimit})</span>
            )}
          </span>
        </div>

        {/* Presets */}
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {PRESETS.map((item) => {
            const active = preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setPreset(item.id);
                  setManuallyExcluded(new Set());
                }}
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

        {/* Quick Anti-spam, Batch limit & Zone bar */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span className="font-medium text-slate-700">Анти-спам: не писать повторно</span>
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

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500">Партия (топ по LTV):</span>
            {[0, 30, 50, 100].map((lim) => (
              <button
                key={lim}
                type="button"
                onClick={() => setBatchLimit(lim)}
                className={cn(
                  "rounded-lg px-2 py-1 text-[11px] font-semibold border",
                  batchLimit === lim
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                )}
              >
                {lim === 0 ? "Все" : lim}
              </button>
            ))}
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
              placeholder="Любимый ПК (PC-15)"
              className="w-36 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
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

        {/* Expandable Recipients List with manual exclusion */}
        {showRecipientsList && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">
                Список получателей (показаны первые 50 из {funnel.afterFiltersList.length})
              </span>
              {manuallyExcluded.size > 0 && (
                <button
                  type="button"
                  onClick={() => setManuallyExcluded(new Set())}
                  className="text-[11px] font-medium text-indigo-600 hover:underline"
                >
                  Вернуть снятых ({manuallyExcluded.size})
                </button>
              )}
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {funnel.afterFiltersList.slice(0, 50).map((g) => {
                const k = norm10(g.phone);
                const checked = !manuallyExcluded.has(k);
                return (
                  <label
                    key={k}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setManuallyExcluded((prev) => {
                            const next = new Set(prev);
                            if (next.has(k)) next.delete(k);
                            else next.add(k);
                            return next;
                          })
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300"
                      />
                      <span className="font-medium text-slate-800 truncate">{g.name || "Гость"}</span>
                      <span className="font-mono text-[11px] text-slate-400">+7{k}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 shrink-0">
                      <span>{g.favoriteZone || "—"}</span>
                      <span className="font-semibold text-slate-700">
                        {Math.round(g.totalSpent || 0).toLocaleString("ru")} ₽
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Messenger Checker Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
          <div className="space-y-1">
            <div className="text-xs font-bold text-slate-900">
              Чекер мессенджеров (снижает риск бана за отправку на несуществующие номера)
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
              <span>
                Проверено: <b>{checkerStats.checked}</b> из {filteredGuests.length}
              </span>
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
              title="Сбросить кэш и перепроверить"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", pollingCheck && "animate-spin")} />
              Перепроверить
            </button>
          </div>
        </div>
        {checkNotice && <div className="text-xs text-indigo-700">{checkNotice}</div>}
      </div>

      {/* STEP 2 & 3: AI COPYWRITER + SAFETY + PREVIEW */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-5">
          {/* STEP 2: AI COPYWRITER & MESSAGE */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">2. Что пишем — ИИ-конструктор текста</h2>
                <p className="text-xs text-slate-500">
                  Опишите идею в 1 строку — нейронка учтёт ваш прайс/зоны и соберёт 3 антиспам-варианта
                </p>
              </div>
              <button
                type="button"
                onClick={onGoToSettings}
                className="text-xs font-medium text-indigo-600 hover:underline"
              >
                Аккаунты и AI →
              </button>
            </div>

            {/* AI Composer Box */}
            <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {AI_GOALS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setAiGoal(g)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition",
                      aiGoal === g
                        ? "bg-violet-600 text-white border-violet-600"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-violet-50"
                    )}
                  >
                    {g}
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={aiIdea}
                  onChange={(e) => setAiIdea(e.target.value)}
                  placeholder="Идея: например, позвать в VIP на пятницу, +200 бонусов по промокоду..."
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-violet-500"
                />
                <select
                  value={aiTone}
                  onChange={(e) => setAiTone(e.target.value as any)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium"
                >
                  <option value="gamer">Геймерский (на «ты»)</option>
                  <option value="friendly_vy">Дружелюбный (на «Вы»)</option>
                  <option value="short">Коротко по делу</option>
                </select>
                <button
                  type="button"
                  onClick={handleGenerateAiVariants}
                  disabled={aiGenerating}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 shrink-0"
                >
                  {aiGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                  {aiGenerating ? "Пишу..." : "3 варианта ИИ"}
                </button>
              </div>

              {aiGenError && <div className="text-xs text-rose-600">{aiGenError}</div>}

              {aiVariants.length > 0 && (
                <div className="grid gap-2 pt-1">
                  {aiVariants.map((v, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setTemplate(v.text);
                        setRewritePreviews([]);
                      }}
                      className="rounded-xl border border-violet-200 bg-white p-3 text-left hover:border-violet-500 transition space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-violet-900">{v.title}</span>
                        <span className="text-[10px] font-semibold text-violet-600">Выбрать →</span>
                      </div>
                      {v.styleHint && <div className="text-[11px] text-slate-400">{v.styleHint}</div>}
                      <p className="text-xs text-slate-700 whitespace-pre-wrap">{v.text}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Saved Templates Bar */}
            {(savedTemplates.length > 0 || showSaveTpl) && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <Bookmark className="h-3.5 w-3.5 text-slate-500" /> Сохранённые шаблоны клуба
                  </span>
                </div>
                {savedTemplates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {savedTemplates.map((t) => (
                      <div
                        key={t.id}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setTemplate(t.body);
                            if (t.promo_code) setPromoCode(t.promo_code);
                          }}
                          className="font-medium text-slate-800 hover:text-violet-700"
                        >
                          {t.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTemplate(t.id)}
                          className="text-slate-400 hover:text-rose-600"
                          title="Удалить"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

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
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Промокод (для тега {"{Промокод}"})
                </label>
                <input
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap gap-1.5">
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
                <button
                  type="button"
                  onClick={() => setShowSaveTpl((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                >
                  <Bookmark className="h-3 w-3" /> Сохранить шаблон
                </button>
              </div>

              {showSaveTpl && (
                <div className="mb-2 flex gap-2">
                  <input
                    value={tplTitle}
                    onChange={(e) => setTplTitle(e.target.value)}
                    placeholder="Название шаблона (напр. Ночной пакет ПТ)"
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleSaveTemplate}
                    disabled={savingTpl || !tplTitle.trim()}
                    className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {savingTpl ? "..." : "Сохранить"}
                  </button>
                </div>
              )}

              <textarea
                rows={4}
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 p-3 text-sm text-slate-900 outline-none focus:border-slate-900"
              />
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>Символов: {template.length}</span>
                <span>ИИ-агент в чате автоматически запомнит этот оффер для ответивших гостей</span>
              </div>
            </div>

            {spamWarnings.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5" /> Рекомендации против спам-фильтра:
                </div>
                {spamWarnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}
          </div>

          {/* STEP 3: CHANNELS, ANTI-BAN & SCHEDULE */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Shield className="h-4 w-4 text-emerald-600" />
                3. Каналы, антибан-защита и расписание
              </h2>
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                Антибан активен
              </span>
            </div>

            {/* Channel Cascade Priority */}
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-700">
                Приоритет каналов (каскад: если нет 1-го, уходит во 2-й — без дублей)
              </div>
              <div className="flex flex-wrap gap-2">
                {channelOrder.map((ch, idx) => {
                  const on = enabledChannels.has(ch);
                  const connCount = connectedAccounts.filter((a) => a.channel === ch).length;
                  return (
                    <div
                      key={ch}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs transition",
                        on
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-500"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggleChannel(ch)}
                        className="font-semibold flex items-center gap-1.5"
                      >
                        <span className="opacity-70">{idx + 1}.</span>
                        <span>{ch}</span>
                        <span
                          className={cn(
                            "rounded px-1 text-[10px]",
                            connCount > 0
                              ? on
                                ? "bg-emerald-500/30 text-emerald-200"
                                : "bg-emerald-50 text-emerald-700"
                              : on
                                ? "bg-rose-500/30 text-rose-200"
                                : "bg-rose-50 text-rose-600"
                          )}
                        >
                          {connCount} акк.
                        </span>
                      </button>
                      <div className="flex items-center border-l border-white/20 pl-1 ml-0.5">
                        <button
                          type="button"
                          onClick={() => moveChannel(idx, -1)}
                          disabled={idx === 0}
                          className="p-0.5 opacity-70 hover:opacity-100 disabled:opacity-25"
                          title="Выше в приоритете"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveChannel(idx, 1)}
                          disabled={idx === channelOrder.length - 1}
                          className="p-0.5 opacity-70 hover:opacity-100 disabled:opacity-25"
                          title="Ниже в приоритете"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Speed / Anti-Ban Presets */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">Режим скорости и защита аккаунтов</span>
                <span className="text-slate-500 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> Расчёт: <b className="text-slate-900">{estDuration}</b>
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {(Object.keys(SPEED_PRESETS) as SpeedPreset[]).map((k) => {
                  const cfg = SPEED_PRESETS[k];
                  const active = speedPreset === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => applySpeedPreset(k)}
                      className={cn(
                        "rounded-xl border p-3 text-left transition",
                        active
                          ? "border-emerald-600 bg-emerald-50/70"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-slate-900">{cfg.label}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{cfg.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quiet Hours & Scheduled Start */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={quietHoursEnabled}
                    onChange={(e) => setQuietHoursEnabled(e.target.checked)}
                    className="h-4 w-4 accent-slate-900"
                  />
                  Тихие часы (не слать ночью)
                </label>
                {quietHoursEnabled && (
                  <div className="flex items-center gap-2 text-[11px] text-slate-600">
                    <span>Разрешено с</span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={sendWindowStart}
                      onChange={(e) => setSendWindowStart(Number(e.target.value))}
                      className="w-12 rounded border border-slate-200 px-1.5 py-0.5 text-center font-semibold"
                    />
                    <span>:00 до</span>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={sendWindowEnd}
                      onChange={(e) => setSendWindowEnd(Number(e.target.value))}
                      className="w-12 rounded border border-slate-200 px-1.5 py-0.5 text-center font-semibold"
                    />
                    <span>:00</span>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={useSchedule}
                    onChange={(e) => setUseSchedule(e.target.checked)}
                    className="h-4 w-4 accent-slate-900"
                  />
                  <CalendarClock className="h-3.5 w-3.5 text-slate-500" />
                  Отложенный запуск
                </label>
                {useSchedule && (
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                  />
                )}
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
                  Делает тексты уникальными (сохраняя цифры и промокод) — ключевая защита от спам-бана
                </div>
              </div>
            </label>

            {/* Built-in Anti-Ban Shield Summary */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-[11px] text-emerald-900 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Автоматическая защита аккаунтов:
              </div>
              <div className="grid sm:grid-cols-2 gap-x-4 gap-y-0.5 text-emerald-800">
                <span>• Прогрев новых акк. (15 / 35 / лимит в день)</span>
                <span>• Лимит скорости: до {maxPerHour} сообщ./час на акк.</span>
                <span>• Перекур 3–6 мин каждые {breakEvery} сообщений</span>
                <span>• Авто-пауза при 5 ошибках подряд</span>
                <span>• Приоритет уже открытых диалогов с гостем</span>
                <span>• Имитация набора текста перед отправкой</span>
              </div>
            </div>

            {/* Test Send to Own Phone */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <PhoneOutgoing className="h-4 w-4 text-slate-500 shrink-0" />
              <input
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="Ваш номер для теста (+7 999 ...)"
                className="flex-1 min-w-[180px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={handleTestSend}
                disabled={testingSend || !template.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
              >
                {testingSend ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Отправить тест себе
              </button>
              {testSendMsg && (
                <div
                  className={`w-full text-[11px] font-medium ${
                    testSendMsg.ok ? "text-emerald-700" : "text-rose-600"
                  }`}
                >
                  {testSendMsg.text}
                </div>
              )}
            </div>

            {/* Launch Warnings & Button */}
            {connectedInSelected.length === 0 && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Нет подключённых аккаунтов в выбранных каналах — подключите их во вкладке «Настройки → Аккаунты».
              </div>
            )}

            {launchError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {launchError}
              </div>
            )}

            {launchSuccess && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {launchSuccess}
              </div>
            )}

            <button
              type="button"
              onClick={handleLaunchCampaign}
              disabled={launching || filteredGuests.length === 0 || !template.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {useSchedule && scheduledAt
                ? `Запланировать рассылку на ${filteredGuests.length.toLocaleString("ru")} гостей (${estDuration})`
                : `Запустить рассылку на ${filteredGuests.length.toLocaleString("ru")} гостей (${estDuration})`}
            </button>
          </div>
        </div>

        {/* Right: Live Preview + AI Rewrite Preview + Active Campaigns */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Предпросмотр сообщений</h3>
              {useAiRewrite && filteredGuests.length > 0 && (
                <button
                  type="button"
                  onClick={handlePreviewAiRewrite}
                  disabled={previewingRewrite}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-50"
                >
                  {previewingRewrite ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  Показать ИИ-рерайт
                </button>
              )}
            </div>

            {filteredGuests.length === 0 ? (
              <p className="text-xs text-slate-400">Нет гостей под текущие фильтры</p>
            ) : rewritePreviews.length > 0 ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-violet-700 font-medium">
                  <span>Живые уникальные варианты после AI-перефразирования:</span>
                  <button
                    type="button"
                    onClick={() => setRewritePreviews([])}
                    className="underline text-slate-500"
                  >
                    Сбросить
                  </button>
                </div>
                {rewritePreviews.map((p, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-violet-200 bg-violet-50/40 p-3 text-xs space-y-1"
                  >
                    <div className="font-semibold text-slate-800 text-[11px]">{p.name}</div>
                    <p className="text-slate-800 whitespace-pre-wrap">{p.rewritten}</p>
                  </div>
                ))}
              </div>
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
              <h3 className="text-sm font-bold text-slate-900">Последние рассылки</h3>
              <button
                type="button"
                onClick={onGoToAttribution}
                className="text-xs font-medium text-indigo-600 hover:underline"
              >
                Сквозная аналитика →
              </button>
            </div>
            {dcCampaigns.length === 0 ? (
              <p className="text-xs text-slate-400">Пока нет запущенных рассылок</p>
            ) : (
              <div className="space-y-2.5">
                {dcCampaigns.slice(0, 6).map((c) => {
                  const pct =
                    c.totalCount > 0 ? Math.min(100, Math.round((c.sentCount / c.totalCount) * 100)) : 0;
                  return (
                    <div
                      key={c.id}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-900">{c.name}</div>
                          <div className="text-[11px] text-slate-500">
                            Отправлено {c.sentCount}/{c.totalCount} · Ответили {c.repliedCount}
                            {c.failedCount > 0 ? ` · Ошибок ${c.failedCount}` : ""}
                          </div>
                        </div>
                        {c.status !== "COMPLETED" && (
                          <button
                            type="button"
                            onClick={() => handleToggleCampaign(c)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            {c.status === "RUNNING" ? (
                              <>
                                <Pause className="h-3 w-3" /> Пауза
                              </>
                            ) : (
                              <>
                                <Play className="h-3 w-3" /> Старт
                              </>
                            )}
                          </button>
                        )}
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            c.status === "COMPLETED" ? "bg-emerald-500" : "bg-indigo-600"
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
