"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  BellOff,
  Lock,
  MessageSquarePlus,
  Pin,
  Plus,
  Search,
  X,
} from "lucide-react";
import type { ChatTopicSummary } from "@/lib/chat-types";
import { cn } from "@/lib/utils";
import {
  formatTopicTimestamp,
  getInitials,
  getTopicColorClass,
  TopicIconGlyph,
} from "./chat-ui-utils";

interface TopicListPaneProps {
  clubName: string;
  backHref?: string;
  topics: ChatTopicSummary[];
  activeTopicId: number | null;
  isManager: boolean;
  onSelectTopic: (topicId: number) => void;
  onOpenCreateTopic: () => void;
  onOpenNewDm: () => void;
  onGlobalSearch: (query: string) => void;
  globalSearchResults: Array<{
    id: number;
    topicId: number;
    topicTitle: string;
    senderName: string;
    body: string;
    createdAt: string;
  }>;
  onSelectSearchResult: (topicId: number, messageId: number) => void;
}

export function TopicListPane({
  clubName,
  backHref,
  topics,
  activeTopicId,
  isManager,
  onSelectTopic,
  onOpenCreateTopic,
  onOpenNewDm,
  onGlobalSearch,
  globalSearchResults,
  onSelectSearchResult,
}: TopicListPaneProps) {
  const [tab, setTab] = useState<"topic" | "dm">("topic");
  const [searchQuery, setSearchQuery] = useState("");

  const topicUnreadTotal = useMemo(
    () =>
      topics
        .filter((t) => t.kind === "topic")
        .reduce((sum, t) => sum + t.unreadCount, 0),
    [topics]
  );
  const dmUnreadTotal = useMemo(
    () =>
      topics
        .filter((t) => t.kind === "dm")
        .reduce((sum, t) => sum + t.unreadCount, 0),
    [topics]
  );

  const visibleTopics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return topics.filter((t) => {
      if (t.kind !== tab) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.description || "").toLowerCase().includes(q)
      );
    });
  }, [topics, tab, searchQuery]);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    onGlobalSearch(val);
  };

  return (
    <div className="flex h-full flex-col bg-background border-r border-border">
      {/* Top Bar */}
      <div className="shrink-0 px-3 sm:px-4 pt-3 pb-2.5 border-b border-border/70">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {backHref && (
              <Link
                href={backHref}
                aria-label="Назад в клуб"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground md:hidden"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
            )}
            <div className="min-w-0">
              <h1 className="text-[15px] font-semibold tracking-tight text-foreground truncate">
                Рабочий чат
              </h1>
              <p className="text-[11.5px] text-muted-foreground truncate">
                {clubName}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenNewDm}
              title="Написать сотруднику"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <MessageSquarePlus className="h-4 w-4" />
            </button>
            {isManager && (
              <button
                type="button"
                onClick={onOpenCreateTopic}
                title="Создать тему"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-foreground text-background hover:opacity-90 transition-opacity"
              >
                <Plus className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Search */}
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Поиск тем и сообщений"
            className="h-8.5 w-full rounded-lg border border-border/80 bg-muted/40 pl-8 pr-7 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:bg-background focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => handleSearchChange("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Segmented Control */}
        <div className="mt-2.5 grid grid-cols-2 rounded-lg bg-muted/60 p-0.5 text-[12px] font-medium">
          <button
            type="button"
            onClick={() => setTab("topic")}
            className={cn(
              "relative flex items-center justify-center gap-1.5 rounded-md py-1.5 transition-colors",
              tab === "topic"
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {tab === "topic" && (
              <motion.span
                layoutId="chat-list-tab"
                transition={{ type: "spring", stiffness: 450, damping: 35 }}
                className="absolute inset-0 rounded-md bg-background shadow-xs border border-border/50"
              />
            )}
            <span className="relative z-10">Темы</span>
            {topicUnreadTotal > 0 && (
              <span className="relative z-10 rounded-full bg-foreground px-1.5 py-0.2 text-[10px] font-semibold tabular-nums text-background">
                {topicUnreadTotal}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTab("dm")}
            className={cn(
              "relative flex items-center justify-center gap-1.5 rounded-md py-1.5 transition-colors",
              tab === "dm"
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {tab === "dm" && (
              <motion.span
                layoutId="chat-list-tab"
                transition={{ type: "spring", stiffness: 450, damping: 35 }}
                className="absolute inset-0 rounded-md bg-background shadow-xs border border-border/50"
              />
            )}
            <span className="relative z-10">Личные</span>
            {dmUnreadTotal > 0 && (
              <span className="relative z-10 rounded-full bg-foreground px-1.5 py-0.2 text-[10px] font-semibold tabular-nums text-background">
                {dmUnreadTotal}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Topic / Search List */}
      <div className="flex-1 overflow-y-auto px-2 py-1.5">
        {searchQuery.trim().length >= 2 && globalSearchResults.length > 0 && (
          <div className="mb-3">
            <div className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Найденные сообщения
            </div>
            <div className="space-y-0.5">
              {globalSearchResults.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => {
                    onSelectSearchResult(hit.topicId, hit.id);
                    handleSearchChange("");
                  }}
                  className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-muted/70 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-medium text-foreground truncate">
                      {hit.topicTitle}
                    </span>
                    <span className="text-[10.5px] tabular-nums text-muted-foreground shrink-0">
                      {formatTopicTimestamp(hit.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12px] text-muted-foreground line-clamp-2">
                    <span className="font-medium text-foreground/80">{hit.senderName}: </span>
                    {hit.body}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {visibleTopics.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <p className="text-[13px] font-medium text-foreground">
              {tab === "dm" ? "Личных чатов пока нет" : "Темы не найдены"}
            </p>
            <p className="mt-1 text-[12px] text-muted-foreground">
              {tab === "dm"
                ? "Нажмите иконку сверху, чтобы написать сотруднику"
                : "Попробуйте изменить запрос или создайте новую тему"}
            </p>
            {tab === "dm" && (
              <button
                type="button"
                onClick={onOpenNewDm}
                className="mt-3 rounded-lg border border-border bg-card px-3 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted transition-colors"
              >
                Начать диалог
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-0.5">
            {visibleTopics.map((topic) => {
              const isActive = topic.id === activeTopicId;
              const previewText = topic.lastMessagePreview
                ? topic.lastMessagePreview.body ||
                  (topic.lastMessagePreview.attachmentType === "voice"
                    ? "Голосовое сообщение"
                    : topic.lastMessagePreview.attachmentType === "image"
                      ? "Фотография"
                      : "Файл")
                : topic.description || "Нет сообщений";

              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => onSelectTopic(topic.id)}
                  className={cn(
                    "group flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors active:scale-[0.99]",
                    isActive
                      ? "bg-muted text-foreground"
                      : "hover:bg-muted/50 text-foreground"
                  )}
                >
                  {/* Icon or DM Avatar */}
                  {topic.kind === "dm" ? (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card text-[12.5px] font-semibold text-foreground">
                      {getInitials(topic.title)}
                    </div>
                  ) : (
                    <div
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                        getTopicColorClass(topic.accentColor)
                      )}
                    >
                      <TopicIconGlyph icon={topic.icon} className="h-[18px] w-[18px]" />
                    </div>
                  )}

                  {/* Body */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[13.5px] font-medium tracking-[-0.01em] truncate">
                          {topic.title}
                        </span>
                        {topic.allowedRoles && topic.allowedRoles.length > 0 && (
                          <Lock className="h-3 w-3 shrink-0 text-muted-foreground" />
                        )}
                        {topic.isMuted && (
                          <BellOff className="h-3 w-3 shrink-0 text-muted-foreground/70" />
                        )}
                      </div>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                        {formatTopicTimestamp(
                          topic.lastMessagePreview?.createdAt || topic.lastMessageAt
                        )}
                      </span>
                    </div>

                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p className="text-[12.5px] text-muted-foreground truncate leading-snug">
                        {topic.lastMessagePreview && topic.kind === "topic" && (
                          <span className="font-medium text-foreground/75">
                            {topic.lastMessagePreview.senderName.split(" ")[0]}:{" "}
                          </span>
                        )}
                        {previewText}
                      </p>

                      <div className="flex items-center gap-1 shrink-0">
                        {topic.unreadReactionsCount > 0 && (
                          <span
                            title="Новые реакции"
                            className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white"
                          >
                            ♥
                          </span>
                        )}
                        {topic.unreadMentionsCount > 0 && (
                          <span
                            title="Вас упомянули"
                            className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-[11px] font-bold text-white"
                          >
                            @
                          </span>
                        )}
                        {topic.isPinned &&
                          topic.unreadCount === 0 &&
                          topic.unreadMentionsCount === 0 &&
                          topic.unreadReactionsCount === 0 && (
                            <Pin className="h-3 w-3 text-muted-foreground/60 rotate-45" />
                          )}
                        {topic.unreadCount > 0 && (
                          <span
                            className={cn(
                              "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
                              topic.isMuted
                                ? "bg-muted-foreground/25 text-muted-foreground"
                                : "bg-foreground text-background"
                            )}
                          >
                            {topic.unreadCount > 99 ? "99+" : topic.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
