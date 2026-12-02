"use client";

import React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

interface LeaderboardTabProps {
  leaderboardDiscipline: string;
  setLeaderboardDiscipline: (disp: string) => void;
  leaderboard: any[];
  onSelectPlayer: (playerId: string, playerName: string) => void;
}

export function LeaderboardTab({
  leaderboardDiscipline,
  setLeaderboardDiscipline,
  leaderboard,
  onSelectPlayer,
}: LeaderboardTabProps) {
  const disciplines = [
    { id: "cs2", label: "CS2" },
    { id: "dota2", label: "Dota 2" },
    { id: "fifa", label: "FIFA" },
    { id: "ufc", label: "UFC" },
  ];

  return (
    <div className="mt-4 sm:mt-6 space-y-4 sm:space-y-6 animate-fadeIn">
      {/* Discipline selector */}
      <div className="border-b border-white/[0.08] pb-px">
        <nav className="flex items-center gap-6 sm:gap-8 overflow-x-auto scrollbar-none">
          {disciplines.map((disp) => {
            const isSelected = leaderboardDiscipline === disp.id;
            return (
              <button
                key={disp.id}
                onClick={() => setLeaderboardDiscipline(disp.id)}
                className={cn(
                  "relative pb-3 pt-1 text-xs sm:text-sm font-black uppercase tracking-wider transition-colors shrink-0 whitespace-nowrap cursor-pointer",
                  isSelected
                    ? "text-[#f5a623]"
                    : "text-[#6c727f] hover:text-white"
                )}
              >
                <span>{disp.label}</span>
                {isSelected && (
                  <motion.div
                    layoutId="leaderboard-tab-underline"
                    className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#f5a623] rounded-full shadow-[0_0_8px_rgba(245,166,35,0.4)]"
                    transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Leaderboard Table */}
      <div className="bg-[#0c0c0e] border border-white/5 rounded-2xl sm:rounded-[2.5rem] p-3 sm:p-8 overflow-x-auto shadow-xl">
        <table className="w-full text-left border-collapse min-w-[320px]">
          <thead>
            <tr className="border-b border-white/5 text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-gray-500">
              <th className="py-2.5 sm:py-4 px-2 sm:px-4">#</th>
              <th className="py-2.5 sm:py-4 px-2 sm:px-4">Игрок</th>
              <th className="py-2.5 sm:py-4 px-2 sm:px-4">Рейтинг</th>
              <th className="py-2.5 sm:py-4 px-2 sm:px-4 text-right">Игр</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 text-xs sm:text-sm">
            {leaderboard.map((user: any, idx: number) => (
              <tr key={user.id || idx} className="hover:bg-white/5 transition-colors group">
                <td className="py-2.5 sm:py-4 px-2 sm:px-4 font-black italic text-[#f5a623]">
                  #{idx + 1}
                </td>
                <td className="py-2.5 sm:py-4 px-2 sm:px-4 font-bold">
                  <button
                    onClick={() => onSelectPlayer(user.id, user.full_name)}
                    className="text-white hover:text-[#f5a623] transition-colors inline-flex items-center gap-1.5 text-left font-bold"
                  >
                    <span>{user.full_name}</span>
                    <span className="text-[10px] text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity">↗</span>
                  </button>
                </td>
                <td className="py-2.5 sm:py-4 px-2 sm:px-4 font-black italic text-[#f5a623] whitespace-nowrap">
                  {user.elo || 1000} ELO
                </td>
                <td className="py-2.5 sm:py-4 px-2 sm:px-4 text-right font-medium text-gray-400">
                  {user.matches_played || 0}
                </td>
              </tr>
            ))}
            {leaderboard.length === 0 && (
              <tr>
                <td colSpan={4} className="py-8 sm:py-12 text-center text-gray-500 text-xs">
                  Рейтинги пустые для этой дисциплины. Сыграйте первый турнирный матч!
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
