"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDown,
  ArrowLeft,
  Bell,
  BellOff,
  Loader2,
  Pin,
  Search,
  Settings2,
  X,
} from "lucide-react";
import type {
  ChatAttachment,
  ChatMember,
  ChatMessageItem,
  ChatRealtimeEvent,
  ChatTopicColor,
  ChatTopicIcon,
  ChatTopicReadReceipt,
  ChatTopicSummary,
} from "@/lib/chat-types";
import { cn } from "@/lib/utils";
import {
  formatDateDivider,
  getInitials,
  getTopicColorClass,
  TopicIconGlyph,
} from "./chat-ui-utils";
import { TopicListPane } from "./TopicListPane";
import { MessageBubble } from "./MessageBubble";
import { MessageComposer } from "./MessageComposer";
import {
  ForwardModal,
  MediaLightbox,
  MobileMessageActionSheet,
  NewDmModal,
  TopicEditorModal,
} from "./ChatModals";

interface ClubChatWorkspaceProps {
  clubId: string;
  backHref?: string;
  heightClassName?: string;
}

export function ClubChatWorkspace({
  clubId,
  backHref,
  heightClassName = "h-dvh md:h-screen",
}: ClubChatWorkspaceProps) {
  const searchParams = useSearchParams();
  const initialTopicParam = Number(searchParams.get("topic") || 0);

  const [me, setMe] = useState<{
    userId: string;
    fullName: string;
    isOwner: boolean;
    isManager: boolean;
    roleLabel: string;
    clubName: string;
  } | null>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [topics, setTopics] = useState<ChatTopicSummary[]>([]);
  const [activeTopicId, setActiveTopicId] = useState<number | null>(null);
  const [mobileView, setMobileView] = useState<"list" | "chat">(
    initialTopicParam > 0 ? "chat" : "list"
  );

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [pinnedMessages, setPinnedMessages] = useState<ChatMessageItem[]>([]);
  const [readReceipts, setReadReceipts] = useState<ChatTopicReadReceipt[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingTopics, setLoadingTopics] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [replyTo, setReplyTo] = useState<ChatMessageItem | null>(null);
  const [editingMessage, setEditingMessage] = useState<ChatMessageItem | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});

  // Search state
  const [showTopicSearch, setShowTopicSearch] = useState(false);
  const [topicSearchQuery, setTopicSearchQuery] = useState("");
  const [globalSearchResults, setGlobalSearchResults] = useState<
    Array<{
      id: number;
      topicId: number;
      topicTitle: string;
      senderName: string;
      body: string;
      createdAt: string;
    }>
  >([]);

  // Modals & sheets
  const [topicModalOpen, setTopicModalOpen] = useState(false);
  const [editingTopic, setEditingTopic] = useState<ChatTopicSummary | null>(null);
  const [dmModalOpen, setDmModalOpen] = useState(false);
  const [forwardingMessage, setForwardingMessage] = useState<ChatMessageItem | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [mobileSheetMessage, setMobileSheetMessage] = useState<ChatMessageItem | null>(null);

  // Scroll tracking
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomAnchorRef = useRef<HTMLDivElement | null>(null);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const activeTopicIdRef = useRef<number | null>(null);
  const messagesRef = useRef<ChatMessageItem[]>([]);
  const meRef = useRef(me);
  const typingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const sseLiveRef = useRef(false);
  const lastSseBeatRef = useRef(0);
  const lastSyncAtRef = useRef(0);
  const sseReconnectRef = useRef<(() => void) | null>(null);

  const readCache = useCallback(<T,>(key: string): T | null => {
    if (typeof window === "undefined") return null;
    try {
      const raw = localStorage.getItem(`dashadmin_chat_v1:${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }, []);

  const writeCache = useCallback((key: string, value: unknown) => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(`dashadmin_chat_v1:${key}`, JSON.stringify(value));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  useEffect(() => {
    activeTopicIdRef.current = activeTopicId;
  }, [activeTopicId]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    meRef.current = me;
  }, [me]);

  const activeTopic = useMemo(
    () => topics.find((t) => t.id === activeTopicId) || null,
    [topics, activeTopicId]
  );

  const scrollToBottom = useCallback((smooth = true) => {
    requestAnimationFrame(() => {
      bottomAnchorRef.current?.scrollIntoView({
        behavior: smooth ? "smooth" : "auto",
      });
    });
  }, []);

  const markTopicRead = useCallback(
    async (topicId: number, lastMessageId?: number) => {
      try {
        await fetch(`/api/clubs/${clubId}/chat/topics/${topicId}/read`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messageId: lastMessageId || 0 }),
        });
        setTopics((prev) =>
          prev.map((t) =>
            t.id === topicId
              ? { ...t, unreadCount: 0, unreadMentionsCount: 0, unreadReactionsCount: 0 }
              : t
          )
        );
      } catch {
        // ignore transient read receipt failure
      }
    },
    [clubId]
  );

  const fetchTopics = useCallback(
    async (autoSelect = false) => {
      if (autoSelect) {
        const cached = readCache<{
          me: typeof me;
          members: ChatMember[];
          topics: ChatTopicSummary[];
        }>(`topics:${clubId}`);
        if (cached && Array.isArray(cached.topics) && cached.topics.length > 0) {
          if (cached.me) setMe(cached.me);
          if (cached.members) setMembers(cached.members);
          setTopics(cached.topics);
          setLoadingTopics(false);
          const requested =
            initialTopicParam > 0
              ? cached.topics.find((t) => t.id === initialTopicParam)
              : null;
          const fallback = cached.topics.find((t) => t.kind === "topic") || cached.topics[0];
          const chosen = requested || fallback;
          if (chosen && !activeTopicIdRef.current) {
            setActiveTopicId(chosen.id);
          }
        }
      }

      try {
        const res = await fetch(`/api/clubs/${clubId}/chat/topics`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        setMe(data.me);
        setMembers(data.members || []);
        const list: ChatTopicSummary[] = data.topics || [];
        setTopics(list);
        writeCache(`topics:${clubId}`, {
          me: data.me,
          members: data.members || [],
          topics: list,
        });

        if (autoSelect && list.length > 0 && !activeTopicIdRef.current) {
          const requested =
            initialTopicParam > 0 ? list.find((t) => t.id === initialTopicParam) : null;
          const fallback = list.find((t) => t.kind === "topic") || list[0];
          const chosen = requested || fallback;
          if (chosen) {
            setActiveTopicId(chosen.id);
          }
        }
      } finally {
        setLoadingTopics(false);
      }
    },
    [clubId, initialTopicParam, readCache, writeCache]
  );

  const fetchMessages = useCallback(
    async (topicId: number) => {
      setReplyTo(null);
      setEditingMessage(null);
      setTypingUsers({});
      setShowTopicSearch(false);
      setTopicSearchQuery("");

      const cached = readCache<{
        messages: ChatMessageItem[];
        pinnedMessages: ChatMessageItem[];
        readReceipts: ChatTopicReadReceipt[];
      }>(`msgs:${clubId}:${topicId}`);

      if (cached && Array.isArray(cached.messages)) {
        setMessages(cached.messages);
        setPinnedMessages(cached.pinnedMessages || []);
        setReadReceipts(cached.readReceipts || []);
        setLoadingMessages(false);
        scrollToBottom(false);
      } else {
        setLoadingMessages(true);
      }

      try {
        const res = await fetch(`/api/clubs/${clubId}/chat/topics/${topicId}/messages?limit=50`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        const loaded: ChatMessageItem[] = data.messages || [];
        setMessages(loaded);
        setPinnedMessages(data.pinnedMessages || []);
        setReadReceipts(data.readReceipts || []);
        setHasMore(Boolean(data.hasMore));
        writeCache(`msgs:${clubId}:${topicId}`, {
          messages: loaded.slice(-50),
          pinnedMessages: data.pinnedMessages || [],
          readReceipts: data.readReceipts || [],
        });
        if (!cached) {
          scrollToBottom(false);
        }

        const lastMsg = loaded[loaded.length - 1];
        if (lastMsg) {
          void markTopicRead(topicId, lastMsg.id);
        }
      } finally {
        setLoadingMessages(false);
      }
    },
    [clubId, markTopicRead, readCache, scrollToBottom, writeCache]
  );

  const loadOlderMessages = async () => {
    if (!activeTopicId || loadingOlder || !hasMore || messages.length === 0) return;
    const oldestId = messages[0].id;
    const container = messagesContainerRef.current;
    const prevScrollHeight = container?.scrollHeight || 0;

    setLoadingOlder(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/chat/topics/${activeTopicId}/messages?beforeId=${oldestId}&limit=50`
      );
      if (!res.ok) return;
      const data = await res.json();
      const older: ChatMessageItem[] = data.messages || [];
      setMessages((prev) => [...older, ...prev]);
      setHasMore(Boolean(data.hasMore));

      requestAnimationFrame(() => {
        if (container) {
          container.scrollTop = container.scrollHeight - prevScrollHeight;
        }
      });
    } finally {
      setLoadingOlder(false);
    }
  };

  // Initial load
  useEffect(() => {
    void fetchTopics(true);
  }, [fetchTopics]);

  // Load messages whenever activeTopicId changes
  useEffect(() => {
    if (activeTopicId) {
      void fetchMessages(activeTopicId);
    }
  }, [activeTopicId, fetchMessages]);

  // Resilient real-time sync fallback (works behind Nginx/PM2/mobile sleep even if SSE drops)
  useEffect(() => {
    const syncActiveTopic = async () => {
      if (document.visibilityState !== "visible") return;
      const topicId = activeTopicIdRef.current;
      if (!topicId) return;

      const currentMsgs = messagesRef.current;
      let lastId = 0;
      for (let i = currentMsgs.length - 1; i >= 0; i--) {
        if (currentMsgs[i].id > 0) {
          lastId = currentMsgs[i].id;
          break;
        }
      }

      lastSyncAtRef.current = Date.now();

      try {
        const res = await fetch(
          `/api/clubs/${clubId}/chat/topics/${topicId}/messages?afterId=${lastId}&limit=50`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = await res.json();
        const incoming: ChatMessageItem[] = data.messages || [];

        if (Array.isArray(data.readReceipts)) {
          setReadReceipts(data.readReceipts);
        }
        if (Array.isArray(data.pinnedMessages)) {
          setPinnedMessages(data.pinnedMessages);
        }
        if (Array.isArray(data.typingUsers)) {
          const nextTyping: Record<string, string> = {};
          for (const t of data.typingUsers) {
            if (t?.userId && t.userId !== meRef.current?.userId) {
              nextTyping[t.userId] = t.fullName || "Сотрудник";
            }
          }
          setTypingUsers((prev) => {
            const prevKeys = Object.keys(prev);
            const nextKeys = Object.keys(nextTyping);
            if (
              prevKeys.length === nextKeys.length &&
              nextKeys.every((k) => prev[k] === nextTyping[k])
            ) {
              return prev;
            }
            return nextTyping;
          });
        }

        const acksMap = data.acksByMessage as Record<string, ChatMessageItem["ackUsers"]> | undefined;
        const reactionsMap = data.reactionsByMessage as Record<string, ChatMessageItem["reactions"]> | undefined;
        const myId = meRef.current?.userId;

        if (incoming.length > 0 || acksMap || reactionsMap) {
          setMessages((prev) => {
            let changed = false;
            const updatedPrev = prev.map((m) => {
              if (m.id <= 0) return m;
              const mid = String(m.id);
              let nextMsg = m;

              if (acksMap && m.requiresAck) {
                const nextAcks = acksMap[mid] || [];
                const prevAckKey = m.ackUsers.map((u) => u.userId).join(",");
                const nextAckKey = nextAcks.map((u) => u.userId).join(",");
                if (prevAckKey !== nextAckKey) {
                  changed = true;
                  nextMsg = {
                    ...nextMsg,
                    ackUsers: nextAcks,
                    acknowledgedByMe: Boolean(myId && nextAcks.some((u) => u.userId === myId)),
                  };
                }
              }

              if (reactionsMap) {
                const nextReactions = reactionsMap[mid] || [];
                const prevReactKey = m.reactions.map((r) => `${r.emoji}:${r.count}:${r.reactedByMe}`).join("|");
                const nextReactKey = nextReactions.map((r) => `${r.emoji}:${r.count}:${r.reactedByMe}`).join("|");
                if (prevReactKey !== nextReactKey) {
                  changed = true;
                  nextMsg = { ...nextMsg, reactions: nextReactions };
                }
              }

              return nextMsg;
            });

            if (incoming.length > 0) {
              const existingIds = new Set(updatedPrev.map((m) => m.id));
              const fresh = incoming.filter((m) => !existingIds.has(m.id));
              if (fresh.length > 0) {
                return [...updatedPrev, ...fresh];
              }
            }

            return changed ? updatedPrev : prev;
          });

          if (incoming.length > 0) {
            const container = messagesContainerRef.current;
            const nearBottom =
              !container ||
              container.scrollHeight - container.scrollTop - container.clientHeight < 220;
            if (nearBottom) {
              scrollToBottom(true);
            }

            const newest = incoming[incoming.length - 1];
            if (newest && newest.senderId !== myId) {
              void markTopicRead(topicId, newest.id);
            }
          }
        }
      } catch {
        // ignore transient network errors
      }
    };

    // Adaptive fallback polling:
    // - When SSE is live: quiet reconciliation every 30s (saves ~15x DB/HTTP load)
    // - When SSE is down: fast 2s fallback until SSE reconnects
    const msgTimer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      const sseFresh = sseLiveRef.current && now - lastSseBeatRef.current < 35000;
      if (sseFresh && now - lastSyncAtRef.current < 30000) return;
      void syncActiveTopic();
    }, 2000);

    const topicTimer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      const sseFresh = sseLiveRef.current && now - lastSseBeatRef.current < 35000;
      if (sseFresh) return;
      void fetchTopics(false);
    }, 6000);

    const onWake = () => {
      if (document.visibilityState === "visible") {
        const stale = !sseLiveRef.current || Date.now() - lastSseBeatRef.current > 20000;
        if (stale) {
          sseReconnectRef.current?.();
        }
        void syncActiveTopic();
        void fetchTopics(false);
      }
    };

    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    window.addEventListener("online", onWake);

    return () => {
      clearInterval(msgTimer);
      clearInterval(topicTimer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("online", onWake);
    };
  }, [clubId, fetchTopics, markTopicRead, scrollToBottom]);

  // Real-time SSE subscription with heartbeat watchdog & auto-reconnect
  useEffect(() => {
    let source: EventSource | null = null;
    let disposed = false;

    const handleMessageEvent = (ev: MessageEvent) => {
      sseLiveRef.current = true;
      lastSseBeatRef.current = Date.now();
      try {
        const event = JSON.parse(ev.data) as ChatRealtimeEvent;
        const currentTopicId = activeTopicIdRef.current;
        const currentUserId = meRef.current?.userId;

        if (event.type === "topic:updated") {
          void fetchTopics(false);
          return;
        }

        if (event.type === "message:new") {
          const msg = event.message;
          const isCurrentTopic = event.topicId === currentTopicId;

          // Update topic preview & unread counter
          setTopics((prev) => {
            const updated = prev.map((t) => {
              if (t.id !== event.topicId) return t;
              const isFromOther = msg.senderId !== currentUserId;
              return {
                ...t,
                lastMessageAt: msg.createdAt,
                unreadCount: isCurrentTopic
                  ? 0
                  : isFromOther
                    ? t.unreadCount + 1
                    : t.unreadCount,
                lastMessagePreview: {
                  id: msg.id,
                  senderName: msg.senderName,
                  body: msg.body,
                  messageType: msg.messageType,
                  hasAttachments: msg.attachments.length > 0,
                  attachmentType: msg.attachments[0]?.type,
                  createdAt: msg.createdAt,
                },
              };
            });
            return updated.sort((a, b) => {
              if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
              const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
              const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
              return tb - ta;
            });
          });

          if (isCurrentTopic) {
            setMessages((prev) => {
              if (prev.some((m) => m.id === msg.id)) return prev;
              // Replace matching optimistic message if SSE arrived before POST response
              if (msg.senderId === currentUserId) {
                const tempIdx = prev.findIndex(
                  (m) => m.id < 0 && m.clientStatus === "sending" && m.body === msg.body
                );
                if (tempIdx >= 0) {
                  const next = [...prev];
                  next[tempIdx] = msg;
                  return next;
                }
              }
              return [...prev, msg];
            });
            scrollToBottom(true);
            if (msg.senderId !== currentUserId) {
              void markTopicRead(event.topicId, msg.id);
            }
          }
          return;
        }

        if (event.type === "message:updated" && event.topicId === currentTopicId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === event.message.id
                ? {
                    ...event.message,
                    acknowledgedByMe: event.message.ackUsers.some((u) => u.userId === currentUserId),
                  }
                : m
            )
          );
          setPinnedMessages((prev) => {
            const without = prev.filter((m) => m.id !== event.message.id);
            return event.message.isPinned ? [event.message, ...without].slice(0, 5) : without;
          });
          return;
        }

        if (event.type === "message:deleted" && event.topicId === currentTopicId) {
          setMessages((prev) => prev.filter((m) => m.id !== event.messageId));
          setPinnedMessages((prev) => prev.filter((m) => m.id !== event.messageId));
          return;
        }

        if (event.type === "reaction:updated" && event.topicId === currentTopicId) {
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== event.messageId) return m;
              const myName = meRef.current?.fullName;
              const hydratedReactions = event.reactions.map((r) => ({
                ...r,
                reactedByMe: Boolean(myName && r.userNames.includes(myName)),
              }));
              return { ...m, reactions: hydratedReactions };
            })
          );
          return;
        }

        if (event.type === "ack:updated" && event.topicId === currentTopicId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === event.messageId
                ? {
                    ...m,
                    ackUsers: event.ackUsers,
                    acknowledgedByMe: event.ackUsers.some((u) => u.userId === currentUserId),
                  }
                : m
            )
          );
          return;
        }

        if (event.type === "read:updated" && event.topicId === currentTopicId) {
          setReadReceipts((prev) => {
            const existing = prev.find((r) => r.userId === event.userId);
            if (existing) {
              return prev.map((r) =>
                r.userId === event.userId
                  ? {
                      ...r,
                      lastReadMessageId: Math.max(r.lastReadMessageId, event.lastReadMessageId),
                    }
                  : r
              );
            }
            return [
              ...prev,
              {
                userId: event.userId,
                fullName: event.fullName,
                lastReadMessageId: event.lastReadMessageId,
                updatedAt: new Date().toISOString(),
              },
            ];
          });
          return;
        }

        if (event.type === "typing" && event.topicId === currentTopicId) {
          if (event.userId === currentUserId) return;
          const prevTimer = typingTimersRef.current.get(event.userId);
          if (prevTimer) clearTimeout(prevTimer);

          if (event.isTyping) {
            setTypingUsers((prev) => ({ ...prev, [event.userId]: event.fullName }));
            const timer = setTimeout(() => {
              setTypingUsers((prev) => {
                const copy = { ...prev };
                delete copy[event.userId];
                return copy;
              });
            }, 4500);
            typingTimersRef.current.set(event.userId, timer);
          } else {
            setTypingUsers((prev) => {
              const copy = { ...prev };
              delete copy[event.userId];
              return copy;
            });
          }
        }
      } catch {
        // ignore malformed SSE event
      }
    };

    const connect = () => {
      if (disposed) return;
      if (source) {
        try {
          source.close();
        } catch {
          // ignore
        }
      }
      sseLiveRef.current = false;
      const es = new EventSource(`/api/clubs/${clubId}/chat/stream`);
      source = es;

      const markBeat = () => {
        sseLiveRef.current = true;
        lastSseBeatRef.current = Date.now();
      };

      es.addEventListener("ready", markBeat);
      es.addEventListener("ping", markBeat);
      es.onmessage = handleMessageEvent;
      es.onerror = () => {
        sseLiveRef.current = false;
      };
    };

    sseReconnectRef.current = connect;
    connect();

    // Watchdog: reconnect SSE if no heartbeat/event received for > 35s while tab is visible
    const watchdog = setInterval(() => {
      if (disposed || document.visibilityState !== "visible") return;
      if (lastSseBeatRef.current > 0 && Date.now() - lastSseBeatRef.current > 35000) {
        connect();
      }
    }, 10000);

    return () => {
      disposed = true;
      sseReconnectRef.current = null;
      sseLiveRef.current = false;
      clearInterval(watchdog);
      source?.close();
      typingTimersRef.current.forEach((t) => clearTimeout(t));
      typingTimersRef.current.clear();
    };
  }, [clubId, fetchTopics, markTopicRead, scrollToBottom]);

  // Actions
  const handleSelectTopic = (topicId: number) => {
    if (topicId === activeTopicIdRef.current && messagesRef.current.length > 0) {
      const last = messagesRef.current[messagesRef.current.length - 1];
      if (last) void markTopicRead(topicId, last.id);
    }
    setActiveTopicId(topicId);
    setMobileView("chat");
  };

  const handleGlobalSearch = useCallback(
    async (q: string) => {
      if (q.trim().length < 2) {
        setGlobalSearchResults([]);
        return;
      }
      const res = await fetch(
        `/api/clubs/${clubId}/chat/search?q=${encodeURIComponent(q.trim())}`
      );
      if (res.ok) {
        const data = await res.json();
        setGlobalSearchResults(data.results || []);
      }
    },
    [clubId]
  );

  const jumpToMessage = useCallback((messageId: number) => {
    const el = document.getElementById(`chat-msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedMsgId(messageId);
      setTimeout(() => setHighlightedMsgId(null), 1600);
    }
  }, []);

  const handleSendMessage = async (payload: {
    body: string;
    attachments: ChatAttachment[];
    mentions: string[];
    mentionAll: boolean;
    requiresAck: boolean;
    ackTargetUserIds: string[];
  }) => {
    if (!activeTopicId) return;
    const topicId = activeTopicId;
    const currentReply = replyTo;
    const tempId = -Date.now();
    const nowIso = new Date().toISOString();

    const optimisticMsg: ChatMessageItem = {
      id: tempId,
      topicId,
      clubId: Number(clubId),
      senderId: me?.userId || null,
      senderName: me?.fullName || "Вы",
      senderRole: me?.roleLabel || "",
      messageType: "text",
      body: payload.body,
      attachments: payload.attachments,
      metadata: {
        mentions: payload.mentions,
        mentionAll: payload.mentionAll,
        ackTargetUserIds: payload.ackTargetUserIds,
      },
      replyToId: currentReply?.id || null,
      replyPreview: currentReply
        ? {
            id: currentReply.id,
            senderName: currentReply.senderName,
            body: currentReply.body,
            attachmentType: currentReply.attachments[0]?.type,
            isDeleted: false,
          }
        : null,
      forwardedFromId: null,
      isPinned: false,
      requiresAck: payload.requiresAck,
      editedAt: null,
      deletedAt: null,
      createdAt: nowIso,
      reactions: [],
      ackUsers: [],
      acknowledgedByMe: false,
      clientStatus: "sending",
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    setReplyTo(null);
    scrollToBottom(true);

    try {
      const res = await fetch(`/api/clubs/${clubId}/chat/topics/${topicId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          replyToId: currentReply?.id || null,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.message) {
          setMessages((prev) => {
            const alreadyReal = prev.some((m) => m.id === data.message.id);
            if (alreadyReal) {
              return prev.filter((m) => m.id !== tempId);
            }
            const hasTemp = prev.some((m) => m.id === tempId);
            return hasTemp
              ? prev.map((m) => (m.id === tempId ? data.message : m))
              : [...prev, data.message];
          });
          scrollToBottom(true);
        }
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...m, clientStatus: "failed" } : m))
        );
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, clientStatus: "failed" } : m))
      );
    }
  };

  const handleSaveEdit = async (messageId: number, body: string) => {
    const res = await fetch(`/api/clubs/${clubId}/chat/messages/${messageId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.message) {
        setMessages((prev) => prev.map((m) => (m.id === messageId ? data.message : m)));
      }
    }
  };

  const handleDeleteMessage = async (message: ChatMessageItem) => {
    if (message.id <= 0) {
      setMessages((prev) => prev.filter((m) => m.id !== message.id));
      return;
    }
    const res = await fetch(`/api/clubs/${clubId}/chat/messages/${message.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== message.id));
    }
  };

  const handleTogglePinMessage = async (message: ChatMessageItem) => {
    if (message.id <= 0) return;
    const res = await fetch(`/api/clubs/${clubId}/chat/messages/${message.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPinned: !message.isPinned }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.message) {
        setMessages((prev) => prev.map((m) => (m.id === message.id ? data.message : m)));
      }
    }
  };

  const handleToggleReaction = async (messageId: number, emoji: string) => {
    if (messageId <= 0) return;
    const myName = me?.fullName || "Вы";

    // Optimistic update
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const existing = m.reactions.find((r) => r.emoji === emoji);
        let nextReactions = m.reactions;
        if (existing) {
          if (existing.reactedByMe) {
            nextReactions =
              existing.count <= 1
                ? m.reactions.filter((r) => r.emoji !== emoji)
                : m.reactions.map((r) =>
                    r.emoji === emoji
                      ? {
                          ...r,
                          count: r.count - 1,
                          reactedByMe: false,
                          userNames: r.userNames.filter((n) => n !== myName),
                        }
                      : r
                  );
          } else {
            nextReactions = m.reactions.map((r) =>
              r.emoji === emoji
                ? {
                    ...r,
                    count: r.count + 1,
                    reactedByMe: true,
                    userNames: [...r.userNames, myName],
                  }
                : r
            );
          }
        } else {
          nextReactions = [
            ...m.reactions,
            { emoji, count: 1, reactedByMe: true, userNames: [myName] },
          ];
        }
        return { ...m, reactions: nextReactions };
      })
    );

    const res = await fetch(`/api/clubs/${clubId}/chat/messages/${messageId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emoji }),
    });
    if (res.ok) {
      const data = await res.json();
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reactions: data.reactions || [] } : m))
      );
    }
  };

  const handleAcknowledge = async (messageId: number) => {
    if (messageId <= 0) return;
    if (me?.userId) {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId || m.acknowledgedByMe) return m;
          const already = m.ackUsers.some((u) => u.userId === me.userId);
          return {
            ...m,
            acknowledgedByMe: true,
            ackUsers: already
              ? m.ackUsers
              : [
                  ...m.ackUsers,
                  {
                    userId: me.userId,
                    fullName: me.fullName,
                    acknowledgedAt: new Date().toISOString(),
                  },
                ],
          };
        })
      );
    }

    const res = await fetch(`/api/clubs/${clubId}/chat/messages/${messageId}/ack`, {
      method: "POST",
    });
    if (res.ok) {
      const data = await res.json();
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, ackUsers: data.ackUsers || [], acknowledgedByMe: true }
            : m
        )
      );
    }
  };

  const handleForwardToTopic = async (targetTopicId: number, msg: ChatMessageItem) => {
    await fetch(`/api/clubs/${clubId}/chat/topics/${targetTopicId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body: msg.body,
        attachments: msg.attachments,
        forwardedFromId: msg.id,
      }),
    });
    handleSelectTopic(targetTopicId);
  };

  const handleToggleMuteTopic = async () => {
    if (!activeTopic) return;
    const nextMuted = !activeTopic.isMuted;
    setTopics((prev) =>
      prev.map((t) => (t.id === activeTopic.id ? { ...t, isMuted: nextMuted } : t))
    );
    await fetch(`/api/clubs/${clubId}/chat/topics/${activeTopic.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isMuted: nextMuted }),
    });
  };

  const handleSaveTopic = async (data: {
    title: string;
    description: string;
    icon: ChatTopicIcon;
    accentColor: ChatTopicColor;
    isPinned: boolean;
    isClosed: boolean;
    allowedRoles: string[] | null;
  }) => {
    if (editingTopic) {
      await fetch(`/api/clubs/${clubId}/chat/topics/${editingTopic.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      await fetchTopics(false);
    } else {
      const res = await fetch(`/api/clubs/${clubId}/chat/topics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "topic", ...data }),
      });
      if (res.ok) {
        const created = await res.json();
        await fetchTopics(false);
        if (created.topicId) {
          handleSelectTopic(created.topicId);
        }
      }
    }
  };

  const handleDeleteTopic = async (topicId: number) => {
    const res = await fetch(`/api/clubs/${clubId}/chat/topics/${topicId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await fetchTopics(true);
      setMobileView("list");
    }
  };

  const handleStartDm = async (targetUserId: string) => {
    const res = await fetch(`/api/clubs/${clubId}/chat/topics`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "dm", targetUserId }),
    });
    if (res.ok) {
      const data = await res.json();
      await fetchTopics(false);
      if (data.topicId) {
        handleSelectTopic(data.topicId);
      }
    }
  };

  const filteredMessages = useMemo(() => {
    const q = topicSearchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.body.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q)
    );
  }, [messages, topicSearchQuery]);

  const typingText = useMemo(() => {
    const names = Object.values(typingUsers).map((n) => n.split(" ")[0]);
    if (names.length === 0) return null;
    if (names.length === 1) return `${names[0]} печатает...`;
    return `${names.slice(0, 2).join(", ")} печатают...`;
  }, [typingUsers]);

  const handleScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(distanceFromBottom > 220);
    if (el.scrollTop < 80 && hasMore && !loadingOlder) {
      void loadOlderMessages();
    }
  };

  if (loadingTopics) {
    return (
      <div className={cn("flex items-center justify-center bg-background", heightClassName)}>
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className={cn("relative flex w-full overflow-hidden bg-background", heightClassName)}>
      {/* Left Pane: Topic List (always visible on md+, animated base layer on mobile) */}
      <div
        className={cn(
          "h-full w-full md:w-[320px] lg:w-[350px] shrink-0",
          mobileView === "chat" ? "hidden md:block" : "block"
        )}
      >
        <TopicListPane
          clubName={me?.clubName || "Клуб"}
          backHref={backHref}
          topics={topics}
          activeTopicId={activeTopicId}
          isManager={Boolean(me?.isManager)}
          onSelectTopic={handleSelectTopic}
          onOpenCreateTopic={() => {
            setEditingTopic(null);
            setTopicModalOpen(true);
          }}
          onOpenNewDm={() => setDmModalOpen(true)}
          onGlobalSearch={(q) => void handleGlobalSearch(q)}
          globalSearchResults={globalSearchResults}
          onSelectSearchResult={(topicId, msgId) => {
            handleSelectTopic(topicId);
            setTimeout(() => jumpToMessage(msgId), 450);
          }}
        />
      </div>

      {/* Right Pane: Active Topic Stream (stable container so MessageComposer never unmounts) */}
      <div
        className={cn(
          "relative flex h-full flex-1 flex-col min-w-0 bg-muted/15",
          mobileView === "list" ? "hidden md:flex" : "flex"
        )}
      >
          {!activeTopic ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <p className="text-[14px] font-medium text-foreground">Выберите тему слева</p>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                Все обсуждения смен, поломок и закупок собраны в одном месте
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="shrink-0 border-b border-border bg-background px-3 sm:px-4 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setMobileView("list")}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground md:hidden"
                      aria-label="Назад к темам"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>

                    {activeTopic.kind === "dm" ? (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card text-[12px] font-semibold text-foreground">
                        {getInitials(activeTopic.title)}
                      </div>
                    ) : (
                      <div
                        className={cn(
                          "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                          getTopicColorClass(activeTopic.accentColor)
                        )}
                      >
                        <TopicIconGlyph icon={activeTopic.icon} className="h-4 w-4" />
                      </div>
                    )}

                    <div className="min-w-0">
                      <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground truncate">
                        {activeTopic.title}
                      </h2>
                      <p className="text-[11.5px] text-muted-foreground truncate">
                        {typingText ? (
                          <span className="inline-flex items-center gap-1.5 text-sky-500 dark:text-sky-400 font-medium">
                            <span className="inline-flex gap-0.5">
                              <span className="h-1 w-1 rounded-full bg-current animate-bounce [animation-delay:0ms]" />
                              <span className="h-1 w-1 rounded-full bg-current animate-bounce [animation-delay:150ms]" />
                              <span className="h-1 w-1 rounded-full bg-current animate-bounce [animation-delay:300ms]" />
                            </span>
                            <span>{typingText}</span>
                          </span>
                        ) : activeTopic.kind === "dm" ? (
                          activeTopic.dmPeer?.roleLabel || "Личный чат"
                        ) : (
                          activeTopic.description || `${members.length} участников`
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setShowTopicSearch((v) => !v);
                        setTopicSearchQuery("");
                      }}
                      title="Поиск в теме"
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-lg transition-colors",
                        showTopicSearch
                          ? "bg-muted text-foreground"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      )}
                    >
                      <Search className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleMuteTopic()}
                      title={activeTopic.isMuted ? "Включить уведомления" : "Отключить уведомления"}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    >
                      {activeTopic.isMuted ? (
                        <BellOff className="h-4 w-4" />
                      ) : (
                        <Bell className="h-4 w-4" />
                      )}
                    </button>
                    {me?.isManager && activeTopic.kind === "topic" && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTopic(activeTopic);
                          setTopicModalOpen(true);
                        }}
                        title="Настройки темы"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                      >
                        <Settings2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* In-topic search bar */}
                <AnimatePresence>
                  {showTopicSearch && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className="mt-2 overflow-hidden"
                    >
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                        <input
                          type="text"
                          autoFocus
                          value={topicSearchQuery}
                          onChange={(e) => setTopicSearchQuery(e.target.value)}
                          placeholder="Поиск по сообщениям в теме..."
                          className="h-8 w-full rounded-lg border border-border bg-muted/40 pl-8 pr-8 text-[12.5px] text-foreground focus:outline-none"
                        />
                        {topicSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setTopicSearchQuery("")}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Pinned Message Banner */}
              {pinnedMessages.length > 0 && (
                <button
                  type="button"
                  onClick={() => jumpToMessage(pinnedMessages[0].id)}
                  className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card/80 px-4 py-1.5 text-left hover:bg-muted/60 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Pin className="h-3.5 w-3.5 shrink-0 text-amber-500 rotate-45" />
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-foreground">
                        Закреплено · {pinnedMessages[0].senderName}
                      </span>
                      <p className="text-[12px] text-muted-foreground truncate">
                        {pinnedMessages[0].body || "Вложение"}
                      </p>
                    </div>
                  </div>
                  {pinnedMessages.length > 1 && (
                    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10.5px] tabular-nums text-muted-foreground">
                      1/{pinnedMessages.length}
                    </span>
                  )}
                </button>
              )}

              {/* Messages Stream */}
              <div
                ref={messagesContainerRef}
                onScroll={handleScroll}
                className="relative flex-1 overflow-y-auto overflow-x-hidden py-3"
              >
                {loadingOlder && (
                  <div className="flex justify-center py-2">
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  </div>
                )}

                {loadingMessages ? (
                  <div className="flex h-full items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : filteredMessages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                    <p className="text-[13.5px] font-medium text-foreground">
                      {topicSearchQuery ? "Ничего не найдено" : "Пока нет сообщений"}
                    </p>
                    <p className="mt-1 text-[12px] text-muted-foreground">
                      {topicSearchQuery
                        ? "Попробуйте другой запрос"
                        : "Напишите первое сообщение, прикрепите фото или запишите голосовое"}
                    </p>
                  </div>
                ) : (
                  <div className="pb-2">
                    {filteredMessages.map((msg, idx) => {
                      const prev = filteredMessages[idx - 1];
                      const prevDate = prev ? formatDateDivider(prev.createdAt) : null;
                      const currDate = formatDateDivider(msg.createdAt);
                      const showDateDivider = currDate !== prevDate;

                      const isOwn = Boolean(me?.userId && msg.senderId === me.userId);
                      const sameSenderAsPrev =
                        !showDateDivider &&
                        prev &&
                        prev.senderId === msg.senderId &&
                        prev.messageType === "text" &&
                        new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() <
                          5 * 60 * 1000;

                      const readByNames = isOwn
                        ? readReceipts
                            .filter(
                              (r) =>
                                r.userId !== me?.userId && r.lastReadMessageId >= msg.id
                            )
                            .map((r) => r.fullName)
                        : [];

                      return (
                        <React.Fragment key={msg.id}>
                          {showDateDivider && (
                            <div className="my-3 flex justify-center">
                              <span className="rounded-full border border-border/70 bg-background px-3 py-0.5 text-[11px] font-medium text-muted-foreground">
                                {currDate}
                              </span>
                            </div>
                          )}
                          <MessageBubble
                            message={msg}
                            currentUserId={me?.userId || ""}
                            isOwn={isOwn}
                            showSenderHeader={!sameSenderAsPrev}
                            isHighlighted={highlightedMsgId === msg.id}
                            isManager={Boolean(me?.isManager)}
                            totalMembersCount={members.length}
                            readByNames={readByNames}
                            members={members}
                            onReply={(m) => {
                              setEditingMessage(null);
                              setReplyTo(m);
                            }}
                            onEdit={(m) => {
                              setReplyTo(null);
                              setEditingMessage(m);
                            }}
                            onDelete={(m) => void handleDeleteMessage(m)}
                            onTogglePin={(m) => void handleTogglePinMessage(m)}
                            onForward={(m) => setForwardingMessage(m)}
                            onToggleReaction={(id, emoji) =>
                              void handleToggleReaction(id, emoji)
                            }
                            onAcknowledge={(id) => void handleAcknowledge(id)}
                            onJumpToMessage={jumpToMessage}
                            onOpenImage={(url, name) => setLightboxImage({ url, name })}
                            onOpenMobileSheet={(m) => setMobileSheetMessage(m)}
                          />
                        </React.Fragment>
                      );
                    })}
                    <div ref={bottomAnchorRef} />
                  </div>
                )}

                {/* Scroll to bottom FAB */}
                <AnimatePresence>
                  {showScrollDown && (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.85 }}
                      onClick={() => scrollToBottom(true)}
                      aria-label="К последним сообщениям"
                      className="sticky bottom-3 left-[calc(100%-3.25rem)] z-20 flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-md hover:bg-muted"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>

              {/* Typing indicator bar above composer */}
              {typingText && (
                <div className="shrink-0 px-4 py-1 text-[11.5px] font-medium text-sky-500 dark:text-sky-400 flex items-center gap-1.5 bg-background">
                  <span className="inline-flex gap-0.5">
                    <span className="h-1 w-1 rounded-full bg-current animate-bounce [animation-delay:0ms]" />
                    <span className="h-1 w-1 rounded-full bg-current animate-bounce [animation-delay:150ms]" />
                    <span className="h-1 w-1 rounded-full bg-current animate-bounce [animation-delay:300ms]" />
                  </span>
                  <span className="truncate">{typingText}</span>
                </div>
              )}

              {/* Composer */}
              <MessageComposer
                disabled={Boolean(activeTopic.isClosed && !me?.isManager)}
                disabledReason="Тема закрыта — писать могут только владелец и управляющий"
                currentUserId={me?.userId || ""}
                isManager={Boolean(me?.isManager)}
                members={members}
                replyTo={replyTo}
                editingMessage={editingMessage}
                onCancelReply={() => setReplyTo(null)}
                onCancelEdit={() => setEditingMessage(null)}
                onTyping={(isTyping = true) => {
                  if (!activeTopicId) return;
                  void fetch(`/api/clubs/${clubId}/chat/topics/${activeTopicId}/typing`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ isTyping }),
                  });
                }}
                onSend={handleSendMessage}
                onSaveEdit={handleSaveEdit}
              />
            </>
          )}
        </div>

      {/* Modals & Sheets */}
      <TopicEditorModal
        open={topicModalOpen}
        topic={editingTopic}
        onClose={() => setTopicModalOpen(false)}
        onSave={handleSaveTopic}
        onDelete={handleDeleteTopic}
      />

      <NewDmModal
        open={dmModalOpen}
        members={members}
        currentUserId={me?.userId || ""}
        onClose={() => setDmModalOpen(false)}
        onSelectUser={handleStartDm}
      />

      <ForwardModal
        message={forwardingMessage}
        topics={topics}
        onClose={() => setForwardingMessage(null)}
        onForwardToTopic={handleForwardToTopic}
      />

      <MobileMessageActionSheet
        message={mobileSheetMessage}
        currentUserId={me?.userId || ""}
        isManager={Boolean(me?.isManager)}
        onClose={() => setMobileSheetMessage(null)}
        onReply={(m) => {
          setEditingMessage(null);
          setReplyTo(m);
        }}
        onEdit={(m) => {
          setReplyTo(null);
          setEditingMessage(m);
        }}
        onDelete={(m) => void handleDeleteMessage(m)}
        onTogglePin={(m) => void handleTogglePinMessage(m)}
        onForward={(m) => setForwardingMessage(m)}
        onToggleReaction={(id, emoji) => void handleToggleReaction(id, emoji)}
      />

      <MediaLightbox image={lightboxImage} onClose={() => setLightboxImage(null)} />
    </div>
  );
}
