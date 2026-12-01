"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUp,
  Camera,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mic,
  Paperclip,
  Pencil,
  Reply,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from "lucide-react";
import type { ChatAttachment, ChatMember, ChatMessageItem } from "@/lib/chat-types";
import { cn } from "@/lib/utils";
import { formatDuration } from "./chat-ui-utils";

interface MessageComposerProps {
  disabled: boolean;
  disabledReason?: string;
  currentUserId: string;
  isManager: boolean;
  members: ChatMember[];
  replyTo: ChatMessageItem | null;
  editingMessage: ChatMessageItem | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onTyping: (isTyping?: boolean) => void;
  onSend: (payload: {
    body: string;
    attachments: ChatAttachment[];
    mentions: string[];
    mentionAll: boolean;
    requiresAck: boolean;
    ackTargetUserIds: string[];
  }) => Promise<void>;
  onSaveEdit: (messageId: number, body: string) => Promise<void>;
}

export function MessageComposer({
  disabled,
  disabledReason,
  currentUserId,
  isManager,
  members,
  replyTo,
  editingMessage,
  onCancelReply,
  onCancelEdit,
  onTyping,
  onSend,
  onSaveEdit,
}: MessageComposerProps) {
  const [hasText, setHasText] = useState(false);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [requiresAck, setRequiresAck] = useState(false);
  const [ackTargetUserIds, setAckTargetUserIds] = useState<string[]>([]);
  const [showAckPicker, setShowAckPicker] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [selectedMentions, setSelectedMentions] = useState<string[]>([]);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setTextareaValue = (val: string) => {
    if (textareaRef.current) {
      textareaRef.current.value = val;
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 124)}px`;
    }
    setHasText(val.trim().length > 0);
  };

  useEffect(() => {
    if (editingMessage) {
      setTextareaValue(editingMessage.body);
      setAttachments([]);
      setAttachMenuOpen(false);
      textareaRef.current?.focus();
    }
  }, [editingMessage]);

  useEffect(() => {
    if (replyTo) {
      textareaRef.current?.focus();
    }
  }, [replyTo]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    const list: Array<{ id: string; label: string; sub: string; insert: string }> = [];
    if ("все".startsWith(q) || "all".startsWith(q) || q === "") {
      list.push({ id: "__all__", label: "все", sub: "Упомянуть всех в теме", insert: "@все " });
    }
    for (const m of members) {
      if (m.fullName.toLowerCase().includes(q)) {
        const firstToken = m.fullName.trim().replace(/\s+/g, "_");
        list.push({
          id: m.userId,
          label: m.fullName,
          sub: m.roleLabel,
          insert: `@${firstToken} `,
        });
      }
    }
    return list;
  }, [mentionQuery, members]);

  const handleTextChange = (val: string) => {
    const trimmed = val.trim();
    setHasText(trimmed.length > 0);
    const match = val.match(/(?:^|\s)@([А-Яа-яЁёA-Za-z0-9_.-]*)$/);
    setMentionQuery(match ? match[1] : null);

    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }

    if (!trimmed) {
      if (lastTypingSentRef.current > 0) {
        lastTypingSentRef.current = 0;
        onTyping(false);
      }
      return;
    }

    const now = Date.now();
    if (now - lastTypingSentRef.current > 2200) {
      lastTypingSentRef.current = now;
      onTyping(true);
    }

    typingStopTimerRef.current = setTimeout(() => {
      lastTypingSentRef.current = 0;
      onTyping(false);
    }, 4000);
  };

  const insertMention = (candidate: { id: string; insert: string }) => {
    const current = textareaRef.current?.value || "";
    const next = current.replace(/(^|\s)@[А-Яа-яЁёA-Za-z0-9_.-]*$/, `$1${candidate.insert}`);
    setTextareaValue(next);
    setMentionQuery(null);
    if (candidate.id !== "__all__" && !selectedMentions.includes(candidate.id)) {
      setSelectedMentions((prev) => [...prev, candidate.id]);
    }
    textareaRef.current?.focus();
  };

  const uploadFile = async (file: File): Promise<ChatAttachment | null> => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: formData });
    if (!res.ok) return null;
    const data = await res.json();
    const mime = String(data.mimeType || file.type || "application/octet-stream");
    const type: ChatAttachment["type"] = mime.startsWith("image/")
      ? "image"
      : mime.startsWith("audio/")
        ? "voice"
        : "file";
    return {
      type,
      url: data.url,
      name: data.fileName || file.name,
      mimeType: mime,
      size: file.size,
    };
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAttachMenuOpen(false);
    setIsUploading(true);
    try {
      const uploaded: ChatAttachment[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        const item = await uploadFile(file);
        if (item) uploaded.push(item);
      }
      if (uploaded.length > 0) {
        setAttachments((prev) => [...prev, ...uploaded].slice(0, 10));
      }
    } finally {
      setIsUploading(false);
    }
  };

  const startVoiceRecording = async () => {
    if (disabled || isRecording) return;
    setAttachMenuOpen(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorderRef.current = recorder;
      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setIsRecording(true);
      recorder.start();

      recordTimerRef.current = setInterval(() => {
        setRecordSeconds(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 250);
    } catch (err) {
      console.error("[VoiceRecord] Mic access denied:", err);
    }
  };

  const stopVoiceRecording = (shouldSend: boolean) => {
    const recorder = mediaRecorderRef.current;
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const elapsedSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
    setIsRecording(false);

    if (!recorder) return;

    recorder.onstop = async () => {
      recorder.stream.getTracks().forEach((t) => t.stop());
      if (!shouldSend || audioChunksRef.current.length === 0) return;

      const mime = recorder.mimeType || "audio/webm";
      const ext = mime.includes("mp4") ? "m4a" : "webm";
      const blob = new Blob(audioChunksRef.current, { type: mime });
      const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mime });

      setIsUploading(true);
      try {
        const uploaded = await uploadFile(file);
        if (uploaded) {
          const waveform = Array.from({ length: 24 }, (_, idx) =>
            Math.round(28 + ((idx * 37 + elapsedSec * 13) % 66))
          );
          await onSend({
            body: "",
            attachments: [{ ...uploaded, type: "voice", durationSec: elapsedSec, waveform }],
            mentions: [],
            mentionAll: false,
            requiresAck: false,
            ackTargetUserIds: [],
          });
        }
      } finally {
        setIsUploading(false);
      }
    };

    if (recorder.state !== "inactive") {
      recorder.stop();
    }
  };

  const handleSubmit = async () => {
    if (disabled || isSending || isUploading) return;
    const rawValue = textareaRef.current ? textareaRef.current.value : "";
    const trimmed = rawValue.trim();

    if (editingMessage) {
      if (!trimmed) return;
      setIsSending(true);
      try {
        await onSaveEdit(editingMessage.id, trimmed);
        setTextareaValue("");
        onCancelEdit();
      } finally {
        setIsSending(false);
      }
      return;
    }

    if (!trimmed && attachments.length === 0) return;

    setIsSending(true);
    try {
      await onSend({
        body: trimmed,
        attachments,
        mentions: selectedMentions,
        mentionAll: trimmed.includes("@все") || trimmed.includes("@all"),
        requiresAck,
        ackTargetUserIds: requiresAck ? ackTargetUserIds : [],
      });
      setTextareaValue("");
      setAttachments([]);
      setSelectedMentions([]);
      setRequiresAck(false);
      setAckTargetUserIds([]);
      setShowAckPicker(false);
      setMentionQuery(null);
      setAttachMenuOpen(false);
    } finally {
      setIsSending(false);
    }
  };

  if (disabled) {
    return (
      <div className="sticky bottom-0 z-20 shrink-0 border-t border-border bg-background px-4 py-3 text-center text-[12.5px] text-muted-foreground">
        {disabledReason || "Тема закрыта для новых сообщений"}
      </div>
    );
  }

  const canSend = Boolean(hasText || attachments.length > 0 || editingMessage);

  return (
    <div className="sticky bottom-0 z-20 shrink-0 border-t border-border/80 bg-background/95 backdrop-blur-md px-3 py-2">
      {/* @Mention autocomplete popover */}
      <AnimatePresence>
        {mentionCandidates.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.14 }}
            className="absolute bottom-full left-3 right-3 mb-1.5 max-w-sm max-h-60 overflow-y-auto rounded-xl border border-border bg-popover shadow-md z-30"
          >
            {mentionCandidates.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => insertMention(c)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-muted transition-colors"
              >
                <span className="font-medium text-foreground">@{c.label}</span>
                <span className="text-[11px] text-muted-foreground truncate">{c.sub}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Attach Menu Popover (Camera, File, Mandatory Ack) */}
      <AnimatePresence>
        {attachMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 460, damping: 34 }}
            className="absolute bottom-full right-3 mb-2 w-64 overflow-hidden rounded-2xl border border-border bg-popover p-1.5 shadow-lg z-30"
          >
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13.5px] text-foreground hover:bg-muted transition-colors"
            >
              <Camera className="h-4 w-4 text-muted-foreground" />
              <span>Сделать фото</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13.5px] text-foreground hover:bg-muted transition-colors"
            >
              <ImageIcon className="h-4 w-4 text-muted-foreground" />
              <span>Фото или файл</span>
            </button>
            <button
              type="button"
              onClick={() => void startVoiceRecording()}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13.5px] text-foreground hover:bg-muted transition-colors"
            >
              <Mic className="h-4 w-4 text-muted-foreground" />
              <span>Голосовое сообщение</span>
            </button>
            {isManager && (
              <button
                type="button"
                onClick={() => {
                  setRequiresAck((v) => !v);
                  setAttachMenuOpen(false);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-[13.5px] text-foreground hover:bg-muted transition-colors"
              >
                <span className="flex items-center gap-3">
                  <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                  <span>С кнопкой «Ознакомлен»</span>
                </span>
                {requiresAck && (
                  <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                )}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active "Ознакомлен" chip + recipient selector */}
      <AnimatePresence>
        {requiresAck && !editingMessage && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mb-1.5 overflow-hidden"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowAckPicker((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1 text-[11.5px] font-medium text-foreground hover:bg-muted/80 transition-colors"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                <span>
                  Ознакомлен:{" "}
                  {ackTargetUserIds.length === 0
                    ? "Все сотрудники"
                    : `Выбрано ${ackTargetUserIds.length}`}
                </span>
                <span className="text-[10.5px] text-muted-foreground underline ml-0.5">
                  {showAckPicker ? "скрыть" : "выбрать"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRequiresAck(false);
                  setAckTargetUserIds([]);
                  setShowAckPicker(false);
                }}
                aria-label="Отменить ознакомление"
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {showAckPicker && (
              <div className="mt-1.5 max-h-36 overflow-y-auto rounded-xl border border-border bg-card p-1.5 space-y-0.5">
                <button
                  type="button"
                  onClick={() => setAckTargetUserIds([])}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[12px] transition-colors",
                    ackTargetUserIds.length === 0
                      ? "bg-foreground text-background font-medium"
                      : "text-foreground hover:bg-muted"
                  )}
                >
                  <span>Все сотрудники клуба</span>
                  {ackTargetUserIds.length === 0 && <span>✓</span>}
                </button>
                {members
                  .filter((m) => m.userId !== currentUserId)
                  .map((m) => {
                    const selected = ackTargetUserIds.includes(m.userId);
                    return (
                      <button
                        key={m.userId}
                        type="button"
                        onClick={() =>
                          setAckTargetUserIds((prev) =>
                            prev.includes(m.userId)
                              ? prev.filter((id) => id !== m.userId)
                              : [...prev, m.userId]
                          )
                        }
                        className={cn(
                          "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[12px] transition-colors",
                          selected
                            ? "bg-foreground text-background font-medium"
                            : "text-foreground hover:bg-muted"
                        )}
                      >
                        <span className="truncate">
                          {m.fullName}{" "}
                          <span className={selected ? "opacity-75" : "text-muted-foreground"}>
                            · {m.roleLabel}
                          </span>
                        </span>
                        {selected && <span className="ml-2 shrink-0">✓</span>}
                      </button>
                    );
                  })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reply or Edit bar */}
      <AnimatePresence>
        {(replyTo || editingMessage) && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mb-2 overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-1.5">
              <div className="flex items-center gap-2 min-w-0">
                {editingMessage ? (
                  <Pencil className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                ) : (
                  <Reply className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0">
                  <p className="text-[11.5px] font-semibold text-foreground truncate">
                    {editingMessage ? "Редактирование" : `Ответ ${replyTo?.senderName}`}
                  </p>
                  <p className="text-[12px] text-muted-foreground truncate">
                    {(editingMessage || replyTo)?.body || "Вложение"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={editingMessage ? onCancelEdit : onCancelReply}
                className="rounded p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Attachment preview strip */}
      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {attachments.map((att, idx) => (
            <div
              key={`${att.url}-${idx}`}
              className="relative flex items-center gap-2 rounded-xl border border-border bg-card px-2 py-1.5"
            >
              {att.type === "image" ? (
                <img
                  src={att.url}
                  alt={att.name}
                  className="h-10 w-10 rounded-lg object-cover"
                />
              ) : (
                <FileText className="h-4 w-4 text-muted-foreground" />
              )}
              <span className="max-w-[120px] truncate text-[12px] text-foreground">
                {att.name}
              </span>
              <button
                type="button"
                onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                className="rounded-full bg-muted p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Voice Recording Bar OR Telegram-style Pill Composer */}
      {isRecording ? (
        <div className="flex items-center justify-between gap-3 rounded-full border border-rose-500/30 bg-rose-500/8 px-3.5 py-2">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
            <span className="text-[13px] font-medium tabular-nums text-foreground">
              {formatDuration(recordSeconds)}
            </span>
            <span className="text-[12px] text-muted-foreground">Запись...</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stopVoiceRecording(false)}
              className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive transition-colors"
              title="Отменить"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => stopVoiceRecording(true)}
              className="flex h-8 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-[12.5px] font-medium text-background hover:opacity-90 active:scale-95 transition-all"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Отправить</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-end gap-2">
          {/* Clean wide pill input with trailing paperclip like Telegram */}
          <div className="flex flex-1 min-w-0 items-end rounded-[22px] border border-border bg-muted/45 pl-4 pr-1.5 py-1 focus-within:border-foreground/30 focus-within:bg-background transition-colors">
            <textarea
              ref={textareaRef}
              rows={1}
              defaultValue=""
              onChange={(e) => handleTextChange(e.target.value)}
              onFocus={() => setAttachMenuOpen(false)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder="Сообщение"
              className="max-h-[124px] w-full resize-none bg-transparent py-1.5 text-[15px] leading-snug text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {!editingMessage && (
              <button
                type="button"
                disabled={isUploading}
                onClick={() => setAttachMenuOpen((v) => !v)}
                aria-label="Прикрепить"
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors mb-0.5",
                  attachMenuOpen
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {isUploading ? (
                  <Loader2 className="h-[18px] w-[18px] animate-spin" />
                ) : (
                  <Paperclip className="h-[18px] w-[18px]" />
                )}
              </button>
            )}
          </div>

          {/* Primary circular Send button (always Send by default) */}
          <button
            type="button"
            disabled={isSending || isUploading || !canSend}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void handleSubmit()}
            aria-label="Отправить"
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all active:scale-90",
              canSend
                ? "bg-foreground text-background shadow-xs hover:opacity-90"
                : "bg-muted text-muted-foreground opacity-60"
            )}
          >
            {isSending ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin" />
            ) : (
              <ArrowUp className="h-5 w-5 stroke-[2.25]" />
            )}
          </button>
        </div>
      )}
    </div>
  );
}
