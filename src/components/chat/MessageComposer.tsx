"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Camera,
  FileText,
  Loader2,
  Mic,
  Paperclip,
  Pencil,
  Reply,
  Send,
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
  isManager: boolean;
  members: ChatMember[];
  replyTo: ChatMessageItem | null;
  editingMessage: ChatMessageItem | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onTyping: () => void;
  onSend: (payload: {
    body: string;
    attachments: ChatAttachment[];
    mentions: string[];
    mentionAll: boolean;
    requiresAck: boolean;
  }) => Promise<void>;
  onSaveEdit: (messageId: number, body: string) => Promise<void>;
}

export function MessageComposer({
  disabled,
  disabledReason,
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
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [requiresAck, setRequiresAck] = useState(false);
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

  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.body);
      setAttachments([]);
      textareaRef.current?.focus();
    }
  }, [editingMessage]);

  useEffect(() => {
    if (replyTo) {
      textareaRef.current?.focus();
    }
  }, [replyTo]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [text]);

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
    return list.slice(0, 6);
  }, [mentionQuery, members]);

  const handleTextChange = (val: string) => {
    setText(val);

    // Detect @mention token at end of input
    const match = val.match(/(?:^|\s)@([А-Яа-яЁёA-Za-z0-9_.-]*)$/);
    setMentionQuery(match ? match[1] : null);

    const now = Date.now();
    if (val.trim() && now - lastTypingSentRef.current > 2500) {
      lastTypingSentRef.current = now;
      onTyping();
    }
  };

  const insertMention = (candidate: { id: string; insert: string }) => {
    const next = text.replace(/(^|\s)@[А-Яа-яЁёA-Za-z0-9_.-]*$/, `$1${candidate.insert}`);
    setText(next);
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
    const trimmed = text.trim();

    if (editingMessage) {
      if (!trimmed) return;
      setIsSending(true);
      try {
        await onSaveEdit(editingMessage.id, trimmed);
        setText("");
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
      });
      setText("");
      setAttachments([]);
      setSelectedMentions([]);
      setRequiresAck(false);
      setMentionQuery(null);
    } finally {
      setIsSending(false);
    }
  };

  if (disabled) {
    return (
      <div className="shrink-0 border-t border-border bg-background px-4 py-3 text-center text-[12.5px] text-muted-foreground pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {disabledReason || "Тема закрыта для новых сообщений"}
      </div>
    );
  }

  return (
    <div className="relative shrink-0 border-t border-border bg-background px-3 pt-2 pb-[max(0.65rem,env(safe-area-inset-bottom))]">
      {/* @Mention autocomplete popover */}
      <AnimatePresence>
        {mentionCandidates.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.14 }}
            className="absolute bottom-full left-3 right-3 mb-1.5 max-w-sm overflow-hidden rounded-xl border border-border bg-popover shadow-md z-30"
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

      {/* Reply or Edit bar */}
      <AnimatePresence>
        {(replyTo || editingMessage) && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mb-2 overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 rounded-lg border-l-2 border-foreground bg-muted/60 px-2.5 py-1.5">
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
              className="relative flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1.5"
            >
              {att.type === "image" ? (
                <img
                  src={att.url}
                  alt={att.name}
                  className="h-10 w-10 rounded object-cover"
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

      {/* Voice Recording Bar OR Standard Input Row */}
      {isRecording ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/8 px-3 py-2">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
            <span className="text-[13px] font-medium tabular-nums text-foreground">
              {formatDuration(recordSeconds)}
            </span>
            <span className="text-[12px] text-muted-foreground">Запись голосового...</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => stopVoiceRecording(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive transition-colors"
              title="Отменить"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => stopVoiceRecording(true)}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background hover:opacity-90 active:scale-95 transition-all"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>Отправить</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-end gap-1.5">
          {/* Attachment buttons */}
          {!editingMessage && (
            <div className="flex items-center gap-0.5 pb-0.5">
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                title="Прикрепить файл или фото"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                {isUploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Paperclip className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                disabled={isUploading}
                onClick={() => cameraInputRef.current?.click()}
                title="Сделать фото"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <Camera className="h-4 w-4" />
              </button>
              {isManager && (
                <button
                  type="button"
                  onClick={() => setRequiresAck((v) => !v)}
                  title="Требовать подтверждение «Ознакомлен»"
                  className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-xl transition-colors",
                    requiresAck
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <ShieldCheck className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          {/* Textarea */}
          <div className="flex-1 min-w-0">
            <textarea
              ref={textareaRef}
              rows={1}
              value={text}
              onChange={(e) => handleTextChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder={
                requiresAck
                  ? "Важное объявление (с кнопкой «Ознакомлен»)..."
                  : "Сообщение..."
              }
              className="w-full resize-none rounded-xl border border-border bg-muted/40 px-3 py-2 text-[14px] leading-snug text-foreground placeholder:text-muted-foreground focus:border-foreground/30 focus:bg-background focus:outline-none transition-colors"
            />
          </div>

          {/* Send or Mic button */}
          <div className="pb-0.5">
            {text.trim() || attachments.length > 0 || editingMessage ? (
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                disabled={isSending || isUploading}
                onClick={() => void handleSubmit()}
                aria-label="Отправить"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-foreground text-background hover:opacity-90 disabled:opacity-40 transition-opacity"
              >
                {isSending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </motion.button>
            ) : (
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => void startVoiceRecording()}
                aria-label="Записать голосовое"
                title="Записать голосовое сообщение"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <Mic className="h-4 w-4" />
              </motion.button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
