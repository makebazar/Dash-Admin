"use client";

import React from "react";

interface TournamentsHeaderProps {
  player: any;
}

export function TournamentsHeader({ player }: TournamentsHeaderProps) {
  const eloDisplay = player?.faceit_elo || player?.elo_cs2;

  return (
    <header className="border-b border-white/5 bg-[#0c0c0e]/90 backdrop-blur-md sticky top-0 z-40">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 sm:py-4 flex flex-row justify-between items-center gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex flex-col min-w-0 pr-2">
            <div className="text-[9px] sm:text-[10px] font-black text-orange-500 uppercase tracking-widest leading-tight mb-0.5 truncate">
              {player?.clubName || "Клуб"}
            </div>
            <h1 className="text-base sm:text-lg font-black uppercase italic tracking-tight leading-snug truncate pr-1">
              Турниры
            </h1>
          </div>
        </div>

        {/* ELO & Balance Badges */}
        <div className="flex items-center gap-2.5 sm:gap-4 bg-white/5 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl sm:rounded-2xl border border-white/5 shrink-0">
          <div className="text-center">
            <span className="text-[7px] sm:text-[8px] font-black uppercase tracking-widest text-gray-400 block">
              CS2 ELO
            </span>
            <span className="text-xs sm:text-sm font-black text-white italic">
              {eloDisplay && eloDisplay !== 1000 ? `${eloDisplay}` : "--"}
            </span>
          </div>
          <div className="w-px h-5 sm:h-6 bg-white/10" />
          <div className="text-center">
            <span className="text-[7px] sm:text-[8px] font-black uppercase tracking-widest text-gray-400 block">
              Баланс
            </span>
            <span className="text-xs sm:text-sm font-black text-[#f5a623] italic">
              {player?.bonusBalance ? `${Math.floor(player.bonusBalance)} ₽` : "--"}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
