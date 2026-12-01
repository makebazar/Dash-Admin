"use client";

import React, { useState } from "react";
import { motion, useMotionValue, useTransform } from "framer-motion";
import {
  Check,
  CheckCheck,
  Clock,
  Copy,
  FileText,
  Forward,
  MoreHorizontal,
  Pencil,
  Pin,
  Reply,
  ShieldCheck,
  Trash2,
  Wrench,
} from "lucide-react";
import type { ChatMember, ChatMessageItem } from "@/lib/chat-types";
import { cn } from "@/lib/utils";
import {
  formatFileSize,
  formatMessageTime,
  getInitials,
  QUICK_REACTIONS,
  renderFormattedBody,
} from "./chat-ui-utils";
import { VoiceMessagePlayer } from "./VoiceMessagePlayer";

interface MessageBubbleProps {
  message: ChatMessageItem;
  isOwn: boolean;
  showSenderHeader: boolean;
  isHighlighted: boolean;
  isManager: boolean;
  totalMembersCount: number;
  readByNames: string[];
  members: ChatMember[];
  onReply: (message: ChatMessageItem) => void;
  onEdit: (message: ChatMessageItem) => void;
  onDelete: (message: ChatMessageItem) => void;
  onTogglePin: (message: ChatMessageItem) => void;
  onForward: (message: ChatMessageItem) => void;
  onCreateIssue: (message: ChatMessageItem) => void;
  onToggleReaction: (messageId: number, emoji: string) => void;
  onAcknowledge: (messageId: number) => void;
  onJumpToMessage: (messageId: number) => void;
  onOpenImage: (url: string, name: string) => void;
  onOpenMobileSheet: (message: ChatMessageItem) => void;
}

