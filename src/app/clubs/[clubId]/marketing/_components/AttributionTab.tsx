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
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ClubAnalytics, ClientProfile } from "./segmentation";
import type { MarketingCampaignRecord } from "./types";

interface Props {
  clubId: string;
  analytics: ClubAnalytics | null;
  onNavigateToBroadcasts: () => void;
}

interface ReturnedGuestRow {
  profile: ClientProfile;
  deltaRevenue: number;
  deltaVisits: number;
}

export function AttributionTab({ clubId, analytics, onNavigateToBroadcasts }: Props) {
  const [campaigns, setCampaigns] = useState<MarketingCampaignRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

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

  // Build profile lookup map by 10-digit phone
  const profileMap = useMemo(() => {
    const map = new Map<string, ClientProfile>();
    if (!analytics?.profiles) return map;
    for (const p of analytics.profiles) {
      const norm = (p.phone || "").replace(/\D/g, "").slice(-10);
      if (norm.length === 10) map.set(norm, p);
    }
    return map;
  }, [analytics]);

  // Honest baseline-delta attribution calculation
  const computedCampaigns = useMemo(() => {
    const snapStart = analytics?.reportDateFrom ? new Date(analytics.reportDateFrom) : null;

    return campaigns.map((camp) => {
      const campDate = new Date(camp.createdAt);
      const isFreshPeriodSnapshot = Boolean(
        snapStart && !isNaN(snapStart.getTime()) && snapStart.getTime() >= campDate.getTime() - 86_400_000
      );

      let returnedCount = 0;
      let returnedRevenue = 0;
      const returnedRows: ReturnedGuestRow[] = [];

      for (const phone of camp.targetPhones || []) {
        const norm = String(phone || "").replace(/\D/g, "").slice(-10);
        const p = profileMap.get(norm);
        if (!p) continue;

        const base = camp.baselineMap?.[norm];
        const lastVisit = p.lastAuth ? new Date(p.lastAuth) : null;
        const prevLastAuth = base?.lastAuth ? new Date(base.lastAuth) : null;

        const visitedAfterCampaign = Boolean(
          lastVisit &&
            !isNaN(lastVisit.getTime()) &&
            lastVisit.getTime() >= campDate.getTime() - 3_600_000 &&
            (!prevLastAuth || lastVisit.getTime() > prevLastAuth.getTime())
        );

        const deltaVisits = base ? Math.max(0, (p.visits || 0) - (base.visits || 0)) : 0;
        const visitsIncreased = deltaVisits > 0;

        if (visitedAfterCampaign || visitsIncreased) {
          returnedCount++;
          const deltaRevenue = isFreshPeriodSnapshot
            ? Math.max(0, p.totalSpent || 0)
            : base
              ? Math.max(0, (p.totalSpent || 0) - (base.spent || 0))
              : 0;

          returnedRevenue += deltaRevenue;
          returnedRows.push({
            profile: p,
            deltaRevenue,
            deltaVisits,
          });
        }
      }

      returnedRows.sort((a, b) => b.deltaRevenue - a.deltaRevenue);

      return {
        ...camp,
        returnedCount,
        returnedRevenue,
        returnedRows,
      };
    });
  }, [campaigns, profileMap, analytics?.reportDateFrom]);

  const totalTargeted = computedCampaigns.reduce((s, c) => s + (c.targetPhones?.length || 0), 0);
  const totalSent = computedCampaigns.reduce((s, c) => s + (c.sentCount || 0), 0);
  const totalReplied = computedCampaigns.reduce((s, c) => s + (c.repliedCount || 0), 0);
  const totalReturned = computedCampaigns.reduce((s, c) => s + c.returnedCount, 0);
  const totalRevenue = computedCampaigns.reduce((s, c) => s + c.returnedRevenue, 0);
  const conversionBase = totalSent > 0 ? totalSent : totalTargeted;
  const avgConversion =
    conversionBase > 0 ? Math.round((totalReturned / conversionBase) * 1000) / 10 : 0;

  const activeCampaign =
    computedCampaigns.find((c) => c.id === selectedCampaignId) || computedCampaigns[0] || null;

  const filteredReturned = useMemo(() => {
    if (!activeCampaign) return [];
    const q = search.trim().toLowerCase();
    if (!q) return activeCampaign.returnedRows;
    return activeCampaign.returnedRows.filter(
      (r) =>
        (r.profile.name || "").toLowerCase().includes(q) ||
        (r.profile.phone || "").includes(q) ||
        (r.profile.favoriteZone || "").toLowerCase().includes(q)
    );
  }, [activeCampaign, search]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
            Сквозная аналитика рассылок и доходимость
          </h2>
          <p className="text-xs text-slate-500 max-w-3xl leading-relaxed">
            Честный расчёт возврата: фиксируем состояние гостей на момент запуска рассылки, подтягиваем
            отправки и ответы из мессенджеров и считаем реальный прирост визитов и выручки после загрузки свежего среза.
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

      {/* Funnel KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Users className="h-3.5 w-3.5" /> В сегментах
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1.5">{totalTargeted.toLocaleString("ru")}</p>
          <span className="text-[11px] text-slate-400">{campaigns.length} кампаний</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Send className="h-3.5 w-3.5" /> Отправлено
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1.5">{totalSent.toLocaleString("ru")}</p>
          <span className="text-[11px] text-slate-400">WA / TG / MAX</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <MessageSquare className="h-3.5 w-3.5" /> Ответили в чат
          </div>
          <p className="text-2xl font-bold text-sky-600 mt-1.5">{totalReplied.toLocaleString("ru")}</p>
          <span className="text-[11px] text-slate-400">
            {totalSent > 0 ? `${Math.round((totalReplied / totalSent) * 1000) / 10}% от отправленных` : "—"}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Вернулись в клуб
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <p className="text-2xl font-bold text-emerald-600">{totalReturned.toLocaleString("ru")}</p>
            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              {avgConversion}%
            </span>
          </div>
          <span className="text-[11px] text-slate-400">визит после рассылки</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs col-span-2 lg:col-span-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <TrendingUp className="h-3.5 w-3.5 text-violet-500" /> Прирост выручки
          </div>
          <p className="text-2xl font-bold text-violet-600 mt-1.5 tabular-nums">
            {Math.round(totalRevenue).toLocaleString("ru")} ₽
          </p>
          <span className="text-[11px] text-slate-400">дельта после рассылки</span>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-slate-500 text-xs gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Загрузка кампаний...
        </div>
      ) : computedCampaigns.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3 shadow-xs">
          <h3 className="text-base font-bold text-slate-900">Пока нет запущенных рассылок</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Запустите первую кампанию во вкладке <b>«Рассылки»</b>. После загрузки нового среза из Langame
            система автоматически покажет здесь честную доходимость и прирост выручки.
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Campaigns list */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                Кампании ({computedCampaigns.length})
              </h3>
              <span className="text-[11px] text-slate-400">Выберите для деталей</span>
            </div>

            <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
              {computedCampaigns.map((camp) => {
                const isSelected = activeCampaign?.id === camp.id;
                const baseCnt = camp.sentCount > 0 ? camp.sentCount : camp.targetPhones.length;
                const conv =
                  baseCnt > 0 ? Math.round((camp.returnedCount / baseCnt) * 1000) / 10 : 0;

                return (
                  <div
                    key={camp.id}
                    onClick={() => setSelectedCampaignId(camp.id)}
                    className={cn(
                      "p-3.5 rounded-xl border text-left cursor-pointer transition-all",
                      isSelected
                        ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                        : "bg-slate-50/70 hover:bg-slate-100 border-slate-200 text-slate-800"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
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
                        <div className="font-semibold">
                          {camp.sentCount}/{camp.targetPhones.length}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">Ответили</div>
                        <div className="font-semibold">{camp.repliedCount}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">Пришли</div>
                        <div className="font-semibold text-emerald-500">
                          {camp.returnedCount} ({conv}%)
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">Выручка</div>
                        <div className="font-semibold">
                          +{Math.round(camp.returnedRevenue).toLocaleString("ru")} ₽
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Campaign Drilldown */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            {activeCampaign && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{activeCampaign.name}</h3>
                    <p className="text-xs text-slate-500">
                      Вернувшиеся гости ({activeCampaign.returnedCount} из {activeCampaign.targetPhones.length})
                    </p>
                  </div>
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Поиск по имени/телефону..."
                      className="rounded-xl border border-slate-200 pl-8 pr-3 py-1.5 text-xs outline-none focus:border-slate-900"
                    />
                  </div>
                </div>

                {activeCampaign.template && (
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600 whitespace-pre-wrap">
                    <span className="font-semibold text-slate-800 block mb-1">Шаблон сообщения:</span>
                    {activeCampaign.template}
                  </div>
                )}

                {filteredReturned.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                    Пока нет зафиксированных возвратов по этой кампании. Загрузите свежий срез из Langame
                    после рассылки, чтобы увидеть реальную доходимость.
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-[11px] text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2 px-3">Гость</th>
                          <th className="py-2 px-3">Любимая зона / ПК</th>
                          <th className="py-2 px-3">Последний визит</th>
                          <th className="py-2 px-3 text-right">Прирост ₽</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredReturned.map(({ profile, deltaRevenue, deltaVisits }) => (
                          <tr key={profile.phone} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-900">
                                {profile.name || "Без имени"}
                              </div>
                              <div className="font-mono text-[11px] text-slate-400">
                                +7{profile.phone}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">
                              {profile.favoriteZone || "—"}
                              {profile.favoriteSeat ? ` · ${profile.favoriteSeat}` : ""}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600">
                              {profile.lastAuth
                                ? new Date(profile.lastAuth).toLocaleDateString("ru-RU")
                                : "—"}
                              {deltaVisits > 0 && (
                                <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  +{deltaVisits} виз.
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-emerald-600 tabular-nums">
                              +{Math.round(deltaRevenue).toLocaleString("ru")} ₽
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
