"use client";

import React, { useEffect, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { parseDotaRank } from "@/lib/dota-service";
import {
  TournamentNotificationModal,
  TournamentNotificationData,
} from "./TournamentNotificationModal";

interface TournamentProfileTabProps {
  currentPlayer: any;
  targetPlayerId?: string | null;
  onResetToSelf?: () => void;
  onRefreshPlayer?: () => void;
}

export function TournamentProfileTab({
  currentPlayer,
  targetPlayerId,
  onResetToSelf,
  onRefreshPlayer,
}: TournamentProfileTabProps) {
  const activeId = targetPlayerId || currentPlayer?.id;

  const [loading, setLoading] = useState(false);
  const [profileData, setProfileData] = useState<any>(null);
  const [isSelf, setIsSelf] = useState(false);

  // Copy states
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSteamId, setCopiedSteamId] = useState(false);

  // Modal Notification state
  const [modalNotification, setModalNotification] = useState<TournamentNotificationData | null>(null);

  // Edit Modal states
  const [showEditModal, setShowEditModal] = useState(false);
  const [editNickname, setEditNickname] = useState("");
  const [editAvatarUrl, setEditAvatarUrl] = useState("");
  const [editLftStatus, setEditLftStatus] = useState("none");
  const [editSteamLink, setEditSteamLink] = useState("");
  const [editFaceitLink, setEditFaceitLink] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [syncingFaceit, setSyncingFaceit] = useState(false);
  const [syncingDota, setSyncingDota] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Invite Modal states
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [selectedInviteTeamId, setSelectedInviteTeamId] = useState<number | null>(null);
  const [sendingInvite, setSendingInvite] = useState(false);

  const fetchProfile = async (idToFetch: string) => {
    if (!idToFetch) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/promo/player/${idToFetch}/public`);
      if (res.ok) {
        const data = await res.json();
        setProfileData(data);
        setIsSelf(Boolean(data.isSelf));

        if (data.player) {
          setEditNickname(data.player.nickname || "");
          setEditAvatarUrl(data.player.avatarUrl || "");
          setEditLftStatus(data.player.lftStatus || "none");
          setEditSteamLink(data.player.steamLink || "");
          setEditFaceitLink(data.player.faceitLink || "");
        }
      }
    } catch (err) {
      console.error("Failed to load tournament profile:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeId) {
      fetchProfile(activeId);
    }
  }, [activeId]);

  const handleCopyProfileLink = () => {
    if (typeof window === "undefined" || !activeId) return;
    const url = `${window.location.origin}/promo/player/${activeId}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  const handleCopySteamId = (id: string) => {
    navigator.clipboard.writeText(id).then(() => {
      setCopiedSteamId(true);
      setTimeout(() => setCopiedSteamId(false), 2000);
    });
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingAvatar(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (res.ok && data.url) {
        setEditAvatarUrl(data.url);
      } else {
        setModalNotification({
          type: "error",
          title: "Ошибка загрузки",
          message: data.error || "Ошибка при загрузке фото.",
          actionText: "Закрыть",
        });
      }
    } catch (err) {
      console.error("Avatar upload error:", err);
      setModalNotification({
        type: "error",
        title: "Ошибка загрузки",
        message: "Не удалось загрузить фото.",
        actionText: "Закрыть",
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleOpenEditModal = () => {
    if (profileData?.player) {
      setEditNickname(profileData.player.nickname || "");
      setEditAvatarUrl(profileData.player.avatarUrl || "");
      setEditLftStatus(profileData.player.lftStatus || "none");
      setEditSteamLink(profileData.player.steamLink || "");
      setEditFaceitLink(profileData.player.faceitLink || "");
    }
    setShowEditModal(true);
  };

  const handleDeleteAvatar = async () => {
    setEditAvatarUrl("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    try {
      const res = await fetch("/api/promo/player/tournament-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deleteAvatar: true,
          avatarUrl: null,
        }),
      });
      if (res.ok) {
        if (activeId) await fetchProfile(activeId);
        if (onRefreshPlayer) onRefreshPlayer();
      }
    } catch (err) {
      console.error("Failed to delete avatar:", err);
    }
  };

  const handleSaveProfile = async (syncFaceit = false, syncDota = false) => {
    setSavingProfile(true);
    if (syncFaceit) setSyncingFaceit(true);
    if (syncDota) setSyncingDota(true);

    try {
      const res = await fetch("/api/promo/player/tournament-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: editNickname || null,
          avatarUrl: editAvatarUrl || null,
          deleteAvatar: !editAvatarUrl,
          lftStatus: editLftStatus,
          steamLink: editSteamLink,
          faceitLink: editFaceitLink,
          syncFaceitNow: syncFaceit,
          syncDotaNow: syncDota,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        if (activeId) await fetchProfile(activeId);
        if (onRefreshPlayer) onRefreshPlayer();
        if (!syncFaceit && !syncDota) {
          setShowEditModal(false);
          setModalNotification({
            type: "success",
            title: "Профиль обновлен",
            message: "Ваш турнирный профиль успешно сохранен!",
            actionText: "Отлично",
          });
        } else if (syncFaceit) {
          setModalNotification({
            type: "success",
            title: "Faceit синхронизирован",
            message: data.faceitSynced
              ? "Статистика Faceit (ELO, K/D, победы) успешно обновлена!"
              : "Данные Faceit сохранены.",
            actionText: "Отлично",
          });
        } else if (syncDota) {
          setModalNotification({
            type: "success",
            title: "Dota 2 синхронизирована",
            message: data.dotaSynced
              ? "Статистика Dota 2 (MMR, ранг, сигнатурные герои) успешно обновлена через OpenDota!"
              : "Данные Dota 2 сохранены.",
            actionText: "Отлично",
          });
        }
      } else {
        setModalNotification({
          type: "error",
          title: "Ошибка сохранения",
          message: data.error || "Ошибка сохранения турнирного профиля.",
          actionText: "Закрыть",
        });
      }
    } catch (err) {
      console.error("Save profile error:", err);
      setModalNotification({
        type: "error",
        title: "Ошибка сети",
        message: "Не удалось связаться с сервером.",
        actionText: "Закрыть",
      });
    } finally {
      setSavingProfile(false);
      setSyncingFaceit(false);
      setSyncingDota(false);
    }
  };

  const handleInvitePlayer = async () => {
    if (!selectedInviteTeamId || !profileData?.player) return;
    setSendingInvite(true);
    try {
      const res = await fetch("/api/promo/teams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "invite_player",
          teamId: selectedInviteTeamId,
          targetPlayerId: profileData.player.id,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setShowInviteModal(false);
        if (activeId) await fetchProfile(activeId);
        setModalNotification({
          type: "success",
          title: "Инвайт отправлен",
          message: data.message || `Приглашение в команду успешно отправлено игроку ${displayName}!`,
          actionText: "Отлично",
        });
      } else {
        setModalNotification({
          type: "error",
          title: "Ошибка",
          message: data.error || "Не удалось отправить приглашение игроку.",
          actionText: "Закрыть",
        });
      }
    } catch (err) {
      console.error("Invite error:", err);
      setModalNotification({
        type: "error",
        title: "Ошибка сети",
        message: "Ошибка отправки приглашения.",
        actionText: "Закрыть",
      });
    } finally {
      setSendingInvite(false);
    }
  };

  if (loading && !profileData) {
    return (
      <div className="py-24 text-center space-y-3">
        <p className="text-xs font-black uppercase tracking-widest text-gray-500 animate-pulse">
          Загрузка профиля...
        </p>
      </div>
    );
  }

  const p = profileData?.player || currentPlayer;
  const stats = profileData?.stats;
  const teams = profileData?.teams || [];
  const tournaments = profileData?.recentTournaments || [];
  const viewerCaptainedTeams: any[] = (profileData?.viewerCaptainedTeams || []).filter((t: any) => t.canInvite);

  const displayName = p?.nickname || p?.fullName || p?.full_name || "Игрок";
  const initials = displayName
    .split(" ")
    .map((n: string) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const getFaceitLevelColor = (lvl: number | null) => {
    if (!lvl) return "bg-gray-700 text-white border-gray-600";
    if (lvl === 10) return "bg-red-600 text-white border-red-500 shadow-[0_0_15px_rgba(220,38,38,0.3)]";
    if (lvl >= 8) return "bg-orange-500 text-white border-orange-400";
    if (lvl >= 4) return "bg-yellow-500 text-black border-yellow-400";
    if (lvl >= 2) return "bg-emerald-500 text-white border-emerald-400";
    return "bg-gray-500 text-white border-gray-400";
  };

  return (
    <div className="mt-8 space-y-6">
      {/* Return to own profile if viewing another player */}
      {!isSelf && onResetToSelf && (
        <div className="flex items-center justify-between bg-orange-500/10 border border-orange-500/20 p-4 rounded-2xl">
          <span className="text-xs text-orange-400 font-bold uppercase tracking-wider">
            Вы просматриваете профиль игрока {displayName}
          </span>
          <button
            onClick={onResetToSelf}
            className="text-[10px] font-black uppercase tracking-widest bg-orange-500 text-white px-3.5 py-1.5 rounded-xl hover:bg-orange-600 transition-colors"
          >
            ← Мой профиль
          </button>
        </div>
      )}

      {/* Hero Card */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-[#0c0c0e] border border-white/5 rounded-2xl sm:rounded-[2.5rem] p-4 sm:p-8 relative overflow-hidden shadow-2xl"
      >
        <div className="absolute top-0 right-0 w-80 h-80 bg-gradient-to-bl from-orange-500/10 via-amber-500/5 to-transparent rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 sm:gap-6">
          <div className="flex flex-row items-center sm:items-center gap-4 sm:gap-6">
            {/* Avatar (NO LVL BADGE) */}
            <div className="relative shrink-0">
              <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-2xl sm:rounded-3xl bg-black/60 border border-white/15 overflow-hidden flex items-center justify-center shadow-2xl relative group">
                {p?.avatarUrl ? (
                  <img src={p.avatarUrl} alt={displayName} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-2xl sm:text-3xl font-black uppercase italic tracking-tight text-orange-500 select-none">
                    {initials || "P"}
                  </span>
                )}

                {isSelf && (
                  <button
                    onClick={handleOpenEditModal}
                    className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[9px] font-black uppercase tracking-widest text-white text-center p-2"
                  >
                    Изменить
                  </button>
                )}
              </div>
            </div>

            {/* Info */}
            <div className="space-y-1.5 sm:space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl sm:text-3xl font-black uppercase text-white">
                  {displayName}
                </h2>
              </div>

              {/* Show real name if nickname is different */}
              {p?.nickname && p?.fullName && p.nickname !== p.fullName && (
                <span className="text-xs text-gray-400 font-bold uppercase tracking-wider block">
                  {p.fullName}
                </span>
              )}

              {/* LFT Status Badge */}
              <div className="flex items-center gap-2 flex-wrap pt-0.5">
                {p?.lftStatus === "lft" ? (
                  <span className="inline-flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    Ищу команду (LFT)
                  </span>
                ) : p?.lftStatus === "in_team" ? (
                  <span className="inline-flex items-center gap-1.5 bg-blue-500/10 border border-blue-500/20 text-blue-400 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider">
                    <span className="w-2 h-2 rounded-full bg-blue-500" />
                    В составе команды
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 bg-white/5 border border-white/10 text-gray-400 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider">
                    Не ищу команду
                  </span>
                )}

                {p?.clubName && (
                  <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider bg-white/5 px-2.5 py-1 rounded-full border border-white/5">
                    Клуб: {p.clubName}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 self-stretch sm:self-center">
            <button
              onClick={handleCopyProfileLink}
              className={cn(
                "flex-1 sm:flex-none text-[10px] font-black uppercase tracking-widest px-3.5 py-2.5 rounded-xl transition-all border flex items-center justify-center gap-1.5",
                copiedLink
                  ? "bg-emerald-500 text-white border-emerald-500"
                  : "bg-white/5 text-gray-400 border-white/10 hover:text-white hover:bg-white/10"
              )}
            >
              {copiedLink ? "✓ Скопировано" : "Поделиться"}
            </button>

            {isSelf ? (
              <button
                onClick={handleOpenEditModal}
                className="flex-1 sm:flex-none text-[10px] font-black uppercase tracking-widest px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white transition-colors shadow-lg shadow-orange-500/20"
              >
                Редактировать
              </button>
            ) : (
              viewerCaptainedTeams.length > 0 && (
                <button
                  onClick={() => {
                    setSelectedInviteTeamId(viewerCaptainedTeams[0].id);
                    setShowInviteModal(true);
                  }}
                  className="flex-1 sm:flex-none text-[10px] font-black uppercase tracking-widest px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white transition-colors shadow-lg shadow-emerald-500/20"
                >
                  + В команду
                </button>
              )
            )}
          </div>
        </div>
      </motion.div>

      {/* Esports Cards (Faceit, Dota 2 & Steam) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
        {/* Faceit Card */}
        <div className="bg-[#0c0c0e] border border-white/5 rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 shadow-xl">
          <div className="flex justify-between items-center border-b border-white/5 pb-3">
            <span className="text-xs font-black uppercase tracking-wider text-white">
              Faceit CS2
            </span>
            <div className="flex items-center gap-2.5">
              {isSelf && p?.faceitLink && (
                <button
                  type="button"
                  onClick={() => handleSaveProfile(true, false)}
                  disabled={syncingFaceit}
                  className="text-[10px] font-black uppercase tracking-wider text-orange-400 hover:text-orange-300 transition-colors disabled:opacity-50"
                >
                  {syncingFaceit ? "Загрузка..." : "↻ Обновить"}
                </button>
              )}
              <span
                className={cn(
                  "text-[10px] font-black uppercase tracking-wider",
                  p?.faceitLink
                    ? "text-emerald-400"
                    : "text-gray-500"
                )}
              >
                {p?.faceitLink ? "Привязан" : "Не привязан"}
              </span>
            </div>
          </div>

          {p?.faceitLink ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-black/40 p-4 rounded-2xl border border-white/5">
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "w-10 h-10 rounded-2xl border flex items-center justify-center font-black text-base shadow-md",
                      getFaceitLevelColor(p?.faceitLvl)
                    )}
                  >
                    {p?.faceitLvl || "—"}
                  </div>
                  <div>
                    <span className="text-[9px] font-black uppercase tracking-widest text-gray-400 block">
                      Faceit Уровень
                    </span>
                    <span className="text-sm font-black text-white uppercase italic">
                      {p?.faceitNickname || "Профиль"}
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[9px] font-black uppercase tracking-widest text-gray-400 block">
                    Faceit ELO
                  </span>
                  <span className="text-base font-black text-orange-500 italic">
                    {p?.faceitElo ? `${p.faceitElo} ELO` : "—"}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-white/5 p-2.5 rounded-xl border border-white/5">
                  <span className="text-[8px] font-black uppercase tracking-widest text-gray-500 block mb-0.5">
                    K/D Ratio
                  </span>
                  <span className="text-xs font-black text-white">
                    {p?.faceitKd ? p.faceitKd : "—"}
                  </span>
                </div>
                <div className="bg-white/5 p-2.5 rounded-xl border border-white/5">
                  <span className="text-[8px] font-black uppercase tracking-widest text-gray-500 block mb-0.5">
                    Winrate
                  </span>
                  <span className="text-xs font-black text-emerald-400">
                    {p?.faceitWinrate ? `${p.faceitWinrate}%` : "—"}
                  </span>
                </div>
                <div className="bg-white/5 p-2.5 rounded-xl border border-white/5">
                  <span className="text-[8px] font-black uppercase tracking-widest text-gray-500 block mb-0.5">
                    Матчи
                  </span>
                  <span className="text-xs font-black text-white">
                    {p?.faceitMatches ? p.faceitMatches : "—"}
                  </span>
                </div>
              </div>

              <a
                href={p?.faceitLink}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/20 text-orange-400 text-xs font-black uppercase tracking-widest py-3 rounded-2xl transition-colors"
              >
                Открыть Faceit профиль ↗
              </a>
            </div>
          ) : (
            <div className="space-y-3 py-2">
              <p className="text-xs text-gray-500 font-medium">Faceit профиль еще не привязан.</p>
              {isSelf && (
                <button
                  onClick={handleOpenEditModal}
                  className="text-xs font-bold uppercase tracking-wider text-orange-400 hover:text-orange-300"
                >
                  + Привязать Faceit
                </button>
              )}
            </div>
          )}
        </div>

        {/* Dota 2 Card */}
        <div className="bg-[#0c0c0e] border border-white/5 rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 shadow-xl">
          <div className="flex justify-between items-center border-b border-white/5 pb-3">
            <span className="text-xs font-black uppercase tracking-wider text-white">
              Dota 2
            </span>
            <div className="flex items-center gap-2.5">
              {isSelf && (p?.steamLink || p?.steamId) && (
                <button
                  type="button"
                  onClick={() => handleSaveProfile(false, true)}
                  disabled={syncingDota}
                  className="text-[10px] font-black uppercase tracking-wider text-red-400 hover:text-red-300 transition-colors disabled:opacity-50"
                >
                  {syncingDota ? "Загрузка..." : "↻ Обновить"}
                </button>
              )}
              <span
                className={cn(
                  "text-[10px] font-black uppercase tracking-wider",
                  (p?.steamLink || p?.steamId || p?.dotaRankTier || p?.dotaMmr)
                    ? "text-emerald-400"
                    : "text-gray-500"
                )}
              >
                {(p?.steamLink || p?.steamId || p?.dotaRankTier || p?.dotaMmr) ? "Привязан" : "Не привязан"}
              </span>
            </div>
          </div>

          {(p?.steamLink || p?.steamId || p?.dotaRankTier || p?.dotaMmr) ? (
            <div className="space-y-4">
              {(() => {
                const dotaRank = parseDotaRank(p?.dotaRankTier, p?.dotaLeaderboardRank);
                const dotaStats = typeof p?.dotaStats === "string" ? (() => { try { return JSON.parse(p.dotaStats); } catch { return null; } })() : p?.dotaStats;
                const dotabuffUrl = dotaStats?.dotabuffUrl || (p?.steamId ? `https://www.dotabuff.com/players/${p.steamId}` : null);
                const topHeroes = dotaStats?.topHeroes || [];

                return (
                  <>
                    <div className="flex items-center justify-between bg-black/40 p-4 rounded-2xl border border-white/5">
                      <div>
                        <span className="text-[9px] font-black uppercase tracking-widest text-gray-400 block">
                          Ранг Dota 2
                        </span>
                        <span
                          className="text-sm font-black uppercase italic"
                          style={{ color: dotaRank.color }}
                        >
                          {p?.dotaRankName || dotaRank.nameRu}
                        </span>
                      </div>

                      <div className="text-right">
                        <span className="text-[9px] font-black uppercase tracking-widest text-gray-400 block">
                          Рейтинг MMR
                        </span>
                        <span className="text-base font-black text-emerald-400 italic font-mono">
                          {p?.dotaMmr ? `${p.dotaMmr} MMR` : (p?.dotaRankTier ? "Калиброван" : "—")}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-center">
                      <div className="bg-white/5 p-2.5 rounded-xl border border-white/5">
                        <span className="text-[8px] font-black uppercase tracking-widest text-gray-500 block mb-0.5">
                          Процент побед
                        </span>
                        <span className="text-xs font-black text-emerald-400">
                          {p?.dotaWinrate ? `${p.dotaWinrate}%` : "—"}
                        </span>
                      </div>
                      <div className="bg-white/5 p-2.5 rounded-xl border border-white/5">
                        <span className="text-[8px] font-black uppercase tracking-widest text-gray-500 block mb-0.5">
                          Матчи
                        </span>
                        <span className="text-xs font-black text-white">
                          {p?.dotaMatches ? p.dotaMatches : "—"}
                        </span>
                      </div>
                    </div>

                    {topHeroes.length > 0 && (
                      <div className="space-y-2 pt-1 border-t border-white/5">
                        <span className="text-[9px] font-black uppercase tracking-widest text-gray-500 block">
                          Сигнатурные герои
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {topHeroes.slice(0, 3).map((h: any) => (
                            <div
                              key={h.heroId}
                              className="bg-white/[0.03] p-2 rounded-xl border border-white/5 flex flex-col items-center text-center"
                              title={`${h.heroNameRu || h.heroName}: ${h.games} игр, ${h.winrate}% побед`}
                            >
                              <img
                                src={h.iconUrl}
                                alt={h.heroNameRu || h.heroName}
                                className="w-10 h-7 rounded object-cover mb-1 border border-white/10"
                              />
                              <span className="text-[9px] font-bold text-gray-200 truncate w-full">
                                {h.heroNameRu || h.heroName}
                              </span>
                              <span className="text-[8px] font-black text-emerald-400">
                                {h.winrate}% WR
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {dotabuffUrl ? (
                      <a
                        href={dotabuffUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-1.5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-400 text-xs font-black uppercase tracking-widest py-3 rounded-2xl transition-colors"
                      >
                        Открыть Dotabuff ↗
                      </a>
                    ) : (
                      isSelf && (
                        <button
                          type="button"
                          onClick={() => handleSaveProfile(false, true)}
                          disabled={syncingDota}
                          className="w-full inline-flex items-center justify-center gap-1.5 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-400 text-xs font-black uppercase tracking-widest py-3 rounded-2xl transition-colors disabled:opacity-50"
                        >
                          {syncingDota ? "Синхронизация..." : "↻ Синхронизировать OpenDota"}
                        </button>
                      )
                    )}
                  </>
                );
              })()}
            </div>
          ) : (
            <div className="space-y-3 py-2">
              <p className="text-xs text-gray-500 font-medium">Steam профиль еще не привязан для синхронизации Dota 2.</p>
              {isSelf && (
                <button
                  onClick={handleOpenEditModal}
                  className="text-xs font-bold uppercase tracking-wider text-red-400 hover:text-red-300"
                >
                  + Привязать Steam
                </button>
              )}
            </div>
          )}
        </div>

        {/* Steam Card */}
        <div className="bg-[#0c0c0e] border border-white/5 rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 shadow-xl">
          <div className="flex justify-between items-center border-b border-white/5 pb-3">
            <span className="text-xs font-black uppercase tracking-wider text-white">
              Steam профиль
            </span>
            <span
              className={cn(
                "text-[10px] font-black uppercase tracking-wider",
                p?.steamLink
                  ? "text-emerald-400"
                  : "text-gray-500"
              )}
            >
              {p?.steamLink ? "Привязан" : "Не привязан"}
            </span>
          </div>

          {p?.steamLink ? (
            <div className="space-y-4">
              {p?.steamId && (
                <div className="flex items-center justify-between bg-black/40 p-4 rounded-2xl border border-white/5">
                  <div>
                    <span className="text-[8px] font-black uppercase tracking-widest text-gray-500 block">
                      SteamID64
                    </span>
                    <span className="text-xs font-mono font-bold text-gray-200">{p.steamId}</span>
                  </div>
                  <button
                    onClick={() => handleCopySteamId(p.steamId!)}
                    className="text-[9px] font-black uppercase tracking-widest px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 transition-colors"
                  >
                    {copiedSteamId ? "✓ Скопирован" : "Копировать"}
                  </button>
                </div>
              )}

              <a
                href={p?.steamLink}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/20 text-blue-400 text-xs font-black uppercase tracking-widest py-3 rounded-2xl transition-colors"
              >
                Открыть Steam ↗
              </a>
            </div>
          ) : (
            <div className="space-y-3 py-2">
              <p className="text-xs text-gray-500 font-medium">Steam профиль еще не привязан.</p>
              {isSelf && (
                <button
                  onClick={handleOpenEditModal}
                  className="text-xs font-bold uppercase tracking-wider text-blue-400 hover:text-blue-300"
                >
                  + Привязать Steam
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Combat Stats Dashboard */}
      {stats && (
        <div className="bg-[#0c0c0e] border border-white/5 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-4 sm:space-y-6 shadow-xl">
          <div className="flex items-center justify-between border-b border-white/5 pb-3 sm:pb-4">
            <h3 className="text-xs sm:text-sm font-black uppercase italic tracking-tight text-white">
              Турнирный рейтинг и статистика матчей
            </h3>
          </div>

          {/* Trophies showcase if player has any placements */}
          {stats.trophies && (stats.trophies.first > 0 || stats.trophies.second > 0 || stats.trophies.third > 0) && (
            <div className="grid grid-cols-3 gap-2 sm:gap-3 bg-black/40 border border-white/5 p-3 sm:p-4 rounded-xl sm:rounded-2xl">
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center text-sm sm:text-lg shrink-0">
                  🏆
                </div>
                <div className="min-w-0">
                  <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-yellow-400 block truncate">1-е место</span>
                  <span className="text-sm sm:text-base font-black text-white">{stats.trophies.first}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-slate-400/10 border border-slate-400/20 flex items-center justify-center text-sm sm:text-lg shrink-0">
                  🥈
                </div>
                <div className="min-w-0">
                  <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-slate-300 block truncate">2-е место</span>
                  <span className="text-sm sm:text-base font-black text-white">{stats.trophies.second}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-amber-700/10 border border-amber-700/20 flex items-center justify-center text-sm sm:text-lg shrink-0">
                  🥉
                </div>
                <div className="min-w-0">
                  <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-amber-500 block truncate">3-е место</span>
                  <span className="text-sm sm:text-base font-black text-white">{stats.trophies.third}</span>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
            <div className="bg-white/5 border border-white/5 p-3 sm:p-4 rounded-xl sm:rounded-2xl">
              <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-gray-400 block mb-0.5 sm:mb-1">
                CS2 Рейтинг
              </span>
              <span className="text-lg sm:text-xl font-black text-orange-500 italic block">
                {stats.cs2Rating} ELO
              </span>
            </div>

            <div className="bg-white/5 border border-white/5 p-3 sm:p-4 rounded-xl sm:rounded-2xl">
              <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-gray-400 block mb-0.5 sm:mb-1">
                Сыграно матчей
              </span>
              <span className="text-lg sm:text-xl font-black text-white block">
                {stats.matchesCount}
                {stats.wins > 0 && (
                  <span className="text-[10px] sm:text-xs text-emerald-400 font-bold ml-1.5">({stats.wins}W)</span>
                )}
              </span>
            </div>

            <div className="bg-white/5 border border-white/5 p-3 sm:p-4 rounded-xl sm:rounded-2xl">
              <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-gray-400 block mb-0.5 sm:mb-1">
                K/D Ratio
              </span>
              <span
                className={cn(
                  "text-lg sm:text-xl font-black block",
                  stats.kdRatio >= 1.0 ? "text-emerald-400" : "text-amber-400"
                )}
              >
                {stats.kdRatio}
              </span>
            </div>

            <div className="bg-white/5 border border-white/5 p-3 sm:p-4 rounded-xl sm:rounded-2xl">
              <span className="text-[8px] sm:text-[9px] font-black uppercase tracking-widest text-gray-400 block mb-0.5 sm:mb-1">
                Фраги / Хедшоты
              </span>
              <span className="text-lg sm:text-xl font-black text-white block">
                {stats.kills}{" "}
                <span className="text-[10px] sm:text-xs text-gray-500 font-bold">({stats.headshots} HS)</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Teams Section */}
      <div className="bg-[#0c0c0e] border border-white/5 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-3.5 sm:space-y-4 shadow-xl">
        <div className="flex items-center justify-between border-b border-white/5 pb-3 sm:pb-4">
          <h3 className="text-xs sm:text-sm font-black uppercase italic tracking-tight text-white">
            Команды игрока ({teams.length})
          </h3>
        </div>

        {teams.length === 0 ? (
          <div className="bg-black/30 border border-white/5 rounded-xl sm:rounded-2xl p-4 sm:p-6 text-center text-gray-500 text-xs font-medium">
            Игрок пока не состоит ни в одной зарегистрированной команде.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {teams.map((t: any) => (
              <div
                key={t.id}
                className="bg-white/5 border border-white/10 rounded-xl sm:rounded-2xl p-3.5 sm:p-4 flex items-center justify-between group hover:border-white/20 transition-all"
              >
                <div className="space-y-0.5 sm:space-y-1">
                  <div className="text-sm sm:text-base font-black uppercase tracking-tight text-white group-hover:text-orange-400 transition-colors">
                    {t.name}
                  </div>
                  <div className="text-[9px] sm:text-[10px] text-gray-400 font-bold uppercase tracking-wider">
                    Состав: {t.membersCount} участников
                  </div>
                </div>

                <span
                  className={cn(
                    "text-[8px] sm:text-[9px] font-black uppercase tracking-wider px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full border",
                    t.isCaptain
                      ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
                      : "bg-white/5 text-gray-400 border-white/10"
                  )}
                >
                  {t.isCaptain ? "Капитан" : "Игрок"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tournaments History */}
      <div className="bg-[#0c0c0e] border border-white/5 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-3.5 sm:space-y-4 shadow-xl">
        <div className="flex items-center justify-between border-b border-white/5 pb-3 sm:pb-4">
          <div className="flex items-center gap-2">
            <h3 className="text-xs sm:text-sm font-black uppercase italic tracking-tight text-white">
              История турниров
            </h3>
            <span className="text-[9px] sm:text-[10px] font-black text-orange-400 uppercase px-2 sm:px-2.5 py-0.5 rounded-full bg-orange-500/10 border border-orange-500/20">
              {tournaments.length}
            </span>
          </div>
        </div>

        {tournaments.length === 0 ? (
          <div className="bg-black/30 border border-white/5 rounded-xl sm:rounded-2xl p-4 sm:p-6 text-center text-gray-500 text-xs font-medium">
            Игрок еще не участвовал в турнирах.
          </div>
        ) : (
          <div className="space-y-2.5 sm:space-y-3">
            {tournaments.map((t: any) => {
              const dateStr = t.createdAt
                ? new Date(t.createdAt).toLocaleDateString("ru-RU", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })
                : "";
              const activeClub = p?.clubId || "";

              return (
                <div
                  key={t.id}
                  className="bg-white/5 border border-white/10 hover:border-white/20 transition-all rounded-xl sm:rounded-2xl p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 group"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-base font-black uppercase tracking-tight text-white group-hover:text-orange-400 transition-colors truncate">
                        {t.title}
                      </span>

                      {/* Discipline / Type badge */}
                      <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/5 text-gray-400 border border-white/5">
                        {t.discipline?.toUpperCase() || "CS2"} • {t.type || "1v1"}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-gray-400 font-medium flex-wrap">
                      <span>{dateStr}</span>
                      {t.competitorName && (
                        <>
                          <span className="text-gray-600">•</span>
                          <span className="text-gray-300">Участник: <strong className="text-white">{t.competitorName}</strong></span>
                        </>
                      )}
                      {t.totalMatches > 0 && (
                        <>
                          <span className="text-gray-600">•</span>
                          <span className="text-emerald-400 font-bold">{t.wins} побед</span>
                          <span className="text-gray-500">/</span>
                          <span className="text-red-400 font-bold">{t.losses} поражений</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-center">
                    {/* Placement badge */}
                    {t.place === 1 ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider px-3.5 py-1.5 rounded-xl bg-yellow-500/15 border border-yellow-500/30 text-yellow-400 shadow-lg shadow-yellow-500/10">
                        🏆 1-е место (Чемпион)
                      </span>
                    ) : t.place === 2 ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider px-3.5 py-1.5 rounded-xl bg-slate-300/15 border border-slate-300/30 text-slate-200">
                        🥈 2-е место (Финалист)
                      </span>
                    ) : t.place === 3 ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider px-3.5 py-1.5 rounded-xl bg-amber-700/15 border border-amber-700/30 text-amber-400">
                        🥉 3-е место
                      </span>
                    ) : t.status === "FINISHED" ? (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-gray-400">
                        Завершен
                      </span>
                    ) : (
                      <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                        {t.status === "ACTIVE" ? "LIVE" : "Регистрация"}
                      </span>
                    )}

                    {/* Link to tournament bracket */}
                    <a
                      href={`/promo/tournaments?tournamentId=${t.id}&tab=bracket${activeClub ? `&clubId=${activeClub}` : ""}`}
                      className="px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-orange-500/30 text-xs font-bold text-gray-300 hover:text-white rounded-xl transition-all flex items-center gap-1 shrink-0"
                    >
                      <span>Сетка</span>
                      <span>↗</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Tournament Profile Modal */}
      <AnimatePresence>
        {showEditModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-[#0c0c0e] border border-white/10 rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-4 sm:space-y-6 shadow-2xl max-h-[92vh] overflow-y-auto"
            >
              <div className="flex justify-between items-center border-b border-white/5 pb-3 sm:pb-4">
                <h2 className="text-base sm:text-lg font-black uppercase italic tracking-tight text-white">
                  Редактировать турнирный профиль
                </h2>
                <button
                  onClick={() => setShowEditModal(false)}
                  className="text-gray-500 hover:text-white text-xs font-black uppercase tracking-widest px-2 py-1"
                >
                  ✕
                </button>
              </div>

              {/* Nickname Input */}
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block">
                  Игровой никнейм (Nickname)
                </label>
                <input
                  type="text"
                  placeholder="Например: s1mple, NiKo..."
                  value={editNickname}
                  onChange={(e) => setEditNickname(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-2xl px-4 py-3 text-xs text-white font-bold focus:outline-none focus:border-orange-500 transition-colors"
                />
              </div>

              {/* Avatar Upload */}
              <div className="space-y-3">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block">
                  Аватарка игрока
                </label>
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-black border border-white/10 overflow-hidden flex items-center justify-center shrink-0">
                    {editAvatarUrl ? (
                      <img src={editAvatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-lg font-black text-orange-500">{initials}</span>
                    )}
                  </div>

                  <div className="space-y-2 flex-1">
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleAvatarFileChange}
                      accept="image/*"
                      className="hidden"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingAvatar}
                        className="bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[10px] font-black uppercase tracking-widest px-4 py-2.5 rounded-xl transition-colors disabled:opacity-50"
                      >
                        {uploadingAvatar ? "Загрузка..." : "Загрузить фото"}
                      </button>
                      {editAvatarUrl && (
                        <button
                          type="button"
                          onClick={handleDeleteAvatar}
                          className="text-[10px] font-black uppercase tracking-widest text-red-400 hover:text-red-300 px-3 py-2.5 transition-colors"
                        >
                          Удалить
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* LFT Status Switcher */}
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block">
                  Статус поиска команды (LFT)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "lft", label: "Ищу команду" },
                    { id: "in_team", label: "В команде" },
                    { id: "none", label: "Не ищу" },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setEditLftStatus(st.id)}
                      className={cn(
                        "py-2.5 px-3 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all text-center",
                        editLftStatus === st.id
                          ? "bg-orange-500 text-white border-orange-500"
                          : "bg-white/5 text-gray-400 border-white/5 hover:text-white"
                      )}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Steam Link */}
              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block">
                  Steam профиль
                </label>
                <input
                  type="text"
                  placeholder="https://steamcommunity.com/id/... или 7656119..."
                  value={editSteamLink}
                  onChange={(e) => setEditSteamLink(e.target.value)}
                  className={cn(
                    "w-full bg-black/40 border rounded-2xl px-4 py-3 text-xs text-white focus:outline-none transition-colors",
                    (editSteamLink.includes("/my/") || editSteamLink.toLowerCase().endsWith("/my"))
                      ? "border-red-500/50 focus:border-red-500"
                      : "border-white/10 focus:border-orange-500"
                  )}
                />
                {(editSteamLink.includes("/my/") || editSteamLink.toLowerCase().endsWith("/my")) ? (
                  <p className="text-[10px] text-red-400 leading-relaxed bg-red-500/10 border border-red-500/20 p-2.5 rounded-xl">
                    ⚠️ Ссылка steamcommunity.com/my не подходит. Это общая ссылка, которая открывает профиль любого открывшего её человека. Укажите прямую ссылку на ваш профиль (например: https://steamcommunity.com/id/... или https://steamcommunity.com/profiles/7656119...)
                  </p>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[9px] text-gray-500 font-medium">
                      Укажите прямую ссылку на профиль или 17-значный SteamID64 (используется для серверов CS2 и статистики Dota 2).
                    </p>
                    {editSteamLink && (
                      <button
                        type="button"
                        onClick={() => handleSaveProfile(false, true)}
                        disabled={syncingDota}
                        className="text-[9px] font-black uppercase tracking-wider text-red-400 hover:text-red-300 transition-colors disabled:opacity-50 shrink-0"
                      >
                        {syncingDota ? "Синхронизация..." : "↻ Обновить Dota 2"}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Faceit Link Section (NO MANUAL STATS) */}
              <div className="space-y-3 bg-black/30 p-4 rounded-2xl border border-white/5">
                <div className="flex justify-between items-center">
                  <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block">
                    Faceit CS2 профиль
                  </label>
                  {editFaceitLink && (
                    <button
                      type="button"
                      onClick={() => handleSaveProfile(true, false)}
                      disabled={syncingFaceit}
                      className="text-[9px] font-black uppercase tracking-wider text-orange-400 hover:text-orange-300 transition-colors disabled:opacity-50"
                    >
                      {syncingFaceit ? "Синхронизация..." : "↻ Обновить по API"}
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="https://www.faceit.com/ru/players/..."
                  value={editFaceitLink}
                  onChange={(e) => setEditFaceitLink(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-2xl px-4 py-3 text-xs text-white focus:outline-none focus:border-orange-500 transition-colors"
                />
                <p className="text-[9px] text-gray-500 font-medium leading-relaxed">
                  Статистика ELO, LVL, K/D, процент побед и количество матчей загружаются автоматически через Faceit API.
                </p>
              </div>

              {/* Actions */}
              <div className="pt-4 border-t border-white/5 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="flex-1 bg-white/5 hover:bg-white/10 text-gray-300 font-black uppercase text-xs tracking-widest py-3.5 rounded-2xl transition-colors"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveProfile(false)}
                  disabled={savingProfile}
                  className="flex-1 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-black uppercase text-xs tracking-widest py-3.5 rounded-2xl transition-colors shadow-lg shadow-orange-500/20"
                >
                  {savingProfile ? "Сохранение..." : "Сохранить"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Captain Invite to Team Modal */}
      <AnimatePresence>
        {showInviteModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm bg-[#0c0c0e] border border-white/10 rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4 sm:space-y-6 shadow-2xl"
            >
              <div className="space-y-1">
                <h3 className="text-base font-black uppercase italic tracking-tight text-white">
                  Пригласить в команду
                </h3>
                <p className="text-xs text-gray-400">
                  Добавить игрока <strong className="text-white">{displayName}</strong> в состав вашей команды.
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-500 block">
                  Выберите вашу команду
                </label>
                <select
                  value={selectedInviteTeamId || ""}
                  onChange={(e) => setSelectedInviteTeamId(Number(e.target.value))}
                  className="w-full bg-black/40 border border-white/10 rounded-2xl px-4 py-3 text-xs text-white focus:outline-none focus:border-orange-500"
                >
                  {viewerCaptainedTeams.map((t: any) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.membersCount}/7 игроков)
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="flex-1 bg-white/5 hover:bg-white/10 text-gray-300 font-black uppercase text-xs tracking-widest py-3 rounded-xl transition-colors"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={handleInvitePlayer}
                  disabled={sendingInvite || !selectedInviteTeamId}
                  className="flex-1 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-black uppercase text-xs tracking-widest py-3 rounded-xl transition-colors shadow-lg shadow-emerald-500/20"
                >
                  {sendingInvite ? "Отправка..." : "Отправить инвайт"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <TournamentNotificationModal
        data={modalNotification}
        onClose={() => setModalNotification(null)}
      />
    </div>
  );
}
