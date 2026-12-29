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
  ArrowLeft,
  ArrowRight,
  Wand2,
  PhoneOutgoing,
  AlertTriangle,
  Eye,
  Plus,
  Copy,
  Save,
  Megaphone,
  BarChart3,
  Pencil,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { applyGuestNameToTemplate } from "@/lib/guest-name";
import { CampaignErrorsCard } from "./CampaignErrorsCard";
import { PresetEditorModal } from "./PresetEditorModal";
import {
  matchesCustomPreset,
  summarizePresetRules,
  type CustomPresetRules,
  type CustomSegmentPreset,
} from "./segmentPresets";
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
type CampaignStatusType = "DRAFT" | "SCHEDULED" | "RUNNING" | "PAUSED" | "COMPLETED";
type ViewMode = "list" | "wizard" | "detail";
type WizardStep = 1 | 2 | 3 | 4;
type PresetId =
  | "all"
  | "churned_balance"
  | "cooling_loyal"
  | "whales"
  | "night_owls"
  | "newbies_1"
  | "bonus_burn"
  | "booking_no_show";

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
  }
> = {
  safe: {
    label: "Осторожный (Антибан)",
    sub: "45–90 сек · до 20/ч · перекур каждые 15",
    delayMin: 45,
    delayMax: 90,
    maxPerHour: 20,
    breakEvery: 15,
  },
  balanced: {
    label: "Обычный",
    sub: "25–50 сек · до 30/ч · перекур каждые 20",
    delayMin: 25,
    delayMax: 50,
    maxPerHour: 30,
    breakEvery: 20,
  },
  fast: {
    label: "Быстрый",
    sub: "12–25 сек · до 50/ч · перекур каждые 25",
    delayMin: 12,
    delayMax: 25,
    maxPerHour: 50,
    breakEvery: 25,
  },
};

