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
} from "lucide-react";
import { ClubChatWorkspace } from "./ClubChatWorkspace";
import { ShiftFillPanel } from "./ShiftFillPanel";
import { cn } from "@/lib/utils";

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
  status: string;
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
  visits?: number;
  playedHours?: number;
  daysSince?: number | null;
  favoriteZone?: string;
  favoriteSeat?: string;
  favoriteTariff?: string;
  preferredTime?: string;
  favoriteDay?: string;
  topZones?: Array<{ zone: string; sessions: number; hours: number }>;
  topSeatsDetailed?: Array<{ seat: string; zone: string; count: number }>;
}

const CHANNEL_BADGE: Record<string, string> = {
  WHATSAPP: "bg-emerald-50 text-emerald-700 border-emerald-200",
  TELEGRAM: "bg-sky-50 text-sky-700 border-sky-200",
  MAX: "bg-purple-50 text-purple-700 border-purple-200",
};

const TIME_LABELS: Record<string, string> = {
  morning: "Утро",
  day: "День",
  evening: "Вечер",
  night: "Ночь",
};

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  active: { label: "Активный", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  cooling: { label: "Остывает", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  churned: { label: "В оттоке", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  newbie: { label: "Новичок", cls: "bg-sky-50 text-sky-700 border-sky-200" },
};

export function ClubUnifiedChat({ clubId, backHref, heightClassName = "h-dvh md:h-screen" }: Props) {
  const [mode, setMode] = useState<"team" | "guests" | "escalations" | "shift_fill">("team");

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
    snapshotName?: string;
    profile: GuestCardProfile | null;
  }>({ loading: false, found: false, profile: null });

  // Escalations state
  const [escalations, setEscalations] = useState<EscalationItem[]>([]);
  const [escFilter, setEscFilter] = useState<"PENDING" | "ANSWERED" | "ALL">("PENDING");
  const [escAnswers, setEscAnswers] = useState<Record<string, string>>({});
  const [escBusyId, setEscBusyId] = useState<string | null>(null);
  const [pendingEscCount, setPendingEscCount] = useState(0);

  const msgsEndRef = useRef<HTMLDivElement>(null);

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

  // Background badge refresh
  useEffect(() => {
    loadConversations(true);
    loadEscalations("PENDING");
    const timer = setInterval(() => {
      loadConversations(true);
      if (mode === "escalations") {
        loadEscalations(escFilter);
      } else {
        fetch(`/api/clubs/${clubId}/messenger/escalations?status=PENDING`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : []))
          .then((d) => Array.isArray(d) && setPendingEscCount(d.length))
          .catch(() => {});
      }
    }, 6000);
    return () => clearInterval(timer);
  }, [clubId, mode, escFilter, loadConversations, loadEscalations]);

  useEffect(() => {
    if (mode === "escalations") {
      loadEscalations(escFilter);
    }
  }, [mode, escFilter, loadEscalations]);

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
    const t = setInterval(() => loadMessages(selectedId, true), 4000);
    return () => clearInterval(t);
  }, [selectedId, mode, loadMessages]);

  useEffect(() => {
    msgsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Load guest CRM card from latest Marketing snapshot when selecting a conversation
  useEffect(() => {
    const phone = selectedConv?.contact?.phone;
    if (!phone || mode !== "guests") {
      setGuestCard({ loading: false, found: false, profile: null });
      return;
    }
    let active = true;
    setGuestCard((p) => ({ ...p, loading: true }));
    fetch(`/api/clubs/${clubId}/messenger/guest-card?phone=${encodeURIComponent(phone)}`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : { found: false, profile: null }))
      .then((d) => {
        if (active) {
          setGuestCard({
            loading: false,
            found: Boolean(d?.found),
            snapshotName: d?.snapshotName,
            profile: d?.profile || null,
          });
        }
      })
      .catch(() => {
        if (active) setGuestCard({ loading: false, found: false, profile: null });
      });
    return () => {
      active = false;
    };
  }, [clubId, selectedConv?.contact?.phone, mode]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !draft.trim() || sending) return;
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
      if (data?.conversation?.id) setSelectedId(data.conversation.id);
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
      setPendingEscCount((c) => Math.max(0, c - 1));
    } catch (err: any) {
      alert(err?.message || "Ошибка удаления");
    } finally {
      setEscBusyId(null);
    }
  };

  const totalUnreadGuests = useMemo(
    () => conversations.reduce((s, c) => s + (c.unreadCount || 0), 0),
    [conversations]
  );

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (channelFilter !== "ALL" && c.channel !== channelFilter) return false;
      if (!q) return true;
      return (
        (c.contact.name || "").toLowerCase().includes(q) ||
        (c.contact.phone || "").toLowerCase().includes(q) ||
        (c.lastMessage || "").toLowerCase().includes(q)
      );
    });
  }, [conversations, channelFilter, search]);

  return (
    <div className={cn("flex flex-col bg-[#FAFAFA] overflow-hidden", heightClassName)}>
      {/* Top Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setMode("team")}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition",
              mode === "team"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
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
              "inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition",
              mode === "guests"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            )}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Гости (WA / TG / MAX)
            {totalUnreadGuests > 0 && (
              <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {totalUnreadGuests > 99 ? "99+" : totalUnreadGuests}
              </span>
            )}
          </button>

          <button
            onClick={() => setMode("escalations")}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition",
              mode === "escalations"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            )}
          >
            <BellRing className="h-3.5 w-3.5" />
            Уточнения AI
            {pendingEscCount > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {pendingEscCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setMode("shift_fill")}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition",
              mode === "shift_fill"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            )}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Заполнить зал
          </button>
        </div>

        {mode === "guests" && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => loadConversations(false)}
              className="rounded-xl border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50"
              title="Обновить диалоги"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loadingConvs && "animate-spin")} />
            </button>
            <button
              onClick={() => setShowNewChat(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" /> Написать гостю
            </button>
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
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Left: Conversation list */}
          <div className="w-72 lg:w-80 border-r border-slate-200 bg-white flex flex-col shrink-0">
            <div className="p-3 border-b border-slate-100 space-y-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Поиск гостя или телефона..."
                  className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-1.5 text-xs outline-none focus:border-slate-900"
                />
              </div>
              <div className="flex gap-1">
                {["ALL", "WHATSAPP", "TELEGRAM", "MAX"].map((ch) => (
                  <button
                    key={ch}
                    onClick={() => setChannelFilter(ch)}
                    className={cn(
                      "flex-1 rounded-lg py-1 text-[10px] font-semibold transition",
                      channelFilter === ch
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    )}
                  >
                    {ch === "ALL" ? "Все" : ch}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {filteredConversations.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  {loadingConvs
                    ? "Загрузка диалогов..."
                    : "Нет диалогов. Подключите WA/TG/MAX в «Маркетинг → Настройки»."}
                </div>
              ) : (
                filteredConversations.map((c) => {
                  const active = c.id === selectedId;
                  return (
                    <button
                      key={c.id}
                      onClick={() => setSelectedId(c.id)}
                      className={cn(
                        "w-full p-3 text-left transition flex flex-col gap-1",
                        active ? "bg-slate-100" : "hover:bg-slate-50"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {c.contact.name || c.contact.phone}
                        </span>
                        <span
                          className={cn(
                            "rounded border px-1.5 py-0.5 text-[9px] font-bold shrink-0",
                            CHANNEL_BADGE[c.channel] || "bg-slate-100 text-slate-600"
                          )}
                        >
                          {c.channel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500 truncate">
                          {c.lastMessage || "Нет сообщений"}
                        </span>
                        {c.unreadCount > 0 && (
                          <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-white shrink-0">
                            {c.unreadCount}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Center: Messages */}
          <div className="flex-1 flex flex-col min-w-0 bg-[#FAFAFA]">
            {!selectedConv ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-400">
                <MessageSquare className="h-10 w-10 mb-2 opacity-40" />
                <div className="text-sm font-semibold text-slate-600">Выберите диалог с гостем</div>
                <div className="text-xs mt-1">
                  Все входящие сообщения из WhatsApp, Telegram и MAX появляются здесь в реальном времени
                </div>
              </div>
            ) : (
              <>
                {/* Chat header */}
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 truncate">
                        {selectedConv.contact.name || selectedConv.contact.phone}
                      </span>
                      <span
                        className={cn(
                          "rounded border px-1.5 py-0.5 text-[10px] font-bold",
                          CHANNEL_BADGE[selectedConv.channel]
                        )}
                      >
                        {selectedConv.channel}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {selectedConv.contact.phone} · {selectedConv.account.label}
                    </div>
                  </div>

                  <button
                    onClick={() => handleToggleAi(selectedConv)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                      selectedConv.aiEnabled === false
                        ? "border-slate-200 bg-slate-100 text-slate-600"
                        : "border-indigo-200 bg-indigo-50 text-indigo-700"
                    )}
                  >
                    <Bot className="h-3.5 w-3.5" />
                    {selectedConv.aiEnabled === false ? "AI на паузе" : "AI активен"}
                  </button>
                </div>

                {/* Messages stream */}
                <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                  {loadingMsgs && messages.length === 0 ? (
                    <div className="flex justify-center py-8 text-xs text-slate-400">
                      <Loader2 className="h-4 w-4 animate-spin" />
                    </div>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={cn(
                          "flex",
                          m.direction === "OUTGOING" ? "justify-end" : "justify-start"
                        )}
                      >
                        <div
                          className={cn(
                            "max-w-[75%] rounded-2xl px-3.5 py-2 text-xs shadow-xs whitespace-pre-wrap",
                            m.direction === "OUTGOING"
                              ? "bg-slate-900 text-white"
                              : "bg-white border border-slate-200 text-slate-800"
                          )}
                        >
                          <div>{m.body}</div>
                          <div
                            className={cn(
                              "mt-1 text-[10px] text-right",
                              m.direction === "OUTGOING" ? "text-slate-400" : "text-slate-400"
                            )}
                          >
                            {new Date(m.createdAt).toLocaleTimeString("ru-RU", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                  <div ref={msgsEndRef} />
                </div>

                {/* Input bar */}
                <form
                  onSubmit={handleSendMessage}
                  className="border-t border-slate-200 bg-white p-3 flex items-center gap-2 shrink-0"
                >
                  <button
                    type="button"
                    onClick={handleSuggest}
                    disabled={suggesting}
                    title="Сгенерировать подсказку ответа с помощью AI"
                    className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 shrink-0"
                  >
                    {suggesting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Подсказать
                  </button>
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Напишите ответ гостю..."
                    className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    Отправить
                  </button>
                </form>
              </>
            )}
          </div>

          {/* Right: Live Guest CRM Card from Marketing Snapshot */}
          {selectedConv && (
            <div className="hidden xl:flex w-80 border-l border-slate-200 bg-white flex-col overflow-y-auto p-4 space-y-4 shrink-0">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Карточка гостя
                </h3>
                {guestCard.snapshotName && (
                  <span className="text-[10px] text-slate-400 truncate max-w-[140px]">
                    {guestCard.snapshotName}
                  </span>
                )}
              </div>

              {guestCard.loading ? (
                <div className="flex items-center gap-2 text-xs text-slate-400 py-4">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Ищем в базе клуба...
                </div>
              ) : !guestCard.found || !guestCard.profile ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">
                  Гость с номером <span className="font-mono">{selectedConv.contact.phone}</span> пока
                  не найден в последнем срезе «Маркетинга».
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
                      <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                        <Crown className="h-3 w-3" /> VIP-кит
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                      <div className="text-[10px] text-slate-500 flex items-center gap-1">
                        <Wallet className="h-3 w-3" /> Потратил (LTV)
                      </div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">
                        {Math.round(guestCard.profile.totalSpent || 0).toLocaleString("ru")} ₽
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                      <div className="text-[10px] text-slate-500">Баланс / Бонусы</div>
                      <div className="text-sm font-bold text-emerald-700 mt-0.5">
                        {Math.round(guestCard.profile.balance || 0)} ₽ /{" "}
                        {Math.round(guestCard.profile.bonusBalance || 0)} б.
                      </div>
                    </div>
                  </div>

                  {/* Zones & PCs */}
                  <div className="rounded-xl border border-slate-200 p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
                      <Monitor className="h-3.5 w-3.5 text-indigo-600" />
                      Любимые зоны и ПК
                    </div>
                    {guestCard.profile.topZones && guestCard.profile.topZones.length > 0 ? (
                      <div className="space-y-1">
                        {guestCard.profile.topZones.map((z) => (
                          <div key={z.zone} className="flex items-center justify-between text-[11px]">
                            <span className="font-medium text-slate-800">{z.zone}</span>
                            <span className="text-slate-500">
                              {z.hours} ч · {z.sessions} сесс.
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500">
                        Зона: <b>{guestCard.profile.favoriteZone || "Не определена"}</b>
                      </div>
                    )}

                    {guestCard.profile.topSeatsDetailed &&
                      guestCard.profile.topSeatsDetailed.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1 border-t border-slate-100">
                          {guestCard.profile.topSeatsDetailed.map((s) => (
                            <span
                              key={s.seat}
                              className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                            >
                              {s.seat} ({s.count})
                            </span>
                          ))}
                        </div>
                      )}
                  </div>

                  {/* Habits */}
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 space-y-1 text-[11px] text-slate-600">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1 text-slate-500">
                        <Clock className="h-3 w-3" /> Не был дней:
                      </span>
                      <span className="font-semibold text-slate-900">
                        {guestCard.profile.daysSince ?? "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Любимое время:</span>
                      <span className="font-semibold text-slate-900">
                        {guestCard.profile.preferredTime
                          ? TIME_LABELS[guestCard.profile.preferredTime] || guestCard.profile.preferredTime
                          : "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Любимый день:</span>
                      <span className="font-semibold text-slate-900">
                        {guestCard.profile.favoriteDay || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Тариф:</span>
                      <span className="font-semibold text-slate-900 truncate max-w-[140px]">
                        {guestCard.profile.favoriteTariff || "—"}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* AI Memory & Tags */}
              {selectedConv.contact.aiMemory && selectedConv.contact.aiMemory.length > 0 && (
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-1.5">
                  <div className="text-[11px] font-semibold text-indigo-800 flex items-center gap-1">
                    <Sparkles className="h-3 w-3" /> Память AI о госте
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-700 list-disc pl-4">
                    {selectedConv.contact.aiMemory.map((fact, idx) => (
                      <li key={idx}>{fact}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODE 3: AI ESCALATIONS (Уточнения AI) */}
      {mode === "escalations" && (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-4xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Уточнения AI (Вопросы админу на смене)</h2>
                <p className="text-xs text-slate-500">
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
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {escalations.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-400">
                {escFilter === "PENDING"
                  ? "Сейчас нет открытых вопросов от AI-ассистента."
                  : "История уточнений пока пуста."}
              </div>
            ) : (
              <div className="space-y-3">
                {escalations.map((esc) => (
                  <div
                    key={esc.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3"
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
                        <span className="text-xs font-bold text-slate-900">
                          {esc.conversation.contact.name || esc.conversation.contact.phone}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {esc.conversation.contact.phone}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400">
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
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                        <div className="text-[10px] font-semibold text-slate-400 mb-1">Сообщение гостя:</div>
                        <div className="text-slate-800 whitespace-pre-wrap">{esc.clientMessage}</div>
                      </div>
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
                        <div className="text-[10px] font-semibold text-amber-700 mb-1 flex items-center gap-1">
                          <Sparkles className="h-3 w-3" /> Что AI просит уточнить:
                        </div>
                        <div className="text-amber-950">{esc.questionForManager}</div>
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
                          className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-slate-900"
                        />
                        <button
                          onClick={() => handleAnswerEsc(esc.id)}
                          disabled={escBusyId === esc.id || !(escAnswers[esc.id] || "").trim()}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          {escBusyId === esc.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Send className="h-3.5 w-3.5" />
                          )}
                          Передать AI → гостю
                        </button>
                      </div>
                    ) : esc.status === "DISMISSED" ? (
                      <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-xs text-slate-400">
                        Закрыто без ответа
                      </div>
                    ) : (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Ответ админа:{" "}
                          <span className="font-normal text-slate-700">{esc.managerAnswer}</span>
                        </div>
                        {esc.aiFinalReply && (
                          <div className="text-slate-600">
                            <span className="font-semibold text-indigo-700">AI отправила гостю: </span>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Написать гостю</h3>
              <button onClick={() => setShowNewChat(false)} className="rounded-lg p-1 text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleStartNewChat} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Канал</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["WHATSAPP", "TELEGRAM", "MAX"] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setNewChannel(ch)}
                      className={cn(
                        "rounded-xl border py-2 text-xs font-semibold",
                        newChannel === ch
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200"
                      )}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Телефон гостя</label>
                <input
                  required
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+7 999 123-45-67"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Сообщение</label>
                <textarea
                  required
                  rows={3}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="Привет! ..."
                  className="w-full rounded-xl border border-slate-200 p-3 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewChat(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={startingChat}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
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
