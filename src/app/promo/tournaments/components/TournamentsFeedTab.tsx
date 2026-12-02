"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Trophy,
  Users,
  Swords,
  Coins,
  FileText,
  ExternalLink,
  ChevronRight,
  Shield,
  CheckCircle2,
  Clock,
  Zap,
  Crown,
  Award,
  Sparkles,
  Gift,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { TournamentBracket } from "./TournamentBracket";
import { TournamentGroupStage } from "./TournamentGroupStage";
import { TournamentCompetitorsList } from "./TournamentCompetitorsList";
import { TournamentPrizePodium } from "./TournamentPrizePodium";
import {
  TournamentNotificationModal,
  TournamentNotificationData,
} from "./TournamentNotificationModal";

interface TournamentsFeedTabProps {
  player: any;
  tournaments: any[];
  activeTournament: any;
  setActiveTournament: (t: any) => void;
  competitors: any[];
  matches?: any[];
  teams: any[];
  clubId?: string;
  fetchTournamentDetails: (id: string) => Promise<void>;
  fetchTournaments: () => Promise<void>;
  onSelectPlayer?: (pId: string, pName: string) => void;
}

const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
};

const isStatusActive = (status?: string) => {
  const s = String(status || "").toUpperCase();
  return s === "ACTIVE" || s === "LIVE" || s === "IN_PROGRESS";
};

const isStatusRegistration = (status?: string) => {
  const s = String(status || "").toUpperCase();
  return s === "REGISTRATION";
};

const isStatusFinished = (status?: string) => {
  const s = String(status || "").toUpperCase();
  return s === "FINISHED" || s === "COMPLETED";
};