const STATUS_META: Record<CampaignStatusType, { label: string; cls: string }> = {
  DRAFT: { label: "Черновик", cls: "bg-slate-100 text-slate-700 border-slate-200" },
  SCHEDULED: { label: "Запланирована", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  RUNNING: { label: "Идёт отправка", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  PAUSED: { label: "На паузе", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  COMPLETED: { label: "Завершена", cls: "bg-violet-50 text-violet-700 border-violet-200" },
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

const DEFAULT_TEMPLATE =
  "Привет, {Имя}! Давно не видели тебя в {Любимая_Зона} — на счёте ещё лежит {Категория_Баланса}. Заскочишь на этой неделе? Начислим {Бонус_В_Подарок} по промокоду {Промокод}!";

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

interface BonusTier {
  minSpent: number;
  bonus: string;
}

const DEFAULT_BONUS_TIERS: BonusTier[] = [
  { minSpent: 0, bonus: "150 ₽" },
  { minSpent: 3000, bonus: "300 ₽" },
  { minSpent: 10000, bonus: "500 ₽" },
];

function resolveBonusForSpent(totalSpent: number, tiers: BonusTier[]): string {
  if (!Array.isArray(tiers) || tiers.length === 0) {
    return `${calcGiftBonus(totalSpent)} бонусов`;
  }
  const sorted = [...tiers].sort((a, b) => Number(a.minSpent) - Number(b.minSpent));
  let matched = sorted[0];
  for (const t of sorted) {
    if (totalSpent >= Number(t.minSpent || 0)) {
      matched = t;
    }
  }
  return matched?.bonus?.trim() || `${calcGiftBonus(totalSpent)} бонусов`;
}

function renderGuestTemplate(
  template: string,
  g: ClientProfile,
  promoCode: string,
  bonusTiers: BonusTier[] = DEFAULT_BONUS_TIERS
): string {
  const totalBal = Math.round((g.balance || 0) + (g.bonusBalance || 0));
  const resolvedBonus = resolveBonusForSpent(g.totalSpent || 0, bonusTiers);
  return applyGuestNameToTemplate(template, g.name)
    .replace(/\{Любимая_Зона\}/g, g.favoriteZone || "основном зале")
    .replace(/\{Любимый_ПК\}/g, g.favoriteSeat || "любимом ПК")
    .replace(/\{Любимый_Тариф\}/g, g.favoriteTariff || "игровом тарифе")
    .replace(/\{Категория_Баланса\}/g, calcBalanceCategory(totalBal))
    .replace(/\{Общий_Баланс\}/g, `${totalBal} ₽`)
    .replace(/\{Бонус_В_Подарок\}/g, resolvedBonus)
    .replace(/\{Бонус\}/g, resolvedBonus)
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

export function BroadcastsTab({
  clubId,
  analytics,
  excludedPhones,
  onGoToAttribution,
  onGoToSettings,
}: Props) {
  // Navigation between Campaign List / Campaign Wizard / Campaign Detail
  const [view, setView] = useState<ViewMode>("list");
  const [step, setStep] = useState<WizardStep>(1);
  const [listFilter, setListFilter] = useState<"ALL" | CampaignStatusType>("ALL");
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);

  // Audience state
  const [preset, setPreset] = useState<PresetId>("churned_balance");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showRecipientsList, setShowRecipientsList] = useState(false);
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
  const [batchLimit, setBatchLimit] = useState<number>(0);
  const [manuallyExcluded, setManuallyExcluded] = useState<Set<string>>(new Set());

  // AI Copywriter state
  const [aiGoal, setAiGoal] = useState<string>(AI_GOALS[0]);
  const [aiIdea, setAiIdea] = useState<string>("");
  const [aiTone, setAiTone] = useState<"gamer" | "friendly_vy" | "short">("gamer");
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiVariants, setAiVariants] = useState<AiVariant[]>([]);
  const [aiGenError, setAiGenError] = useState<string | null>(null);

  // Rewrite preview
  const [previewingRewrite, setPreviewingRewrite] = useState(false);
  const [rewritePreviews, setRewritePreviews] = useState<
    Array<{ name: string; phone: string; original: string; rewritten: string }>
  >([]);

  // Saved templates
  const [savedTemplates, setSavedTemplates] = useState<SavedTemplate[]>([]);
  const [savingTpl, setSavingTpl] = useState(false);
  const [tplTitle, setTplTitle] = useState("");
  const [showSaveTpl, setShowSaveTpl] = useState(false);

  // Message & Launch config
  const [campaignName, setCampaignName] = useState("");
  const [promoCode, setPromoCode] = useState("COMEBACK");
  const [template, setTemplate] = useState(DEFAULT_TEMPLATE);
  const [channelOrder, setChannelOrder] = useState<ChannelType[]>(["TELEGRAM", "WHATSAPP", "MAX"]);
  const [enabledChannels, setEnabledChannels] = useState<Set<ChannelType>>(
    new Set(["TELEGRAM", "WHATSAPP", "MAX"])
  );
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
  const [bonusTiers, setBonusTiers] = useState<BonusTier[]>(DEFAULT_BONUS_TIERS);
  const [reviewSearch, setReviewSearch] = useState("");
  const [reviewLimit, setReviewLimit] = useState(50);

  // Test send
  const [testPhone, setTestPhone] = useState("");
  const [testingSend, setTestingSend] = useState(false);
  const [testSendMsg, setTestSendMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // External data
  const [dcContacts, setDcContacts] = useState<Map<string, DashChatContact>>(new Map());
  const [dcLastOutgoingByPhone, setDcLastOutgoingByPhone] = useState<Map<string, number>>(new Map());
  const [dcAccounts, setDcAccounts] = useState<DashChatAccount[]>([]);
  const [campaigns, setCampaigns] = useState<MarketingCampaignRecord[]>([]);
  const [customPresets, setCustomPresets] = useState<CustomSegmentPreset[]>([]);
  const [activeCustomPresetId, setActiveCustomPresetId] = useState<string | null>(null);
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [editingPreset, setEditingPreset] = useState<CustomSegmentPreset | null>(null);
  const [presetInitialRules, setPresetInitialRules] = useState<CustomPresetRules | undefined>(undefined);
  const [savingPreset, setSavingPreset] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [checking, setChecking] = useState(false);
  const [pollingCheck, setPollingCheck] = useState(false);
  const [checkNotice, setCheckNotice] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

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
      const [cRes, dbCampRes, accRes, tplRes, convRes, presetsRes] = await Promise.all([
        fetch(`/api/clubs/${clubId}/messenger/contacts`, { cache: "no-store" }),
        fetch(`/api/clubs/${clubId}/marketing/campaigns`, { cache: "no-store" }),
        fetch(`/api/clubs/${clubId}/messenger/accounts`, { cache: "no-store" }),
        fetch(`/api/clubs/${clubId}/marketing/templates`, { cache: "no-store" }),
        fetch(`/api/clubs/${clubId}/messenger/conversations`, { cache: "no-store" }).catch(() => null),
        fetch(`/api/clubs/${clubId}/marketing/presets`, { cache: "no-store" }).catch(() => null),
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
      if (dbCampRes.ok) {
        const list = await dbCampRes.json();
        if (Array.isArray(list)) setCampaigns(list);
      }
      if (accRes.ok) {
        const list = await accRes.json();
        if (Array.isArray(list)) setDcAccounts(list);
      }
      if (tplRes.ok) {
        const list = await tplRes.json();
        if (Array.isArray(list)) setSavedTemplates(list);
      }
      if (presetsRes && presetsRes.ok) {
        const list = await presetsRes.json().catch(() => []);
        if (Array.isArray(list)) setCustomPresets(list);
      }
      if (convRes && convRes.ok) {
        const data = await convRes.json().catch(() => []);
        const convList = Array.isArray(data)
          ? data
          : Array.isArray(data?.conversations)
            ? data.conversations
            : [];
        const outMap = new Map<string, number>();
        for (const cv of convList) {
          if (!cv?.lastOutgoingAt) continue;
          const ms = new Date(cv.lastOutgoingAt).getTime();
          if (!Number.isFinite(ms)) continue;
          const k = norm10(cv?.contact?.phone || cv?.phone || "");
          if (k.length === 10) {
            const prev = outMap.get(k) || 0;
            if (ms > prev) outMap.set(k, ms);
          }
        }
        setDcLastOutgoingByPhone(outMap);
      }
    } catch {
      // non-fatal
    } finally {
      setLoadingList(false);
    }
  }, [clubId]);

  useEffect(() => {
    loadExternalData();
  }, [loadExternalData]);

  // Live auto-refresh every 10s while any campaign is RUNNING
  const hasRunningCampaign = useMemo(
    () => campaigns.some((c) => c.status === "RUNNING"),
    [campaigns]
  );
  useEffect(() => {
    if (!hasRunningCampaign || view === "wizard") return;
    const t = setInterval(() => {
      loadExternalData();
    }, 10_000);
    return () => clearInterval(t);
  }, [hasRunningCampaign, view, loadExternalData]);

  // Reset wizard to fresh campaign
  const openNewCampaign = () => {
    setEditingDraftId(null);
    setCampaignName("");
    setPreset("churned_balance");
    setActiveCustomPresetId(null);
    setPromoCode("COMEBACK");
    setTemplate(DEFAULT_TEMPLATE);
    setStatusFilter("all");
    setLoyaltyFilter("no_bonus_hunters");
    setZoneFilter("all");
    setPcSearch("");
    setTimeFilter("all");
    setDayFilter("all");
    setDaysMin("");
    setDaysMax("");
    setSpentMin("");
    setBalanceMin("");
    setAntiSpamDays(7);
    setExcludeActiveBookings(true);
    setMessengerFilter("all");
    setBatchLimit(0);
    setManuallyExcluded(new Set());
    setChannelOrder(["TELEGRAM", "WHATSAPP", "MAX"]);
    setEnabledChannels(new Set(["TELEGRAM", "WHATSAPP", "MAX"]));
    applySpeedPreset("safe");
    setQuietHoursEnabled(true);
    setSendWindowStart(10);
    setSendWindowEnd(22);
    setUseSchedule(false);
    setScheduledAt("");
    setUseAiRewrite(true);
    setBonusTiers(DEFAULT_BONUS_TIERS);
    setReviewSearch("");
    setReviewLimit(50);
    setAiVariants([]);
    setRewritePreviews([]);
    setLaunchError(null);
    setDraftNotice(null);
    setStep(1);
    setView("wizard");
  };

  // Load existing campaign config into wizard (for editing draft or duplicating)
  const loadCampaignIntoWizard = (c: MarketingCampaignRecord, asDuplicate: boolean) => {
    const cfg = c.config || {};
    setEditingDraftId(asDuplicate ? null : c.id);
    setCampaignName(asDuplicate ? `${c.name} (копия)` : c.name);
    setPreset((cfg.preset as PresetId) || "churned_balance");
    setActiveCustomPresetId(typeof cfg.customPresetId === "string" ? cfg.customPresetId : null);
    setPromoCode(cfg.promoCode ?? "COMEBACK");
    setTemplate(c.template || DEFAULT_TEMPLATE);
    setStatusFilter(cfg.statusFilter || "all");
    setLoyaltyFilter(cfg.loyaltyFilter || "no_bonus_hunters");
    setZoneFilter(cfg.zoneFilter || "all");
    setPcSearch(cfg.pcSearch || "");
    setTimeFilter(cfg.timeFilter || "all");
    setDayFilter(cfg.dayFilter || "all");
    setDaysMin(cfg.daysMin || "");
    setDaysMax(cfg.daysMax || "");
    setSpentMin(cfg.spentMin || "");
    setBalanceMin(cfg.balanceMin || "");
    setAntiSpamDays(Number(cfg.antiSpamDays ?? 7));
    setExcludeActiveBookings(cfg.excludeActiveBookings !== false);
    setMessengerFilter(cfg.messengerFilter || "all");
    setBatchLimit(Number(cfg.batchLimit ?? 0));
    setManuallyExcluded(new Set());

    const pr: ChannelType[] =
      Array.isArray(cfg.channelPriority) && cfg.channelPriority.length > 0
        ? cfg.channelPriority
        : ["TELEGRAM", "WHATSAPP", "MAX"];
    const allCh: ChannelType[] = ["TELEGRAM", "WHATSAPP", "MAX"];
    setChannelOrder([...pr, ...allCh.filter((x) => !pr.includes(x))]);
    setEnabledChannels(new Set(pr));

    setSpeedPreset((cfg.speedPreset as SpeedPreset) || "safe");
    setDelayMin(Number(cfg.delayMinSec ?? 45));
    setDelayMax(Number(cfg.delayMaxSec ?? 90));
    setMaxPerHour(Number(cfg.maxPerHour ?? 20));
    setBreakEvery(Number(cfg.breakEvery ?? 15));
    setQuietHoursEnabled(cfg.quietHoursEnabled !== false);
    setSendWindowStart(Number(cfg.sendWindowStart ?? 10));
    setSendWindowEnd(Number(cfg.sendWindowEnd ?? 22));
    setUseSchedule(Boolean(!asDuplicate && cfg.scheduledAt));
    setScheduledAt(!asDuplicate && cfg.scheduledAt ? String(cfg.scheduledAt).slice(0, 16) : "");
    setUseAiRewrite(cfg.useAiRewrite !== false);
    if (Array.isArray(cfg.bonusTiers) && cfg.bonusTiers.length > 0) {
      setBonusTiers(
        cfg.bonusTiers.map((t: any) => ({
          minSpent: Number(t?.minSpent ?? 0),
          bonus: String(t?.bonus ?? ""),
        }))
      );
    } else {
      setBonusTiers(DEFAULT_BONUS_TIERS);
    }

    setAiVariants([]);
    setRewritePreviews([]);
    setLaunchError(null);
    setDraftNotice(null);
    setStep(1);
    setView("wizard");
  };

  const buildCurrentConfig = () => ({
    preset,
    customPresetId: activeCustomPresetId,
    promoCode,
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
    antiSpamDays,
    excludeActiveBookings,
    messengerFilter,
    batchLimit,
    channelPriority: activeChannelPriority,
    speedPreset,
    delayMinSec: delayMin,
    delayMaxSec: delayMax,
    maxPerHour,
    breakEvery,
    quietHoursEnabled,
    sendWindowStart,
    sendWindowEnd,
    scheduledAt: useSchedule && scheduledAt ? new Date(scheduledAt).toISOString() : null,
    useAiRewrite,
    bonusTiers,
  });

  const availableZones = useMemo(() => {
    const s = new Set<string>();
    for (const p of analytics?.profiles || []) {
      if (p.favoriteZone && p.favoriteZone !== "Не определена") s.add(p.favoriteZone);
    }
    return Array.from(s).sort();
  }, [analytics]);

  const availableGroups = useMemo(() => {
    const s = new Set<string>();
    for (const p of analytics?.profiles || []) {
      const g = String(p.group || "").trim();
      if (g) s.add(g);
    }
    return Array.from(s).sort();
  }, [analytics]);

  const activeCustomPreset = useMemo(
    () => (activeCustomPresetId ? customPresets.find((c) => c.id === activeCustomPresetId) || null : null),
    [activeCustomPresetId, customPresets]
  );

  const activeSegmentTitle = activeCustomPreset ? activeCustomPreset.name : PRESET_TITLES[preset];

  const recentlyContacted = useMemo(() => {
    const set = new Set<string>();
    if (antiSpamDays <= 0) return set;
    const cutoff = Date.now() - antiSpamDays * 86_400_000;
    for (const c of campaigns) {
      if (c.status === "DRAFT") continue;
      if (new Date(c.createdAt).getTime() >= cutoff) {
        for (const p of c.targetPhones || []) {
          set.add(norm10(p));
        }
      }
    }
    for (const [phone, outMs] of dcLastOutgoingByPhone.entries()) {
      if (outMs >= cutoff) set.add(phone);
    }
    return set;
  }, [campaigns, dcLastOutgoingByPhone, antiSpamDays]);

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

  const customPresetCounts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const cp of customPresets) {
      out[cp.id] = baseProfiles.filter((p) =>
        matchesCustomPreset(p, cp.rules, dcContacts.get(norm10(p.phone)))
      ).length;
    }
    return out;
  }, [customPresets, baseProfiles, dcContacts]);

  const funnel = useMemo(() => {
    const totalInDb = analytics?.profiles?.length || 0;
    const afterPreset = activeCustomPreset
      ? baseProfiles.filter((p) =>
          matchesCustomPreset(p, activeCustomPreset.rules, dcContacts.get(norm10(p.phone)))
        )
      : baseProfiles.filter((p) => applyPresetPredicate(p, preset));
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

    const sorted = [...afterFilters].sort((a, b) => (b.totalSpent || 0) - (a.totalSpent || 0));
    const afterManual = sorted.filter((p) => !manuallyExcluded.has(norm10(p.phone)));
    const finalGuests = batchLimit > 0 ? afterManual.slice(0, batchLimit) : afterManual;

    return {
      totalInDb,
      afterPresetCount: afterPreset.length,
      afterSafetyCount: afterSafety.length,
      afterFiltersList: sorted,
      finalGuests,
    };
  }, [
    analytics,
    baseProfiles,
    preset,
    activeCustomPreset,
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

  const openCreatePresetModal = (initialRules?: CustomPresetRules) => {
    setEditingPreset(null);
    setPresetInitialRules(initialRules);
    setPresetModalOpen(true);
  };

  const openSaveFiltersAsPreset = () => {
    const r: CustomPresetRules = {};
    if (statusFilter !== "all") r.statuses = [statusFilter as any];
    if (loyaltyFilter === "no_bonus_hunters") r.excludeValueCategories = ["bonus_heavy"];
    if (loyaltyFilter === "loyal_only") r.valueCategories = ["diamond", "loyal"];
    if (zoneFilter !== "all") r.zones = [zoneFilter];
    if (timeFilter !== "all") r.preferredTimes = [timeFilter as any];
    if (dayFilter !== "all") r.favoriteDay = dayFilter;
    if (daysMin !== "") r.daysMin = Number(daysMin);
    if (daysMax !== "") r.daysMax = Number(daysMax);
    if (spentMin !== "") r.spentMin = Number(spentMin);
    if (balanceMin !== "") r.balanceMin = Number(balanceMin);
    if (messengerFilter !== "all") r.messengerFilter = messengerFilter;
    openCreatePresetModal(r);
  };

  const handleSaveCustomPreset = async (payload: {
    id?: string;
    name: string;
    description: string;
    rules: CustomPresetRules;
    defaultTemplate: string;
    defaultPromoCode: string;
  }) => {
    setSavingPreset(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/marketing/presets`, {
        method: payload.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось сохранить пресет");
      setCustomPresets((prev) =>
        payload.id ? prev.map((x) => (x.id === data.id ? data : x)) : [...prev, data]
      );
      setActiveCustomPresetId(data.id);
      setManuallyExcluded(new Set());
      if (data.defaultTemplate) setTemplate(data.defaultTemplate);
      if (data.defaultPromoCode) setPromoCode(data.defaultPromoCode);
      setPresetModalOpen(false);
      setEditingPreset(null);
    } finally {
      setSavingPreset(false);
    }
  };

  const handleDeleteCustomPreset = async (cp: CustomSegmentPreset) => {
    if (!confirm(`Удалить свой пресет «${cp.name}»?`)) return;
    const res = await fetch(
      `/api/clubs/${clubId}/marketing/presets?id=${encodeURIComponent(cp.id)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setCustomPresets((prev) => prev.filter((x) => x.id !== cp.id));
      if (activeCustomPresetId === cp.id) setActiveCustomPresetId(null);
    }
  };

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
          segmentLabel: activeSegmentTitle,
          promoCode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "Ошибка генерации");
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
        renderedText: renderGuestTemplate(template, g, promoCode, bonusTiers),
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
        body: JSON.stringify({ title: tplTitle.trim(), goal: aiGoal, body: template, promoCode }),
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
      const text = sampleGuest ? renderGuestTemplate(template, sampleGuest, promoCode, bonusTiers) : template;
      const res = await fetch(`/api/clubs/${clubId}/messenger/campaigns/test-send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: `7${clean}`, text, channelPriority: activeChannelPriority }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "Не удалось отправить тест");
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

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    setDraftNotice(null);
    setLaunchError(null);
    try {
      const finalName =
        campaignName.trim() || `${activeSegmentTitle} (${new Date().toLocaleDateString("ru-RU")})`;
      const payload = {
        id: editingDraftId || undefined,
        name: finalName,
        segmentLabel: activeSegmentTitle,
        template,
        status: "DRAFT",
        targetPhones: filteredGuests.map((g) => norm10(g.phone)),
        config: buildCurrentConfig(),
      };
      const res = await fetch(`/api/clubs/${clubId}/marketing/campaigns`, {
        method: editingDraftId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Не удалось сохранить черновик");
      if (!editingDraftId && data?.id) setEditingDraftId(data.id);
      if (!campaignName.trim()) setCampaignName(finalName);
      setDraftNotice("Черновик сохранён — можно вернуться позже");
      await loadExternalData();
    } catch (e: any) {
      setLaunchError(e?.message || "Ошибка сохранения черновика");
    } finally {
      setSavingDraft(false);
    }
  };

  const handleLaunchCampaign = async () => {
    if (filteredGuests.length === 0 || !template.trim() || launching) return;
    setLaunching(true);
    setLaunchError(null);
    try {
      const finalName =
        campaignName.trim() || `${activeSegmentTitle} (${new Date().toLocaleDateString("ru-RU")})`;

      const recipients = filteredGuests.map((g) => ({
        phone: `7${norm10(g.phone)}`,
        name: g.name || undefined,
        text: renderGuestTemplate(template, g, promoCode, bonusTiers),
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
          segmentLabel: activeSegmentTitle,
          baselineMap,
          draftCampaignId: editingDraftId,
          antiSpamDays,
          config: buildCurrentConfig(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Ошибка запуска кампании");
      if (data?.startError) {
        alert(`Кампания сохранена, но не запустилась: ${data.startError}`);
      }

      await loadExternalData();
      setEditingDraftId(null);
      setView("list");
    } catch (e: any) {
      setLaunchError(e?.message || "Не удалось запустить кампанию");
    } finally {
      setLaunching(false);
    }
  };

  const handleToggleCampaign = async (c: MarketingCampaignRecord) => {
    if (!c.dashchatCampaignId) return;
    const isRunning = c.status === "RUNNING" || c.status === "SCHEDULED";
    const action = isRunning ? "pause" : "start";
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/campaigns/${c.dashchatCampaignId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data?.error || "Не удалось изменить статус рассылки");
        return;
      }
      await loadExternalData();
    } catch (e: any) {
      alert(e?.message || "Ошибка сети при управлении рассылкой");
    }
  };

  const handleDeleteCampaign = async (c: MarketingCampaignRecord) => {
    if (!confirm(`Удалить кампанию «${c.name}»?`)) return;
    await fetch(`/api/clubs/${clubId}/marketing/campaigns?id=${encodeURIComponent(c.id)}`, {
      method: "DELETE",
    });
    if (selectedCampaignId === c.id) {
      setSelectedCampaignId(null);
      setView("list");
    }
    await loadExternalData();
  };

  const spamWarnings = useMemo(() => {
    const w: string[] = [];
    if (template.length > 450) w.push("Текст длиннее 450 символов — короткие сообщения безопаснее.");
    if (/[А-ЯA-Z]{6,}/.test(template.replace(/\{[^}]+\}/g, "")))
      w.push("Есть слова КАПСОМ — лучше писать обычным регистром.");
    if (/!{2,}/.test(template)) w.push("Много «!!» подряд повышают риск спам-фильтра.");
    if (template.includes("{Промокод}") && !promoCode.trim())
      w.push("В тексте есть {Промокод}, но поле промокода пустое.");
    return w;
  }, [template, promoCode]);

  const connectedAccounts = useMemo(
    () => dcAccounts.filter((a) => a.status === "CONNECTED"),
    [dcAccounts]
  );
  const connectedInSelected = useMemo(
    () => connectedAccounts.filter((a) => enabledChannels.has(a.channel)),
    [connectedAccounts, enabledChannels]
  );

  const visibleCampaigns = useMemo(() => {
    if (listFilter === "ALL") return campaigns;
    return campaigns.filter((c) => (c.status || "RUNNING") === listFilter);
  }, [campaigns, listFilter]);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedCampaignId) || null,
    [campaigns, selectedCampaignId]
  );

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

  // =========================================================================
  // VIEW 1: CAMPAIGNS LIST (DEFAULT)
  // =========================================================================
  if (view === "list") {
    const countsByStatus: Record<string, number> = {
      ALL: campaigns.length,
      DRAFT: 0,
      SCHEDULED: 0,
      RUNNING: 0,
      PAUSED: 0,
      COMPLETED: 0,
    };
    for (const c of campaigns) {
      const st = c.status || "RUNNING";
      countsByStatus[st] = (countsByStatus[st] || 0) + 1;
    }

    return (
      <div className="space-y-5">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-violet-600" />
              Кампании рассылок
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Создавайте отдельные кампании под каждый сегмент, сохраняйте черновики и отслеживайте отклик
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onGoToSettings}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Аккаунты ({connectedAccounts.length}) и AI
            </button>
            <button
              type="button"
              onClick={openNewCampaign}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 shadow-xs"
            >
              <Plus className="h-4 w-4" />
              Создать кампанию
            </button>
          </div>
        </div>

        {/* Status filter pills */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["ALL", "Все"],
              ["DRAFT", "Черновики"],
              ["SCHEDULED", "Запланированы"],
              ["RUNNING", "Идут сейчас"],
              ["PAUSED", "На паузе"],
              ["COMPLETED", "Завершённые"],
            ] as const
          ).map(([st, label]) => (
            <button
              key={st}
              type="button"
              onClick={() => setListFilter(st)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border transition",
                listFilter === st
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              )}
            >
              <span>{label}</span>
              <span
                className={cn(
                  "rounded-md px-1.5 py-0.5 text-[10px] font-bold",
                  listFilter === st ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                )}
              >
                {countsByStatus[st] || 0}
              </span>
            </button>
          ))}
        </div>

        {/* Campaigns Grid / List */}
        {loadingList ? (
          <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-xs text-slate-500 gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Загрузка кампаний...
          </div>
        ) : visibleCampaigns.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
              <Megaphone className="h-6 w-6" />
            </div>
            <div className="text-sm font-bold text-slate-900">
              {listFilter === "ALL" ? "Пока нет ни одной кампании" : "Нет кампаний с этим статусом"}
            </div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Создайте первую кампанию: выберите сегмент гостей, сгенерируйте текст через ИИ и запустите с антибан-защитой.
            </p>
            <button
              type="button"
              onClick={openNewCampaign}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" /> Создать кампанию
            </button>
          </div>
        ) : (
          <div className="grid gap-3">
            {visibleCampaigns.map((c) => {
              const st = (c.status || "RUNNING") as CampaignStatusType;
              const meta = STATUS_META[st] || STATUS_META.RUNNING;
              const total = c.targetPhones?.length || 0;
              const pct = total > 0 ? Math.min(100, Math.round((c.sentCount / total) * 100)) : 0;
              const replyRate = c.sentCount > 0 ? Math.round((c.repliedCount / c.sentCount) * 100) : 0;
              const chPriority: string[] = Array.isArray(c.config?.channelPriority)
                ? c.config.channelPriority
                : ["TELEGRAM", "WHATSAPP"];

              return (
                <div
                  key={c.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-slate-300 transition space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900 truncate">{c.name}</h3>
                        <span className={cn("rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", meta.cls)}>
                          {meta.label}
                        </span>
                        {c.segmentLabel && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {c.segmentLabel}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                        <span>Каналы: {chPriority.join(" → ")}</span>
                        <span>Создана: {new Date(c.createdAt).toLocaleString("ru-RU")}</span>
                        {c.config?.scheduledAt && st === "SCHEDULED" && (
                          <span className="text-sky-700 font-semibold">
                            Старт: {new Date(c.config.scheduledAt).toLocaleString("ru-RU")}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {st === "DRAFT" ? (
                        <button
                          type="button"
                          onClick={() => loadCampaignIntoWizard(c, false)}
                          className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          Настроить →
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCampaignId(c.id);
                              setView("detail");
                            }}
                            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Открыть
                          </button>
                          {c.dashchatCampaignId && st !== "COMPLETED" && (
                            <button
                              type="button"
                              onClick={() => handleToggleCampaign(c)}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              {st === "RUNNING" || st === "SCHEDULED" ? (
                                <>
                                  <Pause className="h-3.5 w-3.5" /> Пауза
                                </>
                              ) : (
                                <>
                                  <Play className="h-3.5 w-3.5" /> Старт
                                </>
                              )}
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => loadCampaignIntoWizard(c, true)}
                        title="Дублировать в новый черновик"
                        className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-50"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCampaign(c)}
                        title="Удалить кампанию"
                        className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {st !== "DRAFT" && (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between text-xs text-slate-600">
                        <span>
                          Отправлено: <b className="text-slate-900">{c.sentCount}</b> из {total} ({pct}%)
                        </span>
                        <div className="flex items-center gap-3">
                          <span>
                            Ответили: <b className="text-emerald-700">{c.repliedCount}</b> ({replyRate}%)
                          </span>
                          {Number(c.failedCount || 0) > 0 && (
                            <span className="text-rose-600">Ошибок: {c.failedCount}</span>
                          )}
                        </div>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={cn(
                            "h-full rounded-full transition-all",
                            st === "COMPLETED" ? "bg-violet-600" : "bg-emerald-500"
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: LAUNCHED / COMPLETED CAMPAIGN DETAIL CARD
  // =========================================================================
  if (view === "detail" && selectedCampaign) {
    const c = selectedCampaign;
    const st = (c.status || "RUNNING") as CampaignStatusType;
    const meta = STATUS_META[st] || STATUS_META.RUNNING;
    const total = c.targetPhones?.length || 0;
    const pct = total > 0 ? Math.min(100, Math.round((c.sentCount / total) * 100)) : 0;
    const replyRate = c.sentCount > 0 ? Math.round((c.repliedCount / c.sentCount) * 100) : 0;
    const cfg = c.config || {};

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setView("list")}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> К списку
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-900 truncate">{c.name}</h2>
                <span className={cn("rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", meta.cls)}>
                  {meta.label}
                </span>
              </div>
              <div className="text-xs text-slate-500">
                {c.segmentLabel || "Сегмент"} · {new Date(c.createdAt).toLocaleString("ru-RU")}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {c.dashchatCampaignId && st !== "COMPLETED" && (
              <button
                type="button"
                onClick={() => handleToggleCampaign(c)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {st === "RUNNING" || st === "SCHEDULED" ? (
                  <>
                    <Pause className="h-3.5 w-3.5" /> Поставить на паузу
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" /> Продолжить
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => loadCampaignIntoWizard(c, true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Copy className="h-3.5 w-3.5" /> Дублировать
            </button>
            <button
              type="button"
              onClick={onGoToAttribution}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <BarChart3 className="h-3.5 w-3.5" /> Сквозная аналитика →
            </button>
          </div>
        </div>

        {/* KPI Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Получателей</div>
            <div className="text-xl font-bold text-slate-900 mt-1">{total.toLocaleString("ru")}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Отправлено</div>
            <div className="text-xl font-bold text-emerald-700 mt-1">
              {c.sentCount.toLocaleString("ru")} <span className="text-xs font-medium text-slate-400">({pct}%)</span>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Ответили</div>
            <div className="text-xl font-bold text-violet-700 mt-1">
              {c.repliedCount.toLocaleString("ru")}{" "}
              <span className="text-xs font-medium text-slate-400">({replyRate}%)</span>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Ошибок / пропусков</div>
            <div className="text-xl font-bold text-rose-600 mt-1">
              {Number(c.failedCount || 0).toLocaleString("ru")}
            </div>
          </div>
        </div>

        {/* Detailed Error Breakdown */}
        {c.dashchatCampaignId && (
          <CampaignErrorsCard
            clubId={clubId}
            dashchatCampaignId={c.dashchatCampaignId}
            failedCount={Number(c.failedCount || 0)}
            onGoToSettings={onGoToSettings}
          />
        )}

        {/* Template & Settings Summary */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
            <div className="text-xs font-bold text-slate-900">Текст кампании</div>
            <p className="rounded-xl bg-slate-50 border border-slate-100 p-3.5 text-xs text-slate-700 whitespace-pre-wrap">
              {c.template || "—"}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2 text-xs text-slate-600">
            <div className="font-bold text-slate-900">Параметры отправки и антибана</div>
            <div>• Каналы (каскад): <b>{Array.isArray(cfg.channelPriority) ? cfg.channelPriority.join(" → ") : "TG → WA"}</b></div>
            <div>• Пауза между сообщениями: <b>{cfg.delayMinSec ?? 45}–{cfg.delayMaxSec ?? 90} сек</b></div>
            <div>• Лимит в час на аккаунт: <b>{cfg.maxPerHour ?? 20} сообщ./ч</b></div>
            <div>• Тихие часы: <b>{cfg.quietHoursEnabled !== false ? `${cfg.sendWindowStart ?? 10}:00–${cfg.sendWindowEnd ?? 22}:00` : "выкл."}</b></div>
            <div>• AI-перефразирование: <b>{cfg.useAiRewrite !== false ? "включено" : "выкл."}</b></div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: CAMPAIGN WIZARD (4 CLEAN FOCUSED STEPS)
  // =========================================================================
  const STEPS: Array<{ num: WizardStep; title: string }> = [
    { num: 1, title: "1. Аудитория" },
    { num: 2, title: "2. Сообщение и ИИ" },
    { num: 3, title: "3. Каналы и антибан" },
    { num: 4, title: "4. Проверка и запуск" },
  ];

  return (
    <div className="space-y-5">
      {/* Wizard Top Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setView("list")}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> К списку
            </button>
            <div>
              <div className="text-sm font-bold text-slate-900">
                {editingDraftId ? "Редактирование черновика" : "Новая кампания рассылки"}
              </div>
              <div className="text-[11px] text-slate-500">
                Выбрано гостей: <b>{filteredGuests.length.toLocaleString("ru")}</b> · Длительность: <b>{estDuration}</b>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {draftNotice && <span className="text-xs font-medium text-emerald-700">{draftNotice}</span>}
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={savingDraft}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {savingDraft ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Сохранить черновик
            </button>
          </div>
        </div>

        {/* Stepper Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {STEPS.map((s) => {
            const active = step === s.num;
            const done = step > s.num;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => setStep(s.num)}
                className={cn(
                  "rounded-xl border px-3 py-2 text-xs font-semibold text-left transition flex items-center justify-between",
                  active
                    ? "border-slate-900 bg-slate-900 text-white"
                    : done
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                )}
              >
                <span>{s.title}</span>
                {done && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* STEP 1: AUDIENCE */}
      {step === 1 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Название кампании</label>
              <input
                value={campaignName}
                onChange={(e) => setCampaignName(e.target.value)}
                placeholder="Например: Возврат VIP на пятницу"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-slate-900"
              />
            </div>
            <div className="flex items-end justify-end gap-2">
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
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
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white"
              >
                <Users className="h-3.5 w-3.5" />
                {filteredGuests.length.toLocaleString("ru")}
                <Eye className="h-3 w-3 opacity-80" />
              </button>
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Фильтры
                {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* Funnel */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-[11px] text-slate-600">
            <span>Вся база: <b className="text-slate-900">{funnel.totalInDb.toLocaleString("ru")}</b></span>
            <span className="text-slate-300">→</span>
            <span>Сегмент: <b className="text-slate-900">{funnel.afterPresetCount.toLocaleString("ru")}</b></span>
            <span className="text-slate-300">→</span>
            <span>Без ЧС / броней / анти-спама: <b className="text-slate-900">{funnel.afterSafetyCount.toLocaleString("ru")}</b></span>
            <span className="text-slate-300">→</span>
            <span>К отправке: <b className="text-violet-700">{filteredGuests.length.toLocaleString("ru")}</b></span>
          </div>

          {/* Presets */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {PRESETS.map((item) => {
              const active = !activeCustomPresetId && preset === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPreset(item.id);
                    setActiveCustomPresetId(null);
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

            {customPresets.map((cp) => {
              const active = activeCustomPresetId === cp.id;
              const sub = cp.description || summarizePresetRules(cp.rules);
              return (
                <div
                  key={cp.id}
                  onClick={() => {
                    setActiveCustomPresetId(cp.id);
                    setManuallyExcluded(new Set());
                    if (cp.defaultTemplate) setTemplate(cp.defaultTemplate);
                    if (cp.defaultPromoCode) setPromoCode(cp.defaultPromoCode);
                  }}
                  className={cn(
                    "group relative cursor-pointer rounded-xl border p-3 text-left transition-all",
                    active
                      ? "border-violet-700 bg-violet-700 text-white shadow-xs"
                      : "border-violet-200 bg-violet-50/50 text-slate-800 hover:bg-violet-50"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold truncate pr-1">{cp.name}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="Редактировать пресет"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingPreset(cp);
                          setPresetInitialRules(undefined);
                          setPresetModalOpen(true);
                        }}
                        className={cn(
                          "rounded p-1 opacity-0 group-hover:opacity-100 transition-opacity",
                          active ? "hover:bg-white/15 text-white" : "hover:bg-violet-200/70 text-violet-700"
                        )}
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        title="Удалить пресет"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteCustomPreset(cp);
                        }}
                        className={cn(
                          "rounded p-1 opacity-0 group-hover:opacity-100 transition-opacity",
                          active ? "hover:bg-white/15 text-white" : "hover:bg-rose-100 text-rose-600"
                        )}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                      <span
                        className={cn(
                          "rounded-md px-1.5 py-0.5 text-[11px] font-bold",
                          active
                            ? "bg-white/20 text-white"
                            : "bg-white text-violet-800 border border-violet-200"
                        )}
                      >
                        {customPresetCounts[cp.id] ?? 0}
                      </span>
                    </div>
                  </div>
                  <div
                    className={cn(
                      "mt-1 text-[11px] line-clamp-1",
                      active ? "text-violet-100" : "text-slate-500"
                    )}
                  >
                    {sub}
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => openCreatePresetModal()}
              className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-3 text-center text-slate-600 transition-all hover:border-slate-900 hover:bg-slate-50 hover:text-slate-900 min-h-[70px]"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                <Plus className="h-3.5 w-3.5" />
                Свой пресет
              </span>
              <span className="mt-0.5 text-[11px] text-slate-400">
                Категории, зоны, LTV, возраст…
              </span>
            </button>
          </div>

          {showAdvanced && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={openSaveFiltersAsPreset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100"
              >
                <Bookmark className="h-3.5 w-3.5" />
                Сохранить текущие фильтры как пресет
              </button>
            </div>
          )}

          {presetModalOpen && (
            <PresetEditorModal
              initialPreset={editingPreset}
              initialRules={presetInitialRules}
              baseProfiles={baseProfiles}
              recentlyContacted={recentlyContacted}
              excludeActiveBookings={excludeActiveBookings}
              dcContacts={dcContacts}
              availableZones={availableZones}
              availableGroups={availableGroups}
              saving={savingPreset}
              onClose={() => {
                setPresetModalOpen(false);
                setEditingPreset(null);
              }}
              onSave={handleSaveCustomPreset}
            />
          )}

          {/* Anti-spam, batch & zone bar */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span className="font-medium text-slate-700">Анти-спам:</span>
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
              <span className="text-slate-500">Партия (топ LTV):</span>
              {[0, 30, 50, 100].map((lim) => (
                <button
                  key={lim}
                  type="button"
                  onClick={() => setBatchLimit(lim)}
                  className={cn(
                    "rounded-lg px-2 py-1 text-[11px] font-semibold border",
                    batchLimit === lim
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-600 border-slate-200"
                  )}
                >
                  {lim === 0 ? "Все" : lim}
                </button>
              ))}
            </div>

            {availableZones.length > 0 && (
              <select
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium"
              >
                <option value="all">Все зоны</option>
                {availableZones.map((z) => (
                  <option key={z} value={z}>{z}</option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                value={pcSearch}
                onChange={(e) => setPcSearch(e.target.value)}
                placeholder="Любимый ПК"
                className="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
              />
            </div>
          </div>

          {showAdvanced && (
            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 rounded-xl border border-slate-200 bg-white p-4 text-xs">
              <div>
                <label className="mb-1 block text-[11px] text-slate-500">Статус гостя</label>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5">
                  <option value="all">Любой</option>
                  <option value="active">Активный (≤14 дн.)</option>
                  <option value="cooling">Остывающий (15–30 дн.)</option>
                  <option value="churned">В оттоке (31+ дн.)</option>
                  <option value="newbie">Новичок</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500">Лояльность</label>
                <select value={loyaltyFilter} onChange={(e) => setLoyaltyFilter(e.target.value as any)} className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5">
                  <option value="all">Все гости</option>
                  <option value="no_bonus_hunters">Исключить бонусхантеров</option>
                  <option value="loyal_only">Только Diamond и Loyal</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500">Время игры</label>
                <select value={timeFilter} onChange={(e) => setTimeFilter(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5">
                  <option value="all">Любое</option>
                  <option value="morning">Утро</option>
                  <option value="day">День</option>
                  <option value="evening">Вечер</option>
                  <option value="night">Ночь</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500">Любимый день</label>
                <select value={dayFilter} onChange={(e) => setDayFilter(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5">
                  <option value="all">Любой</option>
                  {["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"].map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500">Дней не был (от)</label>
                <input type="number" value={daysMin} onChange={(e) => setDaysMin(e.target.value)} placeholder="0" className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500">Дней не был (до)</label>
                <input type="number" value={daysMax} onChange={(e) => setDaysMax(e.target.value)} placeholder="365" className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500">LTV траты от (₽)</label>
                <input type="number" value={spentMin} onChange={(e) => setSpentMin(e.target.value)} placeholder="0" className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-500">Баланс + бонусы от (₽)</label>
                <input type="number" value={balanceMin} onChange={(e) => setBalanceMin(e.target.value)} placeholder="0" className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5" />
              </div>
            </div>
          )}

          {showRecipientsList && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  Получатели (первые 50 из {funnel.afterFiltersList.length})
                </span>
                {manuallyExcluded.size > 0 && (
                  <button type="button" onClick={() => setManuallyExcluded(new Set())} className="text-[11px] font-medium text-indigo-600 hover:underline">
                    Вернуть снятых ({manuallyExcluded.size})
                  </button>
                )}
              </div>
              <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                {funnel.afterFiltersList.slice(0, 50).map((g) => {
                  const k = norm10(g.phone);
                  return (
                    <label key={k} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-slate-50 cursor-pointer">
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={!manuallyExcluded.has(k)}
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
                      <span className="text-[11px] font-semibold text-slate-700 shrink-0">
                        {Math.round(g.totalSpent || 0).toLocaleString("ru")} ₽
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

        </div>
      )}

      {/* STEP 2: MESSAGE & AI COPYWRITER */}
      {step === 2 && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
            <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 space-y-3">
              <div className="text-xs font-bold text-violet-950 flex items-center gap-1.5">
                <Wand2 className="h-3.5 w-3.5 text-violet-600" />
                ИИ-конструктор текста (учитывает прайс и зоны клуба)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {AI_GOALS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setAiGoal(g)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition",
                      aiGoal === g ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-700 border-slate-200"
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
                  placeholder="Идея: например, скидка 20% на ночной пакет в VIP..."
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-violet-500"
                />
                <select value={aiTone} onChange={(e) => setAiTone(e.target.value as any)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium">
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
                <div className="grid gap-2">
                  {aiVariants.map((v, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setTemplate(v.text);
                        setRewritePreviews([]);
                      }}
                      className="rounded-xl border border-violet-200 bg-white p-3 text-left hover:border-violet-500 space-y-1"
                    >
                      <div className="flex items-center justify-between">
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

            {savedTemplates.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <span className="text-[11px] font-semibold text-slate-500 mr-1">Шаблоны:</span>
                {savedTemplates.map((t) => (
                  <div key={t.id} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px]">
                    <button type="button" onClick={() => { setTemplate(t.body); if (t.promo_code) setPromoCode(t.promo_code); }} className="font-medium text-slate-800 hover:text-violet-700">
                      {t.title}
                    </button>
                    <button type="button" onClick={() => handleDeleteTemplate(t.id)} className="text-slate-400 hover:text-rose-600">
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Промокод (для тега {"{Промокод}"})</label>
              <input value={promoCode} onChange={(e) => setPromoCode(e.target.value)} className="w-full sm:w-64 rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono" />
            </div>

            {/* Differentiated bonus by guest spend */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Разный бонус от трат гостя (тег <code className="rounded bg-white px-1 py-0.5 text-[11px] border border-slate-200">{"{Бонус_В_Подарок}"}</code>)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Подставляет свой размер бонуса каждому гостю в зависимости от того, сколько он потратил в клубе
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setBonusTiers((prev) => [
                      ...prev,
                      {
                        minSpent: prev.length > 0 ? Number(prev[prev.length - 1].minSpent) + 5000 : 0,
                        bonus: "500 ₽",
                      },
                    ])
                  }
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  + Ступень
                </button>
              </div>
              <div className="space-y-1.5">
                {bonusTiers.map((tier, idx) => {
                  const sorted = [...bonusTiers].sort((a, b) => a.minSpent - b.minSpent);
                  const countInTier = filteredGuests.filter(
                    (g) => resolveBonusForSpent(g.totalSpent || 0, sorted) === tier.bonus
                  ).length;
                  return (
                    <div key={idx} className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] text-slate-500">Потратил от</span>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={tier.minSpent}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setBonusTiers((prev) =>
                            prev.map((t, i) => (i === idx ? { ...t, minSpent: val } : t))
                          );
                        }}
                        className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold tabular-nums"
                      />
                      <span className="text-[11px] text-slate-500">₽ → бонус</span>
                      <input
                        type="text"
                        value={tier.bonus}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBonusTiers((prev) =>
                            prev.map((t, i) => (i === idx ? { ...t, bonus: val } : t))
                          );
                        }}
                        placeholder="300 ₽"
                        className="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                      />
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        ({countInTier} чел.)
                      </span>
                      {bonusTiers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setBonusTiers((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-slate-400 hover:text-rose-600 p-1"
                          title="Удалить ступень"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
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
                <button type="button" onClick={() => setShowSaveTpl((v) => !v)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900">
                  <Bookmark className="h-3 w-3" /> Сохранить шаблон
                </button>
              </div>
              {showSaveTpl && (
                <div className="mb-2 flex gap-2">
                  <input value={tplTitle} onChange={(e) => setTplTitle(e.target.value)} placeholder="Название шаблона" className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs" />
                  <button type="button" onClick={handleSaveTemplate} disabled={savingTpl || !tplTitle.trim()} className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white">
                    Сохранить
                  </button>
                </div>
              )}
              <textarea rows={5} value={template} onChange={(e) => setTemplate(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 text-sm text-slate-900 outline-none focus:border-slate-900" />
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>Символов: {template.length}</span>
                <span>ИИ-агент в чате автоматически запомнит этот оффер</span>
              </div>
            </div>

            {spamWarnings.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 space-y-1">
                <div className="font-semibold flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" /> Рекомендации против спам-фильтра:</div>
                {spamWarnings.map((w, i) => <div key={i}>• {w}</div>)}
              </div>
            )}
          </div>

          {/* Live Preview */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 h-fit">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Предпросмотр на реальных гостях</h3>
              {filteredGuests.length > 0 && (
                <button
                  type="button"
                  onClick={handlePreviewAiRewrite}
                  disabled={previewingRewrite}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-50"
                >
                  {previewingRewrite ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                  Показать ИИ-рерайт
                </button>
              )}
            </div>
            {filteredGuests.length === 0 ? (
              <p className="text-xs text-slate-400">Вернитесь на Шаг 1 и выберите аудиторию</p>
            ) : rewritePreviews.length > 0 ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-violet-700 font-medium">
                  <span>Уникальные варианты после AI-рерайта:</span>
                  <button type="button" onClick={() => setRewritePreviews([])} className="underline text-slate-500">Сбросить</button>
                </div>
                {rewritePreviews.map((p, idx) => (
                  <div key={idx} className="rounded-xl border border-violet-200 bg-violet-50/40 p-3 text-xs space-y-1">
                    <div className="font-semibold text-slate-800 text-[11px]">{p.name}</div>
                    <p className="text-slate-800 whitespace-pre-wrap">{p.rewritten}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredGuests.slice(0, 3).map((g) => (
                  <div key={g.phone} className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-slate-800">{g.name || "Без имени"}</span>
                      <span>{g.favoriteZone || "—"} {g.favoriteSeat ? `· ${g.favoriteSeat}` : ""}</span>
                    </div>
                    <p className="text-slate-700 whitespace-pre-wrap">{renderGuestTemplate(template, g, promoCode, bonusTiers)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 3: CHANNELS, ANTI-BAN & SCHEDULE */}
      {step === 3 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-600" />
              Каналы, антибан-защита и расписание
            </h2>
            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              Антибан активен
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-700">Приоритет каналов (каскад без дублей)</div>
            <div className="flex flex-wrap gap-2">
              {channelOrder.map((ch, idx) => {
                const on = enabledChannels.has(ch);
                const connCount = connectedAccounts.filter((a) => a.channel === ch).length;
                return (
                  <div key={ch} className={cn("inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs", on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-500")}>
                    <button type="button" onClick={() => toggleChannel(ch)} className="font-semibold flex items-center gap-1.5">
                      <span className="opacity-70">{idx + 1}.</span>
                      <span>{ch}</span>
                      <span className={cn("rounded px-1 text-[10px]", connCount > 0 ? (on ? "bg-emerald-500/30 text-emerald-200" : "bg-emerald-50 text-emerald-700") : (on ? "bg-rose-500/30 text-rose-200" : "bg-rose-50 text-rose-600"))}>
                        {connCount} акк.
                      </span>
                    </button>
                    <div className="flex items-center border-l border-white/20 pl-1">
                      <button type="button" onClick={() => moveChannel(idx, -1)} disabled={idx === 0} className="p-0.5 opacity-70 hover:opacity-100 disabled:opacity-25"><ArrowUp className="h-3 w-3" /></button>
                      <button type="button" onClick={() => moveChannel(idx, 1)} disabled={idx === channelOrder.length - 1} className="p-0.5 opacity-70 hover:opacity-100 disabled:opacity-25"><ArrowDown className="h-3 w-3" /></button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">Режим скорости (защита аккаунтов)</span>
              <span className="text-slate-500 flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Расчёт: <b className="text-slate-900">{estDuration}</b></span>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {(Object.keys(SPEED_PRESETS) as SpeedPreset[]).map((k) => {
                const cfg = SPEED_PRESETS[k];
                return (
                  <button key={k} type="button" onClick={() => applySpeedPreset(k)} className={cn("rounded-xl border p-3 text-left transition", speedPreset === k ? "border-emerald-600 bg-emerald-50/70" : "border-slate-200 bg-white hover:bg-slate-50")}>
                    <div className="text-xs font-bold text-slate-900">{cfg.label}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{cfg.sub}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                <input type="checkbox" checked={quietHoursEnabled} onChange={(e) => setQuietHoursEnabled(e.target.checked)} className="h-4 w-4 accent-slate-900" />
                Тихие часы (не слать ночью)
              </label>
              {quietHoursEnabled && (
                <div className="flex items-center gap-2 text-[11px] text-slate-600">
                  <span>С</span>
                  <input type="number" min={0} max={23} value={sendWindowStart} onChange={(e) => setSendWindowStart(Number(e.target.value))} className="w-12 rounded border border-slate-200 px-1.5 py-0.5 text-center font-semibold" />
                  <span>:00 до</span>
                  <input type="number" min={1} max={24} value={sendWindowEnd} onChange={(e) => setSendWindowEnd(Number(e.target.value))} className="w-12 rounded border border-slate-200 px-1.5 py-0.5 text-center font-semibold" />
                  <span>:00</span>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                <input type="checkbox" checked={useSchedule} onChange={(e) => setUseSchedule(e.target.checked)} className="h-4 w-4 accent-slate-900" />
                <CalendarClock className="h-3.5 w-3.5 text-slate-500" /> Отложенный запуск
              </label>
              {useSchedule && (
                <input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-xs" />
              )}
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 text-xs cursor-pointer">
            <input type="checkbox" checked={useAiRewrite} onChange={(e) => setUseAiRewrite(e.target.checked)} className="h-4 w-4 accent-indigo-600" />
            <div>
              <div className="font-semibold text-slate-900 flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600" /> AI-перефразирование каждого сообщения
              </div>
              <div className="text-[11px] text-slate-500">Уникальные формулировки для каждого гостя — главная защита от бана</div>
            </div>
          </label>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-[11px] text-emerald-900 space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Автоматическая защита аккаунтов:
            </div>
            <div className="grid sm:grid-cols-2 gap-x-4 gap-y-0.5 text-emerald-800">
              <span>• Прогрев новых акк. (15 / 35 / лимит в день)</span>
              <span>• Почасовой лимит: до {maxPerHour} сообщ./час</span>
              <span>• Перекур 3–6 мин каждые {breakEvery} сообщений</span>
              <span>• Авто-пауза при 5 ошибках подряд</span>
              <span>• Приоритет уже открытых диалогов</span>
              <span>• Имитация набора текста</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <PhoneOutgoing className="h-4 w-4 text-slate-500 shrink-0" />
            <input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="Ваш номер для теста (+7 999 ...)" className="flex-1 min-w-[180px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs" />
            <button type="button" onClick={handleTestSend} disabled={testingSend || !template.trim()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50">
              {testingSend ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Отправить тест себе
            </button>
            {testSendMsg && <div className={`w-full text-[11px] font-medium ${testSendMsg.ok ? "text-emerald-700" : "text-rose-600"}`}>{testSendMsg.text}</div>}
          </div>
        </div>
      )}

      {/* STEP 4: CHECKLIST & LAUNCH */}
      {step === 4 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
          <h2 className="text-base font-bold text-slate-900">Проверка перед запуском</h2>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3.5">
              <div className="text-[11px] text-slate-500">Получателей</div>
              <div className="text-lg font-bold text-slate-900">{filteredGuests.length.toLocaleString("ru")}</div>
              <div className="text-[11px] text-slate-400">{activeSegmentTitle}</div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3.5">
              <div className="text-[11px] text-slate-500">Каналы (каскад)</div>
              <div className="text-sm font-bold text-slate-900 mt-1">{activeChannelPriority.join(" → ")}</div>
              <div className="text-[11px] text-slate-400">Аккаунтов: {connectedInSelected.length}</div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3.5">
              <div className="text-[11px] text-slate-500">Режим / Длительность</div>
              <div className="text-sm font-bold text-slate-900 mt-1">{SPEED_PRESETS[speedPreset].label}</div>
              <div className="text-[11px] text-slate-400">{estDuration}</div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3.5">
              <div className="text-[11px] text-slate-500">Старт и тихие часы</div>
              <div className="text-sm font-bold text-slate-900 mt-1">
                {useSchedule && scheduledAt ? new Date(scheduledAt).toLocaleString("ru-RU") : "Сразу после нажатия"}
              </div>
              <div className="text-[11px] text-slate-400">
                {quietHoursEnabled ? `Окно ${sendWindowStart}:00–${sendWindowEnd}:00` : "Без тихих часов"}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-700 whitespace-pre-wrap">
            <div className="text-[11px] font-semibold text-slate-500 mb-1">Итоговый шаблон сообщения:</div>
            {template}
          </div>

          {/* Recipient base preview table */}
          {(() => {
            const q = reviewSearch.trim().toLowerCase();
            const matchedGuests = q
              ? filteredGuests.filter((g) => {
                  const hay = `${g.name || ""} ${g.phone || ""} ${g.favoriteZone || ""}`.toLowerCase();
                  return hay.includes(q);
                })
              : filteredGuests;
            const visibleGuests = matchedGuests.slice(0, reviewLimit);

            return (
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      База получателей ({filteredGuests.length.toLocaleString("ru")})
                    </span>
                    {manuallyExcluded.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setManuallyExcluded(new Set())}
                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                      >
                        Вернуть {manuallyExcluded.size} исключ.
                      </button>
                    )}
                    {useAiRewrite && (
                      <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
                        <Sparkles className="h-3 w-3" /> ИИ перефразирует каждый текст при отправке
                      </span>
                    )}
                  </div>
                  <input
                    value={reviewSearch}
                    onChange={(e) => {
                      setReviewSearch(e.target.value);
                      setReviewLimit(50);
                    }}
                    placeholder="Поиск по имени, телефону, зоне..."
                    className="w-full sm:w-64 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
                  />
                </div>

                {matchedGuests.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400">
                    {filteredGuests.length === 0
                      ? "Нет получателей по выбранным фильтрам."
                      : "По запросу ничего не найдено."}
                  </div>
                ) : (
                  <div className="max-h-[420px] overflow-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] text-slate-500 border-b border-slate-100">
                        <tr>
                          <th className="w-9 px-3 py-2 text-center">Шлём</th>
                          <th className="px-3 py-2 font-medium">Гость</th>
                          <th className="px-3 py-2 font-medium">Траты / визиты</th>
                          <th className="px-3 py-2 font-medium">Бонус</th>
                          <th className="px-3 py-2 font-medium">Итоговое сообщение</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleGuests.map((g) => {
                          const p10 = norm10(g.phone);
                          const bonusLabel = resolveBonusForSpent(g.totalSpent || 0, bonusTiers);
                          const rendered = renderGuestTemplate(template, g, promoCode, bonusTiers);
                          return (
                            <tr key={g.phone} className="hover:bg-slate-50/70 align-top">
                              <td className="px-3 py-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={true}
                                  title="Снять галочку, чтобы исключить гостя из рассылки"
                                  onChange={() => {
                                    setManuallyExcluded((prev) => {
                                      const next = new Set(prev);
                                      next.add(p10);
                                      return next;
                                    });
                                  }}
                                  className="h-3.5 w-3.5 accent-slate-900 cursor-pointer"
                                />
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                <div className="font-medium text-slate-900">{g.name || "Без имени"}</div>
                                <div className="text-[11px] text-slate-400 font-mono">{g.phone}</div>
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                <div className="font-semibold text-slate-800">
                                  {Math.round(g.totalSpent || 0).toLocaleString("ru")} ₽
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {g.visits || 0} виз.
                                  {g.favoriteZone && g.favoriteZone !== "Не определена"
                                    ? ` · ${g.favoriteZone}`
                                    : ""}
                                </div>
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                <span className="inline-flex rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                  {bonusLabel}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-[11px] text-slate-700 whitespace-pre-wrap max-w-md">
                                {rendered}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {matchedGuests.length > reviewLimit && (
                  <div className="border-t border-slate-100 bg-slate-50/50 px-3.5 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => setReviewLimit((n) => n + 50)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Показать ещё 50 (показано {visibleGuests.length} из {matchedGuests.length})
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {connectedInSelected.length === 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Нет подключённых аккаунтов в выбранных каналах — подключите их в «Настройки → Аккаунты».
            </div>
          )}

          {launchError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {launchError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={savingDraft}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Save className="h-4 w-4" /> Сохранить как черновик
            </button>
            <button
              type="button"
              onClick={handleLaunchCampaign}
              disabled={launching || filteredGuests.length === 0 || !template.trim()}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {useSchedule && scheduledAt
                ? `Запланировать кампанию (${filteredGuests.length.toLocaleString("ru")} гостей)`
                : `Запустить кампанию сейчас (${filteredGuests.length.toLocaleString("ru")} гостей)`}
            </button>
          </div>
        </div>
      )}

      {/* Wizard Bottom Navigation */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => (step === 1 ? setView("list") : setStep((s) => (s - 1) as WizardStep))}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {step === 1 ? "К списку кампаний" : "Назад"}
        </button>

        {step < 4 && (
          <button
            type="button"
            onClick={() => setStep((s) => (s + 1) as WizardStep)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Далее
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
