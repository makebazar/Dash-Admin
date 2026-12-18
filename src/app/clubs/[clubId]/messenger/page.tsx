"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import {
  Send,
  Smartphone,
  Plus,
  RefreshCw,
  Plug,
  PowerOff,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  QrCode,
  KeyRound,
  Settings2,
  MessageSquare,
  Users,
  X,
} from "lucide-react";

type ChannelType = "WHATSAPP" | "TELEGRAM" | "MAX";
type AccountStatus =
  | "DISCONNECTED"
  | "CONNECTING"
  | "QR_READY"
  | "CODE_REQUIRED"
  | "PASSWORD_REQUIRED"
  | "CONNECTED"
  | "ERROR";

interface ChannelAccount {
  id: string;
  channel: ChannelType;
  label: string;
  phone: string | null;
  status: AccountStatus;
  proxyUrl: string | null;
  dailyLimit: number;
  sentToday: number;
  lastQr: string | null;
  lastError: string | null;
  createdAt: string;
}

interface IntegrationStatus {
  ok: boolean;
  workspace?: {
    id: string;
    name: string;
    externalRef?: string | null;
    plan?: string;
  };
  accountsTotal?: number;
  accountsConnected?: number;
  pendingEscalations?: number;
  error?: string;
}

const CHANNEL_META: Record<
  ChannelType,
  { name: string; badge: string; hint: string }
> = {
  WHATSAPP: {
    name: "WhatsApp",
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
    hint: "Подключение по QR-коду (как WhatsApp Web)",
  },
  TELEGRAM: {
    name: "Telegram",
    badge: "bg-sky-50 text-sky-700 border-sky-200",
    hint: "Подключение по номеру телефона и коду из Telegram",
  },
  MAX: {
    name: "MAX",
    badge: "bg-purple-50 text-purple-700 border-purple-200",
    hint: "Подключение по QR-коду из приложения MAX",
  },
};

const STATUS_META: Record<AccountStatus, { label: string; cls: string }> = {
  CONNECTED: {
    label: "Подключён",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  CONNECTING: {
    label: "Подключение...",
    cls: "bg-amber-50 text-amber-700 border-amber-200",
  },
  QR_READY: {
    label: "Отсканируйте QR",
    cls: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  CODE_REQUIRED: {
    label: "Нужен код",
    cls: "bg-amber-50 text-amber-700 border-amber-200",
  },
  PASSWORD_REQUIRED: {
    label: "Нужен пароль 2FA",
    cls: "bg-amber-50 text-amber-700 border-amber-200",
  },
  DISCONNECTED: {
    label: "Отключён",
    cls: "bg-slate-100 text-slate-600 border-slate-200",
  },
  ERROR: {
    label: "Ошибка",
    cls: "bg-rose-50 text-rose-700 border-rose-200",
  },
};

function QrPreview({ value }: { value: string }) {
  const [src, setSrc] = useState<string>("");

  useEffect(() => {
    let active = true;
    if (value.startsWith("data:image/")) {
      setSrc(value);
      return;
    }
    QRCode.toDataURL(value, { width: 220, margin: 1 })
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setSrc("");
      });
    return () => {
      active = false;
    };
  }, [value]);

  if (!src) {
    return (
      <div className="flex h-[220px] w-[220px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-400">
        Генерация QR...
      </div>
    );
  }

  return (
    <img
      src={src}
      alt="QR-код для подключения"
      className="h-[220px] w-[220px] rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
    />
  );
}

