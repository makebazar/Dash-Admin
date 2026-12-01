"use client";

import React from "react";
import {
  Clock,
  Coffee,
  Hash,
  Megaphone,
  MessageSquare,
  Shield,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import type { ChatTopicColor, ChatTopicIcon } from "@/lib/chat-types";
import { cn } from "@/lib/utils";

export const QUICK_REACTIONS = ["👍", "🔥", "✅", "👀", "❤️", "😂"] as const;

export const TOPIC_ICON_OPTIONS: Array<{ key: ChatTopicIcon; label: string }> = [
  { key: "hash", label: "Общий" },
  { key: "clock", label: "Смены" },
  { key: "wrench", label: "Техника" },
  { key: "coffee", label: "Бар" },
  { key: "shield", label: "Руководство" },
  { key: "megaphone", label: "Объявления" },
  { key: "wallet", label: "Касса" },
  { key: "users", label: "Команда" },
  { key: "message", label: "Диалог" },
];

export const TOPIC_COLOR_OPTIONS: Array<{
  key: ChatTopicColor;
  label: string;
  dotClass: string;
  iconBoxClass: string;
}> = [
  {
    key: "slate",
    label: "Нейтральный",
    dotClass: "bg-muted-foreground",
    iconBoxClass: "bg-muted text-foreground",
  },
  {
    key: "blue",
    label: "Синий",
    dotClass: "bg-sky-500",
    iconBoxClass: "bg-sky-500/12 text-sky-600 dark:text-sky-400",
  },
  {
    key: "emerald",
    label: "Зелёный",
    dotClass: "bg-emerald-500",
    iconBoxClass: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
  },
  {
    key: "amber",
    label: "Янтарный",
    dotClass: "bg-amber-500",
    iconBoxClass: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
  },
  {
    key: "rose",
    label: "Красный",
    dotClass: "bg-rose-500",
    iconBoxClass: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
  },
  {
    key: "violet",
    label: "Фиолетовый",
    dotClass: "bg-violet-500",
    iconBoxClass: "bg-violet-500/12 text-violet-600 dark:text-violet-400",
  },
];

export function TopicIconGlyph({
  icon,
  className = "h-4 w-4",
}: {
  icon: ChatTopicIcon;
  className?: string;
}) {
  switch (icon) {
    case "clock":
      return <Clock className={className} />;
    case "wrench":
      return <Wrench className={className} />;
    case "coffee":
      return <Coffee className={className} />;
    case "shield":
      return <Shield className={className} />;
    case "megaphone":
      return <Megaphone className={className} />;
    case "wallet":
      return <Wallet className={className} />;
    case "users":
      return <Users className={className} />;
    case "message":
      return <MessageSquare className={className} />;
    case "hash":
    default:
      return <Hash className={className} />;
  }
}

export function getTopicColorClass(color: ChatTopicColor): string {
  return (
    TOPIC_COLOR_OPTIONS.find((c) => c.key === color)?.iconBoxClass ||
    "bg-muted text-foreground"
  );
}

export function getInitials(name: string): string {
  const parts = (name || "?").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return (parts[0] || "?").slice(0, 2).toUpperCase();
}

export function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

export function formatTopicTimestamp(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isSameDay) {
    return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return "Вчера";
  }
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
}

export function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isSameDay) return "Сегодня";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return "Вчера";
  }

  return d.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function renderFormattedBody(text: string, isOwn: boolean): React.ReactNode {
  if (!text) return null;
  // Highlight @mentions cleanly without breaking URLs or regular text
  const parts = text.split(/(@[А-Яа-яЁёA-Za-z0-9_.-]+)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("@") && part.length > 1) {
      return (
        <span
          key={idx}
          className={cn(
            "font-medium rounded px-0.5",
            isOwn
              ? "bg-primary-foreground/15 text-primary-foreground"
              : "bg-sky-500/12 text-sky-600 dark:text-sky-400"
          )}
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}
