"use client";

import React from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

export type TournamentTabType = "feed" | "team" | "profile" | "leaderboard";

interface TournamentsNavTabsProps {
  activeTab: TournamentTabType;
  onSelectTab: (tab: TournamentTabType) => void;
  selectedPlayerName?: string | null;
}

export function TournamentsNavTabs({
  activeTab,
  onSelectTab,
  selectedPlayerName,
}: TournamentsNavTabsProps) {
  const tabs: Array<{ id: TournamentTabType; label: string }> = [
    { id: "feed", label: "Турниры" },
    { id: "team", label: "Моя Команда" },
    { id: "profile", label: "Профиль" },
    { id: "leaderboard", label: "Лидерборд" },
  ];

  return (
    <div className="w-full overflow-x-auto scrollbar-none border-b border-white/[0.08] pb-px">
      <nav className="flex items-center gap-6 sm:gap-9">
        {tabs.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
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
                  layoutId="dashfrag-tab-underline"
                  className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-[#f5a623] rounded-full shadow-[0_0_8px_rgba(245,166,35,0.4)]"
                  transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
                />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