export default function ClubMessengerPage() {
  const params = useParams<{ clubId: string }>();
  const clubId = params?.clubId;

  const [activeTab, setActiveTab] = useState<"accounts" | "chats" | "marketing">("accounts");
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [accounts, setAccounts] = useState<ChannelAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add account modal state
  const [showAdd, setShowAdd] = useState(false);
  const [channel, setChannel] = useState<ChannelType>("WHATSAPP");
  const [label, setLabel] = useState("");
  const [phone, setPhone] = useState("");
  const [proxyUrl, setProxyUrl] = useState("");
  const [dailyLimit, setDailyLimit] = useState(200);
  const [creating, setCreating] = useState(false);
  const [testingProxy, setTestingProxy] = useState(false);
  const [proxyTestMsg, setProxyTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Per-account interactive states
  const [busyId, setBusyId] = useState<string | null>(null);
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [passwordInputs, setPasswordInputs] = useState<Record<string, string>>({});
  const [editingAccount, setEditingAccount] = useState<ChannelAccount | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editProxy, setEditProxy] = useState("");
  const [editLimit, setEditLimit] = useState(200);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadData = useCallback(
    async (silent = false) => {
      if (!clubId) return;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const [stRes, accRes] = await Promise.all([
          fetch(`/api/clubs/${clubId}/messenger/status`, { cache: "no-store" }),
          fetch(`/api/clubs/${clubId}/messenger/accounts`, { cache: "no-store" }),
        ]);

        const stData = await stRes.json().catch(() => ({}));
        if (!stRes.ok) {
          throw new Error(stData?.error || "Не удалось подключиться к DashChat");
        }
        setStatus(stData);

        const accData = await accRes.json().catch(() => []);
        if (!accRes.ok) {
          throw new Error(accData?.error || "Не удалось загрузить аккаунты");
        }
        setAccounts(Array.isArray(accData) ? accData : []);
        setError(null);
      } catch (err: any) {
        if (!silent) {
          setError(err?.message || "Ошибка загрузки данных DashChat");
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [clubId]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Poll every 2s while any account is connecting / awaiting QR or code
  const hasPendingAuth = useMemo(
    () =>
      accounts.some((a) =>
        ["CONNECTING", "QR_READY", "CODE_REQUIRED", "PASSWORD_REQUIRED"].includes(a.status)
      ),
    [accounts]
  );

  useEffect(() => {
    if (!hasPendingAuth) return;
    const timer = setInterval(() => {
      loadData(true);
    }, 2000);
    return () => clearInterval(timer);
  }, [hasPendingAuth, loadData]);

  const handleTestProxy = async (urlToTest: string) => {
    if (!urlToTest.trim()) return;
    setTestingProxy(true);
    setProxyTestMsg(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/accounts/test-proxy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proxyUrl: urlToTest.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        setProxyTestMsg({
          ok: true,
          text: `Прокси работает · IP ${data.ip || "?"} (${data.country || "?"}) · ${data.latencyMs} мс`,
        });
      } else {
        setProxyTestMsg({ ok: false, text: data.error || "Прокси не отвечает" });
      }
    } catch (err: any) {
      setProxyTestMsg({ ok: false, text: err?.message || "Ошибка проверки прокси" });
    } finally {
      setTestingProxy(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || creating) return;
    setCreating(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/accounts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel,
          label: label.trim(),
          phone: phone.trim() || undefined,
          proxyUrl: proxyUrl.trim() || undefined,
          dailyLimit: Number(dailyLimit) || 200,
        }),
      });
      const created = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(created?.error || "Не удалось создать аккаунт");
      }

      // Immediately start connecting the newly created account
      await fetch(`/api/clubs/${clubId}/messenger/accounts/${created.id}/connect`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phone.trim() || undefined }),
      });

      setShowAdd(false);
      setLabel("");
      setPhone("");
      setProxyUrl("");
      setDailyLimit(200);
      setProxyTestMsg(null);
      await loadData(true);
    } catch (err: any) {
      alert(err?.message || "Ошибка добавления аккаунта");
    } finally {
      setCreating(false);
    }
  };

  const handleConnect = async (acc: ChannelAccount) => {
    setBusyId(acc.id);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/accounts/${acc.id}/connect`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: acc.phone || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось подключить");
      await loadData(true);
    } catch (err: any) {
      alert(err?.message || "Ошибка подключения");
    } finally {
      setBusyId(null);
    }
  };

  const handleDisconnect = async (acc: ChannelAccount) => {
    setBusyId(acc.id);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/accounts/${acc.id}/disconnect`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось отключить");
      await loadData(true);
    } catch (err: any) {
      alert(err?.message || "Ошибка отключения");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (acc: ChannelAccount) => {
    if (!confirm(`Удалить аккаунт «${acc.label}»?`)) return;
    setBusyId(acc.id);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/accounts/${acc.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось удалить");
      setAccounts((prev) => prev.filter((a) => a.id !== acc.id));
    } catch (err: any) {
      alert(err?.message || "Ошибка удаления");
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyCode = async (acc: ChannelAccount) => {
    const code = (codeInputs[acc.id] || "").trim();
    if (!code) return;
    setBusyId(acc.id);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/accounts/${acc.id}/verify-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Ошибка отправки кода");
      setCodeInputs((p) => ({ ...p, [acc.id]: "" }));
      await loadData(true);
    } catch (err: any) {
      alert(err?.message || "Ошибка отправки кода");
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyPassword = async (acc: ChannelAccount) => {
    const password = passwordInputs[acc.id] || "";
    if (!password) return;
    setBusyId(acc.id);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/accounts/${acc.id}/verify-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Ошибка отправки пароля");
      setPasswordInputs((p) => ({ ...p, [acc.id]: "" }));
      await loadData(true);
    } catch (err: any) {
      alert(err?.message || "Ошибка отправки пароля");
    } finally {
      setBusyId(null);
    }
  };

  const openEdit = (acc: ChannelAccount) => {
    setEditingAccount(acc);
    setEditLabel(acc.label);
    setEditPhone(acc.phone || "");
    setEditProxy(acc.proxyUrl || "");
    setEditLimit(acc.dailyLimit || 200);
    setProxyTestMsg(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount || savingEdit) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/accounts/${editingAccount.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: editLabel.trim() || editingAccount.label,
          phone: editPhone.trim() || null,
          proxyUrl: editProxy.trim() || null,
          dailyLimit: Number(editLimit) || 200,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось сохранить изменения");
      setEditingAccount(null);
      await loadData(true);
    } catch (err: any) {
      alert(err?.message || "Ошибка сохранения");
    } finally {
      setSavingEdit(false);
    }
  };

  const connectedCount = accounts.filter((a) => a.status === "CONNECTED").length;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
              <Send className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-slate-900">Мессенджер (DashChat)</h1>
              <p className="text-xs text-slate-500">
                WhatsApp, Telegram и MAX для общения с гостями и рассылок по базе Маркетинга
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {status?.ok && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700">
              <ShieldCheck className="h-4 w-4" />
              <span>Интеграция активна · {connectedCount}/{accounts.length} онлайн</span>
            </div>
          )}
          <button
            onClick={() => loadData(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Обновить
          </button>
          <button
            onClick={() => {
              setProxyTestMsg(null);
              setShowAdd(true);
            }}
            disabled={!status?.ok}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Подключить аккаунт
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          onClick={() => setActiveTab("accounts")}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
            activeTab === "accounts"
              ? "bg-slate-900 text-white"
              : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Smartphone className="h-4 w-4" />
          Аккаунты ({accounts.length})
        </button>
        <button
          onClick={() => setActiveTab("chats")}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
            activeTab === "chats"
              ? "bg-slate-900 text-white"
              : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          Чаты (Inbox)
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
            Этап 2
          </span>
        </button>
        <button
          onClick={() => setActiveTab("marketing")}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
            activeTab === "marketing"
              ? "bg-slate-900 text-white"
              : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
          }`}
        >
          <Users className="h-4 w-4" />
          База из Маркетинга и рассылки
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
            Этап 2
          </span>
        </button>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="space-y-1">
            <div className="font-semibold">Не удалось подключиться к DashChat</div>
            <div className="text-xs text-rose-600">{error}</div>
          </div>
        </div>
      )}

      {/* Loading */}
      {loading && !status && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-14 text-center">
          <Loader2 className="mb-3 h-7 w-7 animate-spin text-slate-400" />
          <div className="text-sm font-medium text-slate-700">
            Настраиваем интеграцию DashChat для вашего клуба...
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Рабочее пространство создаётся автоматически, регистрация не требуется
          </div>
        </div>
      )}

      {/* Accounts Tab */}
      {!loading && activeTab === "accounts" && status?.ok && (
        <div className="space-y-4">
          {accounts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
                <Smartphone className="h-6 w-6" />
              </div>
              <h2 className="text-base font-semibold text-slate-900">
                Пока нет подключённых мессенджеров
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                Подключите рабочий WhatsApp, Telegram или MAX клуба — после этого можно будет
                отвечать гостям прямо в DashAdmin и запускать рассылки по сегментам из Маркетинга.
              </p>
              <button
                onClick={() => setShowAdd(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                Подключить первый аккаунт
              </button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {accounts.map((acc) => {
                const ch = CHANNEL_META[acc.channel];
                const st = STATUS_META[acc.status] || STATUS_META.DISCONNECTED;
                const isBusy = busyId === acc.id;

                return (
                  <div
                    key={acc.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${ch.badge}`}
                            >
                              {ch.name}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${st.cls}`}
                            >
                              {acc.status === "CONNECTING" && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              {acc.status === "CONNECTED" && (
                                <CheckCircle2 className="h-3 w-3" />
                              )}
                              {st.label}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-slate-900">{acc.label}</div>
                          <div className="text-xs text-slate-500">
                            {acc.phone ? `Телефон: ${acc.phone}` : "Номер определится после входа"}
                            {" · "}Лимит: {acc.sentToday}/{acc.dailyLimit} в день
                          </div>
                          {acc.proxyUrl && (
                            <div className="truncate text-[11px] text-slate-400">
                              Прокси: {acc.proxyUrl.replace(/\/\/[^@]+@/, "//***@")}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openEdit(acc)}
                            title="Настройки и прокси"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <Settings2 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(acc)}
                            disabled={isBusy}
                            title="Удалить аккаунт"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {acc.lastError && (
                        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                          {acc.lastError}
                        </div>
                      )}

                      {/* QR Code */}
                      {acc.status === "QR_READY" && acc.lastQr && (
                        <div className="flex flex-col items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-indigo-800">
                            <QrCode className="h-4 w-4" />
                            Отсканируйте QR-код в приложении {ch.name}
                          </div>
                          <QrPreview value={acc.lastQr} />
                          <div className="text-[11px] text-slate-500">
                            Статус обновится автоматически сразу после сканирования
                          </div>
                        </div>
                      )}

                      {/* Verification Code (Telegram / MAX) */}
                      {acc.status === "CODE_REQUIRED" && (
                        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
                            <KeyRound className="h-3.5 w-3.5" />
                            Введите код подтверждения из {ch.name}
                          </div>
                          <div className="flex gap-2">
                            <input
                              value={codeInputs[acc.id] || ""}
                              onChange={(e) =>
                                setCodeInputs((p) => ({ ...p, [acc.id]: e.target.value }))
                              }
                              placeholder="Например: 12345"
                              className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm text-slate-900 outline-none focus:border-slate-900"
                            />
                            <button
                              onClick={() => handleVerifyCode(acc)}
                              disabled={isBusy || !(codeInputs[acc.id] || "").trim()}
                              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                            >
                              Подтвердить
                            </button>
                          </div>
                        </div>
                      )}

                      {/* 2FA Password (Telegram) */}
                      {acc.status === "PASSWORD_REQUIRED" && (
                        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
                            <KeyRound className="h-3.5 w-3.5" />
                            Введите облачный пароль 2FA
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="password"
                              value={passwordInputs[acc.id] || ""}
                              onChange={(e) =>
                                setPasswordInputs((p) => ({ ...p, [acc.id]: e.target.value }))
                              }
                              placeholder="Пароль 2FA"
                              className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm text-slate-900 outline-none focus:border-slate-900"
                            />
                            <button
                              onClick={() => handleVerifyPassword(acc)}
                              disabled={isBusy || !passwordInputs[acc.id]}
                              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                            >
                              Войти
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Footer actions */}
                    <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                      {acc.status === "CONNECTED" ? (
                        <button
                          onClick={() => handleDisconnect(acc)}
                          disabled={isBusy}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <PowerOff className="h-3.5 w-3.5 text-rose-500" />
                          Отключить
                        </button>
                      ) : (
                        <button
                          onClick={() => handleConnect(acc)}
                          disabled={isBusy}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Plug className="h-3.5 w-3.5" />
                          )}
                          {acc.status === "CONNECTING" || acc.status === "QR_READY"
                            ? "Обновить QR / Переподключить"
                            : "Подключить"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Stage 2 Placeholders */}
      {!loading && activeTab === "chats" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <MessageSquare className="mx-auto mb-3 h-8 w-8 text-slate-400" />
          <h2 className="text-base font-semibold text-slate-900">Единый Inbox (Этап 2)</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            После подключения аккаунтов здесь появятся все диалоги из WhatsApp, Telegram и MAX с
            карточкой игрока из вкладки «Маркетинг» и подсказками AI-ассистента.
          </p>
        </div>
      )}

      {!loading && activeTab === "marketing" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <Users className="mx-auto mb-3 h-8 w-8 text-slate-400" />
          <h2 className="text-base font-semibold text-slate-900">
            База из Маркетинга и рассылки (Этап 2)
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            Здесь можно будет выбрать любой снапшот и сегмент из «Маркетинга» (VIP, ушедшие,
            ночники, по бонусам), проверить номера в чекере и запустить персонализированную
            рассылку через подключённые аккаунты.
          </p>
        </div>
      )}

      {/* Add Account Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Подключить аккаунт</h2>
              <button
                onClick={() => setShowAdd(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAccount} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  Мессенджер
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["WHATSAPP", "TELEGRAM", "MAX"] as ChannelType[]).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setChannel(ch)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        channel === ch
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {CHANNEL_META[ch].name}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">{CHANNEL_META[channel].hint}</p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Название аккаунта
                </label>
                <input
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={`Например: Основной ${CHANNEL_META[channel].name} клуба`}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Номер телефона {channel === "TELEGRAM" ? "(обязательно для Telegram)" : "(опционально)"}
                </label>
                <input
                  required={channel === "TELEGRAM"}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+7 999 123-45-67"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">
                    Прокси (опционально)
                  </label>
                  {proxyUrl.trim() && (
                    <button
                      type="button"
                      onClick={() => handleTestProxy(proxyUrl)}
                      disabled={testingProxy}
                      className="text-[11px] font-medium text-indigo-600 hover:text-indigo-700"
                    >
                      {testingProxy ? "Проверка..." : "Проверить прокси"}
                    </button>
                  )}
                </div>
                <input
                  value={proxyUrl}
                  onChange={(e) => setProxyUrl(e.target.value)}
                  placeholder="socks5://user:pass@ip:port"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                />
                {proxyTestMsg && (
                  <div
                    className={`mt-1 text-[11px] ${
                      proxyTestMsg.ok ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {proxyTestMsg.text}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Дневной лимит рассылки (сообщений)
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={creating || !label.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Создать и подключить
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Account Modal */}
      {editingAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Настройки аккаунта · {CHANNEL_META[editingAccount.channel].name}
              </h2>
              <button
                onClick={() => setEditingAccount(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Название</label>
                <input
                  required
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Телефон</label>
                <input
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">Прокси</label>
                  {editProxy.trim() && (
                    <button
                      type="button"
                      onClick={() => handleTestProxy(editProxy)}
                      disabled={testingProxy}
                      className="text-[11px] font-medium text-indigo-600 hover:text-indigo-700"
                    >
                      {testingProxy ? "Проверка..." : "Проверить"}
                    </button>
                  )}
                </div>
                <input
                  value={editProxy}
                  onChange={(e) => setEditProxy(e.target.value)}
                  placeholder="socks5://user:pass@ip:port"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                />
                {proxyTestMsg && (
                  <div
                    className={`mt-1 text-[11px] ${
                      proxyTestMsg.ok ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {proxyTestMsg.text}
                  </div>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Дневной лимит
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={editLimit}
                  onChange={(e) => setEditLimit(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingAccount(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Сохранить
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
