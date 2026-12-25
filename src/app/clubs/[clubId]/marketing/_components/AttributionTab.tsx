"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import {
  CheckCircle2,
  Trash2,
  RefreshCw,
  Send,
  MessageSquare,
  Users,
  TrendingUp,
  Search,
  Loader2,
  Clock,
  Flame,
  Trophy,
  Download,
  ChevronDown,
  ChevronUp,
  Sparkles,
  AlertCircle,
  ArrowRight,
  Calendar,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ClubAnalytics, ClientProfile } from "./segmentation";
import type { MarketingCampaignRecord } from "./types";
import {
  buildGuestStory,
  computeCampaignAttributions,
  computeChannelStats,
  computeOverallSummary,
  formatAbsenceDuration,
  formatChannelBadge,
  formatPhoneRu,
  formatReturnSpeed,
  normPhone10,
  type DormancyTier,
  type RecipientDeliveryInfo,
  type ReturnedGuestRow,
} from "./attributionMetrics";

interface Props {
  clubId: string;
  analytics: ClubAnalytics | null;
  onNavigateToBroadcasts: () => void;
}

type ViewMode = "campaigns" | "all_guests";
type CampaignSort = "date" | "revenue" | "conversion";
type GuestFilter = "all" | "sleeping_30" | "sleeping_60" | "replied" | "paid";
type GuestSort = "revenue" | "absent" | "speed" | "recent";

function formatRub(val: number): string {
  return `${Math.round(val).toLocaleString("ru-RU")} ₽`;
}

