"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Copy,
  Forward,
  Pencil,
  Pin,
  Reply,
  Trash2,
  X,
} from "lucide-react";
import type {
  ChatMember,
  ChatMessageItem,
  ChatTopicColor,
  ChatTopicIcon,
  ChatTopicSummary,
} from "@/lib/chat-types";
import { cn } from "@/lib/utils";
import {
  getInitials,
  getTopicColorClass,
  QUICK_REACTIONS,
  TOPIC_COLOR_OPTIONS,
  TOPIC_ICON_OPTIONS,
  TopicIconGlyph,
} from "./chat-ui-utils";

/* ==================== Topic Create / Edit Modal ==================== */

export function TopicEditorModal({
  open,
  topic,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  topic: ChatTopicSummary | null;
  onClose: () => void;
  onSave: (data: {
    title: string;
    description: string;
    icon: ChatTopicIcon;
    accentColor: ChatTopicColor;
    isPinned: boolean;
    isClosed: boolean;
    allowedRoles: string[] | null;
  }) => Promise<void>;
  onDelete?: (topicId: number) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState<ChatTopicIcon>("hash");
  const [accentColor, setAccentColor] = useState<ChatTopicColor>("slate");
  const [isPinned, setIsPinned] = useState(false);
  const [isClosed, setIsClosed] = useState(false);
  const [managersOnly, setManagersOnly] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (topic) {
      setTitle(topic.title);
      setDescription(topic.description || "");
      setIcon(topic.icon);
      setAccentColor(topic.accentColor);
      setIsPinned(topic.isPinned);
      setIsClosed(topic.isClosed);
      setManagersOnly(
        Boolean(
          topic.allowedRoles &&
            topic.allowedRoles.length > 0 &&
            !topic.allowedRoles.includes("employee")
        )
      );
    } else {
      setTitle("");
      setDescription("");
      setIcon("hash");
      setAccentColor("slate");
      setIsPinned(false);
      setIsClosed(false);
      setManagersOnly(false);
    }
  }, [open, topic]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onSave({
        title: title.trim(),
        description: description.trim(),
        icon,
        accentColor,
        isPinned,
        isClosed,
        allowedRoles: managersOnly ? ["owner", "manager"] : null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-[2px]">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-border bg-background p-5 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-foreground">
            {topic ? "Настройки темы" : "Новая тема"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label className="text-[12px] font-medium text-muted-foreground">Название</label>
            <input
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Инкассация"
              className="mt-1 h-9 w-full rounded-lg border border-border bg-muted/30 px-3 text-[13.5px] text-foreground focus:border-foreground/40 focus:outline-none"
            />
          </div>

          <div>
            <label className="text-[12px] font-medium text-muted-foreground">Описание</label>
            <input
              type="text"
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Для чего эта тема"
              className="mt-1 h-9 w-full rounded-lg border border-border bg-muted/30 px-3 text-[13px] text-foreground focus:border-foreground/40 focus:outline-none"
            />
          </div>

          <div>
            <label className="text-[12px] font-medium text-muted-foreground">Иконка</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {TOPIC_ICON_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setIcon(opt.key)}
                  title={opt.label}
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-lg border transition-colors",
                    icon === opt.key
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                  )}
                >
                  <TopicIconGlyph icon={opt.key} className="h-4 w-4" />
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[12px] font-medium text-muted-foreground">Цвет</label>
            <div className="mt-1.5 flex items-center gap-2">
              {TOPIC_COLOR_OPTIONS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setAccentColor(c.key)}
                  title={c.label}
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-full border-2 transition-transform",
                    accentColor === c.key ? "border-foreground scale-110" : "border-transparent"
                  )}
                >
                  <span className={cn("h-4 w-4 rounded-full", c.dotClass)} />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-1 text-[13px]">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-foreground">Только владелец и управляющие</span>
              <input
                type="checkbox"
                checked={managersOnly}
                onChange={(e) => setManagersOnly(e.target.checked)}
                className="h-4 w-4 accent-foreground"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-foreground">Закрепить сверху списка</span>
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="h-4 w-4 accent-foreground"
              />
            </label>
            {topic && (
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-foreground">Закрыть тему (только чтение)</span>
                <input
                  type="checkbox"
                  checked={isClosed}
                  onChange={(e) => setIsClosed(e.target.checked)}
                  className="h-4 w-4 accent-foreground"
                />
              </label>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            {topic && topic.slug !== "general" && onDelete ? (
              <button
                type="button"
                onClick={async () => {
                  await onDelete(topic.id);
                  onClose();
                }}
                className="rounded-lg px-3 py-2 text-[12.5px] font-medium text-destructive hover:bg-destructive/10 transition-colors"
              >
                Удалить тему
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-border px-3 py-2 text-[12.5px] font-medium text-foreground hover:bg-muted"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving || !title.trim()}
                className="rounded-lg bg-foreground px-4 py-2 text-[12.5px] font-medium text-background hover:opacity-90 disabled:opacity-40"
              >
                {saving ? "Сохранение..." : topic ? "Сохранить" : "Создать"}
              </button>
            </div>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

/* ==================== New DM Modal ==================== */

export function NewDmModal({
  open,
  members,
  currentUserId,
  onClose,
  onSelectUser,
}: {
  open: boolean;
  members: ChatMember[];
  currentUserId: string;
  onClose: () => void;
  onSelectUser: (userId: string) => Promise<void>;
}) {
  if (!open) return null;
  const others = members.filter((m) => m.userId !== currentUserId);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-[2px]">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-border bg-background p-4 shadow-xl"
      >
        <div className="flex items-center justify-between pb-2">
          <h2 className="text-[15px] font-semibold text-foreground">Написать сотруднику</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto space-y-1 py-1">
          {others.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-muted-foreground">
              В клубе пока нет других сотрудников
            </p>
          ) : (
            others.map((m) => (
              <button
                key={m.userId}
                type="button"
                onClick={async () => {
                  await onSelectUser(m.userId);
                  onClose();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-muted transition-colors"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card text-[12px] font-semibold">
                  {getInitials(m.fullName)}
                </div>
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium text-foreground truncate">{m.fullName}</p>
                  <p className="text-[11.5px] text-muted-foreground">{m.roleLabel}</p>
                </div>
              </button>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
}

/* ==================== Forward Message Modal ==================== */

export function ForwardModal({
  message,
  topics,
  onClose,
  onForwardToTopic,
}: {
  message: ChatMessageItem | null;
  topics: ChatTopicSummary[];
  onClose: () => void;
  onForwardToTopic: (targetTopicId: number, message: ChatMessageItem) => Promise<void>;
}) {
  if (!message) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-[2px]">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-border bg-background p-4 shadow-xl"
      >
        <div className="flex items-center justify-between pb-2">
          <h2 className="text-[15px] font-semibold text-foreground">Переслать в тему</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto space-y-1 py-1">
          {topics.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={async () => {
                await onForwardToTopic(t.id, message);
                onClose();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-muted transition-colors"
            >
              <div
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                  getTopicColorClass(t.accentColor)
                )}
              >
                <TopicIconGlyph icon={t.icon} className="h-4 w-4" />
              </div>
              <span className="text-[13.5px] font-medium text-foreground truncate">{t.title}</span>
            </button>
          ))}
        </div>
      </motion.div>
    </div>
  );
}

/* ==================== Mobile Bottom Action Sheet ==================== */

export function MobileMessageActionSheet({
  message,
  currentUserId,
  isManager,
  onClose,
  onReply,
  onEdit,
  onDelete,
  onTogglePin,
  onForward,
  onToggleReaction,
}: {
  message: ChatMessageItem | null;
  currentUserId: string;
  isManager: boolean;
  onClose: () => void;
  onReply: (m: ChatMessageItem) => void;
  onEdit: (m: ChatMessageItem) => void;
  onDelete: (m: ChatMessageItem) => void;
  onTogglePin: (m: ChatMessageItem) => void;
  onForward: (m: ChatMessageItem) => void;
  onToggleReaction: (messageId: number, emoji: string) => void;
}) {
  return (
    <AnimatePresence>
      {message && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 38 }}
            className="relative z-10 w-full rounded-t-2xl border-t border-border bg-background px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl"
          >
            <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-muted-foreground/30" />

            {/* Quick reactions */}
            <div className="mb-3 flex items-center justify-around rounded-xl bg-muted/60 py-2">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onToggleReaction(message.id, emoji);
                    onClose();
                  }}
                  className="text-[22px] transition-transform active:scale-125"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <div className="space-y-0.5 text-[14px]">
              <button
                type="button"
                onClick={() => {
                  onReply(message);
                  onClose();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-foreground hover:bg-muted"
              >
                <Reply className="h-4 w-4 text-muted-foreground" />
                Ответить
              </button>
              <button
                type="button"
                onClick={() => {
                  onForward(message);
                  onClose();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-foreground hover:bg-muted"
              >
                <Forward className="h-4 w-4 text-muted-foreground" />
                Переслать
              </button>
              {message.body && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(message.body);
                    onClose();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-foreground hover:bg-muted"
                >
                  <Copy className="h-4 w-4 text-muted-foreground" />
                  Копировать текст
                </button>
              )}
              {isManager && (
                <button
                  type="button"
                  onClick={() => {
                    onTogglePin(message);
                    onClose();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-foreground hover:bg-muted"
                >
                  <Pin className="h-4 w-4 text-muted-foreground" />
                  {message.isPinned ? "Открепить" : "Закрепить"}
                </button>
              )}
              {message.senderId === currentUserId && (
                <button
                  type="button"
                  onClick={() => {
                    onEdit(message);
                    onClose();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-foreground hover:bg-muted"
                >
                  <Pencil className="h-4 w-4 text-muted-foreground" />
                  Редактировать
                </button>
              )}
              {(message.senderId === currentUserId || isManager) && (
                <button
                  type="button"
                  onClick={() => {
                    onDelete(message);
                    onClose();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="h-4 w-4" />
                  Удалить
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/* ==================== Media Lightbox ==================== */

export function MediaLightbox({
  image,
  onClose,
}: {
  image: { url: string; name: string } | null;
  onClose: () => void;
}) {
  return (
    <AnimatePresence>
      {image && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <motion.img
            initial={{ scale: 0.94 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0.94 }}
            src={image.url}
            alt={image.name}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[94vw] rounded-xl object-contain"
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
