"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Users,
  MessageSquare,
  BellRing,
  Send,
  Sparkles,
  Bot,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  CheckCircle2,
  Monitor,
  Clock,
  Wallet,
  Crown,
  Plus,
  UserPlus,
  X,
  Ban,
  BookPlus,
  Check,
  CheckCheck,
  AlertCircle,
  Pencil,
  Copy,
  XCircle,
  Wifi,
  Link2,
  ArrowLeft,
  User,
  ChevronRight,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { ClubChatWorkspace } from "./ClubChatWorkspace";
import { ShiftFillPanel } from "./ShiftFillPanel";
import { cn } from "@/lib/utils";
import { useDashChatSocket } from "@/hooks/useDashChatSocket";

interface Props {
  clubId: string;
  backHref: string;
  heightClassName?: string;
}

interface ConversationItem {
  id: string;
  channel: "WHATSAPP" | "TELEGRAM" | "MAX";
  status: string;
  aiEnabled: boolean | null;
  aiTyping?: boolean;
  unreadCount: number;
  lastMessage: string | null;
  lastMessageAt: string;
  contact: {
    id: string;
    phone: string;
    name: string | null;
    tags?: string[];
    aiMemory?: string[];
  };
  account: {
    id: string;
    label: string;
    channel: string;
  };
}

interface MessageItem {
  id: string;
  direction: "INCOMING" | "OUTGOING";
  body: string;
  status: "PENDING" | "SENT" | "DELIVERED" | "READ" | "FAILED" | string;
  error?: string | null;
  createdAt: string;
}

interface EscalationItem {
  id: string;
  status: "PENDING" | "ANSWERED" | "DISMISSED";
  clientMessage: string;
  questionForManager: string;
  managerAnswer: string | null;
  aiFinalReply: string | null;
  createdAt: string;
  conversation: {
    id: string;
    channel: "WHATSAPP" | "TELEGRAM" | "MAX";
    contact: { id: string; phone: string; name: string | null };
    account: { id: string; label: string; channel: string };
  };
}

interface GuestCardProfile {
  name?: string;
  phone?: string;
  status?: string;
  isWhale?: boolean;
  valueCategory?: string;
  totalSpent?: number;
  balance?: number;
  bonusBalance?: number;
  bonusAccrued?: number;
  bonusSpent?: number;
  visits?: number;
  playedHours?: number;
  hourlyYield?: number;
  daysSince?: number | null;
  lastAuth?: string | null;
  favoriteZone?: string;
  favoriteSeat?: string;
  favoriteTariff?: string;
  preferredTime?: string;
  favoriteDay?: string;
  topDays?: string[];
  dayPattern?: string;
  gamerPersona?: string;
  nightSessionsCount?: number;
  packageCount?: number;
  packageSpentRub?: number;
  packageSpentBonus?: number;
  spentShop?: number;
  topupAdmin?: number;
  topupLK?: number;
  topupApp?: number;
  topSeats?: string[];
  topZones?: Array<{ zone: string; sessions: number; hours: number }>;
  topSeatsDetailed?: Array<{ seat: string; zone: string; count: number }>;
}

const PERSONA_LABELS: Record<string, string> = {
  night_owl: "Ночной игрок",
  console: "Консольщик",
  bootcamp: "Буткемп",
  vip: "VIP-зона",
};

const DAY_PATTERN_LABELS: Record<string, string> = {
  weekend: "Выходные",
  weekday: "Будни",
  mixed: "Все дни",
};

const SHORT_DAY_MAP: Record<string, string> = {
  Понедельник: "Пн",
  Вторник: "Вт",
  Среда: "Ср",
  Четверг: "Чт",
  Пятница: "Пт",
  Суббота: "Сб",
  Воскресенье: "Вс",
};

const CHANNEL_BADGE: Record<string, string> = {
  WHATSAPP:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  TELEGRAM:
    "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30",
  MAX: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30",
};

const TIME_LABELS: Record<string, string> = {
  morning: "Утро",
  day: "День",
  evening: "Вечер",
  night: "Ночь",
};

function formatDeliveryError(raw?: string | null, channel?: string): string {
  const err = (raw || "").trim();
  if (!err) return "Ошибка отправки — попробуйте другой мессенджер";
  const lower = err.toLowerCase();
  const chName =
    channel === "TELEGRAM" ? "Telegram" : channel === "WHATSAPP" ? "WhatsApp" : channel === "MAX" ? "MAX" : "мессенджере";

  if (/bot has restriction to input|chat\.control/i.test(lower)) {
    return "Системный аккаунт — ему нельзя отвечать";
  }
  if (/privacy|user_privacy|hidden|скрыт/i.test(lower)) {
    return `В ${chName} у гостя скрыт номер или запрещены сообщения от незнакомых`;
  }
  if (/not\.found|cannot found|not found|not registered|not on whatsapp|phone_not_occupied|не найден|не зарегистрирован/i.test(lower)) {
    return channel === "TELEGRAM"
      ? "Номер не найден в Telegram или скрыт настройками приватности"
      : `Гость не зарегистрирован в ${chName} по этому номеру`;
  }
  if (/peer_flood|flood|spam|restricted|blocked|banned|429|временно ограничен/i.test(lower)) {
    return `Временное ограничение на отправку у рабочего аккаунта ${chName} (антиспам)`;
  }
  if (/proxy|unreachable|timeout|disconnect|reconnect|socket|econn/i.test(lower)) {
    return `Сбой соединения или прокси у аккаунта ${chName}`;
  }
  return err;
}

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  active: {
    label: "Активный",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  },
  cooling: {
    label: "Остывает",
    cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  },
  churned: {
    label: "В оттоке",
    cls: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
  },
  newbie: {
    label: "Новичок",
    cls: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30",
  },
};

function extractRuPhone10(raw?: string | null): string | null {
  const s = String(raw || "");
  if (!s) return null;
  // Direct digits check (e.g. "+79991234567", "89991234567", "79991234567", "9991234567")
  const re = /(?:\+?7|8)?[\s\-()]*?(9\d{2})[\s\-()]*?(\d{3})[\s\-()]*?(\d{2})[\s\-()]*?(\d{2})(?!\d)/g;
  const m = re.exec(s);
  if (!m) return null;
  const digits = `${m[1]}${m[2]}${m[3]}${m[4]}`;
  return digits.length === 10 ? digits : null;
}

function getConversationPhone10(c: ConversationItem): string | null {
  const direct = extractRuPhone10(c.contact?.phone);
  if (direct) return direct;
  if (Array.isArray(c.contact?.aiMemory)) {
    for (const line of c.contact.aiMemory) {
      const fromMem = extractRuPhone10(line);
      if (fromMem) return fromMem;
    }
  }
  return null;
}

function getGuestGroupKey(c: ConversationItem): string {
  const phone10 = getConversationPhone10(c);
  if (phone10) return `phone:${phone10}`;
  return `contact:${c.contact?.id || c.id}`;
}

function shortChannelLabel(ch: string): string {
  if (ch === "WHATSAPP") return "WA";
  if (ch === "TELEGRAM") return "TG";
  if (ch === "MAX") return "MAX";
  return ch;
}

function hasCyrillicName(name?: string | null): boolean {
  return /[А-Яа-яЁё]{2,}/.test(String(name || ""));
}

const AVATAR_GRADIENTS = [
  "from-sky-500 to-blue-600",
  "from-emerald-500 to-teal-600",
  "from-violet-500 to-indigo-600",
  "from-amber-500 to-orange-600",
  "from-rose-500 to-pink-600",
  "from-cyan-500 to-sky-600",
];

function getAvatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

function getGuestInitials(name?: string | null): string {
  const cleaned = String(name || "").trim();
  if (!cleaned) return "?";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function formatShortConvTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  }
  const yest = new Date(now);
  yest.setDate(yest.getDate() - 1);
  if (
    d.getFullYear() === yest.getFullYear() &&
    d.getMonth() === yest.getMonth() &&
    d.getDate() === yest.getDate()
  ) {
    return "Вчера";
  }
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }).replace(".", "");
}