function formatDateShort(val: string | Date | null | undefined): string {
  if (!val) return "—";
  const d = new Date(val);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

function dormancyBadgeClass(tier: DormancyTier): string {
  switch (tier) {
    case "sleeping_60":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "sleeping_30":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "cooling_14":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "recent":
      return "bg-slate-100 text-slate-600 border-slate-200";
    default:
      return "bg-slate-50 text-slate-400 border-slate-200";
  }
}

function exportReturnedToCsv(rows: ReturnedGuestRow[], filename: string) {
  const headers = [
    "Гость",
    "Телефон",
    "Кампания",
    "Сегмент",
    "Канал",
    "Ответил в чат",
    "Не было до рассылки (дн.)",
    "Предыдущий визит",
    "Дата рассылки",
    "Визит после рассылки",
    "Пришёл через (дн.)",
    "Прирост визитов",
    "Прирост выручки (₽)",
    "Выручка до (₽)",
    "Выручка всего (₽)",
    "Любимая зона",
    "Любимый ПК",
  ];

  const escapeCsv = (v: unknown) => {
    const s = String(v ?? "");
    if (/[;"\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const lines = [
    headers.join(";"),
    ...rows.map((r) =>
      [
        r.profile.name || "Без имени",
        formatPhoneRu(r.normPhone),
        r.campaignName,
        r.segmentLabel,
        r.usedChannel ? formatChannelBadge(r.usedChannel) : formatChannelBadge(r.campaignChannel),
        r.repliedInChat ? "Да" : "Нет",
        r.daysAbsentBefore ?? "",
        formatDateShort(r.prevLastAuth),
        formatDateShort(r.sentAt || r.campaignDate),
        formatDateShort(r.profile.lastAuth),
        r.daysToReturn ?? "",
        r.deltaVisits,
        Math.round(r.deltaRevenue),
        Math.round(r.baselineSpent),
        Math.round(r.profile.totalSpent || 0),
        r.profile.favoriteZone || "",
        r.profile.favoriteSeat || "",
      ]
        .map(escapeCsv)
        .join(";")
    ),
  ];

  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AttributionTab({ clubId, analytics, onNavigateToBroadcasts }: Props) {
  const [campaigns, setCampaigns] = useState<MarketingCampaignRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("campaigns");
  const [campaignSort, setCampaignSort] = useState<CampaignSort>("date");
  const [search, setSearch] = useState("");
  const [guestFilter, setGuestFilter] = useState<GuestFilter>("all");
  const [guestSort, setGuestSort] = useState<GuestSort>("revenue");
  const [allGuestsCampaignFilter, setAllGuestsCampaignFilter] = useState<string>("all");
  const [templateExpanded, setTemplateExpanded] = useState(false);

  // Lazy-loaded DashChat per-recipient delivery info keyed by campaign.id -> phone10 -> info
  const [recipientsByCampaign, setRecipientsByCampaign] = useState<
    Record<string, Record<string, RecipientDeliveryInfo>>
  >({});
  const [loadingRecipientsFor, setLoadingRecipientsFor] = useState<string | null>(null);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/marketing/campaigns`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setCampaigns(data);
          setSelectedCampaignId((prev) => prev || data[0]?.id || null);
        }
      }
    } catch (err) {
      console.warn("Failed to load campaigns:", err);
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    loadCampaigns();
  }, [loadCampaigns]);

  // Build profile lookup map by 10-digit phone
  const profileMap = useMemo(() => {
    const map = new Map<string, ClientProfile>();
    if (!analytics?.profiles) return map;
    for (const p of analytics.profiles) {
      const norm = normPhone10(p.phone);
      if (norm.length === 10) map.set(norm, p);
    }
    return map;
  }, [analytics]);

  const computedCampaigns = useMemo(
    () =>
      computeCampaignAttributions(
        campaigns,
        profileMap,
        analytics?.reportDateFrom,
        recipientsByCampaign
      ),
    [campaigns, profileMap, analytics?.reportDateFrom, recipientsByCampaign]
  );

  const summary = useMemo(() => computeOverallSummary(computedCampaigns), [computedCampaigns]);

  const sortedCampaigns = useMemo(() => {
    const list = [...computedCampaigns];
    if (campaignSort === "revenue") {
      list.sort((a, b) => b.returnedRevenue - a.returnedRevenue || b.returnedCount - a.returnedCount);
    } else if (campaignSort === "conversion") {
      list.sort((a, b) => b.conversionRate - a.conversionRate || b.returnedCount - a.returnedCount);
    } else {
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return list;
  }, [computedCampaigns, campaignSort]);

  const activeCampaign =
    computedCampaigns.find((c) => c.id === selectedCampaignId) || sortedCampaigns[0] || null;

  // Lazy-fetch DashChat recipient breakdown for the currently selected campaign
  useEffect(() => {
    const camp = activeCampaign;
    if (!camp?.dashchatCampaignId) return;
    if (recipientsByCampaign[camp.id]) return;

    let cancelled = false;
    setLoadingRecipientsFor(camp.id);
    fetch(
      `/api/clubs/${clubId}/messenger/campaigns/${encodeURIComponent(camp.dashchatCampaignId)}`,
      { cache: "no-store" }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json || !Array.isArray(json.recipients)) return;
        const map: Record<string, RecipientDeliveryInfo> = {};
        for (const r of json.recipients) {
          const p10 = normPhone10(r?.contact?.phone);
          if (p10.length !== 10) continue;
          map[p10] = {
            status: String(r.status || ""),
            usedChannel: r.usedChannel || null,
            sentAt: r.sentAt || null,
            error: r.error || null,
          };
        }
        setRecipientsByCampaign((prev) => ({ ...prev, [camp.id]: map }));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingRecipientsFor((curr) => (curr === camp.id ? null : curr));
      });

    return () => {
      cancelled = true;
    };
  }, [clubId, activeCampaign, recipientsByCampaign]);

  const activeChannelStats = useMemo(() => {
    if (!activeCampaign) return [];
    return computeChannelStats(activeCampaign, recipientsByCampaign[activeCampaign.id]);
  }, [activeCampaign, recipientsByCampaign]);

  const handleDeleteCampaign = async (id: string) => {
    if (!confirm("Удалить эту кампанию из сквозной аналитики?")) return;
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/marketing/campaigns?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        const updated = campaigns.filter((c) => c.id !== id);
        setCampaigns(updated);
        if (selectedCampaignId === id) {
          setSelectedCampaignId(updated[0]?.id || null);
        }
      }
    } catch (err) {
      console.warn(err);
    }
  };

  const applyGuestFilterAndSort = useCallback(
    (rows: ReturnedGuestRow[], includeCampaignSearch: boolean) => {
      const q = search.trim().toLowerCase();
      const filtered = rows.filter((r) => {
        if (guestFilter === "sleeping_30" && (r.daysAbsentBefore === null || r.daysAbsentBefore < 30)) {
          return false;
        }
        if (guestFilter === "sleeping_60" && (r.daysAbsentBefore === null || r.daysAbsentBefore < 60)) {
          return false;
        }
        if (guestFilter === "replied" && !r.repliedInChat) {
          return false;
        }
        if (guestFilter === "paid" && r.deltaRevenue <= 0) {
          return false;
        }
        if (!q) return true;
        return (
          (r.profile.name || "").toLowerCase().includes(q) ||
          (r.profile.phone || "").includes(q) ||
          r.normPhone.includes(q) ||
          (r.profile.favoriteZone || "").toLowerCase().includes(q) ||
          (includeCampaignSearch && r.campaignName.toLowerCase().includes(q))
        );
      });

      const sorted = [...filtered];
      if (guestSort === "absent") {
        sorted.sort((a, b) => (b.daysAbsentBefore ?? -1) - (a.daysAbsentBefore ?? -1));
      } else if (guestSort === "speed") {
        sorted.sort((a, b) => (a.daysToReturn ?? 9999) - (b.daysToReturn ?? 9999));
      } else if (guestSort === "recent") {
        sorted.sort((a, b) => {
          const ta = a.profile.lastAuth ? new Date(a.profile.lastAuth).getTime() : 0;
          const tb = b.profile.lastAuth ? new Date(b.profile.lastAuth).getTime() : 0;
          return tb - ta;
        });
      } else {
        sorted.sort((a, b) => b.deltaRevenue - a.deltaRevenue);
      }
      return sorted;
    },
    [search, guestFilter, guestSort]
  );

  const filteredCampaignReturned = useMemo(() => {
    if (!activeCampaign) return [];
    return applyGuestFilterAndSort(activeCampaign.returnedRows, false);
  }, [activeCampaign, applyGuestFilterAndSort]);

  const filteredAllReturned = useMemo(() => {
    const base =
      allGuestsCampaignFilter === "all"
        ? summary.allReturnedRows
        : summary.allReturnedRows.filter((r) => r.campaignId === allGuestsCampaignFilter);
    return applyGuestFilterAndSort(base, true);
  }, [summary.allReturnedRows, allGuestsCampaignFilter, applyGuestFilterAndSort]);

  const hasSnapshot = Boolean(analytics?.profiles && analytics.profiles.length > 0);
  const snapshotPeriodLabel =
    analytics?.reportDateFrom && analytics?.reportDateTo
      ? `${formatDateShort(analytics.reportDateFrom)} — ${formatDateShort(analytics.reportDateTo)}`
      : null;

  const funnelSteps = useMemo(() => {
    const maxBase = Math.max(summary.totalTargeted, summary.totalSent, 1);
    return [
      {
        label: "В сегментах",
        value: summary.totalTargeted,
        pct: 100,
        barClass: "bg-slate-400",
        sub: `${computedCampaigns.length} кампаний`,
      },
      {
        label: "Отправлено",
        value: summary.totalSent,
        pct: Math.min(100, Math.round((summary.totalSent / maxBase) * 100)),
        barClass: "bg-slate-800",
        sub: `${summary.deliveryRate}% от базы`,
      },
      {
        label: "Ответили в чат",
        value: summary.totalReplied,
        pct: Math.min(100, Math.round((summary.totalReplied / maxBase) * 100)),
        barClass: "bg-sky-500",
        sub: `${summary.replyRate}% от отпр.`,
      },
      {
        label: "Вернулись в клуб",
        value: summary.totalReturned,
        pct: Math.min(100, Math.round((summary.totalReturned / maxBase) * 100)),
        barClass: "bg-emerald-500",
        sub: `${summary.avgConversion}% доходимость`,
      },
      {
        label: "Оставили деньги",
        value: summary.paidReturnedCount,
        pct: Math.min(100, Math.round((summary.paidReturnedCount / maxBase) * 100)),
        barClass: "bg-violet-500",
        sub: formatRub(summary.totalRevenue),
      },
    ];
  }, [summary, computedCampaigns.length]);

  const renderGuestRow = (row: ReturnedGuestRow, showCampaignCol: boolean) => {
    const { profile, deltaRevenue, deltaVisits, daysAbsentBefore, daysToReturn, dormancyTier } = row;
    const story = buildGuestStory(row);

    return (
      <tr key={`${row.campaignId}_${row.normPhone}`} className="hover:bg-slate-50/80 transition-colors align-top">
        <td className="py-3 px-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold text-slate-900">{profile.name || "Без имени"}</span>
            {profile.isWhale && (
              <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 text-[10px] font-bold">
                VIP
              </span>
            )}
            {row.usedChannel && (
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                {formatChannelBadge(row.usedChannel)}
              </span>
            )}
            {row.repliedInChat && (
              <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold">
                Ответил
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400 flex-wrap">
            <span className="font-mono">{formatPhoneRu(row.normPhone)}</span>
            {(profile.favoriteZone || profile.favoriteSeat) && (
              <span>
                · {profile.favoriteZone || "Зона"}
                {profile.favoriteSeat ? ` / ${profile.favoriteSeat}` : ""}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 mt-1 leading-snug">{story}</p>
        </td>

        {showCampaignCol && (
          <td className="py-3 px-3">
            <button
              type="button"
              onClick={() => {
                setSelectedCampaignId(row.campaignId);
                setViewMode("campaigns");
              }}
              className="text-left group"
            >
              <div className="font-semibold text-slate-800 group-hover:text-slate-950 group-hover:underline line-clamp-1">
                {row.campaignName}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {formatDateShort(row.campaignDate)}
                {row.segmentLabel ? ` · ${row.segmentLabel}` : ""}
              </div>
            </button>
          </td>
        )}

        <td className="py-3 px-3 whitespace-nowrap">
          <span
            className={cn(
              "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold",
              dormancyBadgeClass(dormancyTier)
            )}
          >
            {daysAbsentBefore !== null && daysAbsentBefore >= 30 && (
              <Flame className="h-3 w-3 shrink-0" />
            )}
            {formatAbsenceDuration(daysAbsentBefore)}
          </span>
          <div className="text-[10px] text-slate-400 mt-1">
            {row.prevLastAuth ? `до: ${formatDateShort(row.prevLastAuth)}` : "нет даты до"}
          </div>
        </td>

        <td className="py-3 px-3 whitespace-nowrap">
          <div className="font-medium text-slate-800">{formatDateShort(profile.lastAuth)}</div>
          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
            <span className="text-[11px] text-slate-500">{formatReturnSpeed(daysToReturn)}</span>
            {deltaVisits > 0 && (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                +{deltaVisits} виз.
              </span>
            )}
          </div>
        </td>

        <td className="py-3 px-3 text-right whitespace-nowrap">
          <div
            className={cn(
              "font-bold tabular-nums text-sm",
              deltaRevenue > 0 ? "text-emerald-600" : "text-slate-400"
            )}
          >
            {deltaRevenue > 0 ? `+${formatRub(deltaRevenue)}` : "0 ₽"}
          </div>
          {row.baselineSpent > 0 && (
            <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">
              {Math.round(row.baselineSpent).toLocaleString("ru-RU")} →{" "}
              {Math.round(profile.totalSpent || 0).toLocaleString("ru-RU")} ₽
            </div>
          )}
          {row.avgCheckAfter && deltaVisits > 1 && (
            <div className="text-[10px] text-slate-500 tabular-nums">
              ~{formatRub(row.avgCheckAfter)}/виз.
            </div>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
              Сквозная аналитика рассылок и возвраты
            </h2>
            {snapshotPeriodLabel && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium">
                <Calendar className="h-3 w-3" />
                Срез: {snapshotPeriodLabel}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 max-w-3xl leading-relaxed">
            Показывает по каждому гостю: сколько его не было до рассылки, по какой кампании и через сколько дней он
            вернулся, сколько визитов сделал и сколько денег принёс в кассу.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadCampaigns}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold text-xs rounded-xl transition-all"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            Обновить
          </button>
          <button
            type="button"
            onClick={onNavigateToBroadcasts}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-xl transition-all shadow-xs"
          >
            <Send className="h-3.5 w-3.5" />
            Новая рассылка
          </button>
        </div>
      </div>

      {!hasSnapshot && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 flex items-start gap-3 text-xs text-amber-900">
          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Нет загруженного среза гостей.</span> Чтобы увидеть реальную доходимость и
            прирост выручки после рассылок, загрузите свежий отчёт из Langame во вкладке «Загрузка».
          </div>
        </div>
      )}

      {/* Top KPI Strip (6 cards) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Send className="h-3.5 w-3.5" /> Отправлено
          </div>
          <div className="flex items-baseline gap-1.5 mt-1.5">
            <p className="text-xl font-bold text-slate-900 tabular-nums">
              {summary.totalSent.toLocaleString("ru-RU")}
            </p>
            <span className="text-[11px] text-slate-400">
              / {summary.totalTargeted.toLocaleString("ru-RU")}
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            доставка {summary.deliveryRate}%
            {summary.totalFailed > 0 ? ` · ${summary.totalFailed} ош.` : ""}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <MessageSquare className="h-3.5 w-3.5 text-sky-500" /> Ответили
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <p className="text-xl font-bold text-sky-600 tabular-nums">
              {summary.totalReplied.toLocaleString("ru-RU")}
            </p>
            {summary.totalSent > 0 && (
              <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded-full border border-sky-200">
                {summary.replyRate}%
              </span>
            )}
          </div>
          <span className="text-[11px] text-slate-400">ответов в мессенджер</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Вернулись
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <p className="text-xl font-bold text-emerald-600 tabular-nums">
              {summary.totalReturned.toLocaleString("ru-RU")}
            </p>
            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full border border-emerald-200">
              {summary.avgConversion}%
            </span>
          </div>
          <span className="text-[11px] text-slate-400">
            +{summary.totalReturnedVisits} виз.
            {summary.uniqueReturnedCount > 0 && summary.uniqueReturnedCount !== summary.totalReturned
              ? ` · ${summary.uniqueReturnedCount} уник.`
              : ""}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Flame className="h-3.5 w-3.5 text-amber-500" /> Разбудили 30+ дн.
          </div>
          <p className="text-xl font-bold text-amber-600 mt-1.5 tabular-nums">
            {summary.awakenedCount.toLocaleString("ru-RU")}
          </p>
          <span className="text-[11px] text-slate-400 tabular-nums">
            {summary.awakenedRevenue > 0 ? `+${formatRub(summary.awakenedRevenue)}` : "спящих вернулось"}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <TrendingUp className="h-3.5 w-3.5 text-violet-500" /> Выручка
          </div>
          <p className="text-xl font-bold text-violet-600 mt-1.5 tabular-nums">
            +{formatRub(summary.totalRevenue)}
          </p>
          <span className="text-[11px] text-slate-400 tabular-nums">
            чек {formatRub(summary.avgCheckReturned)} · {summary.revenuePerSent} ₽/сообщ
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Clock className="h-3.5 w-3.5 text-slate-500" /> Скорость возврата
          </div>
          <p className="text-xl font-bold text-slate-900 mt-1.5 tabular-nums">
            {summary.avgDaysToReturn !== null ? `~${summary.avgDaysToReturn} дн.` : "—"}
          </p>
          <span className="text-[11px] text-slate-400">
            {summary.avgDaysAbsent !== null
              ? `не были ~${summary.avgDaysAbsent} дн.`
              : "среднее время до визита"}
          </span>
        </div>
      </div>

      {/* Deep Statistics Row (only when campaigns exist) */}
      {!loading && computedCampaigns.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Funnel */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                Воронка рассылок
              </h3>
              <span className="text-[11px] text-slate-400">{computedCampaigns.length} кампаний</span>
            </div>
            <div className="space-y-2.5">
              {funnelSteps.map((step) => (
                <div key={step.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 font-medium">{step.label}</span>
                    <span className="tabular-nums text-slate-900 font-semibold">
                      {step.value.toLocaleString("ru-RU")}{" "}
                      <span className="text-[11px] font-normal text-slate-400">({step.sub})</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={cn("h-full rounded-full transition-all", step.barClass)}
                      style={{ width: `${Math.max(step.value > 0 ? 3 : 0, step.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Dormancy breakdown */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                Кого вернули (давность)
              </h3>
              <span className="text-[11px] text-slate-400">Сколько не было до рассылки</span>
            </div>
            {summary.totalReturned === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                Разбивка появится после первых зафиксированных возвратов
              </p>
            ) : (
              <div className="space-y-2.5">
                {summary.absenceBuckets.map((b) => (
                  <div key={b.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="text-slate-700 font-medium truncate">{b.label}</span>
                      <span className="tabular-nums shrink-0 text-slate-900 font-semibold">
                        {b.count} чел.{" "}
                        <span className="text-emerald-600 font-semibold">
                          +{formatRub(b.revenue)}
                        </span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          b.key === "sleeping_60"
                            ? "bg-rose-500"
                            : b.key === "sleeping_30"
                              ? "bg-amber-500"
                              : b.key === "cooling_14"
                                ? "bg-sky-500"
                                : "bg-slate-400"
                        )}
                        style={{ width: `${Math.max(b.count > 0 ? 4 : 0, b.sharePct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Return speed & top campaigns */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-3">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                  Через сколько приходят
                </h3>
                <span className="text-[11px] text-slate-400">После отправки</span>
              </div>
              {summary.totalReturned === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center">Пока нет данных о скорости</p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {summary.returnSpeedBuckets.map((b) => (
                    <div
                      key={b.key}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"
                    >
                      <div className="text-[11px] text-slate-500">{b.label}</div>
                      <div className="flex items-baseline justify-between mt-0.5">
                        <span className="text-sm font-bold text-slate-900 tabular-nums">
                          {b.count}
                          <span className="text-[10px] font-normal text-slate-400 ml-1">
                            ({b.sharePct}%)
                          </span>
                        </span>
                        <span className="text-[11px] font-semibold text-emerald-600 tabular-nums">
                          +{Math.round(b.revenue).toLocaleString("ru-RU")} ₽
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {(summary.bestByRevenue || summary.bestByConversion) && (
              <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
                {summary.bestByRevenue && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCampaignId(summary.bestByRevenue!.id);
                      setViewMode("campaigns");
                    }}
                    className="w-full flex items-center justify-between gap-2 text-left rounded-lg px-2 py-1 hover:bg-slate-50 text-xs transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5 text-slate-600 min-w-0">
                      <Trophy className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                      <span className="truncate font-medium text-slate-800">
                        {summary.bestByRevenue.name}
                      </span>
                    </span>
                    <span className="font-bold text-emerald-600 shrink-0 tabular-nums">
                      +{formatRub(summary.bestByRevenue.returnedRevenue)}
                    </span>
                  </button>
                )}
                {summary.bestByConversion &&
                  summary.bestByConversion.id !== summary.bestByRevenue?.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCampaignId(summary.bestByConversion!.id);
                        setViewMode("campaigns");
                      }}
                      className="w-full flex items-center justify-between gap-2 text-left rounded-lg px-2 py-1 hover:bg-slate-50 text-xs transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5 text-slate-600 min-w-0">
                        <Sparkles className="h-3.5 w-3.5 text-violet-500 shrink-0" />
                        <span className="truncate font-medium text-slate-800">
                          {summary.bestByConversion.name}
                        </span>
                      </span>
                      <span className="font-bold text-violet-600 shrink-0 tabular-nums">
                        {summary.bestByConversion.conversionRate}% дох.
                      </span>
                    </button>
                  )}
              </div>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-slate-500 text-xs gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Загрузка кампаний...
        </div>
      ) : computedCampaigns.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3 shadow-xs">
          <h3 className="text-base font-bold text-slate-900">Пока нет запущенных рассылок</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Запустите первую кампанию во вкладке <b>«Рассылки»</b>. После загрузки нового среза из Langame система
            автоматически покажет здесь честную доходимость, давность отсутствия гостей и прирост выручки.
          </p>
          <button
            type="button"
            onClick={onNavigateToBroadcasts}
            className="mt-2 inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs rounded-xl"
          >
            <Send className="h-3.5 w-3.5" /> Перейти в Рассылки
          </button>
        </div>
      ) : (
        <>
          {/* View Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200/80">
              <button
                type="button"
                onClick={() => setViewMode("campaigns")}
                className={cn(
                  "px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all",
                  viewMode === "campaigns"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                По кампаниям ({computedCampaigns.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode("all_guests")}
                className={cn(
                  "px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5",
                  viewMode === "all_guests"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <Users className="h-3.5 w-3.5" />
                Все вернувшиеся гости
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                  {summary.totalReturned}
                </span>
              </button>
            </div>

            {viewMode === "all_guests" && filteredAllReturned.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  exportReturnedToCsv(
                    filteredAllReturned,
                    `attribution-all-guests-${new Date().toISOString().slice(0, 10)}.csv`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold text-xs rounded-xl transition-all"
              >
                <Download className="h-3.5 w-3.5" />
                Скачать CSV ({filteredAllReturned.length})
              </button>
            )}
          </div>

          {viewMode === "all_guests" ? (
            /* ALL RETURNED GUESTS ACROSS ALL CAMPAIGNS */
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Имя, телефон, зона или кампания..."
                      className="rounded-xl border border-slate-200 pl-8 pr-3 py-1.5 text-xs outline-none focus:border-slate-900 w-64"
                    />
                  </div>

                  <select
                    value={allGuestsCampaignFilter}
                    onChange={(e) => setAllGuestsCampaignFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs bg-white outline-none focus:border-slate-900 max-w-[220px]"
                  >
                    <option value="all">Все рассылки</option>
                    {computedCampaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.returnedCount})
                      </option>
                    ))}
                  </select>

                  <select
                    value={guestSort}
                    onChange={(e) => setGuestSort(e.target.value as GuestSort)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs bg-white outline-none focus:border-slate-900"
                  >
                    <option value="revenue">Сначала больше денег</option>
                    <option value="absent">Сначала дольше не были</option>
                    <option value="speed">Сначала быстрее пришли</option>
                    <option value="recent">Сначала недавний визит</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      ["all", "Все"],
                      ["sleeping_30", "Не были 30+ дн."],
                      ["sleeping_60", "Не были 60+ дн."],
                      ["paid", "С выручкой"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setGuestFilter(key)}
                      className={cn(
                        "px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all",
                        guestFilter === key
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredAllReturned.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                  Нет вернувшихся гостей по выбранным фильтрам.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200 z-10">
                      <tr>
                        <th className="py-2.5 px-3">Гость и история возврата</th>
                        <th className="py-2.5 px-3">Рассылка</th>
                        <th className="py-2.5 px-3">Не было</th>
                        <th className="py-2.5 px-3">Пришёл</th>
                        <th className="py-2.5 px-3 text-right">Отдал денег</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAllReturned.map((row) => renderGuestRow(row, true))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            /* MASTER-DETAIL BY CAMPAIGN */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Campaigns list */}
              <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    Кампании ({sortedCampaigns.length})
                  </h3>
                  <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[10px] font-semibold">
                    {(
                      [
                        ["date", "Дата"],
                        ["revenue", "₽"],
                        ["conversion", "%"],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setCampaignSort(k)}
                        className={cn(
                          "px-2 py-0.5 rounded-md transition-all",
                          campaignSort === k
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-500 hover:text-slate-800"
                        )}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
                  {sortedCampaigns.map((camp) => {
                    const isSelected = activeCampaign?.id === camp.id;
                    return (
                      <div
                        key={camp.id}
                        onClick={() => {
                          setSelectedCampaignId(camp.id);
                          setTemplateExpanded(false);
                        }}
                        className={cn(
                          "p-3.5 rounded-xl border text-left cursor-pointer transition-all",
                          isSelected
                            ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                            : "bg-slate-50/70 hover:bg-slate-100 border-slate-200 text-slate-800"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={cn(
                                  "px-2 py-0.5 rounded-md text-[10px] font-bold uppercase",
                                  isSelected
                                    ? "bg-white/15 text-white"
                                    : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                )}
                              >
                                {camp.liveStatus || camp.channel}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {new Date(camp.createdAt).toLocaleDateString("ru-RU", {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                                })}
                              </span>
                              {camp.awakenedCount > 0 && (
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold",
                                    isSelected
                                      ? "bg-amber-400/20 text-amber-300"
                                      : "bg-amber-50 text-amber-700 border border-amber-200"
                                  )}
                                >
                                  <Flame className="h-2.5 w-2.5" />
                                  {camp.awakenedCount}
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-bold truncate">{camp.name}</p>
                            {camp.segmentLabel && (
                              <p className="text-[11px] text-slate-400 truncate">{camp.segmentLabel}</p>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteCampaign(camp.id);
                            }}
                            title="Удалить из аналитики"
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div
                          className={cn(
                            "mt-3 grid grid-cols-4 gap-1 border-t pt-2.5 text-[11px]",
                            isSelected ? "border-white/10" : "border-slate-200"
                          )}
                        >
                          <div>
                            <div className="text-[10px] text-slate-400">Отпр.</div>
                            <div className="font-semibold tabular-nums">
                              {camp.sentCount}/{camp.targetPhones.length}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400">Ответ.</div>
                            <div className="font-semibold tabular-nums">{camp.repliedCount}</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400">Пришли</div>
                            <div className="font-semibold text-emerald-500 tabular-nums">
                              {camp.returnedCount} ({camp.conversionRate}%)
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400">Выручка</div>
                            <div className="font-semibold tabular-nums">
                              +{Math.round(camp.returnedRevenue).toLocaleString("ru-RU")} ₽
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Campaign Drilldown */}
              <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
                {activeCampaign && (
                  <>
                    {/* Campaign Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                      <div className="space-y-0.5 min-w-0">
                        <h3 className="text-sm sm:text-base font-bold text-slate-900">
                          {activeCampaign.name}
                        </h3>
                        <p className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
                          <span>Запущена {formatDateShort(activeCampaign.createdAt)}</span>
                          {activeCampaign.segmentLabel && (
                            <>
                              <span>·</span>
                              <span>Сегмент: {activeCampaign.segmentLabel}</span>
                            </>
                          )}
                          <span>·</span>
                          <span>
                            Отправлено {activeCampaign.sentCount} из {activeCampaign.targetPhones.length}
                          </span>
                        </p>
                      </div>

                      {activeCampaign.returnedRows.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            exportReturnedToCsv(
                              filteredCampaignReturned,
                              `campaign-${activeCampaign.id.slice(0, 8)}-returned.csv`
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-semibold text-xs rounded-xl transition-all shrink-0"
                        >
                          <Download className="h-3.5 w-3.5" />
                          CSV
                        </button>
                      )}
                    </div>

                    {/* Campaign 4 Mini-KPIs */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <div className="text-[11px] text-slate-500">Доходимость</div>
                        <div className="text-base font-bold text-emerald-600 mt-0.5 tabular-nums">
                          {activeCampaign.returnedCount}{" "}
                          <span className="text-xs font-semibold">
                            ({activeCampaign.conversionRate}%)
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          +{activeCampaign.returnedVisits} виз. · отв. {activeCampaign.repliedCount}
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <div className="text-[11px] text-slate-500">Прирост выручки</div>
                        <div className="text-base font-bold text-violet-600 mt-0.5 tabular-nums">
                          +{formatRub(activeCampaign.returnedRevenue)}
                        </div>
                        <div className="text-[10px] text-slate-400 tabular-nums">
                          чек {formatRub(activeCampaign.avgCheckReturned)} · {activeCampaign.revenuePerSent}{" "}
                          ₽/сообщ
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <div className="text-[11px] text-slate-500">Разбудили 30+ дн.</div>
                        <div className="text-base font-bold text-amber-600 mt-0.5 tabular-nums">
                          {activeCampaign.awakenedCount} чел.
                        </div>
                        <div className="text-[10px] text-slate-400 tabular-nums">
                          {activeCampaign.awakenedRevenue > 0
                            ? `+${formatRub(activeCampaign.awakenedRevenue)}`
                            : "спящих гостей"}
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <div className="text-[11px] text-slate-500">Пауза → возврат</div>
                        <div className="text-base font-bold text-slate-900 mt-0.5 flex items-center gap-1 tabular-nums">
                          <span>
                            {activeCampaign.avgDaysAbsent !== null
                              ? `${activeCampaign.avgDaysAbsent}д`
                              : "—"}
                          </span>
                          <ArrowRight className="h-3 w-3 text-slate-400" />
                          <span>
                            {activeCampaign.avgDaysToReturn !== null
                              ? `${activeCampaign.avgDaysToReturn}д`
                              : "—"}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400">не были → до визита</div>
                      </div>
                    </div>

                    {/* Per-channel breakdown from DashChat (when available) */}
                    {loadingRecipientsFor === activeCampaign.id ? (
                      <div className="flex items-center gap-2 text-[11px] text-slate-400">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Загружаем разбивку по каналам (TG / WA / MAX)...
                      </div>
                    ) : (
                      activeChannelStats.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-semibold text-slate-500">По каналам:</span>
                          {activeChannelStats.map((ch) => (
                            <div
                              key={ch.channel}
                              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px]"
                            >
                              <span className="font-bold text-slate-900">{ch.channel}</span>
                              <span className="text-slate-500">
                                {ch.sent} отпр. · {ch.replied} отв.
                              </span>
                              <span className="font-semibold text-emerald-600">
                                {ch.returned} пришло ({ch.conversionRate}%)
                              </span>
                              {ch.revenue > 0 && (
                                <span className="font-bold text-violet-600 tabular-nums">
                                  +{formatRub(ch.revenue)}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )
                    )}

                    {/* Collapsible Template */}
                    {activeCampaign.template && (
                      <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-semibold text-slate-800 text-[11px]">
                            Шаблон сообщения
                          </span>
                          {activeCampaign.template.length > 140 && (
                            <button
                              type="button"
                              onClick={() => setTemplateExpanded((v) => !v)}
                              className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 hover:text-slate-900 font-medium"
                            >
                              {templateExpanded ? (
                                <>
                                  Свернуть <ChevronUp className="h-3 w-3" />
                                </>
                              ) : (
                                <>
                                  Показать полностью <ChevronDown className="h-3 w-3" />
                                </>
                              )}
                            </button>
                          )}
                        </div>
                        <div
                          className={cn(
                            "whitespace-pre-wrap leading-relaxed",
                            !templateExpanded && "line-clamp-2"
                          )}
                        >
                          {activeCampaign.template}
                        </div>
                      </div>
                    )}

                    {/* Filter & Sort Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(
                          [
                            ["all", `Все (${activeCampaign.returnedRows.length})`],
                            ["sleeping_30", `Не были 30+ дн. (${activeCampaign.awakenedCount})`],
                            ["paid", "С выручкой"],
                            ...(activeChannelStats.length > 0
                              ? ([["replied", "Ответили в чат"]] as const)
                              : []),
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setGuestFilter(key as GuestFilter)}
                            className={cn(
                              "px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all",
                              guestFilter === key
                                ? "bg-slate-900 text-white border-slate-900"
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                            )}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="relative">
                          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Имя, тел., зона..."
                            className="rounded-xl border border-slate-200 pl-8 pr-2.5 py-1.5 text-xs outline-none focus:border-slate-900 w-44"
                          />
                        </div>
                        <select
                          value={guestSort}
                          onChange={(e) => setGuestSort(e.target.value as GuestSort)}
                          className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs bg-white outline-none focus:border-slate-900"
                        >
                          <option value="revenue">По выручке</option>
                          <option value="absent">Дольше не были</option>
                          <option value="speed">Быстрее пришли</option>
                          <option value="recent">Недавний визит</option>
                        </select>
                      </div>
                    </div>

                    {/* Returned Guests Table */}
                    {filteredCampaignReturned.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                        {activeCampaign.returnedRows.length === 0
                          ? "Пока нет зафиксированных возвратов по этой кампании. Загрузите свежий срез из Langame после рассылки, чтобы увидеть реальную доходимость."
                          : "Нет гостей, подходящих под выбранный фильтр."}
                      </div>
                    ) : (
                      <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="sticky top-0 bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200 z-10">
                            <tr>
                              <th className="py-2.5 px-3">Гость и история возврата</th>
                              <th className="py-2.5 px-3">Не было</th>
                              <th className="py-2.5 px-3">Пришёл</th>
                              <th className="py-2.5 px-3 text-right">Отдал денег</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredCampaignReturned.map((row) => renderGuestRow(row, false))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