export function MessageBubble({
  message,
  isOwn,
  showSenderHeader,
  isHighlighted,
  isManager,
  totalMembersCount,
  readByNames,
  members,
  onReply,
  onEdit,
  onDelete,
  onTogglePin,
  onForward,
  onCreateIssue,
  onToggleReaction,
  onAcknowledge,
  onJumpToMessage,
  onOpenImage,
  onOpenMobileSheet,
}: MessageBubbleProps) {
  const [showAckDetails, setShowAckDetails] = useState(false);
  const [showReadTooltip, setShowReadTooltip] = useState(false);
  const [copied, setCopied] = useState(false);

  // Native Telegram swipe-left-to-reply gesture
  const dragX = useMotionValue(0);
  const replyIconOpacity = useTransform(dragX, [-52, -16, 0], [1, 0.4, 0]);
  const replyIconScale = useTransform(dragX, [-52, -16, 0], [1, 0.75, 0.5]);

  // System / Shift card rendering
  if (message.messageType === "shift_card" || message.messageType === "system") {
    const summary = message.metadata?.shiftSummary;
    return (
      <motion.div
        id={`chat-msg-${message.id}`}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="my-2 flex justify-center px-2"
      >
        <div className="w-full max-w-md rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[12px] font-medium text-foreground">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-500/12 text-sky-600 dark:text-sky-400">
                <Clock className="h-3.5 w-3.5" />
              </span>
              <span>{summary?.action === "closed" ? "Смена закрыта" : "Смена открыта"}</span>
            </div>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {formatMessageTime(message.createdAt)}
            </span>
          </div>
          <p className="mt-1.5 text-[13px] text-foreground/90 leading-snug">
            {message.body}
          </p>
          {summary && typeof summary.cash === "number" && (
            <div className="mt-2 flex flex-wrap gap-2 text-[11.5px] tabular-nums text-muted-foreground">
              <span className="rounded-md bg-muted px-2 py-0.5">
                Касса: {summary.cash.toLocaleString("ru-RU")} ₽
              </span>
              {typeof summary.total === "number" && (
                <span className="rounded-md bg-muted px-2 py-0.5">
                  Выручка: {summary.total.toLocaleString("ru-RU")} ₽
                </span>
              )}
            </div>
          )}
        </div>
      </motion.div>
    );
  }

  const imageAttachments = message.attachments.filter((a) => a.type === "image");
  const voiceAttachments = message.attachments.filter((a) => a.type === "voice");
  const fileAttachments = message.attachments.filter((a) => a.type === "file");

  const ackUserIds = new Set(message.ackUsers.map((u) => u.userId));
  const pendingAckMembers = members.filter(
    (m) => m.userId !== message.senderId && !ackUserIds.has(m.userId)
  );
  const ackTargetCount = Math.max(1, members.length - (message.senderId ? 1 : 0));

  const handleCopy = () => {
    if (!message.body) return;
    navigator.clipboard?.writeText(message.body);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <motion.div
      id={`chat-msg-${message.id}`}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
      className={cn(
        "group relative flex w-full items-end gap-2 px-3 sm:px-5 transition-colors",
        showSenderHeader ? "mt-3" : "mt-0.5",
        isOwn ? "justify-end" : "justify-start",
        isHighlighted && "bg-sky-500/10 py-1 -mx-0 rounded-lg"
      )}
    >
      {/* Avatar for incoming messages */}
      {!isOwn && (
        <div className="w-7 shrink-0">
          {showSenderHeader ? (
            <div className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-card text-[10.5px] font-semibold text-foreground select-none">
              {getInitials(message.senderName)}
            </div>
          ) : null}
        </div>
      )}

      {/* Swipeable Bubble Container */}
      <div className={cn("relative max-w-[84%] sm:max-w-[70%]", isOwn ? "items-end" : "items-start")}>
        {/* Swipe-to-reply indicator behind bubble */}
        <motion.div
          style={{ opacity: replyIconOpacity, scale: replyIconScale }}
          className="pointer-events-none absolute -right-9 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full bg-muted text-foreground"
        >
          <Reply className="h-3.5 w-3.5" />
        </motion.div>

        <motion.div
          drag="x"
          dragDirectionLock
          dragConstraints={{ left: -60, right: 0 }}
          dragElastic={0.18}
          dragSnapToOrigin
          style={{ x: dragX }}
          onDragEnd={(_, info) => {
            if (info.offset.x < -42) {
              onReply(message);
            }
          }}
          className={cn(
            "relative rounded-2xl px-3.5 py-2 select-text",
            isOwn
              ? "bg-primary text-primary-foreground rounded-br-md"
              : "bg-card text-foreground border border-border/80 rounded-bl-md"
          )}
        >
          {/* Desktop Hover Action Bar */}
          <div
            className={cn(
              "hidden md:flex items-center gap-0.5 rounded-lg border border-border bg-popover p-0.5 shadow-sm absolute -top-8 z-20 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity",
              isOwn ? "right-0" : "left-0"
            )}
          >
            {QUICK_REACTIONS.slice(0, 4).map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => onToggleReaction(message.id, emoji)}
                className="flex h-6 w-6 items-center justify-center rounded text-[13px] hover:bg-muted transition-transform active:scale-90"
              >
                {emoji}
              </button>
            ))}
            <span className="mx-0.5 h-3.5 w-px bg-border" />
            <button
              type="button"
              onClick={() => onReply(message)}
              title="Ответить"
              className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Reply className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onForward(message)}
              title="Переслать"
              className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Forward className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onCreateIssue(message)}
              title="Создать поломку"
              className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Wrench className="h-3.5 w-3.5" />
            </button>
            {message.body && (
              <button
                type="button"
                onClick={handleCopy}
                title="Копировать"
                className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            )}
            {isManager && (
              <button
                type="button"
                onClick={() => onTogglePin(message)}
                title={message.isPinned ? "Открепить" : "Закрепить"}
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded hover:bg-muted",
                  message.isPinned ? "text-amber-500" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Pin className="h-3.5 w-3.5" />
              </button>
            )}
            {isOwn && (
              <button
                type="button"
                onClick={() => onEdit(message)}
                title="Редактировать"
                className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {(isOwn || isManager) && (
              <button
                type="button"
                onClick={() => onDelete(message)}
                title="Удалить"
                className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Sender Name + Role (incoming) */}
          {!isOwn && showSenderHeader && (
            <div className="mb-1 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[12px] font-semibold tracking-[-0.01em] text-foreground truncate">
                  {message.senderName}
                </span>
                <span className="text-[10.5px] text-muted-foreground shrink-0">
                  {message.senderRole}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpenMobileSheet(message)}
                className="md:hidden -mr-1 p-1 text-muted-foreground"
                aria-label="Действия"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Forwarded header */}
          {message.metadata?.forwardedFromSenderName && (
            <div
              className={cn(
                "mb-1.5 flex items-center gap-1 text-[11px]",
                isOwn ? "text-primary-foreground/75" : "text-muted-foreground"
              )}
            >
              <Forward className="h-3 w-3 shrink-0" />
              <span className="truncate">
                Переслано от {message.metadata.forwardedFromSenderName}
                {message.metadata.forwardedFromTopicTitle
                  ? ` · ${message.metadata.forwardedFromTopicTitle}`
                  : ""}
              </span>
            </div>
          )}

          {/* Reply quote */}
          {message.replyPreview && (
            <button
              type="button"
              onClick={() => onJumpToMessage(message.replyPreview!.id)}
              className={cn(
                "mb-1.5 flex w-full flex-col rounded-lg border-l-2 px-2.5 py-1 text-left transition-opacity hover:opacity-85",
                isOwn
                  ? "border-primary-foreground/60 bg-primary-foreground/10"
                  : "border-foreground/40 bg-muted/60"
              )}
            >
              <span
                className={cn(
                  "text-[11px] font-semibold truncate",
                  isOwn ? "text-primary-foreground" : "text-foreground"
                )}
              >
                {message.replyPreview.senderName}
              </span>
              <span
                className={cn(
                  "text-[11.5px] truncate",
                  isOwn ? "text-primary-foreground/75" : "text-muted-foreground"
                )}
              >
                {message.replyPreview.body ||
                  (message.replyPreview.attachmentType === "voice"
                    ? "Голосовое сообщение"
                    : message.replyPreview.attachmentType === "image"
                      ? "Фотография"
                      : "Файл")}
              </span>
            </button>
          )}

          {/* Image attachments */}
          {imageAttachments.length > 0 && (
            <div
              className={cn(
                "mb-1.5 grid gap-1.5",
                imageAttachments.length === 1 ? "grid-cols-1" : "grid-cols-2"
              )}
            >
              {imageAttachments.map((img, i) => (
                <button
                  key={`${img.url}-${i}`}
                  type="button"
                  onClick={() => onOpenImage(img.url, img.name)}
                  className="overflow-hidden rounded-xl border border-black/10 dark:border-white/10 focus:outline-none"
                >
                  <img
                    src={img.url}
                    alt={img.name}
                    loading="lazy"
                    className="max-h-64 w-full object-cover transition-transform hover:scale-[1.02]"
                  />
                </button>
              ))}
            </div>
          )}

          {/* Voice attachments */}
          {voiceAttachments.map((v, i) => (
            <div key={`${v.url}-${i}`} className="mb-1">
              <VoiceMessagePlayer
                url={v.url}
                durationSec={v.durationSec}
                waveform={v.waveform}
                isOwn={isOwn}
              />
            </div>
          ))}

          {/* File attachments */}
          {fileAttachments.length > 0 && (
            <div className="mb-1.5 space-y-1">
              {fileAttachments.map((file, i) => (
                <a
                  key={`${file.url}-${i}`}
                  href={file.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors",
                    isOwn
                      ? "bg-primary-foreground/12 hover:bg-primary-foreground/18"
                      : "bg-muted/70 hover:bg-muted"
                  )}
                >
                  <FileText className="h-4 w-4 shrink-0 opacity-80" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-medium truncate">{file.name}</p>
                    {file.size && (
                      <p
                        className={cn(
                          "text-[10.5px] tabular-nums",
                          isOwn ? "text-primary-foreground/70" : "text-muted-foreground"
                        )}
                      >
                        {formatFileSize(file.size)}
                      </p>
                    )}
                  </div>
                </a>
              ))}
            </div>
          )}

          {/* Message Body */}
          {message.body && (
            <p className="whitespace-pre-wrap break-words text-[13.5px] leading-[1.45]">
              {renderFormattedBody(message.body, isOwn)}
            </p>
          )}

          {/* Linked Equipment Issue badge */}
          {message.metadata?.linkedIssueId && (
            <div
              className={cn(
                "mt-2 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium",
                isOwn
                  ? "bg-primary-foreground/14 text-primary-foreground"
                  : "bg-amber-500/12 text-amber-700 dark:text-amber-300"
              )}
            >
              <Wrench className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                Заявка #{message.metadata.linkedIssueId}:{" "}
                {message.metadata.linkedIssueTitle || message.metadata.linkedEquipmentName}
              </span>
            </div>
          )}

          {/* Mandatory Acknowledgement ("Ознакомлен") */}
          {message.requiresAck && (
            <div
              className={cn(
                "mt-2 rounded-xl border p-2",
                isOwn
                  ? "border-primary-foreground/20 bg-primary-foreground/10"
                  : "border-border bg-muted/40"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowAckDetails((v) => !v)}
                  className={cn(
                    "flex items-center gap-1.5 text-[11.5px] font-medium tabular-nums",
                    isOwn ? "text-primary-foreground/90" : "text-foreground"
                  )}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Ознакомились: {message.ackUsers.length}/{ackTargetCount}
                  </span>
                </button>

                {!isOwn && (
                  <button
                    type="button"
                    disabled={message.acknowledgedByMe}
                    onClick={() => onAcknowledge(message.id)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                      message.acknowledgedByMe
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 cursor-default"
                        : "bg-foreground text-background hover:opacity-90 active:scale-95"
                    )}
                  >
                    {message.acknowledgedByMe ? "Ознакомлен" : "Ознакомлен"}
                  </button>
                )}
              </div>

              {showAckDetails && (
                <div
                  className={cn(
                    "mt-2 space-y-1 border-t pt-1.5 text-[11px]",
                    isOwn
                      ? "border-primary-foreground/15 text-primary-foreground/80"
                      : "border-border text-muted-foreground"
                  )}
                >
                  {message.ackUsers.length > 0 && (
                    <div>
                      <span className="font-medium">Подтвердили: </span>
                      {message.ackUsers.map((u) => u.fullName).join(", ")}
                    </div>
                  )}
                  {pendingAckMembers.length > 0 && (
                    <div>
                      <span className="font-medium">Ещё не нажали: </span>
                      {pendingAckMembers.map((m) => m.fullName).join(", ")}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Footer: Pin, Edited, Time, Read Receipt, Mobile Menu */}
          <div
            className={cn(
              "mt-1 flex items-center justify-end gap-1.5 text-[10.5px] tabular-nums select-none",
              isOwn ? "text-primary-foreground/70" : "text-muted-foreground"
            )}
          >
            {message.isPinned && <Pin className="h-2.5 w-2.5 rotate-45" />}
            {message.editedAt && <span>изм.</span>}
            <span>{formatMessageTime(message.createdAt)}</span>
            {isOwn && (
              <button
                type="button"
                onClick={() => setShowReadTooltip((v) => !v)}
                className="inline-flex items-center gap-0.5 hover:opacity-100"
                title={
                  readByNames.length > 0
                    ? `Прочитали (${readByNames.length}): ${readByNames.join(", ")}`
                    : "Отправлено"
                }
              >
                {readByNames.length > 0 ? (
                  <>
                    <CheckCheck className="h-3.5 w-3.5" />
                    {totalMembersCount > 2 && (
                      <span className="text-[10px]">{readByNames.length}</span>
                    )}
                  </>
                ) : (
                  <Check className="h-3.5 w-3.5 opacity-75" />
                )}
              </button>
            )}
            {isOwn && (
              <button
                type="button"
                onClick={() => onOpenMobileSheet(message)}
                className="md:hidden -mr-1 ml-0.5 p-0.5 opacity-80"
                aria-label="Действия"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {showReadTooltip && isOwn && readByNames.length > 0 && (
            <div className="mt-1 rounded-md bg-primary-foreground/15 px-2 py-1 text-[10.5px] text-primary-foreground/90">
              Прочитали: {readByNames.join(", ")}
            </div>
          )}
        </motion.div>

        {/* Reactions row */}
        {message.reactions.length > 0 && (
          <div
            className={cn(
              "mt-1 flex flex-wrap gap-1",
              isOwn ? "justify-end" : "justify-start"
            )}
          >
            {message.reactions.map((r) => (
              <motion.button
                key={r.emoji}
                type="button"
                layout
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => onToggleReaction(message.id, r.emoji)}
                title={r.userNames.join(", ")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] tabular-nums transition-colors",
                  r.reactedByMe
                    ? "border-foreground/30 bg-foreground text-background"
                    : "border-border bg-card text-foreground hover:bg-muted"
                )}
              >
                <span>{r.emoji}</span>
                <span className="font-medium">{r.count}</span>
              </motion.button>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