export function ClubUnifiedChat({ clubId, backHref, heightClassName = "h-dvh md:h-screen" }: Props) {
  const [mode, setMode] = useState<"team" | "guests" | "escalations" | "shift_fill">("team");

  // Mobile native Telegram-like navigation & keyboard viewport state
  const [isMobile, setIsMobile] = useState(false);
  const [mobileView, setMobileView] = useState<"list" | "chat" | "card">("list");
  const [showDesktopCard, setShowDesktopCard] = useState(false);
  const [mobileSheetMsg, setMobileSheetMsg] = useState<MessageItem | null>(null);
  const [vvBox, setVvBox] = useState<{ height: number; top: number; keyboardOpen: boolean } | null>(null);
  const [swipeDragX, setSwipeDragX] = useState(0);
  const swipeStartRef = useRef<{ x: number; y: number; active: boolean; locked: boolean } | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Guest chats state
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(false);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [channelFilter, setChannelFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [suggesting, setSuggesting] = useState(false);

  // New chat modal
  const [showNewChat, setShowNewChat] = useState(false);
  const [newPhone, setNewPhone] = useState("");
  const [newChannel, setNewChannel] = useState<"WHATSAPP" | "TELEGRAM" | "MAX">("WHATSAPP");
  const [newBody, setNewBody] = useState("");
  const [startingChat, setStartingChat] = useState(false);

  // Guest CRM Card (from latest Marketing snapshot)
  const [guestCard, setGuestCard] = useState<{
    loading: boolean;
    found: boolean;
    isExcluded?: boolean;
    snapshotName?: string;
    profile: GuestCardProfile | null;
  }>({ loading: false, found: false, isExcluded: false, profile: null });
  const [excludeBusy, setExcludeBusy] = useState(false);
  const [linkPhoneInput, setLinkPhoneInput] = useState("");
  const [linkingPhone, setLinkingPhone] = useState(false);
  const [linkPhoneError, setLinkPhoneError] = useState<string | null>(null);

  // Connected channels health summary
  const [channelHealth, setChannelHealth] = useState<
    Array<{ id: string; channel: string; label: string; status: string; lastError: string | null }>
  >([]);

  // Escalations state
  const [escalations, setEscalations] = useState<EscalationItem[]>([]);
  const [escFilter, setEscFilter] = useState<"PENDING" | "ANSWERED" | "ALL">("PENDING");
  const [escAnswers, setEscAnswers] = useState<Record<string, string>>({});
  const [escBusyId, setEscBusyId] = useState<string | null>(null);
  const [kbSavedIds, setKbSavedIds] = useState<Record<string, boolean>>({});
  const [pendingEscCount, setPendingEscCount] = useState(0);
  const [remoteUnreadCount, setRemoteUnreadCount] = useState<number | null>(null);
  const [syncingDialogs, setSyncingDialogs] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  const msgsEndRef = useRef<HTMLDivElement>(null);
  const selectedIdRef = useRef<string | null>(selectedId);
  selectedIdRef.current = selectedId;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const escFilterRef = useRef(escFilter);
  escFilterRef.current = escFilter;

  const loadConversations = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingConvs(true);
      try {
        const res = await fetch(`/api/clubs/${clubId}/messenger/conversations`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            setConversations(data);
            setRemoteUnreadCount(null);
          }
        }
      } catch {
        // ignore if DashChat not connected yet
      } finally {
        if (!silent) setLoadingConvs(false);
      }
    },
    [clubId]
  );

  const loadPendingEscCount = useCallback(async () => {
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/escalations/pending-count`, {
        cache: "no-store",
      });
      if (res.ok) {
        const d = await res.json();
        if (typeof d?.pendingCount === "number") {
          setPendingEscCount(d.pendingCount);
        }
      }
    } catch {
      // ignore
    }
  }, [clubId]);

  const loadUnreadCount = useCallback(async () => {
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/conversations/unread-count`, {
        cache: "no-store",
      });
      if (res.ok) {
        const d = await res.json();
        if (typeof d?.unreadCount === "number") {
          setRemoteUnreadCount(d.unreadCount);
        }
      }
    } catch {
      // ignore
    }
  }, [clubId]);

  const loadEscalations = useCallback(
    async (statusFilter = escFilter) => {
      try {
        const res = await fetch(
          `/api/clubs/${clubId}/messenger/escalations?status=${statusFilter}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            setEscalations(data);
            if (statusFilter === "PENDING") {
              setPendingEscCount(data.length);
            }
          }
        }
      } catch {
        // ignore
      }
    },
    [clubId, escFilter]
  );

  // Real-time Socket.IO connection to DashChat
  const { connected: socketConnected } = useDashChatSocket(clubId, true, {
    onMessageNew: ({ conversation, message }) => {
      if (conversation?.id) {
        setConversations((prev) => {
          const isCurrentOpen =
            modeRef.current === "guests" && selectedIdRef.current === conversation.id;
          const nextConv: ConversationItem = {
            ...conversation,
            unreadCount: isCurrentOpen ? 0 : conversation.unreadCount ?? 0,
          };
          const exists = prev.some((c) => c.id === conversation.id);
          const merged = exists
            ? prev.map((c) =>
                c.id === conversation.id
                  ? { ...c, ...nextConv, aiTyping: c.aiTyping }
                  : c
              )
            : [nextConv, ...prev];
          return [...merged].sort(
            (a, b) =>
              new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
          );
        });
        setRemoteUnreadCount(null);
      }
      if (message?.id && message.conversationId === selectedIdRef.current) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === message.id)) {
            return prev.map((m) => (m.id === message.id ? { ...m, ...message } : m));
          }
          return [...prev, message];
        });
      }
    },
    onMessageUpdated: (updated) => {
      if (!updated?.id) return;
      setMessages((prev) =>
        prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))
      );
    },
    onMessageDeleted: ({ conversationId, messageId }) => {
      if (conversationId === selectedIdRef.current) {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      }
      loadConversations(true);
    },
    onMessageStatus: ({ ids, conversationId, status }) => {
      if (!status) return;
      setMessages((prev) =>
        prev.map((m) => {
          if (ids && ids.length > 0) {
            return ids.includes(m.id) ? { ...m, status } : m;
          }
          if (
            conversationId &&
            conversationId === selectedIdRef.current &&
            m.direction === "OUTGOING" &&
            m.status !== "FAILED"
          ) {
            return { ...m, status };
          }
          return m;
        })
      );
    },
    onConversationDeleted: ({ conversationId }) => {
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      if (selectedIdRef.current === conversationId) {
        setSelectedId(null);
        setMessages([]);
      }
    },
    onConversationsSynced: () => {
      loadConversations(true);
    },
    onAiTyping: ({ conversationId, typing }) => {
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, aiTyping: typing } : c))
      );
    },
    onEscalationNew: (esc) => {
      if (!esc?.id) return;
      setPendingEscCount((c) => c + 1);
      if (modeRef.current === "escalations" && escFilterRef.current !== "ANSWERED") {
        setEscalations((prev) =>
          prev.some((e) => e.id === esc.id) ? prev : [esc, ...prev]
        );
      }
    },
    onEscalationUpdated: (esc) => {
      if (!esc?.id) return;
      setEscalations((prev) => {
        if (escFilterRef.current === "PENDING" && esc.status !== "PENDING") {
          return prev.filter((e) => e.id !== esc.id);
        }
        return prev.map((e) => (e.id === esc.id ? { ...e, ...esc } : e));
      });
      loadPendingEscCount();
    },
    onEscalationDeleted: ({ id }) => {
      setEscalations((prev) => prev.filter((e) => e.id !== id));
      loadPendingEscCount();
    },
    onAccountUpdated: (acc) => {
      if (!acc?.id) return;
      setChannelHealth((prev) =>
        prev.map((a) =>
          a.id === acc.id
            ? { ...a, status: acc.status, lastError: acc.lastError ?? null }
            : a
        )
      );
    },
  });

  // Initial load & adaptive fallback polling (slowed down when Socket.IO is live)
  useEffect(() => {
    if (mode === "guests") {
      loadConversations(true);
    } else {
      loadUnreadCount();
    }
    if (mode === "escalations") {
      loadEscalations(escFilter);
    } else {
      loadPendingEscCount();
    }

    const intervalMs = socketConnected
      ? 30000
      : mode === "guests"
        ? 4000
        : 8000;

    const timer = setInterval(() => {
      if (mode === "guests") {
        loadConversations(true);
      } else {
        loadUnreadCount();
      }
      if (mode === "escalations") {
        loadEscalations(escFilter);
      } else {
        loadPendingEscCount();
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [
    clubId,
    mode,
    escFilter,
    socketConnected,
    loadConversations,
    loadEscalations,
    loadPendingEscCount,
    loadUnreadCount,
  ]);

  const selectedConv = useMemo(
    () => conversations.find((c) => c.id === selectedId) || null,
    [conversations, selectedId]
  );

  const loadMessages = useCallback(
    async (convId: string, silent = false) => {
      if (!silent) setLoadingMsgs(true);
      try {
        const res = await fetch(
          `/api/clubs/${clubId}/messenger/conversations/${encodeURIComponent(convId)}/messages`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) setMessages(data);
        }
      } catch {
        // ignore
      } finally {
        if (!silent) setLoadingMsgs(false);
      }
    },
    [clubId]
  );

  useEffect(() => {
    if (!selectedId || mode !== "guests") return;
    loadMessages(selectedId, false);
    const intervalMs = socketConnected ? 25000 : 4000;
    const t = setInterval(() => loadMessages(selectedId, true), intervalMs);
    return () => clearInterval(t);
  }, [selectedId, mode, socketConnected, loadMessages]);

  useEffect(() => {
    msgsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    const loadHealth = () => {
      fetch(`/api/clubs/${clubId}/messenger/channel-health`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.accounts)) setChannelHealth(d.accounts);
        })
        .catch(() => {});
    };
    loadHealth();
    const t = setInterval(loadHealth, socketConnected ? 60000 : 20000);
    return () => clearInterval(t);
  }, [clubId, socketConnected]);

  // Load guest CRM card from latest Marketing snapshot when selecting a conversation
  useEffect(() => {
    const phone = selectedConv?.contact?.phone || "";
    const contactId = selectedConv?.contact?.id || "";
    const conversationId = selectedConv?.id || "";
    const contactName = selectedConv?.contact?.name || "";
    const aiMemory = Array.isArray((selectedConv?.contact as any)?.aiMemory)
      ? (selectedConv?.contact as any).aiMemory
      : [];
    if ((!phone && !conversationId) || mode !== "guests") {
      setGuestCard({ loading: false, found: false, isExcluded: false, profile: null });
      return;
    }
    let active = true;
    setGuestCard((p) => ({ ...p, loading: true }));
    const qs = new URLSearchParams();
    if (phone) qs.set("phone", phone);
    if (contactId) qs.set("contactId", contactId);
    if (conversationId) qs.set("conversationId", conversationId);
    if (contactName) qs.set("contactName", contactName);
    if (aiMemory.length > 0) qs.set("aiMemory", JSON.stringify(aiMemory));

    fetch(`/api/clubs/${clubId}/messenger/guest-card?${qs.toString()}`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : { found: false, isExcluded: false, profile: null }))
      .then((d) => {
        if (!active) return;
        setGuestCard({
          loading: false,
          found: Boolean(d?.found),
          isExcluded: Boolean(d?.isExcluded),
          snapshotName: d?.snapshotName,
          profile: d?.profile || null,
        });
        if ((d?.linkedName || d?.linkedPhone) && conversationId) {
          setConversations((prev) =>
            prev.map((c) => {
              if (c.id !== conversationId || !c.contact) return c;
              const prevMem = Array.isArray(c.contact.aiMemory) ? c.contact.aiMemory : [];
              const nextMem =
                d?.linkedPhone && !prevMem.some((m) => m.includes(d.linkedPhone))
                  ? [...prevMem, `Телефон: ${d.linkedPhone}`]
                  : prevMem;
              return {
                ...c,
                contact: {
                  ...c.contact,
                  ...(d?.linkedName ? { name: d.linkedName } : {}),
                  aiMemory: nextMem,
                },
              };
            })
          );
        }
      })
      .catch(() => {
        if (active) setGuestCard({ loading: false, found: false, isExcluded: false, profile: null });
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clubId, selectedConv?.id, mode]);

  const handleLinkGuestPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConv || !linkPhoneInput.trim() || linkingPhone) return;
    setLinkingPhone(true);
    setLinkPhoneError(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/guest-card`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: selectedConv.contact.id,
          phone: linkPhoneInput.trim(),
          contactName: selectedConv.contact.name || "",
          existingAiMemory: selectedConv.contact.aiMemory || [],
          existingTags: selectedConv.contact.tags || [],
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.error || "Не удалось привязать номер");

      setConversations((prev) =>
        prev.map((c) =>
          c.contact?.id === selectedConv.contact.id
            ? {
                ...c,
                contact: {
                  ...c.contact,
                  ...(d?.linkedName ? { name: d.linkedName } : {}),
                  aiMemory: Array.isArray(d?.aiMemory) ? d.aiMemory : c.contact.aiMemory,
                  tags: Array.isArray(d?.tags) ? d.tags : c.contact.tags,
                },
              }
            : c
        )
      );
      setGuestCard({
        loading: false,
        found: Boolean(d?.found),
        isExcluded: Boolean(d?.isExcluded),
        snapshotName: d?.snapshotName,
        profile: d?.profile || null,
      });
      setLinkPhoneInput("");
    } catch (err: any) {
      setLinkPhoneError(err?.message || "Ошибка привязки");
    } finally {
      setLinkingPhone(false);
    }
  };

  const [editingMsg, setEditingMsg] = useState<MessageItem | null>(null);
  const [msgActionBusy, setMsgActionBusy] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    msg: MessageItem;
  } | null>(null);
  const [slangModal, setSlangModal] = useState<{
    kind: "slang" | "rule";
    target: string;
    synonyms: string;
    note: string;
    rule: string;
  } | null>(null);
  const [slangSaving, setSlangSaving] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const handleSaveSlangFromChat = async () => {
    if (!slangModal || slangSaving) return;
    setSlangSaving(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/knowledge-append`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          slangModal.kind === "slang"
            ? {
                kind: "slang",
                target: slangModal.target,
                synonyms: slangModal.synonyms,
                note: slangModal.note,
              }
            : { kind: "rule", rule: slangModal.rule }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось сохранить");
      setSlangModal(null);
    } catch (e: any) {
      alert(e?.message || "Ошибка сохранения в словарь ИИ");
    } finally {
      setSlangSaving(false);
    }
  };

  // Close context menu on any outside click or Escape
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [contextMenu]);

  // Reset edit mode when switching conversations
  useEffect(() => {
    setEditingMsg(null);
    setContextMenu(null);
    setLinkPhoneInput("");
    setLinkPhoneError(null);
  }, [selectedId]);

  // Auto-resize Telegram-style composer textarea
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [draft, editingMsg]);

  const startEditMessage = useCallback((msg: MessageItem) => {
    setEditingMsg(msg);
    setDraft(msg.body || "");
    setContextMenu(null);
    requestAnimationFrame(() => {
      const el = composerRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    });
  }, []);

  const cancelEditMessage = useCallback(() => {
    setEditingMsg(null);
    setDraft("");
    requestAnimationFrame(() => composerRef.current?.focus());
  }, []);

  const handleSaveEditMessage = async (msgId: string, newText: string) => {
    if (!selectedId || !newText.trim() || msgActionBusy) return;
    setMsgActionBusy(msgId);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/messenger/conversations/${encodeURIComponent(selectedId)}/messages/${encodeURIComponent(msgId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: newText.trim() }),
        }
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.error || "Не удалось отредактировать сообщение");
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, body: d.body || newText.trim() } : m))
      );
      setEditingMsg(null);
      setDraft("");
      await loadConversations();
    } catch (err: any) {
      alert(err?.message || "Ошибка редактирования");
    } finally {
      setMsgActionBusy(null);
    }
  };

  const handleDeleteMessage = async (msgId: string, skipConfirm = false) => {
    if (!selectedId || msgActionBusy) return;
    setContextMenu(null);
    if (!skipConfirm && !window.confirm("Удалить это сообщение?")) return;
    setMsgActionBusy(msgId);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/messenger/conversations/${encodeURIComponent(selectedId)}/messages/${encodeURIComponent(msgId)}`,
        { method: "DELETE" }
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.error || "Не удалось удалить сообщение");
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
      if (editingMsg?.id === msgId) {
        setEditingMsg(null);
        setDraft("");
      }
      await loadConversations();
    } catch (err: any) {
      alert(err?.message || "Ошибка удаления");
    } finally {
      setMsgActionBusy(null);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedId || !draft.trim()) return;
    if (editingMsg) {
      await handleSaveEditMessage(editingMsg.id, draft);
      return;
    }
    if (sending) return;
    setSending(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/messenger/conversations/${encodeURIComponent(selectedId)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: draft.trim() }),
        }
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || "Не удалось отправить сообщение");
      }
      setDraft("");
      await loadMessages(selectedId, true);
      await loadConversations(true);
    } catch (err: any) {
      alert(err?.message || "Ошибка отправки");
    } finally {
      setSending(false);
    }
  };

  const handleSuggest = async () => {
    if (!selectedId || suggesting) return;
    setSuggesting(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/messenger/conversations/${encodeURIComponent(selectedId)}/suggest`,
        { method: "POST" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось получить подсказку AI");
      if (data?.suggestion) setDraft(data.suggestion);
    } catch (err: any) {
      alert(err?.message || "Ошибка AI-подсказки");
    } finally {
      setSuggesting(false);
    }
  };

  const handleToggleAi = async (conv: ConversationItem) => {
    const next = conv.aiEnabled === false ? true : false;
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/messenger/conversations/${encodeURIComponent(conv.id)}/ai`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ aiEnabled: next }),
        }
      );
      if (res.ok) {
        setConversations((prev) =>
          prev.map((c) => (c.id === conv.id ? { ...c, aiEnabled: next } : c))
        );
      }
    } catch {
      // ignore
    }
  };

  const handleStartNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhone.trim() || !newBody.trim() || startingChat) return;
    setStartingChat(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/conversations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: newPhone.trim(),
          channel: newChannel,
          body: newBody.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось начать диалог");
      setShowNewChat(false);
      setNewPhone("");
      setNewBody("");
      await loadConversations(true);
      if (data?.conversation?.id) {
        setSelectedId(data.conversation.id);
        if (isMobile) setMobileView("chat");
      }
    } catch (err: any) {
      alert(err?.message || "Ошибка создания диалога");
    } finally {
      setStartingChat(false);
    }
  };

  const handleAnswerEsc = async (id: string) => {
    const text = (escAnswers[id] || "").trim();
    if (!text || escBusyId) return;
    setEscBusyId(id);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/messenger/escalations/${encodeURIComponent(id)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ managerAnswer: text }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Ошибка отправки ответа");
      setEscAnswers((p) => ({ ...p, [id]: "" }));
      await loadEscalations(escFilter);
    } catch (err: any) {
      alert(err?.message || "Ошибка отправки ответа");
    } finally {
      setEscBusyId(null);
    }
  };

  const handleDismissEsc = async (id: string) => {
    if (escBusyId) return;
    setEscBusyId(id);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/messenger/escalations/${encodeURIComponent(id)}`,
        { method: "PATCH" }
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || "Ошибка отклонения");
      }
      if (escFilter === "PENDING") {
        setEscalations((prev) => prev.filter((e) => e.id !== id));
      } else {
        setEscalations((prev) =>
          prev.map((e) => (e.id === id ? { ...e, status: "DISMISSED" } : e))
        );
      }
      setPendingEscCount((c) => Math.max(0, c - 1));
    } catch (err: any) {
      alert(err?.message || "Ошибка отклонения");
    } finally {
      setEscBusyId(null);
    }
  };

  const handleSyncDialogs = async () => {
    if (syncingDialogs) return;
    setSyncingDialogs(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/conversations/sync`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось синхронизировать диалоги");
      setTimeout(() => loadConversations(true), 1500);
    } catch (err: any) {
      alert(err?.message || "Ошибка синхронизации диалогов");
    } finally {
      setSyncingDialogs(false);
    }
  };

  const handleChangeConvStatus = async (
    conv: ConversationItem,
    nextStatus: "OPEN" | "IN_PROGRESS" | "CLOSED"
  ) => {
    if (statusBusy || conv.status === nextStatus) return;
    setStatusBusy(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/messenger/conversations/${encodeURIComponent(conv.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось обновить статус диалога");
      setConversations((prev) =>
        prev.map((c) => (c.id === conv.id ? { ...c, status: data.status || nextStatus } : c))
      );
    } catch (err: any) {
      alert(err?.message || "Ошибка смены статуса");
    } finally {
      setStatusBusy(false);
    }
  };

  const handleDeleteEsc = async (id: string) => {
    if (escBusyId) return;
    setEscBusyId(id);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/messenger/escalations/${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || "Ошибка удаления");
      }
      setEscalations((prev) => prev.filter((e) => e.id !== id));
      loadPendingEscCount();
    } catch (err: any) {
      alert(err?.message || "Ошибка удаления");
    } finally {
      setEscBusyId(null);
    }
  };

  const handleToggleExcludeGuest = async () => {
    if (!selectedConv?.contact?.phone || excludeBusy) return;
    setExcludeBusy(true);
    try {
      if (guestCard.isExcluded) {
        const res = await fetch(
          `/api/clubs/${clubId}/messenger/exclude-guest?phone=${encodeURIComponent(
            selectedConv.contact.phone
          )}`,
          { method: "DELETE" }
        );
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d?.error || "Не удалось убрать из стоп-листа");
        }
        setGuestCard((p) => ({ ...p, isExcluded: false }));
      } else {
        const res = await fetch(`/api/clubs/${clubId}/messenger/exclude-guest`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phone: selectedConv.contact.phone,
            conversationId: selectedConv.id,
          }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d?.error || "Не удалось добавить в стоп-лист");
        }
        setGuestCard((p) => ({ ...p, isExcluded: true }));
        setConversations((prev) =>
          prev.map((c) => (c.id === selectedConv.id ? { ...c, aiEnabled: false } : c))
        );
      }
    } catch (err: any) {
      alert(err?.message || "Ошибка обновления стоп-листа");
    } finally {
      setExcludeBusy(false);
    }
  };

  const handleSaveEscalationToKb = async (esc: EscalationItem) => {
    const answer = (esc.managerAnswer || escAnswers[esc.id] || "").trim();
    if (!answer) return;
    setEscBusyId(esc.id);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/knowledge-append`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: esc.questionForManager,
          answer,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d?.error || "Не удалось сохранить в базу знаний");
      setKbSavedIds((p) => ({ ...p, [esc.id]: true }));
    } catch (err: any) {
      alert(err?.message || "Ошибка сохранения в базу знаний");
    } finally {
      setEscBusyId(null);
    }
  };

  const totalUnreadGuests = useMemo(() => {
    if (mode !== "guests" && remoteUnreadCount !== null) {
      return remoteUnreadCount;
    }
    return conversations.reduce((s, c) => s + (c.unreadCount || 0), 0);
  }, [conversations, mode, remoteUnreadCount]);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (channelFilter !== "ALL" && c.channel !== channelFilter) return false;
      if (!q) return true;
      const memText = Array.isArray(c.contact.aiMemory) ? c.contact.aiMemory.join(" ").toLowerCase() : "";
      return (
        (c.contact.name || "").toLowerCase().includes(q) ||
        (c.contact.phone || "").toLowerCase().includes(q) ||
        memText.includes(q) ||
        (c.lastMessage || "").toLowerCase().includes(q)
      );
    });
  }, [conversations, channelFilter, search]);

  const guestGroups = useMemo(() => {
    const map = new Map<string, ConversationItem[]>();
    for (const conv of filteredConversations) {
      const key = getGuestGroupKey(conv);
      const list = map.get(key);
      if (list) list.push(conv);
      else map.set(key, [conv]);
    }
    return Array.from(map.entries())
      .map(([key, convs]) => {
        const sorted = [...convs].sort(
          (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
        );
        const primary = sorted[0];
        const cyrillicConv = sorted.find((c) => hasCyrillicName(c.contact?.name));
        const displayName =
          cyrillicConv?.contact?.name || primary.contact.name || primary.contact.phone;
        const totalUnread = sorted.reduce((s, c) => s + (c.unreadCount || 0), 0);
        const anyTyping = sorted.some((c) => c.aiTyping);
        const channelCounts = new Map<string, number>();
        for (const c of sorted) {
          channelCounts.set(c.channel, (channelCounts.get(c.channel) || 0) + 1);
        }
        return {
          key,
          convs: sorted,
          primary,
          displayName,
          totalUnread,
          anyTyping,
          channels: Array.from(channelCounts.entries()),
        };
      })
      .sort(
        (a, b) =>
          new Date(b.primary.lastMessageAt).getTime() - new Date(a.primary.lastMessageAt).getTime()
      );
  }, [filteredConversations]);

  // All conversations belonging to the currently selected guest (across all channels/accounts)
  const selectedGroupConvs = useMemo(() => {
    if (!selectedConv) return [];
    const key = getGuestGroupKey(selectedConv);
    return conversations
      .filter((c) => getGuestGroupKey(c) === key)
      .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
  }, [conversations, selectedConv]);

  // Track mobile breakpoint (< 768px)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Reset mobile stack when leaving guests mode or deselecting conversation
  useEffect(() => {
    if (mode !== "guests" || !selectedId) {
      setMobileView("list");
      setSwipeDragX(0);
    }
  }, [mode, selectedId]);

  const isMobileOverlayOpen =
    isMobile && mode === "guests" && Boolean(selectedConv) && mobileView !== "list";

  // Sync mobile full-screen overlay with visualViewport so header & composer stay pinned when keyboard opens
  useEffect(() => {
    if (!isMobileOverlayOpen || typeof window === "undefined") {
      setVvBox(null);
      return;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const vv = window.visualViewport;
    let wasKeyboardOpen = false;

    const syncViewport = () => {
      if (!vv) {
        setVvBox({ height: window.innerHeight, top: 0, keyboardOpen: false });
        return;
      }
      const height = Math.round(vv.height);
      const top = Math.round(vv.offsetTop);
      const keyboardOpen = window.innerHeight - vv.height > 110;
      setVvBox({ height, top, keyboardOpen });

      if (keyboardOpen && !wasKeyboardOpen && mobileView === "chat") {
        setTimeout(() => {
          msgsEndRef.current?.scrollIntoView({ behavior: "smooth" });
        }, 60);
      }
      wasKeyboardOpen = keyboardOpen;
    };

    syncViewport();
    vv?.addEventListener("resize", syncViewport);
    vv?.addEventListener("scroll", syncViewport);
    window.addEventListener("resize", syncViewport);

    return () => {
      document.body.style.overflow = prevOverflow;
      vv?.removeEventListener("resize", syncViewport);
      vv?.removeEventListener("scroll", syncViewport);
      window.removeEventListener("resize", syncViewport);
    };
  }, [isMobileOverlayOpen, mobileView]);

  // Native iOS/Telegram-style left-edge swipe back
  const handleEdgeTouchStart = (e: React.TouchEvent) => {
    if (!isMobile || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX <= 36) {
      swipeStartRef.current = { x: t.clientX, y: t.clientY, active: true, locked: false };
    } else {
      swipeStartRef.current = null;
    }
  };

  const handleEdgeTouchMove = (e: React.TouchEvent) => {
    const s = swipeStartRef.current;
    if (!s || !s.active || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (!s.locked) {
      if (dx > 10 && dx > Math.abs(dy) * 1.3) {
        s.locked = true;
      } else if (Math.abs(dy) > 12) {
        s.active = false;
        setSwipeDragX(0);
        return;
      }
    }
    if (s.locked && dx > 0) {
      setSwipeDragX(Math.min(dx, window.innerWidth));
    }
  };

  const handleEdgeTouchEnd = (onBack: () => void) => {
    const s = swipeStartRef.current;
    if (s?.locked && swipeDragX > 75) {
      onBack();
    }
    swipeStartRef.current = null;
    setSwipeDragX(0);
  };

  const startBubbleLongPress = (m: MessageItem) => {
    if (!isMobile) return;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      setMobileSheetMsg(m);
    }, 450);
  };

  const cancelBubbleLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const mobileOverlayStyle: React.CSSProperties | undefined = isMobileOverlayOpen
    ? {
        top: vvBox ? `${vvBox.top}px` : 0,
        height: vvBox ? `${vvBox.height}px` : "100dvh",
      }
    : undefined;

  return (
    <div className={cn("flex flex-col bg-background text-foreground overflow-hidden", heightClassName)}>
      {/* Top Mode Switcher */}
      <div className="flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-2 border-b border-border bg-background/95 px-3 py-2 md:px-4 md:py-2.5 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1">
          <button
            onClick={() => setMode("team")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition shrink-0",
              mode === "team"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <Users className="h-3.5 w-3.5" />
            Команда
          </button>

          <button
            onClick={() => {
              setMode("guests");
              loadConversations(false);
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition shrink-0",
              mode === "guests"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span className="sm:hidden">Гости</span>
            <span className="hidden sm:inline">Гости (WA / TG / MAX)</span>
            {totalUnreadGuests > 0 && (
              <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {totalUnreadGuests > 99 ? "99+" : totalUnreadGuests}
              </span>
            )}
          </button>

          <button
            onClick={() => setMode("escalations")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition shrink-0",
              mode === "escalations"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <BellRing className="h-3.5 w-3.5" />
            <span className="sm:hidden">AI</span>
            <span className="hidden sm:inline">Уточнения AI</span>
            {pendingEscCount > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {pendingEscCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setMode("shift_fill")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition shrink-0",
              mode === "shift_fill"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Заполнить зал
          </button>
        </div>

        {(mode !== "team" || channelHealth.length > 0) && (
          <div className="flex items-center justify-between md:justify-end gap-2">
            {mode !== "team" && channelHealth.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {channelHealth.map((acc) => {
                  const isOk = acc.status === "CONNECTED" && !acc.lastError;
                  const isWarn =
                    ["CONNECTING", "QR_READY", "CODE_REQUIRED", "PASSWORD_REQUIRED"].includes(
                      acc.status
                    ) || (acc.status === "CONNECTED" && Boolean(acc.lastError));
                  const shortCh =
                    acc.channel === "WHATSAPP" ? "WA" : acc.channel === "TELEGRAM" ? "TG" : "MAX";
                  return (
                    <span
                      key={acc.id}
                      title={
                        acc.lastError
                          ? `${acc.label}: ${acc.lastError}`
                          : `${acc.label}: ${acc.status}`
                      }
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 md:py-1 text-[10px] font-semibold shrink-0",
                        isOk
                          ? "border-emerald-200 bg-emerald-50/70 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                          : isWarn
                            ? "border-amber-200 bg-amber-50/70 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                            : "border-rose-200 bg-rose-50/70 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                      )}
                    >
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          isOk ? "bg-emerald-500" : isWarn ? "bg-amber-500" : "bg-rose-500"
                        )}
                      />
                      {shortCh}
                    </span>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              {socketConnected && (
                <span
                  title="Подключено к DashChat в реальном времени (Socket.IO)"
                  className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300"
                >
                  <Wifi className="h-3 w-3" />
                  Live
                </span>
              )}

              {mode === "guests" && (
                <>
                  <button
                    onClick={handleSyncDialogs}
                    disabled={syncingDialogs}
                    className="inline-flex items-center gap-1 rounded-xl border border-border bg-card px-2 py-1.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                    title="Подтянуть последние диалоги из Telegram и MAX"
                  >
                    {syncingDialogs ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden xl:inline">Синхр. TG/MAX</span>
                  </button>
                  <button
                    onClick={() => loadConversations(false)}
                    className="rounded-xl border border-border bg-card p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    title="Обновить список диалогов"
                  >
                    <RefreshCw className={cn("h-3.5 w-3.5", loadingConvs && "animate-spin")} />
                  </button>
                  <button
                    onClick={() => setShowNewChat(true)}
                    className="hidden md:inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                  >
                    <Plus className="h-3.5 w-3.5" /> Написать гостю
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* MODE 1: TEAM CHAT (Existing ClubChatWorkspace untouched) */}
      {mode === "team" && (
        <div className="flex-1 min-h-0">
          <ClubChatWorkspace clubId={clubId} backHref={backHref} heightClassName="h-full" />
        </div>
      )}

      {/* MODE 4: SHIFT FILL (Заполнить зал) */}
      {mode === "shift_fill" && <ShiftFillPanel clubId={clubId} />}

      {/* MODE 2: GUEST CHATS (WA / TG / MAX) + CRM CARD */}
      {mode === "guests" && (
        <div className="relative flex flex-1 min-h-0 overflow-hidden">
          {/* Left: Conversation list (full-width on mobile, sidebar on desktop) */}
          <div className="w-full md:w-72 lg:w-80 md:border-r border-border bg-card/60 flex flex-col shrink-0 min-h-0">
            <div className="p-3 border-b border-border space-y-2 shrink-0">
              <div className="relative">
                <Search className="h-4 w-4 md:h-3.5 md:w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Поиск гостя или телефона..."
                  className="w-full rounded-2xl md:rounded-xl border border-border bg-background pl-9 md:pl-8 pr-3 py-2 md:py-1.5 text-[16px] md:text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                />
              </div>
              <div className="flex gap-1.5 md:gap-1">
                {["ALL", "WHATSAPP", "TELEGRAM", "MAX"].map((ch) => (
                  <button
                    key={ch}
                    onClick={() => setChannelFilter(ch)}
                    className={cn(
                      "flex-1 rounded-xl md:rounded-lg py-1.5 md:py-1 text-[11px] md:text-[10px] font-semibold transition",
                      channelFilter === ch
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                    )}
                  >
                    {ch === "ALL" ? "Все" : ch === "WHATSAPP" ? "WA" : ch === "TELEGRAM" ? "TG" : ch}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-border/50 pb-20 md:pb-0">
              {guestGroups.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  {loadingConvs
                    ? "Загрузка диалогов..."
                    : "Нет диалогов. Подключите WA/TG/MAX в «Маркетинг → Настройки»."}
                </div>
              ) : (
                guestGroups.map((g) => {
                  const active = g.convs.some((c) => c.id === selectedId);
                  return (
                    <button
                      key={g.key}
                      onClick={() => {
                        setSelectedId(g.primary.id);
                        if (isMobile) setMobileView("chat");
                      }}
                      className={cn(
                        "w-full px-3.5 py-3 md:p-3 text-left transition flex items-center gap-3 active:bg-muted/80",
                        active ? "md:bg-muted" : "hover:bg-muted/50"
                      )}
                    >
                      <div
                        className={cn(
                          "h-11 w-11 md:h-9 md:w-9 rounded-full bg-gradient-to-br text-white flex items-center justify-center text-sm md:text-xs font-bold shrink-0 shadow-xs select-none",
                          getAvatarGradient(g.key)
                        )}
                      >
                        {getGuestInitials(g.displayName)}
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] md:text-xs font-semibold text-foreground truncate">
                            {g.displayName}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {g.channels.map(([ch, count]) => (
                              <span
                                key={ch}
                                className={cn(
                                  "rounded border px-1.5 py-0.5 text-[9px] font-bold leading-none",
                                  CHANNEL_BADGE[ch] || "bg-muted text-muted-foreground border-border"
                                )}
                              >
                                {shortChannelLabel(ch)}
                                {count > 1 ? ` ×${count}` : ""}
                              </span>
                            ))}
                            <span className="text-[10px] text-muted-foreground tabular-nums">
                              {formatShortConvTime(g.primary.lastMessageAt)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          {g.anyTyping ? (
                            <span className="inline-flex items-center gap-1 text-[12px] md:text-[11px] font-medium text-indigo-500 dark:text-indigo-400 animate-pulse truncate">
                              <Bot className="h-3 w-3 shrink-0" />
                              AI печатает...
                            </span>
                          ) : (
                            <span className="text-[12.5px] md:text-[11px] text-muted-foreground truncate">
                              {g.primary.lastMessage || "Нет сообщений"}
                            </span>
                          )}
                          {g.totalUnread > 0 && (
                            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-500 text-[10px] font-bold text-white flex items-center justify-center shrink-0">
                              {g.totalUnread > 99 ? "99+" : g.totalUnread}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Telegram-style floating Compose button on mobile */}
            {isMobile && mobileView === "list" && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => setShowNewChat(true)}
                aria-label="Написать гостю"
                className="md:hidden fixed bottom-5 right-4 z-30 h-14 w-14 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center"
              >
                <Plus className="h-6 w-6" />
              </motion.button>
            )}
          </div>

          {/* Center: Messages (native full-screen sliding sheet on mobile, center column on desktop) */}
          <div
            onTouchStart={mobileView === "chat" ? handleEdgeTouchStart : undefined}
            onTouchMove={mobileView === "chat" ? handleEdgeTouchMove : undefined}
            onTouchEnd={
              mobileView === "chat"
                ? () => handleEdgeTouchEnd(() => setMobileView("list"))
                : undefined
            }
            style={
              isMobile
                ? {
                    ...(mobileOverlayStyle || { top: 0, height: "100dvh" }),
                    transform:
                      mobileView === "chat" && selectedConv
                        ? swipeDragX > 0
                          ? `translate3d(${swipeDragX}px, 0, 0)`
                          : "translate3d(0, 0, 0)"
                        : mobileView === "card" && selectedConv
                          ? "translate3d(-24%, 0, 0)"
                          : "translate3d(100%, 0, 0)",
                    transition:
                      swipeDragX > 0
                        ? "none"
                        : "transform 280ms cubic-bezier(0.32, 0.72, 0, 1)",
                  }
                : undefined
            }
            className={cn(
              "flex flex-col min-w-0 bg-background",
              isMobile
                ? cn(
                    "fixed inset-x-0 z-40 shadow-2xl will-change-transform",
                    (!selectedConv || mobileView === "list") && "pointer-events-none"
                  )
                : "flex-1"
            )}
          >
            {!selectedConv ? (
              <div className="hidden md:flex flex-1 flex-col items-center justify-center text-center p-8 text-muted-foreground">
                <MessageSquare className="h-10 w-10 mb-2 opacity-40" />
                <div className="text-sm font-semibold text-foreground">Выберите диалог с гостем</div>
                <div className="text-xs mt-1">
                  Все входящие сообщения из WhatsApp, Telegram и MAX появляются здесь в реальном времени
                </div>
              </div>
            ) : (
              <>
                {/* Chat header */}
                <div className="border-b border-border bg-card/95 backdrop-blur-md px-2.5 py-2 md:px-4 md:py-3 shrink-0 space-y-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:pt-3">
                  <div className="flex items-center justify-between gap-2 md:gap-3">
                    <div className="flex items-center gap-1.5 md:gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setMobileView("list")}
                        aria-label="Назад к списку чатов"
                        className="md:hidden h-9 w-9 -ml-1 rounded-full flex items-center justify-center text-foreground active:bg-muted shrink-0"
                      >
                        <ArrowLeft className="h-5 w-5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (isMobile) {
                            setMobileView("card");
                          } else {
                            setShowDesktopCard((v) => !v);
                          }
                        }}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-xl py-0.5 pr-1 active:bg-muted/70 xl:cursor-default xl:active:bg-transparent transition"
                        title="Открыть карточку гостя"
                      >
                        <div
                          className={cn(
                            "h-9 w-9 rounded-full bg-gradient-to-br text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-xs select-none",
                            getAvatarGradient(getGuestGroupKey(selectedConv))
                          )}
                        >
                          {getGuestInitials(selectedConv.contact.name || selectedConv.contact.phone)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[14px] md:text-sm font-bold text-foreground truncate">
                              {selectedConv.contact.name || selectedConv.contact.phone}
                            </span>
                            <span
                              className={cn(
                                "rounded border px-1.5 py-0.5 text-[9px] md:text-[10px] font-bold shrink-0 leading-none",
                                CHANNEL_BADGE[selectedConv.channel]
                              )}
                            >
                              {isMobile ? shortChannelLabel(selectedConv.channel) : selectedConv.channel}
                            </span>
                          </div>
                          {selectedConv.aiTyping ? (
                            <div className="text-[11px] font-medium text-indigo-500 dark:text-indigo-400 animate-pulse truncate">
                              AI печатает...
                            </div>
                          ) : (
                            <div className="text-[11px] text-muted-foreground font-mono truncate">
                              {(() => {
                                const p10 = getConversationPhone10(selectedConv);
                                const displayPhone = p10 ? `+7${p10}` : selectedConv.contact.phone;
                                return isMobile
                                  ? `${displayPhone} · карточка ›`
                                  : `${displayPhone} · ${selectedConv.account.label}`;
                              })()}
                            </div>
                          )}
                        </div>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
                      <select
                        value={selectedConv.status || "OPEN"}
                        disabled={statusBusy}
                        onChange={(e) =>
                          handleChangeConvStatus(
                            selectedConv,
                            e.target.value as "OPEN" | "IN_PROGRESS" | "CLOSED"
                          )
                        }
                        title="Статус диалога"
                        className="hidden sm:block rounded-xl border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground outline-none focus:border-primary disabled:opacity-50"
                      >
                        <option value="OPEN">Открыт</option>
                        <option value="IN_PROGRESS">В работе</option>
                        <option value="CLOSED">Закрыт</option>
                      </select>

                      <button
                        onClick={() => handleToggleAi(selectedConv)}
                        title={selectedConv.aiEnabled === false ? "AI на паузе" : "AI активен"}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-xl border px-2.5 md:px-3 py-1.5 text-xs font-semibold transition",
                          selectedConv.aiEnabled === false
                            ? "border-border bg-muted text-muted-foreground"
                            : "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                        )}
                      >
                        <Bot className="h-3.5 w-3.5" />
                        <span className="hidden md:inline">
                          {selectedConv.aiEnabled === false ? "AI на паузе" : "AI активен"}
                        </span>
                        <span className="md:hidden text-[11px]">
                          {selectedConv.aiEnabled === false ? "Пауза" : "AI"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (isMobile) setMobileView("card");
                          else setShowDesktopCard((v) => !v);
                        }}
                        title="Карточка гостя"
                        className="xl:hidden h-8 w-8 rounded-xl border border-border bg-background flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition shrink-0"
                      >
                        <User className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Unified channel/account switcher when guest has multiple conversations */}
                  {selectedGroupConvs.length > 1 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                      {selectedGroupConvs.map((conv) => {
                        const isCurrent = conv.id === selectedConv.id;
                        const sameChCount = selectedGroupConvs.filter(
                          (x) => x.channel === conv.channel
                        ).length;
                        const suffix =
                          sameChCount > 1
                            ? ` · ${conv.contact.name || conv.contact.phone}`
                            : "";
                        return (
                          <button
                            key={conv.id}
                            type="button"
                            onClick={() => setSelectedId(conv.id)}
                            title={`${conv.channel} · ${conv.contact.name || conv.contact.phone} (${conv.account.label})`}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition shrink-0",
                              isCurrent
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                            )}
                          >
                            <span>
                              {shortChannelLabel(conv.channel)}
                              {suffix}
                            </span>
                            {conv.unreadCount > 0 && (
                              <span
                                className={cn(
                                  "rounded-full px-1.5 py-0.2 text-[9px] font-bold",
                                  isCurrent
                                    ? "bg-primary-foreground/20 text-primary-foreground"
                                    : "bg-emerald-500 text-white"
                                )}
                              >
                                {conv.unreadCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Messages stream */}
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 md:p-4 space-y-2.5">
                  {loadingMsgs && messages.length === 0 ? (
                    <div className="flex justify-center py-8 text-xs text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                    </div>
                  ) : (
                    messages.map((m, idx) => {
                      const isOutgoing = m.direction === "OUTGOING";
                      const isFailed = isOutgoing && m.status === "FAILED";
                      const isEditing = editingMsg?.id === m.id;
                      const isBusy = msgActionBusy === m.id;

                      // Telegram-style date divider between different days
                      const msgDate = new Date(m.createdAt);
                      const prevDate = idx > 0 ? new Date(messages[idx - 1].createdAt) : null;
                      const showDateDivider =
                        !prevDate ||
                        msgDate.getFullYear() !== prevDate.getFullYear() ||
                        msgDate.getMonth() !== prevDate.getMonth() ||
                        msgDate.getDate() !== prevDate.getDate();

                      let dateLabel = "";
                      if (showDateDivider) {
                        const now = new Date();
                        const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
                        const yest = new Date(now.getTime() - 86400000);
                        const yestKey = `${yest.getFullYear()}-${yest.getMonth()}-${yest.getDate()}`;
                        const msgKey = `${msgDate.getFullYear()}-${msgDate.getMonth()}-${msgDate.getDate()}`;
                        dateLabel =
                          msgKey === todayKey
                            ? "Сегодня"
                            : msgKey === yestKey
                              ? "Вчера"
                              : msgDate.toLocaleDateString("ru-RU", {
                                  day: "numeric",
                                  month: "long",
                                });
                      }

                      return (
                        <div key={m.id} className="space-y-2">
                          {showDateDivider && (
                            <div className="flex justify-center py-1 sticky top-1 z-10 pointer-events-none">
                              <span className="rounded-full bg-muted/85 backdrop-blur-sm border border-border/60 px-3 py-0.5 text-[10px] font-medium text-muted-foreground shadow-2xs">
                                {dateLabel}
                              </span>
                            </div>
                          )}
                          <div
                            className={cn(
                              "group flex flex-col",
                              isOutgoing ? "items-end" : "items-start"
                            )}
                          >
                            <div
                              className={cn(
                                "flex items-center gap-1.5 max-w-[86%] md:max-w-[82%]",
                                isOutgoing ? "flex-row" : "flex-row-reverse"
                              )}
                            >
                              {/* Subtle Telegram-style hover actions (desktop) */}
                              <div className="hidden md:flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition items-center gap-0.5 shrink-0">
                                {isOutgoing && !isFailed && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    title="Редактировать"
                                    onClick={() => startEditMessage(m)}
                                    className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  title="Удалить"
                                  onClick={() => handleDeleteMessage(m.id, isFailed)}
                                  className="rounded-lg p-1 text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500 disabled:opacity-40"
                                >
                                  {isBusy ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-3 w-3" />
                                  )}
                                </button>
                              </div>

                              <div
                                onTouchStart={() => startBubbleLongPress(m)}
                                onTouchMove={cancelBubbleLongPress}
                                onTouchEnd={cancelBubbleLongPress}
                                onTouchCancel={cancelBubbleLongPress}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  if (isMobile) {
                                    setMobileSheetMsg(m);
                                    return;
                                  }
                                  const menuW = 190;
                                  const menuH = 130;
                                  const x = Math.min(e.clientX, window.innerWidth - menuW - 12);
                                  const y = Math.min(e.clientY, window.innerHeight - menuH - 12);
                                  setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), msg: m });
                                }}
                                onDoubleClick={() => {
                                  if (!isMobile && isOutgoing && !isFailed) startEditMessage(m);
                                }}
                                className={cn(
                                  "rounded-2xl px-3.5 py-2 text-[14.5px] md:text-[13px] leading-relaxed shadow-xs whitespace-pre-wrap break-words transition cursor-context-menu select-text",
                                  isOutgoing ? "rounded-br-sm" : "rounded-bl-sm",
                                  isEditing
                                    ? "ring-2 ring-sky-400 ring-offset-2 ring-offset-background"
                                    : "",
                                  isFailed
                                    ? "bg-rose-600 text-white border border-rose-500"
                                    : isOutgoing
                                      ? "bg-primary text-primary-foreground"
                                      : "bg-card border border-border text-foreground"
                                )}
                              >
                                <div>{m.body}</div>
                                <div
                                  className={cn(
                                    "mt-1 flex items-center justify-end gap-1 text-[10px] select-none",
                                    isFailed
                                      ? "text-rose-100"
                                      : isOutgoing
                                        ? "text-primary-foreground/70"
                                        : "text-muted-foreground"
                                  )}
                                >
                                  <span>
                                    {msgDate.toLocaleTimeString("ru-RU", {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                  {isOutgoing && (
                                    <span
                                      title={
                                        m.status === "READ"
                                          ? "Прочитано"
                                          : m.status === "DELIVERED"
                                            ? "Доставлено"
                                            : m.status === "SENT"
                                              ? "Отправлено"
                                              : m.status === "FAILED"
                                                ? m.error || "Ошибка доставки"
                                                : "Отправляется..."
                                      }
                                      className="inline-flex items-center"
                                    >
                                      {m.status === "READ" ? (
                                        <CheckCheck className="h-3.5 w-3.5 text-sky-400" />
                                      ) : m.status === "DELIVERED" ? (
                                        <CheckCheck className="h-3.5 w-3.5 opacity-80" />
                                      ) : m.status === "SENT" ? (
                                        <Check className="h-3.5 w-3.5 opacity-80" />
                                      ) : m.status === "FAILED" ? (
                                        <AlertCircle className="h-3.5 w-3.5 text-rose-200" />
                                      ) : (
                                        <Clock className="h-3 w-3 opacity-70" />
                                      )}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          {isFailed && (
                            <div className="mt-1 max-w-[82%] flex flex-col items-end gap-1">
                              <div
                                title={m.error || undefined}
                                className="flex items-center gap-1 text-[11px] text-rose-500 dark:text-rose-400"
                              >
                                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                <span>
                                  Не доставлено: {formatDeliveryError(m.error, selectedConv?.channel)}
                                </span>
                              </div>
                              {selectedConv && m.body && (
                                <div className="flex flex-wrap items-center justify-end gap-1">
                                  {(["TELEGRAM", "WHATSAPP", "MAX"] as const)
                                    .filter(
                                      (ch) =>
                                        ch !== selectedConv.channel &&
                                        channelHealth.some(
                                          (a) => a.channel === ch && a.status === "CONNECTED"
                                        )
                                    )
                                    .map((targetCh) => {
                                      const lbl =
                                        targetCh === "TELEGRAM"
                                          ? "Telegram"
                                          : targetCh === "WHATSAPP"
                                            ? "WhatsApp"
                                            : "MAX";
                                      return (
                                        <button
                                          key={targetCh}
                                          type="button"
                                          disabled={sending}
                                          onClick={async () => {
                                            if (sending) return;
                                            setSending(true);
                                            try {
                                              const res = await fetch(
                                                `/api/clubs/${clubId}/messenger/conversations`,
                                                {
                                                  method: "POST",
                                                  headers: { "Content-Type": "application/json" },
                                                  body: JSON.stringify({
                                                    phone: selectedConv.contact.phone,
                                                    name: selectedConv.contact.name || undefined,
                                                    channel: targetCh,
                                                    body: m.body,
                                                  }),
                                                }
                                              );
                                              const d = await res.json().catch(() => ({}));
                                              if (!res.ok) {
                                                throw new Error(
                                                  d?.error || `Не удалось отправить в ${lbl} (HTTP ${res.status})`
                                                );
                                              }
                                              await loadConversations();
                                              const nextConvId = d?.id || d?.conversation?.id;
                                              if (nextConvId) {
                                                setSelectedId(nextConvId);
                                              }
                                            } catch (err: any) {
                                              alert(err?.message || `Ошибка отправки в ${lbl}`);
                                            } finally {
                                              setSending(false);
                                            }
                                          }}
                                          className="rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-muted transition disabled:opacity-50"
                                        >
                                          Попробовать в {lbl}
                                        </button>
                                      );
                                    })}
                                </div>
                              )}
                            </div>
                          )}
                          {isOutgoing && m.status === "PENDING" && m.error && (
                            <div className="mt-1 max-w-[75%] text-[10px] text-amber-500">
                              {m.error}
                            </div>
                          )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  {selectedConv.aiTyping && (
                    <div className="flex justify-end">
                      <div className="inline-flex items-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/80 dark:border-indigo-500/30 dark:bg-indigo-500/15 px-3.5 py-2 text-xs text-indigo-700 dark:text-indigo-300">
                        <Bot className="h-3.5 w-3.5 shrink-0" />
                        <span className="font-medium">AI печатает</span>
                        <span className="inline-flex items-center gap-0.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-current animate-bounce [animation-delay:-0.3s]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-current animate-bounce [animation-delay:-0.15s]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-current animate-bounce" />
                        </span>
                      </div>
                    </div>
                  )}
                  <div ref={msgsEndRef} />
                </div>

                {/* Telegram-style Edit Banner + Composer */}
                <div
                  className={cn(
                    "border-t border-border bg-card/95 backdrop-blur-md shrink-0",
                    isMobile && !vvBox?.keyboardOpen
                      ? "pb-[env(safe-area-inset-bottom)]"
                      : ""
                  )}
                >
                  {editingMsg && (
                    <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/40 px-3.5 py-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Pencil className="h-3.5 w-3.5 text-sky-500 shrink-0" />
                        <div className="h-7 w-0.5 rounded-full bg-sky-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 leading-tight">
                            Редактирование
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate max-w-[240px] sm:max-w-[420px]">
                            {editingMsg.body}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={cancelEditMessage}
                        title="Отменить редактирование (Esc)"
                        className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground shrink-0"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={handleSendMessage}
                    className="px-2.5 py-2 sm:p-3 flex items-end gap-1.5 sm:gap-2"
                  >
                    {!editingMsg && (
                      <button
                        type="button"
                        onClick={handleSuggest}
                        disabled={suggesting}
                        title="Сгенерировать подсказку ответа с помощью AI"
                        className="inline-flex items-center justify-center gap-1 rounded-full sm:rounded-xl border border-indigo-200 bg-indigo-50 h-10 w-10 sm:w-auto sm:h-[38px] sm:px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25 disabled:opacity-50 shrink-0 active:scale-95 transition"
                      >
                        {suggesting ? (
                          <Loader2 className="h-4 w-4 sm:h-3.5 sm:w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                        )}
                        <span className="hidden sm:inline">Подсказать</span>
                      </button>
                    )}

                    <textarea
                      ref={composerRef}
                      rows={1}
                      value={draft}
                      onFocus={() => {
                        if (isMobile) {
                          setTimeout(() => {
                            msgsEndRef.current?.scrollIntoView({ behavior: "smooth" });
                          }, 120);
                        }
                      }}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !isMobile) {
                          e.preventDefault();
                          handleSendMessage();
                        } else if (e.key === "Escape" && editingMsg) {
                          e.preventDefault();
                          cancelEditMessage();
                        } else if (e.key === "ArrowUp" && !draft && !editingMsg && !isMobile) {
                          const lastOwn = [...messages]
                            .reverse()
                            .find((m) => m.direction === "OUTGOING" && m.status !== "FAILED");
                          if (lastOwn) {
                            e.preventDefault();
                            startEditMessage(lastOwn);
                          }
                        }
                      }}
                      placeholder={
                        editingMsg
                          ? "Измените текст сообщения..."
                          : isMobile
                            ? "Сообщение..."
                            : "Написать сообщение... (Enter — отправить, ↑ — редактировать)"
                      }
                      className="flex-1 resize-none rounded-[22px] sm:rounded-2xl border border-border bg-background px-4 sm:px-3.5 py-2 text-[16px] sm:text-[13px] leading-snug text-foreground placeholder:text-muted-foreground outline-none focus:border-primary max-h-[120px] sm:max-h-[140px] overflow-y-auto"
                    />

                    <button
                      type="submit"
                      disabled={sending || Boolean(msgActionBusy) || !draft.trim()}
                      title={editingMsg ? "Сохранить изменения (Enter)" : "Отправить (Enter)"}
                      className={cn(
                        "inline-flex items-center justify-center gap-1.5 rounded-full sm:rounded-2xl h-10 w-10 sm:w-auto sm:h-[38px] sm:px-4 text-xs font-semibold transition active:scale-95 disabled:opacity-40 shrink-0",
                        editingMsg
                          ? "bg-sky-500 text-white hover:bg-sky-600"
                          : "bg-primary text-primary-foreground hover:opacity-90"
                      )}
                    >
                      {sending || Boolean(msgActionBusy) ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : editingMsg ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <Send className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      )}
                      <span className="hidden sm:inline">
                        {editingMsg ? "Сохранить" : "Отправить"}
                      </span>
                    </button>
                  </form>
                </div>

                {/* Native Telegram-style Mobile Bottom Action Sheet */}
                <AnimatePresence>
                  {mobileSheetMsg && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.16 }}
                      onClick={() => setMobileSheetMsg(null)}
                      className="fixed inset-0 z-[70] bg-black/45 backdrop-blur-[2px] flex items-end justify-center md:hidden"
                    >
                      <motion.div
                        initial={{ y: "100%" }}
                        animate={{ y: 0 }}
                        exit={{ y: "100%" }}
                        transition={{ type: "tween", duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full rounded-t-3xl border-t border-border bg-card p-3 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-1.5 shadow-2xl"
                      >
                        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-muted-foreground/30" />
                        <div className="px-3 pb-2 text-xs text-muted-foreground line-clamp-2 border-b border-border/60">
                          {mobileSheetMsg.body}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(mobileSheetMsg.body || "").catch(() => {});
                            setMobileSheetMsg(null);
                          }}
                          className="w-full flex items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium text-foreground active:bg-muted"
                        >
                          <Copy className="h-4 w-4 text-muted-foreground" />
                          Копировать текст
                        </button>
                        {Boolean(mobileSheetMsg.body?.trim()) && (
                          <button
                            type="button"
                            onClick={() => {
                              const txt = String(mobileSheetMsg.body || "").trim().slice(0, 140);
                              setSlangModal({
                                kind: "slang",
                                target: "",
                                synonyms: txt,
                                note: "",
                                rule: txt,
                              });
                              setMobileSheetMsg(null);
                            }}
                            className="w-full flex items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium text-foreground active:bg-muted"
                          >
                            <Sparkles className="h-4 w-4 text-violet-500" />
                            В словарь ИИ
                          </button>
                        )}
                        {mobileSheetMsg.direction === "OUTGOING" && mobileSheetMsg.status !== "FAILED" && (
                          <button
                            type="button"
                            onClick={() => {
                              startEditMessage(mobileSheetMsg);
                              setMobileSheetMsg(null);
                            }}
                            className="w-full flex items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium text-foreground active:bg-muted"
                          >
                            <Pencil className="h-4 w-4 text-sky-500" />
                            Редактировать
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const target = mobileSheetMsg;
                            setMobileSheetMsg(null);
                            handleDeleteMessage(target.id, target.status === "FAILED");
                          }}
                          className="w-full flex items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium text-rose-600 dark:text-rose-400 active:bg-rose-500/10"
                        >
                          <Trash2 className="h-4 w-4" />
                          Удалить сообщение
                        </button>
                      </motion.div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Telegram-style Right-Click Context Menu */}
                {contextMenu && (
                  <div
                    style={{ left: contextMenu.x, top: contextMenu.y }}
                    onClick={(e) => e.stopPropagation()}
                    className="fixed z-50 w-48 rounded-xl border border-border bg-card/95 backdrop-blur-md p-1 shadow-xl text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(contextMenu.msg.body || "").catch(() => {});
                        setContextMenu(null);
                      }}
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-foreground hover:bg-muted transition"
                    >
                      <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                      Копировать текст
                    </button>
                    {Boolean(contextMenu.msg.body?.trim()) && (
                      <button
                        type="button"
                        onClick={() => {
                          const txt = String(contextMenu.msg.body || "").trim().slice(0, 140);
                          setSlangModal({
                            kind: "slang",
                            target: "",
                            synonyms: txt,
                            note: "",
                            rule: txt,
                          });
                          setContextMenu(null);
                        }}
                        className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-foreground hover:bg-muted transition"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-violet-500" />
                        В словарь ИИ
                      </button>
                    )}
                    {contextMenu.msg.direction === "OUTGOING" &&
                      contextMenu.msg.status !== "FAILED" && (
                        <button
                          type="button"
                          onClick={() => startEditMessage(contextMenu.msg)}
                          className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-foreground hover:bg-muted transition"
                        >
                          <Pencil className="h-3.5 w-3.5 text-sky-500" />
                          Редактировать
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() =>
                        handleDeleteMessage(
                          contextMenu.msg.id,
                          contextMenu.msg.status === "FAILED"
                        )
                      }
                      className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-rose-500 hover:bg-rose-500/10 transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Удалить
                    </button>
                  </div>
                )}

                {slangModal && (
                  <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
                    onClick={() => setSlangModal(null)}
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <div className="text-sm font-bold text-foreground flex items-center gap-1.5">
                          <Sparkles className="h-4 w-4 text-violet-500" />
                          Запомнить в словарь ИИ
                        </div>
                        <button
                          type="button"
                          onClick={() => setSlangModal(null)}
                          className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted p-1 text-xs">
                        <button
                          type="button"
                          onClick={() => setSlangModal((m) => (m ? { ...m, kind: "slang" } : null))}
                          className={cn(
                            "rounded-lg py-1.5 font-semibold transition",
                            slangModal.kind === "slang"
                              ? "bg-card text-foreground shadow-xs"
                              : "text-muted-foreground"
                          )}
                        >
                          Сленг зоны / ПК
                        </button>
                        <button
                          type="button"
                          onClick={() => setSlangModal((m) => (m ? { ...m, kind: "rule" } : null))}
                          className={cn(
                            "rounded-lg py-1.5 font-semibold transition",
                            slangModal.kind === "rule"
                              ? "bg-card text-foreground shadow-xs"
                              : "text-muted-foreground"
                          )}
                        >
                          Локальный нюанс
                        </button>
                      </div>

                      {slangModal.kind === "slang" ? (
                        <div className="space-y-2.5 text-xs">
                          <div>
                            <label className="mb-1 block font-medium text-muted-foreground">
                              Точное название зоны / ПК / тарифа *
                            </label>
                            <input
                              value={slangModal.target}
                              onChange={(e) =>
                                setSlangModal((m) => (m ? { ...m, target: e.target.value } : null))
                              }
                              placeholder="Напр.: VIP TV 3 или BootCamp Ultra"
                              className="w-full rounded-xl border border-border bg-background px-3 py-2 outline-none focus:border-primary"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block font-medium text-muted-foreground">
                              Как сказал гость (через запятую) *
                            </label>
                            <input
                              value={slangModal.synonyms}
                              onChange={(e) =>
                                setSlangModal((m) => (m ? { ...m, synonyms: e.target.value } : null))
                              }
                              placeholder="випка, 3 випка, плойка"
                              className="w-full rounded-xl border border-border bg-background px-3 py-2 outline-none focus:border-primary"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block font-medium text-muted-foreground">
                              Нюанс для ИИ (необязательно)
                            </label>
                            <input
                              value={slangModal.note}
                              onChange={(e) =>
                                setSlangModal((m) => (m ? { ...m, note: e.target.value } : null))
                              }
                              placeholder="Отдельная комната, до 6 человек"
                              className="w-full rounded-xl border border-border bg-background px-3 py-2 outline-none focus:border-primary"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs">
                          <label className="mb-1 block font-medium text-muted-foreground">
                            Правило или нюанс для ИИ *
                          </label>
                          <textarea
                            rows={3}
                            value={slangModal.rule}
                            onChange={(e) =>
                              setSlangModal((m) => (m ? { ...m, rule: e.target.value } : null))
                            }
                            placeholder="Напр.: Если гость просит 3-ю комнату — это BootCamp Ultra, а не VIP TV 3"
                            className="w-full rounded-xl border border-border bg-background p-3 outline-none focus:border-primary"
                          />
                        </div>
                      )}

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSlangModal(null)}
                          className="rounded-xl border border-border px-3.5 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"
                        >
                          Отмена
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveSlangFromChat}
                          disabled={slangSaving}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                        >
                          {slangSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          Сохранить в ИИ
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right: Live Guest CRM Card (full-screen sliding profile on mobile, drawer on tablet, sidebar on xl+) */}
          {selectedConv && (
            <>
              {!isMobile && showDesktopCard && (
                <div
                  onClick={() => setShowDesktopCard(false)}
                  className="hidden md:block xl:hidden fixed inset-0 z-20 bg-black/25 backdrop-blur-[1px]"
                />
              )}
              <div
                onTouchStart={mobileView === "card" ? handleEdgeTouchStart : undefined}
                onTouchMove={mobileView === "card" ? handleEdgeTouchMove : undefined}
                onTouchEnd={
                  mobileView === "card"
                    ? () => handleEdgeTouchEnd(() => setMobileView("chat"))
                    : undefined
                }
                style={
                  isMobile
                    ? {
                        ...(mobileOverlayStyle || { top: 0, height: "100dvh" }),
                        transform:
                          mobileView === "card"
                            ? swipeDragX > 0
                              ? `translate3d(${swipeDragX}px, 0, 0)`
                              : "translate3d(0, 0, 0)"
                            : "translate3d(100%, 0, 0)",
                        transition:
                          swipeDragX > 0
                            ? "none"
                            : "transform 280ms cubic-bezier(0.32, 0.72, 0, 1)",
                      }
                    : undefined
                }
                className={cn(
                  "flex-col overflow-hidden shrink-0",
                  isMobile
                    ? cn(
                        "flex fixed inset-x-0 z-50 bg-background shadow-2xl will-change-transform",
                        mobileView !== "card" && "pointer-events-none"
                      )
                    : showDesktopCard
                      ? "flex fixed md:absolute right-0 inset-y-0 z-30 w-80 sm:w-96 xl:static xl:w-80 border-l border-border bg-card shadow-2xl xl:shadow-none xl:bg-card/60"
                      : "hidden xl:flex w-80 border-l border-border bg-card/60"
                )}
              >
                {/* Mobile Telegram-style Contact Info Header */}
                <div className="md:hidden flex items-center justify-between gap-2 border-b border-border bg-card/95 backdrop-blur-md px-2.5 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] shrink-0">
                  <button
                    type="button"
                    onClick={() => setMobileView("chat")}
                    className="inline-flex items-center gap-1 rounded-full h-9 px-2 -ml-1 text-sm font-medium text-foreground active:bg-muted"
                  >
                    <ArrowLeft className="h-5 w-5" />
                    <span>Назад</span>
                  </button>
                  <span className="text-sm font-bold text-foreground">Карточка гостя</span>
                  <div className="w-16" />
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:pb-4 space-y-4">
                  {/* Mobile Telegram-style Profile Hero + quick controls */}
                  <div className="md:hidden flex flex-col items-center text-center space-y-2.5 pb-3 border-b border-border">
                    <div
                      className={cn(
                        "h-16 w-16 rounded-full bg-gradient-to-br text-white flex items-center justify-center text-xl font-bold shadow-md select-none",
                        getAvatarGradient(getGuestGroupKey(selectedConv))
                      )}
                    >
                      {getGuestInitials(selectedConv.contact.name || selectedConv.contact.phone)}
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-base font-bold text-foreground">
                        {selectedConv.contact.name || selectedConv.contact.phone}
                      </div>
                      <div className="text-xs text-muted-foreground font-mono">
                        {(() => {
                          const p10 = getConversationPhone10(selectedConv);
                          return p10 ? `+7${p10}` : selectedConv.contact.phone;
                        })()}{" "}
                        · {selectedConv.account.label}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 w-full pt-1">
                      <select
                        value={selectedConv.status || "OPEN"}
                        disabled={statusBusy}
                        onChange={(e) =>
                          handleChangeConvStatus(
                            selectedConv,
                            e.target.value as "OPEN" | "IN_PROGRESS" | "CLOSED"
                          )
                        }
                        className="flex-1 rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-foreground outline-none focus:border-primary disabled:opacity-50"
                      >
                        <option value="OPEN">Статус: Открыт</option>
                        <option value="IN_PROGRESS">Статус: В работе</option>
                        <option value="CLOSED">Статус: Закрыт</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleToggleAi(selectedConv)}
                        className={cn(
                          "inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition shrink-0",
                          selectedConv.aiEnabled === false
                            ? "border-border bg-muted text-muted-foreground"
                            : "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                        )}
                      >
                        <Bot className="h-3.5 w-3.5" />
                        {selectedConv.aiEnabled === false ? "AI на паузе" : "AI активен"}
                      </button>
                    </div>
                  </div>

                  {/* Desktop / Tablet header */}
                  <div className="hidden md:flex items-center justify-between border-b border-border pb-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Карточка гостя
                    </h3>
                    <div className="flex items-center gap-2">
                      {guestCard.snapshotName && (
                        <span className="text-[10px] text-muted-foreground truncate max-w-[140px]">
                          {guestCard.snapshotName}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowDesktopCard(false)}
                        className="xl:hidden rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        title="Закрыть карточку"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

              {/* Linked chats for this guest across channels / accounts */}
              {selectedGroupConvs.length > 1 && (
                <div className="rounded-xl border border-border bg-background/50 p-2.5 space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Связанные чаты ({selectedGroupConvs.length})
                  </div>
                  <div className="flex flex-col gap-1">
                    {selectedGroupConvs.map((conv) => {
                      const isCurrent = conv.id === selectedConv.id;
                      return (
                        <button
                          key={conv.id}
                          type="button"
                          onClick={() => {
                            setSelectedId(conv.id);
                            if (isMobile) setMobileView("chat");
                          }}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-lg border px-2 py-2 md:py-1.5 text-left text-xs md:text-[11px] transition",
                            isCurrent
                              ? "border-primary bg-primary/10 text-foreground font-semibold"
                              : "border-border/70 bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                          )}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={cn(
                                "rounded border px-1 py-0.5 text-[9px] font-bold shrink-0",
                                CHANNEL_BADGE[conv.channel]
                              )}
                            >
                              {shortChannelLabel(conv.channel)}
                            </span>
                            <span className="truncate">
                              {conv.contact.name || conv.contact.phone}
                            </span>
                          </div>
                          {conv.unreadCount > 0 && (
                            <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-bold text-white shrink-0">
                              {conv.unreadCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {guestCard.loading ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Ищем в базе клуба...
                </div>
              ) : !guestCard.found || !guestCard.profile ? (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-dashed border-border p-3.5 text-xs text-muted-foreground">
                    Гость с номером{" "}
                    <span className="font-mono text-foreground">
                      {(() => {
                        const p10 = getConversationPhone10(selectedConv);
                        return p10 ? `+7${p10}` : selectedConv.contact.phone;
                      })()}
                    </span>{" "}
                    пока не найден в последнем срезе «Маркетинга».
                  </div>
                  <form
                    onSubmit={handleLinkGuestPhone}
                    className="rounded-xl border border-border bg-background/60 p-3 space-y-2"
                  >
                    <div className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                      <Link2 className="h-3.5 w-3.5 text-primary" />
                      Привязать к номеру гостя
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="tel"
                        value={linkPhoneInput}
                        onChange={(e) => setLinkPhoneInput(e.target.value)}
                        placeholder="+7 999 123-45-67"
                        className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                      />
                      <button
                        type="submit"
                        disabled={linkingPhone || !linkPhoneInput.trim()}
                        className="inline-flex items-center justify-center rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 shrink-0"
                      >
                        {linkingPhone ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Ок"}
                      </button>
                    </div>
                    {linkPhoneError && (
                      <div className="text-[11px] text-rose-600 dark:text-rose-400">
                        {linkPhoneError}
                      </div>
                    )}
                    <div className="text-[10px] text-muted-foreground">
                      Объединит чаты этого гостя и подтянет его профиль из базы клуба.
                    </div>
                  </form>
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {guestCard.profile.status && STATUS_LABELS[guestCard.profile.status] && (
                      <span
                        className={cn(
                          "rounded-lg border px-2 py-0.5 text-[11px] font-semibold",
                          STATUS_LABELS[guestCard.profile.status].cls
                        )}
                      >
                        {STATUS_LABELS[guestCard.profile.status].label}
                      </span>
                    )}
                    {(guestCard.profile.isWhale || guestCard.profile.valueCategory === "diamond") && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                        <Crown className="h-3 w-3" /> VIP-кит
                      </span>
                    )}
                    {guestCard.profile.gamerPersona &&
                      PERSONA_LABELS[guestCard.profile.gamerPersona] && (
                        <span className="inline-flex items-center rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
                          {PERSONA_LABELS[guestCard.profile.gamerPersona]}
                        </span>
                      )}
                    {guestCard.profile.dayPattern &&
                      DAY_PATTERN_LABELS[guestCard.profile.dayPattern] && (
                        <span className="inline-flex items-center rounded-lg border border-border bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {DAY_PATTERN_LABELS[guestCard.profile.dayPattern]}
                        </span>
                      )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl border border-border bg-muted/40 p-2.5">
                      <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                        <Wallet className="h-3 w-3" /> Потратил (LTV)
                      </div>
                      <div className="text-sm font-bold text-foreground mt-0.5">
                        {Math.round(guestCard.profile.totalSpent || 0).toLocaleString("ru")} ₽
                      </div>
                    </div>
                    <div className="rounded-xl border border-border bg-muted/40 p-2.5">
                      <div className="text-[10px] text-muted-foreground">Баланс / Бонусы</div>
                      <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                        {Math.round(guestCard.profile.balance || 0)} ₽ /{" "}
                        {Math.round(guestCard.profile.bonusBalance || 0)} б.
                      </div>
                    </div>
                  </div>

                  {/* Zones & PCs */}
                  <div className="rounded-xl border border-border bg-background/40 p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-foreground flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5">
                        <Monitor className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                        Любимые зоны и ПК
                      </span>
                      <span className="text-[9px] font-medium text-indigo-600 dark:text-indigo-400">
                        передано в AI
                      </span>
                    </div>
                    {guestCard.profile.topZones && guestCard.profile.topZones.length > 0 ? (
                      <div className="space-y-1.5">
                        {(() => {
                          const maxH = Math.max(
                            ...guestCard.profile.topZones!.map((z) => z.hours || 0),
                            1
                          );
                          return guestCard.profile.topZones!.slice(0, 4).map((z) => (
                            <div key={z.zone} className="space-y-0.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-medium text-foreground truncate pr-2">
                                  {z.zone}
                                </span>
                                <span className="text-muted-foreground shrink-0">
                                  {Math.round(z.hours * 10) / 10} ч · {z.sessions} сесс.
                                </span>
                              </div>
                              <div className="h-1 w-full rounded-full bg-muted overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-indigo-500/70"
                                  style={{
                                    width: `${Math.max(10, Math.round(((z.hours || 0) / maxH) * 100))}%`,
                                  }}
                                />
                              </div>
                            </div>
                          ));
                        })()}
                      </div>
                    ) : (
                      <div className="text-[11px] text-muted-foreground">
                        Зона:{" "}
                        <b className="text-foreground">
                          {guestCard.profile.favoriteZone || "Не определена"}
                        </b>
                      </div>
                    )}

                    {guestCard.profile.topSeatsDetailed &&
                    guestCard.profile.topSeatsDetailed.length > 0 ? (
                      <div className="flex flex-wrap gap-1 pt-1.5 border-t border-border/60">
                        {guestCard.profile.topSeatsDetailed.slice(0, 6).map((s) => (
                          <span
                            key={s.seat}
                            title={s.zone ? `Зона: ${s.zone}` : undefined}
                            className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground"
                          >
                            {s.seat} ({s.count})
                          </span>
                        ))}
                      </div>
                    ) : guestCard.profile.topSeats && guestCard.profile.topSeats.length > 0 ? (
                      <div className="flex flex-wrap gap-1 pt-1.5 border-t border-border/60">
                        {guestCard.profile.topSeats.slice(0, 6).map((seat) => (
                          <span
                            key={seat}
                            className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground"
                          >
                            {seat}
                          </span>
                        ))}
                      </div>
                    ) : guestCard.profile.favoriteSeat ? (
                      <div className="pt-1 border-t border-border/60 text-[11px] text-muted-foreground">
                        Любимый ПК:{" "}
                        <b className="text-foreground">{guestCard.profile.favoriteSeat}</b>
                      </div>
                    ) : null}
                  </div>

                  {/* Activity & Habits */}
                  <div className="rounded-xl border border-border bg-muted/40 p-3 space-y-1.5 text-[11px] text-muted-foreground">
                    <div className="flex items-center justify-between gap-2">
                      <span>Визиты / Часы:</span>
                      <span className="font-semibold text-foreground text-right">
                        {guestCard.profile.visits ?? 0} виз.
                        {guestCard.profile.playedHours
                          ? ` · ${Math.round(guestCard.profile.playedHours * 10) / 10} ч`
                          : ""}
                      </span>
                    </div>
                    {guestCard.profile.visits &&
                    guestCard.profile.visits > 0 &&
                    guestCard.profile.playedHours &&
                    guestCard.profile.playedHours > 0 ? (
                      <div className="flex items-center justify-between gap-2">
                        <span>Ср. сессия:</span>
                        <span className="font-semibold text-foreground">
                          ~{Math.round((guestCard.profile.playedHours / guestCard.profile.visits) * 10) / 10} ч
                        </span>
                      </div>
                    ) : null}
                    {guestCard.profile.visits && guestCard.profile.visits > 0 ? (
                      <div className="flex items-center justify-between gap-2">
                        <span>Средний чек:</span>
                        <span className="font-semibold text-foreground">
                          {Math.round(
                            (guestCard.profile.totalSpent || 0) / guestCard.profile.visits
                          ).toLocaleString("ru")}{" "}
                          ₽
                          {guestCard.profile.hourlyYield
                            ? ` (${Math.round(guestCard.profile.hourlyYield)} ₽/ч)`
                            : ""}
                        </span>
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" /> Последний визит:
                      </span>
                      <span className="font-semibold text-foreground text-right">
                        {guestCard.profile.lastAuth
                          ? new Date(guestCard.profile.lastAuth).toLocaleDateString("ru-RU")
                          : "—"}
                        {guestCard.profile.daysSince !== null &&
                        guestCard.profile.daysSince !== undefined
                          ? ` (${guestCard.profile.daysSince} дн.)`
                          : ""}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Любимое время:</span>
                      <span className="font-semibold text-foreground text-right">
                        {guestCard.profile.preferredTime
                          ? TIME_LABELS[guestCard.profile.preferredTime] || guestCard.profile.preferredTime
                          : "—"}
                        {guestCard.profile.nightSessionsCount &&
                        guestCard.profile.nightSessionsCount > 0
                          ? ` · ночей: ${guestCard.profile.nightSessionsCount}`
                          : ""}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Любимые дни:</span>
                      <span className="font-semibold text-foreground text-right">
                        {guestCard.profile.topDays && guestCard.profile.topDays.length > 0
                          ? guestCard.profile.topDays
                              .slice(0, 3)
                              .map((d) => SHORT_DAY_MAP[d] || d)
                              .join(", ")
                          : guestCard.profile.favoriteDay || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Тариф:</span>
                      <span
                        className="font-semibold text-foreground truncate max-w-[160px] text-right"
                        title={guestCard.profile.favoriteTariff || undefined}
                      >
                        {guestCard.profile.favoriteTariff || "—"}
                        {guestCard.profile.packageCount && guestCard.profile.packageCount > 0
                          ? ` (${guestCard.profile.packageCount} пак.)`
                          : ""}
                      </span>
                    </div>
                  </div>

                  {/* Finance, Bar & Topups */}
                  {((guestCard.profile.spentShop || 0) > 0 ||
                    (guestCard.profile.packageSpentRub || 0) > 0 ||
                    (guestCard.profile.topupAdmin || 0) +
                      (guestCard.profile.topupLK || 0) +
                      (guestCard.profile.topupApp || 0) >
                      0 ||
                    (guestCard.profile.bonusSpent || 0) > 0) && (
                    <div className="rounded-xl border border-border bg-background/40 p-3 space-y-1.5 text-[11px] text-muted-foreground">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Финансы и бар
                      </div>
                      {(guestCard.profile.spentShop || 0) > 0 && (
                        <div className="flex items-center justify-between gap-2">
                          <span>Бар / магазин:</span>
                          <span className="font-semibold text-foreground">
                            {Math.round(guestCard.profile.spentShop || 0).toLocaleString("ru")} ₽
                          </span>
                        </div>
                      )}
                      {(guestCard.profile.packageSpentRub || 0) > 0 && (
                        <div className="flex items-center justify-between gap-2">
                          <span>Пакеты:</span>
                          <span className="font-semibold text-foreground">
                            {Math.round(guestCard.profile.packageSpentRub || 0).toLocaleString("ru")} ₽
                            {(guestCard.profile.packageSpentBonus || 0) > 0
                              ? ` + ${Math.round(guestCard.profile.packageSpentBonus || 0)} б.`
                              : ""}
                          </span>
                        </div>
                      )}
                      {((guestCard.profile.bonusAccrued || 0) > 0 ||
                        (guestCard.profile.bonusSpent || 0) > 0) && (
                        <div className="flex items-center justify-between gap-2">
                          <span>Бонусы (нач. / спис.):</span>
                          <span className="font-semibold text-foreground">
                            {Math.round(guestCard.profile.bonusAccrued || 0)} /{" "}
                            {Math.round(guestCard.profile.bonusSpent || 0)} б.
                          </span>
                        </div>
                      )}
                      {(guestCard.profile.topupAdmin || 0) +
                        (guestCard.profile.topupLK || 0) +
                        (guestCard.profile.topupApp || 0) >
                        0 && (
                        <div className="pt-1 border-t border-border/60 flex flex-wrap gap-1 text-[10px]">
                          {(guestCard.profile.topupAdmin || 0) > 0 && (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-foreground/85">
                              Касса: {Math.round(guestCard.profile.topupAdmin || 0).toLocaleString("ru")} ₽
                            </span>
                          )}
                          {(guestCard.profile.topupLK || 0) > 0 && (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-foreground/85">
                              ЛК: {Math.round(guestCard.profile.topupLK || 0).toLocaleString("ru")} ₽
                            </span>
                          )}
                          {(guestCard.profile.topupApp || 0) > 0 && (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-foreground/85">
                              Прил.: {Math.round(guestCard.profile.topupApp || 0).toLocaleString("ru")} ₽
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* AI Memory & Tags */}
              {selectedConv.contact.aiMemory && selectedConv.contact.aiMemory.length > 0 && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 dark:border-indigo-500/30 dark:bg-indigo-500/10 p-3 space-y-1.5">
                  <div className="text-[11px] font-semibold text-indigo-800 dark:text-indigo-300 flex items-center gap-1">
                    <Sparkles className="h-3 w-3" /> Память AI о госте
                  </div>
                  <ul className="space-y-1 text-[11px] text-foreground/85 list-disc pl-4">
                    {selectedConv.contact.aiMemory.map((fact, idx) => (
                      <li key={idx}>{fact}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Quick Stop-list button */}
              <div className="pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={handleToggleExcludeGuest}
                  disabled={excludeBusy}
                  className={cn(
                    "w-full inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 md:py-2 text-xs font-semibold transition disabled:opacity-50",
                    guestCard.isExcluded
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                  )}
                >
                  {excludeBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Ban className="h-3.5 w-3.5" />
                  )}
                  {guestCard.isExcluded
                    ? "В стоп-листе (убрать)"
                    : "В стоп-лист (не писать + пауза AI)"}
                </button>
              </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODE 3: AI ESCALATIONS (Уточнения AI) */}
      {mode === "escalations" && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-background">
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-foreground">Уточнения AI (Вопросы админу на смене)</h2>
                <p className="text-xs text-muted-foreground">
                  Напишите короткий факт (например: «В VIP свободно 3 ПК, бронь с 20:00») — AI сама вежливо ответит гостю.
                </p>
              </div>
              <div className="flex gap-1.5 text-xs">
                {(
                  [
                    ["PENDING", "Ждут ответа"],
                    ["ANSWERED", "Отвечено"],
                    ["ALL", "Все"],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    onClick={() => setEscFilter(val)}
                    className={cn(
                      "rounded-xl px-3 py-1.5 font-semibold transition",
                      escFilter === val
                        ? "bg-primary text-primary-foreground"
                        : "bg-card border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {escalations.length === 0 ? (
              <div className="rounded-2xl border border-border bg-card p-12 text-center text-xs text-muted-foreground">
                {escFilter === "PENDING"
                  ? "Сейчас нет открытых вопросов от AI-ассистента."
                  : "История уточнений пока пуста."}
              </div>
            ) : (
              <div className="space-y-3">
                {escalations.map((esc) => (
                  <div
                    key={esc.id}
                    className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "rounded border px-2 py-0.5 text-[10px] font-bold",
                            CHANNEL_BADGE[esc.conversation.channel]
                          )}
                        >
                          {esc.conversation.channel}
                        </span>
                        <span className="text-xs font-bold text-foreground">
                          {esc.conversation.contact.name || esc.conversation.contact.phone}
                        </span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {esc.conversation.contact.phone}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-muted-foreground">
                          {new Date(esc.createdAt).toLocaleString("ru-RU", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        <button
                          onClick={() => handleDeleteEsc(esc.id)}
                          disabled={escBusyId === esc.id}
                          title="Удалить уточнение"
                          className="rounded-lg p-1 text-muted-foreground hover:bg-rose-500/15 hover:text-rose-500"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs">
                        <div className="text-[10px] font-semibold text-muted-foreground mb-1">Сообщение гостя:</div>
                        <div className="text-foreground whitespace-pre-wrap">{esc.clientMessage}</div>
                      </div>
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10 p-3 text-xs">
                        <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 mb-1 flex items-center gap-1">
                          <Sparkles className="h-3 w-3" /> Что AI просит уточнить:
                        </div>
                        <div className="text-amber-950 dark:text-amber-100">{esc.questionForManager}</div>
                      </div>
                    </div>

                    {esc.status === "PENDING" ? (
                      <div className="flex gap-2">
                        <input
                          value={escAnswers[esc.id] || ""}
                          onChange={(e) =>
                            setEscAnswers((p) => ({ ...p, [esc.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAnswerEsc(esc.id);
                            }
                          }}
                          placeholder="Короткий ответ для AI (напр. «Да, 3 компа в VIP свободны до 23:00»)..."
                          className="flex-1 rounded-xl border border-border bg-background px-3.5 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                        />
                        <button
                          onClick={() => handleAnswerEsc(esc.id)}
                          disabled={escBusyId === esc.id || !(escAnswers[esc.id] || "").trim()}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                        >
                          {escBusyId === esc.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Send className="h-3.5 w-3.5" />
                          )}
                          Передать AI → гостю
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDismissEsc(esc.id)}
                          disabled={escBusyId === esc.id}
                          title="Закрыть уточнение без ответа гостю"
                          className="inline-flex items-center gap-1 rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Отклонить
                        </button>
                      </div>
                    ) : esc.status === "DISMISSED" ? (
                      <div className="rounded-xl border border-border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                        Закрыто без ответа
                      </div>
                    ) : (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10 p-3 text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Ответ админа:{" "}
                            <span className="font-normal text-foreground">{esc.managerAnswer}</span>
                          </div>
                          {esc.managerAnswer && (
                            <button
                              type="button"
                              disabled={escBusyId === esc.id || kbSavedIds[esc.id]}
                              onClick={() => handleSaveEscalationToKb(esc)}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition shrink-0",
                                kbSavedIds[esc.id]
                                  ? "border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300"
                                  : "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                              )}
                            >
                              <BookPlus className="h-3 w-3" />
                              {kbSavedIds[esc.id] ? "Сохранено в базу ✓" : "+ В базу знаний AI"}
                            </button>
                          )}
                        </div>
                        {esc.aiFinalReply && (
                          <div className="text-muted-foreground">
                            <span className="font-semibold text-indigo-700 dark:text-indigo-300">AI отправила гостю: </span>
                            {esc.aiFinalReply}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Guest Chat Modal */}
      {showNewChat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl text-foreground">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-foreground">Написать гостю</h3>
              <button
                onClick={() => setShowNewChat(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleStartNewChat} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Канал</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["WHATSAPP", "TELEGRAM", "MAX"] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setNewChannel(ch)}
                      className={cn(
                        "rounded-xl border py-2 text-xs font-semibold transition",
                        newChannel === ch
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background text-muted-foreground border-border hover:bg-muted"
                      )}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Телефон гостя</label>
                <input
                  required
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+7 999 123-45-67"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Сообщение</label>
                <textarea
                  required
                  rows={3}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="Привет! ..."
                  className="w-full rounded-xl border border-border bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-primary"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewChat(false)}
                  className="rounded-xl border border-border bg-background px-4 py-2 text-xs font-medium text-foreground hover:bg-muted"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={startingChat}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {startingChat && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Отправить
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
