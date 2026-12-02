"use client";

import React, { useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  CheckCircle2,
  Clock,
  Users,
  AlertCircle,
  ShieldCheck,
  X,
  Coins,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface TournamentNotificationData {
  type: "success" | "pending_payment" | "reserve" | "error" | "info";
  title: string;
  message: string;
  tournamentName?: string;
  entryFee?: number | string;
  actionText?: string;
}

interface TournamentNotificationModalProps {
  data: TournamentNotificationData | null;
  onClose: () => void;
  autoCloseMs?: number;
}

export function TournamentNotificationModal({
  data,
  onClose,
  autoCloseMs = 4500,
}: TournamentNotificationModalProps) {
  useEffect(() => {
    if (!data) return;
    const timer = setTimeout(() => {
      onClose();
    }, autoCloseMs);
    return () => clearTimeout(timer);
  }, [data, onClose, autoCloseMs]);

  const isPending = data?.type === "pending_payment";
  const isSuccess = data?.type === "success";
  const isReserve = data?.type === "reserve";
  const isError = data?.type === "error";

  const getAccent = () => {
    if (isSuccess) {
      return {
        border: "border-emerald-500/30",
        bgIcon: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
        icon: <CheckCircle2 className="w-5 h-5 shrink-0" />,
        dot: "bg-emerald-400",
      };
    }
    if (isPending) {
      return {
        border: "border-[#f5a623]/30",
        bgIcon: "bg-[#f5a623]/10 text-[#f5a623] border-[#f5a623]/20",
        icon: <Clock className="w-5 h-5 shrink-0" />,
        dot: "bg-[#f5a623]",
      };
    }
    if (isReserve) {
      return {
        border: "border-amber-500/30",
        bgIcon: "bg-amber-500/10 text-amber-400 border-amber-500/20",
        icon: <Users className="w-5 h-5 shrink-0" />,
        dot: "bg-amber-400",
      };
    }
    if (isError) {
      return {
        border: "border-rose-500/30",
        bgIcon: "bg-rose-500/10 text-rose-400 border-rose-500/20",
        icon: <AlertCircle className="w-5 h-5 shrink-0" />,
        dot: "bg-rose-400",
      };
    }
    return {
      border: "border-blue-500/30",
      bgIcon: "bg-blue-500/10 text-blue-400 border-blue-500/20",
      icon: <ShieldCheck className="w-5 h-5 shrink-0" />,
      dot: "bg-blue-400",
    };
  };

  const accent = getAccent();

  return (
    <div className="fixed top-4 sm:top-6 inset-x-0 z-[200] flex justify-center px-4 pointer-events-none">
      <AnimatePresence>
        {data && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 450, damping: 30 }}
            className={cn(
              "pointer-events-auto w-full max-w-lg bg-[#141416]/95 backdrop-blur-xl border rounded-2xl p-4 sm:p-4.5 shadow-2xl shadow-black/80 flex items-start gap-3.5 relative overflow-hidden",
              accent.border
            )}
          >
            {/* Ambient subtle glow */}
            <div
              className={cn(
                "absolute -top-12 -left-12 w-28 h-28 rounded-full blur-2xl pointer-events-none opacity-20",
                accent.dot
              )}
            />

            {/* Icon */}
            <div
              className={cn(
                "w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5",
                accent.bgIcon
              )}
            >
              {accent.icon}
            </div>

            {/* Text content */}
            <div className="flex-1 min-w-0 pr-1">
              <div className="flex items-center gap-2">
                <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", accent.dot)} />
                <h4 className="text-xs sm:text-sm font-black uppercase italic tracking-tight text-white truncate">
                  {data.title}
                </h4>
              </div>
              <p className="text-[11px] sm:text-xs text-neutral-300 font-medium leading-relaxed mt-1">
                {data.message}
              </p>

              {/* Optional inline meta */}
              {(data.tournamentName || data.entryFee) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold text-neutral-400 mt-2 pt-2 border-t border-white/5">
                  {data.tournamentName && (
                    <span className="truncate max-w-[220px]">
                      Турнир: <strong className="text-white">{data.tournamentName}</strong>
                    </span>
                  )}
                  {data.entryFee !== undefined && Number(data.entryFee) > 0 && (
                    <span className="flex items-center gap-1 text-[#f5a623] font-mono">
                      <Coins className="w-3 h-3" />
                      {data.entryFee} ₽
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Close button */}
            <button
              onClick={onClose}
              className="text-neutral-500 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors cursor-pointer shrink-0 -mr-1 -mt-1"
              title="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
