"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Ticket, Coins, Gift, RefreshCw } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface PromoHeaderProps {
  initialPlayer?: any;
  initialTickets?: number;
  title?: string;
  onPrizesClick?: () => void;
  showPrizes?: boolean;
}

export function PromoHeader({
  initialPlayer,
  initialTickets,
  title = "Игровая зона",
  onPrizesClick,
  showPrizes,
}: PromoHeaderProps) {
  const [player, setPlayer] = useState<any>(initialPlayer || null);
  const [tickets, setTickets] = useState<number>(initialTickets || 0);
  const [checkingAccruals, setCheckingAccruals] = useState(false);
  const [justAdded, setJustAdded] = useState<number>(0);

  const handleQuickCheck = async () => {
    if (checkingAccruals) return;
    setCheckingAccruals(true);
    try {
      const res = await fetch("/api/promo/player/check-accruals", { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.tickets === "number") setTickets(data.tickets);
        if (data.newTicketsForPlayer > 0) {
          setJustAdded(data.newTicketsForPlayer);
          setTimeout(() => setJustAdded(0), 3500);
        }
        window.dispatchEvent(new CustomEvent("promo-player-updated"));
      }
    } catch {
      // silent
    } finally {
      setCheckingAccruals(false);
    }
  };

  useEffect(() => {
    async function fetchPlayer() {
      try {
        const res = await fetch("/api/promo/player");
        if (res.status === 401) {
          fetch("http://localhost:3033/promo/logout", {
            method: "POST",
            mode: "no-cors",
          }).catch(() => {});
          return;
        }
        if (res.ok) {
          const data = await res.json();
          setPlayer(data.player);
          setTickets(data.tickets);

          // Keep local agent logged in across all /promo pages
          fetch("http://localhost:3033/status", { signal: AbortSignal.timeout(1000) })
            .then((r) => (r.ok ? r.json() : null))
            .then(async (agentData) => {
              if (
                agentData &&
                (!agentData.PromoLoggedIn ||
                  (data.player?.id &&
                    agentData.PromoPlayerId &&
                    String(data.player.id) !== String(agentData.PromoPlayerId)))
              ) {
                const cRes = await fetch("/api/promo/auth/cookies");
                if (cRes.ok) {
                  const cData = await cRes.json();
                  if (cData.cookies) {
                    const qs = encodeURIComponent(cData.cookies);
                    await fetch(`http://localhost:3033/promo/set-cookies?cookies=${qs}`, {
                      method: "POST",
                      mode: "no-cors",
                      body: JSON.stringify({ cookies: cData.cookies }),
                    });
                  }
                }
              }
            })
            .catch(() => {});
        }
      } catch (err) {
        console.error(err);
      }
    }

    if (initialPlayer) {
      setPlayer(initialPlayer);
      setTickets(initialTickets || 0);
    } else {
      fetchPlayer();
    }

    // Listen to window focus (return from background)
    const handleFocus = () => {
      fetchPlayer();
    };

    // Listen to custom update event
    const handleCustomUpdate = (event: Event) => {
      const customEv = event as CustomEvent;
      if (customEv.detail && customEv.detail.player) {
        setPlayer(customEv.detail.player);
        if (typeof customEv.detail.tickets !== "undefined") {
          setTickets(customEv.detail.tickets);
        }
      } else {
        fetchPlayer();
      }
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener("promo-player-updated", handleCustomUpdate);

    // Poll every 5 seconds to keep header fresh across PWA pages
    const interval = setInterval(fetchPlayer, 5000);

    return () => {
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("promo-player-updated", handleCustomUpdate);
      clearInterval(interval);
    };
  }, [initialPlayer, initialTickets]);

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-40 w-full bg-[#0a0a0a]/80 backdrop-blur-xl border-b border-white/5 px-3.5 sm:px-6 py-2.5 sm:py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex flex-col min-w-0 pr-2">
            <div className="text-[9px] sm:text-[10px] font-black text-orange-500 uppercase tracking-widest leading-tight mb-0.5 truncate">
              {player?.clubName || "Клуб"}
            </div>
            <h1 className="text-base sm:text-lg font-black uppercase italic tracking-tight leading-snug truncate pr-1">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">




            <div className="flex items-center bg-white/5 border border-white/10 rounded-xl sm:rounded-2xl relative">
              <Link
                href="/promo/accruals"
                className="px-2.5 sm:px-3.5 py-2 sm:py-2.5 flex items-center gap-1.5 sm:gap-2.5 hover:bg-white/10 rounded-l-xl sm:rounded-l-2xl transition-colors"
              >
                <Ticket className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-orange-500" />
                <span className="text-xs sm:text-sm font-black">{tickets}</span>
              </Link>
              <button
                type="button"
                onClick={handleQuickCheck}
                disabled={checkingAccruals}
                title="Проверить новые начисления"
                aria-label="Проверить новые начисления"
                className="px-2 sm:px-2.5 py-2 sm:py-2.5 border-l border-white/10 text-gray-400 hover:text-amber-400 hover:bg-white/10 rounded-r-xl sm:rounded-r-2xl transition-colors disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={cn("w-3 h-3 sm:w-3.5 sm:h-3.5", checkingAccruals && "animate-spin text-amber-400")} />
              </button>
              {justAdded > 0 && (
                <span className="absolute -top-2 -right-1 bg-emerald-500 text-black font-black text-[9px] px-1.5 py-0.5 rounded-full border border-black animate-bounce leading-none">
                  +{justAdded}
                </span>
              )}
            </div>

            <Link
              href="/promo/withdraw"
              className={cn(
                "bg-white/5 border border-white/10 rounded-xl sm:rounded-2xl px-2.5 sm:px-4 py-2 sm:py-2.5 flex items-center gap-1.5 sm:gap-3 hover:bg-white/10 transition-all relative",
                player?.activeBoostPercent > 0 && "border-yellow-500/50 bg-yellow-500/10 shadow-[0_0_15px_rgba(234,179,8,0.2)]"
              )}
            >
              <motion.div
                animate={player?.activeBoostPercent > 0 ? {
                  rotate: [0, -10, 10, -10, 10, -5, 5, 0],
                } : {}}
                transition={player?.activeBoostPercent > 0 ? {
                  repeat: Infinity,
                  repeatType: "reverse",
                  duration: 0.8,
                  repeatDelay: 2.5
                } : {}}
                className="flex items-center justify-center"
              >
                <Coins className={cn("w-3.5 h-3.5 sm:w-4 sm:h-4 text-yellow-500", player?.activeBoostPercent > 0 && "text-yellow-400")} />
              </motion.div>
              <span className={cn("text-xs sm:text-sm font-black", player?.activeBoostPercent > 0 && "text-yellow-400")}>
                {Math.floor(player?.bonusBalance || 0)}
              </span>
              {player?.activeBoostPercent > 0 && (
                <span className="absolute -top-1.5 -right-1.5 bg-yellow-500 text-black font-black text-[7px] px-1 rounded-full border border-black animate-pulse leading-tight">
                  +{player.activeBoostPercent}%
                </span>
              )}
            </Link>
          </div>
        </div>
      </header>
      {/* Spacer to prevent content overlap */}
      <div className="h-[54px] sm:h-[62px] shrink-0" />
    </>
  );
}