export function TournamentsFeedTab({
  player,
  tournaments,
  activeTournament,
  setActiveTournament,
  competitors,
  matches = [],
  teams,
  clubId = "",
  fetchTournamentDetails,
  fetchTournaments,
  onSelectPlayer,
}: TournamentsFeedTabProps) {
  const searchParams = useSearchParams();
  const urlDetailTab = searchParams.get("detailTab");

  const upcomingCount = tournaments.filter((t) => t.status !== "DRAFT" && !isStatusFinished(t.status)).length;
  const finishedCount = tournaments.filter((t) => t.status !== "DRAFT" && isStatusFinished(t.status)).length;

  // Filter states for Feed List: default to "upcoming" if any exist, otherwise "finished"
  const [timelineFilter, setTimelineFilter] = useState<"upcoming" | "finished" | "all">(() => {
    return upcomingCount > 0 ? "upcoming" : finishedCount > 0 ? "finished" : "upcoming";
  });
  const [disciplineFilter, setDisciplineFilter] = useState<"all" | "cs2" | "dota2" | "fifa" | "ufc">("all");
  const [onlyMyTournaments, setOnlyMyTournaments] = useState(false);

  // Inner navigation tabs in Tournament Detail view
  const [detailTab, setDetailTab] = useState<"bracket" | "competitors" | "prizes">(() => {
    if (urlDetailTab === "competitors" || urlDetailTab === "prizes" || urlDetailTab === "bracket") {
      return urlDetailTab;
    }
    return "bracket";
  });

  const [modalNotification, setModalNotification] = useState<TournamentNotificationData | null>(null);

  const updateUrlQuery = (params: Record<string, string | null>) => {
    if (typeof window === "undefined") return;
    const current = new URLSearchParams(window.location.search);
    Object.entries(params).forEach(([k, v]) => {
      if (v === null || v === undefined || v === "") {
        current.delete(k);
      } else {
        current.set(k, v);
      }
    });
    const qs = current.toString();
    const newUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    window.history.replaceState(null, "", newUrl);
  };

  const handleBackToList = () => {
    setActiveTournament(null);
    updateUrlQuery({ tournamentId: null, id: null, detailTab: null });
  };

  // Registration states
  const [regMode, setRegMode] = useState<"team" | "solo">("team");
  const [selectedRegTeamId, setSelectedRegTeamId] = useState<string>("");
  const [consentChecked, setConsentChecked] = useState(false);
  const [registering, setRegistering] = useState(false);

  const formatTypeLabel = (tType: string) => {
    const mapping: Record<string, string> = {
      solo: "1vs1 Solo",
      team: "Team 5x5",
      mix: "Mix ELO",
      "1vs1": "1vs1 Solo",
      "2vs2": "2vs2 Team",
      "5vs5": "5vs5 Team",
      mix_2vs2: "Mix 2vs2",
      mix_5vs5: "Mix 5vs5",
    };
    return mapping[tType] || tType;
  };

  const getCountFromLabel = (label: string): number => {
    if (!label) return 1;
    const rangeMatch = label.match(/(\d+)\s*-\s*(\d+)/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1]);
      const end = parseInt(rangeMatch[2]);
      if (end >= start) return end - start + 1;
    }
    return 1;
  };

  const parsePrizeDistribution = (data: any) => {
    if (!data) return { totalBonusPool: 0, placements: [] };
    if (Array.isArray(data.placements)) {
      return {
        totalBonusPool: data.totalBonusPool || 0,
        placements: data.placements.map((p: any) => ({
          ...p,
          cashPct: p.cashPct <= 1 ? Math.round(p.cashPct * 100) : p.cashPct,
          itemId: p.itemId || "",
          item: p.item || "",
          itemScope: p.itemScope || "player",
        })),
      };
    }
    const placements: any[] = [];
    const keys = Object.keys(data).filter((k) => k !== "_meta");
    keys.sort((a, b) => parseInt(a) - parseInt(b));
    keys.forEach((key) => {
      const item = data[key];
      placements.push({
        id: key,
        label: `${key} Место`,
        cashPct: Math.round((item.cashPct || 0) * 100),
        bonus: item.bonus || 0,
        item: item.item || "",
        itemId: item.itemId || "",
        itemScope: item.itemScope || "player",
      });
    });
    return { totalBonusPool: data._meta?.totalBonusPool || 0, placements };
  };

  const calcDynamicPrizePool = (t: any, count: number) => {
    const isTeam = t.type === "2vs2" || t.type === "5vs5";
    const tSize = t.type === "2vs2" || t.type === "mix_2vs2" ? 2 : t.type === "5vs5" || t.type === "mix_5vs5" ? 5 : 1;
    const feeType = t.config?.entryFeeType || "player";
    const mult = isTeam && feeType === "player" ? tSize : 1;
    const totalCollected = count * parseFloat(t.entry_fee || 0) * mult;
    const netPool = totalCollected * (1 - (t.club_share_pct || 0) / 100);
    return Math.max(0, Math.round(netPool));
  };

  const handleRegister = async (tId: string, customRegMode?: "team" | "solo") => {
    if (!consentChecked) return;
    setRegistering(true);
    const chosenMode = customRegMode || regMode;
    const tourneyDiscipline = (activeTournament?.discipline || "cs2").toLowerCase();
    const captainTeams = teams.filter(
      (t) =>
        (t.isCaptain || t.captainPhone === player?.phoneNumber || t.captainPhone === player?.phone_number) &&
        (t.discipline || "cs2").toLowerCase() === tourneyDiscipline
    );
    const targetTeamId = chosenMode === "team" ? selectedRegTeamId || captainTeams[0]?.id || null : null;

    try {
      const res = await fetch("/api/promo/tournaments/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tournamentId: tId,
          teamId: targetTeamId,
          consent: true,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.paymentStatus === "PAID") {
          setModalNotification({
            type: "success",
            title: "Вы успешно зарегистрированы!",
            message: "Ваш слот в турнире подтвержден. Готовьтесь к началу матчей!",
            tournamentName: activeTournament?.name,
            entryFee: activeTournament?.entry_fee,
            actionText: "Отлично, к турниру",
          });
        } else if (data.paymentStatus === "RESERVE") {
          setModalNotification({
            type: "reserve",
            title: "Вы добавлены в резерв!",
            message: "Все основные слоты турнира заняты. Вы внесены в очередь ожидания и будете автоматически переведены в сетку, если освободится слот.",
            tournamentName: activeTournament?.name,
            actionText: "Понятно",
          });
        } else {
          setModalNotification({
            type: "pending_payment",
            title: "Заявка успешно принята!",
            message: "Ваша заявка зарегистрирована в системе. Оплатите взнос на ресепшене клуба для активации слота.",
            tournamentName: activeTournament?.name,
            entryFee: activeTournament?.entry_fee,
            actionText: "Понятно, оплачу на кассе",
          });
        }
        await fetchTournamentDetails(tId);
        await fetchTournaments();
      } else {
        setModalNotification({
          type: "error",
          title: "Ошибка регистрации",
          message:
            data.error ||
            "Не удалось зарегистрироваться на турнир. Попробуйте еще раз или обратитесь к администратору клуба.",
          actionText: "Закрыть",
        });
      }
    } catch (err) {
      console.error(err);
      setModalNotification({
        type: "error",
        title: "Ошибка сети",
        message: "Произошла ошибка при отправке заявки. Проверьте соединение с интернетом.",
        actionText: "Закрыть",
      });
    } finally {
      setRegistering(false);
    }
  };

  // 1. DETAIL VIEW
  if (activeTournament) {
    const { totalBonusPool: activeBonusPool, placements: activePlacements } = parsePrizeDistribution(
      activeTournament.prize_distribution
    );
    const isTeamFormat = activeTournament.type === "2vs2" || activeTournament.type === "5vs5";
    const teamSize =
      activeTournament.type === "2vs2" || activeTournament.type === "mix_2vs2"
        ? 2
        : activeTournament.type === "5vs5" || activeTournament.type === "mix_5vs5"
        ? 5
        : 1;

    const itemPool = activeTournament.config?.itemPool || [];
    const totalItemsValue = activePlacements.reduce((sum: number, p: any) => {
      const matched = itemPool.find((item: any) => item.id === p.itemId);
      if (matched) {
        const count = getCountFromLabel(p.label);
        const itemMultiplier = isTeamFormat && p.itemScope === "team" ? 1 : isTeamFormat ? teamSize : 1;
        return sum + matched.cost * count * itemMultiplier;
      }
      return sum;
    }, 0);

    const cashPrize =
      activeTournament.prize_pool_mode === "fixed"
        ? parseFloat(activeTournament.fixed_prize_amount)
        : calcDynamicPrizePool(activeTournament, competitors.filter((c) => c.payment_status === "PAID").length);
    const cashPrizePlanned =
      activeTournament.prize_pool_mode === "fixed"
        ? parseFloat(activeTournament.fixed_prize_amount)
        : calcDynamicPrizePool(activeTournament, activeTournament.config?.maxParticipants || 16);

    const totalCombinedPrize = cashPrize + activeBonusPool + totalItemsValue;
    const totalCombinedPrizePlanned = cashPrizePlanned + activeBonusPool + totalItemsValue;

    // Check if the current user is a participant in this tournament
    const userCompetitor = competitors.find((c) => {
      if (!player) return false;
      if (c.player_id && String(c.player_id) === String(player.id)) return true;
      if (c.promo_team_id && teams.some((t) => String(t.id) === String(c.promo_team_id))) return true;
      if (
        c.team_members &&
        c.team_members.some(
          (m: any) =>
            (m.id && String(m.id) === String(player.id)) ||
            (m.phoneNumber &&
              (m.phoneNumber === player.phoneNumber || m.phoneNumber === player.phone_number))
        )
      ) {
        return true;
      }
      return false;
    });

    const isRegistered = !!userCompetitor;

    // Find active / upcoming match for the current player
    const userActiveMatch = matches.find((m) => {
      if (!userCompetitor) return false;
      const isMyMatch =
        String(m.competitor_a_id) === String(userCompetitor.id) ||
        String(m.competitor_b_id) === String(userCompetitor.id);
      return isMyMatch && (m.status === "SCHEDULED" || m.status === "VETO" || m.status === "LIVE");
    });

    const hasGroupMatches = matches.some((m) => m.round === 0);
    const hasPlayoffMatches = matches.some((m) => m.round >= 1);

    const standings: Array<{ place: number; competitor_id: string; display_name: string }> =
      activeTournament.config?.final_standings || [];
    const isTournamentFinished = activeTournament.status === "FINISHED" || standings.length > 0;
    const userStanding = userCompetitor
      ? standings.find((s) => String(s.competitor_id) === String(userCompetitor.id))
      : null;
    const activePrizePool =
      activeTournament.prize_pool_mode === "dynamic" ? totalCombinedPrizePlanned : totalCombinedPrize;

    return (
      <div className="mt-8 space-y-6 animate-fadeIn">
        {/* Back Link */}
        <button
          onClick={handleBackToList}
          className="group flex items-center gap-2 text-xs font-black uppercase tracking-widest text-gray-400 hover:text-white transition-colors"
        >
          <span className="group-hover:-translate-x-1 transition-transform inline-block font-sans text-sm">←</span>
          К списку турниров
        </button>

        {/* Hero Card */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-[#0c0c0e]/95 border border-white/5 rounded-2xl sm:rounded-3xl p-4 sm:p-7 space-y-4 sm:space-y-6 shadow-2xl relative overflow-hidden"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-6">
            {/* Left: Clean Typography & Meta Line */}
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[10px] sm:text-xs font-bold text-gray-400 uppercase tracking-wider flex-wrap">
                <span
                  className={cn(
                    "font-black",
                    activeTournament.discipline === "dota2"
                      ? "text-rose-500"
                      : activeTournament.discipline === "fifa"
                      ? "text-emerald-500"
                      : activeTournament.discipline === "ufc"
                      ? "text-red-500"
                      : "text-orange-500"
                  )}
                >
                  {activeTournament.discipline === "dota2"
                    ? "DOTA 2"
                    : (activeTournament.discipline || "CS2").toUpperCase()}
                </span>
                <span className="text-gray-600">•</span>
                <span className="text-white font-bold">
                  {formatTypeLabel(activeTournament.type)}
                </span>
                <span className="text-gray-600">•</span>
                <span>{(activeTournament.config?.matchFormat || "bo1").toUpperCase()}</span>
                <span className="text-gray-600">•</span>
                <span>
                  {activeTournament.config?.bracketType === "double_elimination"
                    ? "Double Elimination"
                    : activeTournament.config?.bracketType === "round_robin"
                    ? "Группы (Round Robin)"
                    : "Олимпийская сетка"}
                </span>
              </div>

              <h1 className="text-xl sm:text-3xl lg:text-4xl font-black uppercase tracking-tight text-white leading-tight">
                {activeTournament.name}
              </h1>

              {activeTournament.starts_at && (
                <div className="text-[11px] sm:text-xs text-gray-400 font-medium">
                  Старт:{" "}
                  <strong className="text-white font-bold">
                    {new Date(activeTournament.starts_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })},{" "}
                    {new Date(activeTournament.starts_at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
                  </strong>
                </div>
              )}
            </div>

            {/* Right: Clean Status Indicators (without container pills) */}
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0 text-xs">
              {isStatusActive(activeTournament.status) ? (
                <div className="flex items-center gap-1.5 text-red-400 font-black uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
                  <span>LIVE</span>
                </div>
              ) : isStatusRegistration(activeTournament.status) ? (
                <div className="flex items-center gap-1.5 text-emerald-400 font-black uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Регистрация</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-yellow-400 font-black uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-yellow-400" />
                  <span>Завершен</span>
                </div>
              )}

              {isRegistered && (
                <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
                  <span className="text-gray-600 font-bold">•</span>
                  <span>Участвуете ({userCompetitor?.display_name})</span>
                </div>
              )}
            </div>
          </div>

          {/* 3 Metric Stats Row (Directly in Hero card, clean, breathable) */}
          <div className="grid grid-cols-3 gap-2 sm:gap-4 pt-4 border-t border-white/5">
            {/* Prize Pool */}
            <div className="space-y-0.5">
              <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-gray-500 block truncate">
                Призовой фонд
              </span>
              <span className="text-base sm:text-2xl font-black font-mono text-yellow-400 block truncate">
                {formatCurrency(
                  activeTournament.prize_pool_mode === "dynamic" ? totalCombinedPrizePlanned : totalCombinedPrize
                )}
              </span>
            </div>

            {/* Entry Fee */}
            <div className="space-y-0.5">
              <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-gray-500 block truncate">
                Взнос
              </span>
              <span className="text-base sm:text-2xl font-black font-mono text-white block truncate">
                {activeTournament.entry_fee > 0 ? formatCurrency(activeTournament.entry_fee) : "Бесплатно"}
              </span>
            </div>

            {/* Participants */}
            <div className="space-y-0.5">
              <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-gray-500 block truncate">
                Участники
              </span>
              <span className="text-base sm:text-2xl font-black font-mono text-orange-400 block truncate">
                {competitors.length}{" "}
                {activeTournament.config?.maxParticipants ? `/ ${activeTournament.config.maxParticipants}` : ""}
              </span>
            </div>
          </div>
        </motion.div>

        {/* Player Active Match Hero Banner (if playing) */}
        {userActiveMatch && (() => {
          const compA = competitors.find((c) => String(c.id) === String(userActiveMatch.competitor_a_id));
          const compB = competitors.find((c) => String(c.id) === String(userActiveMatch.competitor_b_id));
          const isUserCompA = String(userActiveMatch.competitor_a_id) === String(userCompetitor?.id);
          const opponent = isUserCompA ? compB : compA;
          const opponentName = opponent?.display_name || "Ожидает соперника";

          const teamSize =
            activeTournament.type === "2vs2" || activeTournament.type === "mix_2vs2"
              ? 2
              : activeTournament.type === "5vs5" || activeTournament.type === "mix_5vs5"
              ? 5
              : 1;
          const rosterCountA = compA?.team_members?.length || (compA ? teamSize : 0);
          const rosterCountB = compB?.team_members?.length || (compB ? teamSize : 0);
          const totalRequired = Math.max(teamSize * 2, rosterCountA + rosterCountB);
          const readyCount = userActiveMatch.ready_count ?? 0;
          const allReady = readyCount >= totalRequired && totalRequired > 0;

          const isThirdPlace = userActiveMatch.result?.isThirdPlace || userActiveMatch.result?.stage === "bronze";
          const isFinal = userActiveMatch.result?.stage === "final" || userActiveMatch.round === 200;
          const stageLabel = isThirdPlace
            ? "Матч за 3-е место"
            : isFinal
            ? "Гранд-Финал"
            : userActiveMatch.round === 0
            ? "Групповой этап"
            : userActiveMatch.round === 1
            ? "1/4 Финала"
            : userActiveMatch.round === 2
            ? "1/2 Финала"
            : `Раунд ${userActiveMatch.round}`;

          const isVetoStage = userActiveMatch.status === "VETO";
          const isLiveStage = userActiveMatch.status === "LIVE";

          return (
            <motion.div
              initial={{ scale: 0.98, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-gradient-to-r from-orange-500/15 via-[#161414] to-orange-500/10 border border-orange-500/30 hover:border-orange-500/50 rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 transition-all"
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <span className="px-2 py-0.5 rounded-md bg-orange-500/20 text-orange-400 font-black text-[10px] uppercase tracking-wider border border-orange-500/30">
                    {stageLabel}
                  </span>
                  <span className="text-gray-400 font-medium">
                    Противник: <strong className="text-white font-bold">{opponentName}</strong>
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-sm sm:text-base font-black uppercase tracking-tight text-white flex items-center gap-2">
                    {isLiveStage ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                        <span className="text-red-400">Матч идет • Счет {userActiveMatch.score1 ?? 0}:{userActiveMatch.score2 ?? 0}</span>
                      </>
                    ) : isVetoStage ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                        <span className="text-amber-400">Выбор карт (VETO)</span>
                      </>
                    ) : allReady ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        <span className="text-emerald-400">Все игроки готовы ({readyCount} из {totalRequired}) • Запуск</span>
                      </>
                    ) : (
                      <>
                        <span className="w-2 h-2 rounded-full bg-orange-400 animate-pulse" />
                        <span>Готовность: <span className="text-orange-400 font-mono">{readyCount} из {totalRequired}</span> в лобби</span>
                      </>
                    )}
                  </h4>
                </div>
              </div>

              <Link
                href={`/promo/tournaments/match/${userActiveMatch.id}${clubId ? `?clubId=${clubId}` : ""}`}
                className="w-full sm:w-auto bg-orange-500 hover:bg-orange-600 text-white font-black text-xs uppercase tracking-widest px-5 py-3 rounded-xl transition-all shadow-lg shadow-orange-500/30 flex items-center justify-center gap-2 shrink-0 active:scale-95 text-center"
              >
                <span>Войти в лобби матча</span>
                <span className="text-sm">→</span>
              </Link>
            </motion.div>
          );
        })()}

        {/* Personal winner alert if user placed */}
        {isTournamentFinished && userStanding && (
          <div className="bg-amber-500/10 border border-amber-500/25 rounded-2xl p-4 flex items-center justify-between gap-3 text-amber-300">
            <div>
              <p className="font-black text-xs sm:text-sm uppercase tracking-wide">
                Ваша команда «{userStanding.display_name}» заняла {userStanding.place}-е место!
              </p>
              <p className="text-gray-400 text-[11px] mt-0.5">
                Для получения призов обратитесь к администратору на кассе клуба.
              </p>
            </div>
            <span className="text-lg sm:text-xl font-black font-mono text-amber-400 shrink-0">
              #{userStanding.place}
            </span>
          </div>
        )}

        {/* Clean Tournament Winners Standings (No container inception, no emojis) */}
        {isTournamentFinished && standings.length > 0 && (() => {
          const s1 = standings.find((s) => s.place === 1);
          const s2 = standings.find((s) => s.place === 2);
          const s3 = standings.find((s) => s.place === 3);

          const comp1 = competitors.find((c: any) => String(c.id) === String(s1?.competitor_id) || (s1?.display_name && c.display_name?.toLowerCase() === s1.display_name?.toLowerCase()));
          const comp2 = competitors.find((c: any) => String(c.id) === String(s2?.competitor_id) || (s2?.display_name && c.display_name?.toLowerCase() === s2.display_name?.toLowerCase()));
          const comp3 = competitors.find((c: any) => String(c.id) === String(s3?.competitor_id) || (s3?.display_name && c.display_name?.toLowerCase() === s3.display_name?.toLowerCase()));

          const p1 = activePlacements.find((p: any) => p.label?.includes("1") || p.id === "1");
          const p2 = activePlacements.find((p: any) => p.label?.includes("2") || p.id === "2");
          const p3 = activePlacements.find((p: any) => p.label?.includes("3") || p.id === "3");

          const cash1 = p1 ? Math.round((activePrizePool * (p1.cashPct || 0)) / 100) : 0;
          const cash2 = p2 ? Math.round((activePrizePool * (p2.cashPct || 0)) / 100) : 0;
          const cash3 = p3 ? Math.round((activePrizePool * (p3.cashPct || 0)) / 100) : 0;

          return (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-black uppercase tracking-wider text-gray-400">
                  Победители турнира
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDetailTab("prizes");
                    updateUrlQuery({ detailTab: "prizes" });
                  }}
                  className="text-xs font-bold text-orange-400 hover:text-orange-300 transition-colors"
                >
                  Все призы и правила →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                {/* 1st Place */}
                {s1 && (
                  <div className="bg-[#0c0c0e] border border-amber-500/30 rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-400 font-black text-xs flex items-center justify-center shrink-0 border border-amber-500/30">
                        1
                      </span>
                      <div className="min-w-0">
                        <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 block">
                          Чемпион
                        </span>
                        <span className="text-sm font-black text-white truncate block">
                          {s1.display_name}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      {cash1 > 0 && (
                        <span className="text-xs sm:text-sm font-black font-mono text-amber-400 block">
                          {formatCurrency(cash1)}
                        </span>
                      )}
                      {p1?.bonus > 0 && (
                        <span className="text-[10px] font-bold text-orange-400 block">
                          +{p1.bonus} Б
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* 2nd Place */}
                {s2 && (
                  <div className="bg-[#0c0c0e] border border-slate-400/20 rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-xl bg-slate-400/15 text-slate-300 font-black text-xs flex items-center justify-center shrink-0 border border-slate-400/30">
                        2
                      </span>
                      <div className="min-w-0">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-300 block">
                          2-е место
                        </span>
                        <span className="text-sm font-black text-white truncate block">
                          {s2.display_name}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      {cash2 > 0 && (
                        <span className="text-xs sm:text-sm font-black font-mono text-white block">
                          {formatCurrency(cash2)}
                        </span>
                      )}
                      {p2?.bonus > 0 && (
                        <span className="text-[10px] font-bold text-orange-400 block">
                          +{p2.bonus} Б
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* 3rd Place */}
                {s3 && (
                  <div className="bg-[#0c0c0e] border border-amber-700/20 rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-xl bg-amber-700/15 text-amber-500 font-black text-xs flex items-center justify-center shrink-0 border border-amber-700/30">
                        3
                      </span>
                      <div className="min-w-0">
                        <span className="text-[10px] font-black uppercase tracking-wider text-amber-500 block">
                          3-е место
                        </span>
                        <span className="text-sm font-black text-white truncate block">
                          {s3.display_name}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      {cash3 > 0 && (
                        <span className="text-xs sm:text-sm font-black font-mono text-white block">
                          {formatCurrency(cash3)}
                        </span>
                      )}
                      {p3?.bonus > 0 && (
                        <span className="text-[10px] font-bold text-orange-400 block">
                          +{p3.bonus} Б
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Inner Tab Navigation */}
        <div className="w-full overflow-x-auto scrollbar-none border-b border-white/[0.08] pb-px">
          <nav className="flex items-center gap-6 sm:gap-8">
            {[
              { id: "bracket", label: "Сетка и матчи" },
              { id: "competitors", label: `Участники (${competitors.length})` },
              { id: "prizes", label: "Призы и правила" },
            ].map((tab) => {
              const isSelected = detailTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setDetailTab(tab.id as any);
                    updateUrlQuery({ detailTab: tab.id });
                  }}
                  className={cn(
                    "relative pb-3 pt-1 text-xs sm:text-sm font-black uppercase tracking-wider transition-colors shrink-0 whitespace-nowrap cursor-pointer",
                    isSelected
                      ? "text-[#f5a623]"
                      : "text-[#6c727f] hover:text-white"
                  )}
                >
                  <span>{tab.label}</span>
                  {isSelected && (
                    <motion.div
                      layoutId="tournament-detail-subtab-underline"
                      className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#f5a623] rounded-full shadow-[0_0_8px_rgba(245,166,35,0.4)]"
                      transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* TAB CONTENTS */}
        <div className="space-y-8">
          {/* TAB 1: BRACKET & MATCHES */}
          {detailTab === "bracket" && (
            <div className="space-y-10">
              {/* Group Stage tables if tournament has groups */}
              {hasGroupMatches && (
                <TournamentGroupStage
                  tournament={activeTournament}
                  matches={matches}
                  competitors={competitors}
                  currentPlayer={player}
                  userTeams={teams}
                  clubId={clubId}
                />
              )}

              {/* Playoff Bracket */}
              <TournamentBracket
                tournament={activeTournament}
                matches={matches}
                competitors={competitors}
                currentPlayer={player}
                userTeams={teams}
                clubId={clubId}
                onSelectPlayer={onSelectPlayer}
              />
            </div>
          )}

          {/* TAB 2: COMPETITORS LIST */}
          {detailTab === "competitors" && (
            <TournamentCompetitorsList
              tournament={activeTournament}
              competitors={competitors}
              currentPlayer={player}
              userTeams={teams}
              onSelectPlayer={onSelectPlayer}
            />
          )}

          {/* TAB 3: PRIZES & RULES */}
          {detailTab === "prizes" && (
            <TournamentPrizePodium
              tournament={activeTournament}
              competitors={competitors}
              matches={matches}
            />
          )}
        </div>

        {/* REGISTRATION DRAWER (if in REGISTRATION mode) */}
        {activeTournament.status === "REGISTRATION" && (
          <div className="bg-[#0c0c0e]/95 border border-white/5 rounded-2xl sm:rounded-[2.5rem] p-4 sm:p-8 space-y-4 sm:space-y-6 shadow-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-black uppercase italic tracking-tight text-white">
                  Регистрация на турнир
                </h3>
                <p className="text-[11px] sm:text-xs text-gray-400 mt-0.5 sm:mt-1">
                  Подтвердите заявку на участие в турнире.
                </p>
              </div>
              <span className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20 self-start sm:self-center">
                Слоты: {competitors.length} / {activeTournament.config?.maxParticipants || "16"}
              </span>
            </div>

            {isRegistered ? (
              <div className="p-5 rounded-3xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <div>
                  <span className="font-black uppercase block">Вы уже зарегистрированы на этот турнир!</span>
                  <span className="text-gray-300 font-medium text-[11px]">
                    Ваша заявка: <strong>{userCompetitor?.display_name}</strong> (Статус:{" "}
                    {userCompetitor?.payment_status === "PAID"
                      ? "Подтвержден"
                      : userCompetitor?.payment_status === "RESERVE"
                      ? "Резерв"
                      : "Ожидает подтверждения на ресепшене"}
                    ).
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-4 pt-2 border-t border-white/5">
                {isTeamFormat && (() => {
                  const tourneyDiscipline = (activeTournament.discipline || "cs2").toLowerCase();
                  const discName = tourneyDiscipline === "dota2" ? "Dota 2" : "CS2";
                  const eligibleTeams = teams.filter(
                    (t) =>
                      (t.isCaptain || t.captainPhone === player?.phoneNumber || t.captainPhone === player?.phone_number) &&
                      (t.discipline || "cs2").toLowerCase() === tourneyDiscipline
                  );
                  return (
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase tracking-widest text-neutral-400 block">
                        Выберите команду {discName} {activeTournament.type === "2vs2" ? "(Формат 2x2)" : "(Формат 5x5)"}
                      </label>
                      {eligibleTeams.length === 0 ? (
                        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-400 font-bold">
                          У вас нет команды по дисциплине {discName}, в которой вы являетесь капитаном. Создайте команду по {discName} во вкладке «Моя команда», чтобы зарегистрироваться на этот турнир.
                        </div>
                      ) : (
                        <select
                          value={
                            selectedRegTeamId && eligibleTeams.some((t) => String(t.id) === String(selectedRegTeamId))
                              ? selectedRegTeamId
                              : eligibleTeams[0]?.id || ""
                          }
                          onChange={(e) => setSelectedRegTeamId(e.target.value)}
                          className="w-full bg-[#141416] border border-white/10 rounded-2xl px-4 py-3.5 text-xs text-white focus:outline-none focus:border-[#f5a623] font-bold"
                        >
                          {eligibleTeams.map((t) => (
                            <option key={t.id} value={t.id} className="bg-[#141416] text-white">
                              [{discName} • {t.formatType === "2vs2" ? "2x2" : "5x5"}] {t.name} (Состав: {t.members?.length || 0} игроков)
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })()}

                <label className="flex items-start gap-3 cursor-pointer group">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-1 accent-orange-500 w-4 h-4"
                  />
                  <span className="text-xs text-gray-400 group-hover:text-white transition-colors">
                    Я согласен с правилами турнира и готов внести взнос (если применимо) перед началом игр на ресепшене клуба.
                  </span>
                </label>

                <button
                  disabled={!consentChecked || registering}
                  onClick={() => handleRegister(activeTournament.id)}
                  className="w-full bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white py-5 rounded-3xl font-black uppercase italic text-lg shadow-lg shadow-orange-500/20 transition-all active:scale-[0.98]"
                >
                  {registering ? "Регистрация..." : "Подтвердить участие в турнире"}
                </button>
              </div>
            )}
          </div>
        )}

        <TournamentNotificationModal
          data={modalNotification}
          onClose={() => setModalNotification(null)}
        />
      </div>
    );
  }

  // 2. TOURNAMENTS FEED LIST
  const filteredTournaments = tournaments.filter((t) => {
    if (t.status === "DRAFT") return false;
    if (onlyMyTournaments && !t.is_joined) return false;
    if (disciplineFilter !== "all" && t.discipline !== disciplineFilter) return false;

    const isFinished = isStatusFinished(t.status);
    if (timelineFilter === "upcoming") {
      return !isFinished;
    }
    if (timelineFilter === "finished") {
      return isFinished;
    }
    return true;
  });

  // Normal sorting logic:
  // - Upcoming: LIVE matches first, then chronological ASC (soonest first)
  // - Finished: reverse-chronological DESC (most recently finished first)
  // - All: upcoming first (ASC), then finished (DESC)
  const sortedTournaments = [...filteredTournaments].sort((a, b) => {
    const aActive = isStatusActive(a.status);
    const bActive = isStatusActive(b.status);

    if (timelineFilter !== "finished") {
      if (aActive && !bActive) return -1;
      if (!aActive && bActive) return 1;
    }

    const aTime = a.starts_at ? new Date(a.starts_at).getTime() : a.created_at ? new Date(a.created_at).getTime() : 0;
    const bTime = b.starts_at ? new Date(b.starts_at).getTime() : b.created_at ? new Date(b.created_at).getTime() : 0;

    if (timelineFilter === "finished") {
      return bTime - aTime;
    } else if (timelineFilter === "upcoming") {
      if (!aTime && bTime) return 1;
      if (aTime && !bTime) return -1;
      return aTime - bTime;
    } else {
      const aFin = isStatusFinished(a.status);
      const bFin = isStatusFinished(b.status);
      if (!aFin && bFin) return -1;
      if (aFin && !bFin) return 1;
      if (!aFin && !bFin) return aTime - bTime;
      return bTime - aTime;
    }
  });

  const grouped: Record<string, any[]> = {};
  sortedTournaments.forEach((t) => {
    const dateKey = t.starts_at
      ? new Date(t.starts_at).toISOString().split("T")[0]
      : t.created_at
      ? new Date(t.created_at).toISOString().split("T")[0]
      : "no-date";
    if (!grouped[dateKey]) grouped[dateKey] = [];
    grouped[dateKey].push(t);
  });

  const sortedDateKeys = Object.keys(grouped).sort((a, b) => {
    if (a === "no-date") return 1;
    if (b === "no-date") return -1;
    const timeA = new Date(a).getTime();
    const timeB = new Date(b).getTime();
    if (timelineFilter === "finished") {
      return timeB - timeA;
    }
    return timeA - timeB;
  });

  const formatDateGroup = (dateStr: string) => {
    if (dateStr === "no-date") return "Без даты";
    const [year, month, day] = dateStr.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    const isSameDay = (d1: Date, d2: Date) =>
      d1.getFullYear() === d2.getFullYear() && d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate();

    const formatted = date.toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
    if (isSameDay(date, today)) return `Сегодня, ${formatted}`;
    if (isSameDay(date, tomorrow)) return `Завтра, ${formatted}`;
    if (isSameDay(date, yesterday)) return `Вчера, ${formatted}`;
    return date.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
  };

  return (
    <div className="mt-8 space-y-6">
      {/* Clean Single-Row Filter Bar (No capsules, pure typography) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-white/[0.08] text-xs font-black uppercase tracking-wider">
        {/* Left: Section switch (Предстоящие / Прошедшие / Все) */}
        <div className="flex items-center gap-6 sm:gap-8">
          <button
            onClick={() => setTimelineFilter("upcoming")}
            className={cn(
              "relative pb-2 pt-1 transition-colors cursor-pointer flex items-center gap-2",
              timelineFilter === "upcoming"
                ? "text-[#f5a623]"
                : "text-neutral-500 hover:text-white"
            )}
          >
            <span>Предстоящие</span>
            {upcomingCount > 0 && (
              <span
                className={cn(
                  "text-[10px] px-1.5 py-0.5 rounded font-mono font-bold leading-none",
                  timelineFilter === "upcoming"
                    ? "bg-[#f5a623]/20 text-[#f5a623]"
                    : "bg-white/5 text-neutral-500"
                )}
              >
                {upcomingCount}
              </span>
            )}
            {timelineFilter === "upcoming" && (
              <motion.div
                layoutId="timeline-subtab-underline"
                className="absolute -bottom-3 left-0 right-0 h-[2.5px] bg-[#f5a623] rounded-full shadow-[0_0_8px_rgba(245,166,35,0.4)]"
                transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
              />
            )}
          </button>

          <button
            onClick={() => setTimelineFilter("finished")}
            className={cn(
              "relative pb-2 pt-1 transition-colors cursor-pointer flex items-center gap-2",
              timelineFilter === "finished"
                ? "text-[#f5a623]"
                : "text-neutral-500 hover:text-white"
            )}
          >
            <span>Прошедшие</span>
            {finishedCount > 0 && (
              <span
                className={cn(
                  "text-[10px] px-1.5 py-0.5 rounded font-mono font-bold leading-none",
                  timelineFilter === "finished"
                    ? "bg-[#f5a623]/20 text-[#f5a623]"
                    : "bg-white/5 text-neutral-500"
                )}
              >
                {finishedCount}
              </span>
            )}
            {timelineFilter === "finished" && (
              <motion.div
                layoutId="timeline-subtab-underline"
                className="absolute -bottom-3 left-0 right-0 h-[2.5px] bg-[#f5a623] rounded-full shadow-[0_0_8px_rgba(245,166,35,0.4)]"
                transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
              />
            )}
          </button>

          <button
            onClick={() => setTimelineFilter("all")}
            className={cn(
              "relative pb-2 pt-1 transition-colors cursor-pointer",
              timelineFilter === "all"
                ? "text-[#f5a623]"
                : "text-neutral-500 hover:text-white"
            )}
          >
            <span>Все</span>
            {timelineFilter === "all" && (
              <motion.div
                layoutId="timeline-subtab-underline"
                className="absolute -bottom-3 left-0 right-0 h-[2.5px] bg-[#f5a623] rounded-full shadow-[0_0_8px_rgba(245,166,35,0.4)]"
                transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
              />
            )}
          </button>
        </div>

        {/* Right: Disciplines + My Tournaments */}
        <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto scrollbar-none py-1">
          <div className="flex items-center gap-3 sm:gap-5">
            {[
              { id: "all", label: "Все игры" },
              { id: "cs2", label: "CS2" },
              { id: "dota2", label: "Dota 2" },
              { id: "fifa", label: "FIFA" },
              { id: "ufc", label: "UFC" },
            ].map((disp) => {
              const isSelected = disciplineFilter === disp.id;
              return (
                <button
                  key={disp.id}
                  onClick={() => setDisciplineFilter(disp.id as any)}
                  className={cn(
                    "transition-colors cursor-pointer shrink-0 whitespace-nowrap text-[11px] font-bold tracking-wider",
                    isSelected
                      ? "text-[#f5a623]"
                      : "text-neutral-500 hover:text-white"
                  )}
                >
                  {disp.label}
                </button>
              );
            })}
          </div>

          <span className="w-px h-3.5 bg-white/10 shrink-0 hidden sm:block" />

          {/* Only My Tournaments */}
          <button
            type="button"
            onClick={() => setOnlyMyTournaments(!onlyMyTournaments)}
            className={cn(
              "flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap text-[11px] font-bold tracking-wider",
              onlyMyTournaments
                ? "text-[#f5a623]"
                : "text-neutral-500 hover:text-white"
            )}
          >
            <span
              className={cn(
                "w-1.5 h-1.5 rounded-full transition-colors",
                onlyMyTournaments
                  ? "bg-[#f5a623] shadow-[0_0_6px_rgba(245,166,35,0.8)]"
                  : "bg-neutral-600"
              )}
            />
            <span>Мои</span>
          </button>
        </div>
      </div>

      {/* Grid Timeline */}
      {filteredTournaments.length === 0 ? (
        <div className="py-20 text-center space-y-3">
          <p className="text-neutral-400 text-sm font-bold uppercase tracking-wider">
            {timelineFilter === "upcoming"
              ? "Нет предстоящих турниров"
              : timelineFilter === "finished"
              ? "Нет прошедших турниров"
              : "Турниры не найдены"}
          </p>
          {timelineFilter === "upcoming" && finishedCount > 0 && (
            <button
              onClick={() => setTimelineFilter("finished")}
              className="text-xs text-[#f5a623] hover:underline font-bold uppercase tracking-wider cursor-pointer transition-colors"
            >
              Смотреть прошедшие турниры ({finishedCount}) →
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {sortedDateKeys.map((dateKey) => {
            const groupTournaments = grouped[dateKey];
            return (
              <div key={dateKey} className="space-y-3">
                {/* Date header with clean line divider */}
                <div className="flex items-center gap-3 pt-2">
                  <span className="text-xs font-black uppercase tracking-wider text-white">
                    {formatDateGroup(dateKey)}
                  </span>
                  <span className="text-[10px] text-neutral-500 font-bold">
                    ({groupTournaments.length})
                  </span>
                  <div className="flex-1 h-px bg-white/[0.06]" />
                </div>

                <div className="space-y-3">
                  {groupTournaments.map((t) => {
                    const maxParticipants = t.config?.maxParticipants ? parseInt(t.config.maxParticipants) : 16;
                    const slotsPercent = Math.min(100, Math.round(((t.competitors_count || 0) / maxParticipants) * 100));

                    return (
                      <motion.div
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        key={t.id}
                        onClick={() => {
                          updateUrlQuery({ tournamentId: String(t.id) });
                          fetchTournamentDetails(t.id);
                        }}
                        className="bg-[#0e0e11] border border-white/[0.06] hover:border-white/15 rounded-2xl p-4 sm:p-5 cursor-pointer hover:bg-white/[0.02] transition-all group flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between"
                      >
                        {/* Game info */}
                        <div className="min-w-0 flex-1 md:flex-1 md:basis-0">
                          <h3 className="text-sm sm:text-base font-black uppercase tracking-tight text-white group-hover:text-[#f5a623] transition-colors mb-1 truncate">
                            {t.name}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-400">
                            <span className="font-black text-[#f5a623]">
                              {t.discipline === "dota2" ? "DOTA 2" : (t.discipline || "CS2").toUpperCase()}
                            </span>
                            <span className="text-neutral-600">•</span>
                            <span>{formatTypeLabel(t.type)}</span>
                            {t.starts_at && (
                              <>
                                <span className="text-neutral-600">•</span>
                                <span className="font-medium text-neutral-400">
                                  СТАРТ: {new Date(t.starts_at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Slots */}
                        <div className="flex flex-col gap-1.5 w-full md:w-44 md:items-center justify-center shrink-0">
                          <div className="flex justify-between items-center text-[10px] font-black uppercase tracking-wider text-neutral-400 w-full">
                            <span>Слоты</span>
                            <span className="text-white font-mono font-bold">
                              {t.competitors_count || 0} / {maxParticipants}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-black/40 rounded-full overflow-hidden border border-white/5">
                            <div
                              className="h-full rounded-full bg-[#f5a623] transition-all duration-500"
                              style={{ width: `${slotsPercent}%` }}
                            />
                          </div>
                        </div>

                        {/* Status & Entry Fee */}
                        <div className="flex items-center justify-between md:justify-end gap-6 md:flex-1 md:basis-0 shrink-0">
                          <div>
                            <span className="text-[10px] font-black uppercase tracking-widest text-neutral-500 block mb-0.5">
                              Взнос
                            </span>
                            <span className="text-sm font-black text-white block leading-none">
                              {t.entry_fee > 0 ? formatCurrency(t.entry_fee) : "Бесплатно"}
                            </span>
                          </div>

                          <div className="flex flex-col items-end shrink-0">
                            {isStatusActive(t.status) ? (
                              <span className="text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-lg border bg-rose-500/10 text-rose-400 border-rose-500/20">
                                ● LIVE
                              </span>
                            ) : (
                              <span
                                className={cn(
                                  "text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-lg border",
                                  isStatusRegistration(t.status)
                                    ? "bg-[#f5a623]/10 text-[#f5a623] border-[#f5a623]/25"
                                    : "bg-white/[0.03] text-neutral-500 border-white/[0.06]"
                                )}
                              >
                                {isStatusRegistration(t.status) ? "Регистрация" : "Завершен"}
                              </span>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <TournamentNotificationModal
        data={modalNotification}
        onClose={() => setModalNotification(null)}
      />
    </div>
  );
}
