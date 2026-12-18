"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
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
  Sparkles,
  Save,
  ShieldAlert,
  X,
} from "lucide-react";
import { normalizePhone } from "./segmentation";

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
}

interface AiSettings {
  provider: string;
  baseUrl: string;
  apiKey: string;
  hasApiKey?: boolean;
  model: string;
  assistantName: string;
  assistantRole: string;
  companyName: string;
  tone: string;
  systemPrompt: string;
  knowledgeBase: string;
  autoReplyEnabled: boolean;
  autoReplyChannels: ChannelType[];
  pauseOnHumanReply: boolean;
  escalationEnabled: boolean;
  escalationTopics: string;
  escalationClientPhrase: string;
  copilotEnabled: boolean;
}

interface Props {
  clubId: string;
  excludedPhones: string[];
  onSaveExcludedPhones: (phones: string[]) => void;
}

const CHANNEL_META: Record<ChannelType, { name: string; badge: string; hint: string }> = {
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
  CONNECTED: { label: "Подключён", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  CONNECTING: { label: "Подключение...", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  QR_READY: { label: "Отсканируйте QR", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  CODE_REQUIRED: { label: "Нужен код", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  PASSWORD_REQUIRED: { label: "Нужен пароль 2FA", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  DISCONNECTED: { label: "Отключён", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  ERROR: { label: "Ошибка", cls: "bg-rose-50 text-rose-700 border-rose-200" },
};

const PROVIDER_PRESETS: Record<string, { label: string; baseUrl: string; model: string }> = {
  POLZA_AI: {
    label: "Polza.AI (рекомендуется)",
    baseUrl: "https://polza.ai/api/v1",
    model: "openai/gpt-4o-mini",
  },
  OPENROUTER: {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4o-mini",
  },
  OPENAI: {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
  },
  DEEPSEEK: {
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
  CUSTOM: {
    label: "Свой OpenAI-совместимый API",
    baseUrl: "",
    model: "",
  },
};

function QrPreview({ value }: { value: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let active = true;
    if (value.startsWith("data:image/")) {
      setSrc(value);
      return;
    }
    QRCode.toDataURL(value, { width: 210, margin: 1 })
      .then((u) => active && setSrc(u))
      .catch(() => active && setSrc(""));
    return () => {
      active = false;
    };
  }, [value]);

  if (!src) {
    return (
      <div className="flex h-[210px] w-[210px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-400">
        Генерация QR...
      </div>
    );
  }
  return (
    <img
      src={src}
      alt="QR-код"
      className="h-[210px] w-[210px] rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
    />
  );
}

export function SettingsTab({ clubId, excludedPhones, onSaveExcludedPhones }: Props) {
  const [section, setSection] = useState<"accounts" | "ai" | "blacklist">("accounts");

  // --- Accounts state ---
  const [accounts, setAccounts] = useState<ChannelAccount[]>([]);
  const [accLoading, setAccLoading] = useState(true);
  const [accError, setAccError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [channel, setChannel] = useState<ChannelType>("WHATSAPP");
  const [label, setLabel] = useState("");
  const [phone, setPhone] = useState("");
  const [proxyUrl, setProxyUrl] = useState("");
  const [dailyLimit, setDailyLimit] = useState(200);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [passwordInputs, setPasswordInputs] = useState<Record<string, string>>({});
  const [testingProxy, setTestingProxy] = useState(false);
  const [proxyTestMsg, setProxyTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [editingAcc, setEditingAcc] = useState<ChannelAccount | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editProxy, setEditProxy] = useState("");
  const [editLimit, setEditLimit] = useState(200);
  const [savingEdit, setSavingEdit] = useState(false);

  // --- AI Settings state ---
  const [ai, setAi] = useState<AiSettings | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSaving, setAiSaving] = useState(false);
  const [aiSavedMsg, setAiSavedMsg] = useState("");
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestRes, setAiTestRes] = useState<{ ok: boolean; text: string } | null>(null);

  // --- Blacklist state ---
  const [phoneInput, setPhoneInput] = useState("");
  const [blacklistError, setBlacklistError] = useState<string | null>(null);

  const loadAccounts = useCallback(
    async (silent = false) => {
      if (!silent) {
        setAccLoading(true);
        setAccError(null);
      }
      try {
        const res = await fetch(`/api/clubs/${clubId}/messenger/accounts`, { cache: "no-store" });
        const data = await res.json().catch(() => []);
        if (!res.ok) throw new Error(data?.error || "Не удалось подключиться к DashChat");
        setAccounts(Array.isArray(data) ? data : []);
        setAccError(null);
      } catch (err: any) {
        if (!silent) setAccError(err?.message || "Ошибка подключения к DashChat");
      } finally {
        if (!silent) setAccLoading(false);
      }
    },
    [clubId]
  );

  const loadAiSettings = useCallback(async () => {
    setAiLoading(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/settings`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setAi(data);
      }
    } catch {
      // handled gracefully
    } finally {
      setAiLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    loadAccounts(false);
  }, [loadAccounts]);

  useEffect(() => {
    if (section === "ai" && !ai && !aiLoading) {
      loadAiSettings();
    }
  }, [section, ai, aiLoading, loadAiSettings]);

  const hasPendingAuth = useMemo(
    () =>
      accounts.some((a) =>
        ["CONNECTING", "QR_READY", "CODE_REQUIRED", "PASSWORD_REQUIRED"].includes(a.status)
      ),
    [accounts]
  );

  useEffect(() => {
    if (!hasPendingAuth) return;
    const t = setInterval(() => loadAccounts(true), 2000);
    return () => clearInterval(t);
  }, [hasPendingAuth, loadAccounts]);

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
      if (!res.ok) throw new Error(created?.error || "Не удалось создать аккаунт");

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
      await loadAccounts(true);
    } catch (err: any) {
      alert(err?.message || "Ошибка добавления аккаунта");
    } finally {
      setCreating(false);
    }
  };

  const callAccountAction = async (accId: string, action: string, body?: unknown) => {
    setBusyId(accId);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/accounts/${accId}/${action}`, {
        method: "POST",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Ошибка операции");
      await loadAccounts(true);
    } catch (err: any) {
      alert(err?.message || "Ошибка операции");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteAccount = async (acc: ChannelAccount) => {
    if (!confirm(`Удалить аккаунт «${acc.label}»?`)) return;
    setBusyId(acc.id);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/accounts/${acc.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || "Не удалось удалить");
      }
      setAccounts((prev) => prev.filter((a) => a.id !== acc.id));
    } catch (err: any) {
      alert(err?.message || "Ошибка удаления");
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAcc || savingEdit) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/accounts/${editingAcc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: editLabel.trim() || editingAcc.label,
          phone: editPhone.trim() || null,
          proxyUrl: editProxy.trim() || null,
          dailyLimit: Number(editLimit) || 200,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || "Не удалось сохранить");
      }
      setEditingAcc(null);
      await loadAccounts(true);
    } catch (err: any) {
      alert(err?.message || "Ошибка сохранения");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveAi = async () => {
    if (!ai || aiSaving) return;
    setAiSaving(true);
    setAiSavedMsg("");
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ai),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Ошибка сохранения настроек AI");
      setAi(data);
      setAiSavedMsg("Настройки AI сохранены!");
      setTimeout(() => setAiSavedMsg(""), 3000);
    } catch (err: any) {
      alert(err?.message || "Ошибка сохранения AI");
    } finally {
      setAiSaving(false);
    }
  };

  const handleTestAi = async () => {
    if (!ai || aiTesting) return;
    setAiTesting(true);
    setAiTestRes(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/test-connection`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: ai.baseUrl, apiKey: ai.apiKey, model: ai.model }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        setAiTestRes({
          ok: true,
          text: `Подключено! Ответ: «${data.reply}» · ${data.model} · ${data.latencyMs} мс`,
        });
      } else {
        setAiTestRes({ ok: false, text: data.error || "Ошибка подключения к LLM" });
      }
    } catch (err: any) {
      setAiTestRes({ ok: false, text: err?.message || "Ошибка теста" });
    } finally {
      setAiTesting(false);
    }
  };

  const handleAddExcludedPhone = (e: React.FormEvent) => {
    e.preventDefault();
    setBlacklistError(null);
    const norm = normalizePhone(phoneInput);
    if (norm.length !== 10) {
      setBlacklistError("Введите корректный 10-значный номер телефона (например +7 999 123-45-67)");
      return;
    }
    if (excludedPhones.includes(norm)) {
      setBlacklistError("Этот номер уже в чёрном списке");
      return;
    }
    onSaveExcludedPhones([norm, ...excludedPhones]);
    setPhoneInput("");
  };

  const connectedCount = accounts.filter((a) => a.status === "CONNECTED").length;

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSection("accounts")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              section === "accounts"
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            Аккаунты WA / TG / MAX ({connectedCount}/{accounts.length})
          </button>
          <button
            onClick={() => setSection("ai")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              section === "ai"
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI-ассистент
          </button>
          <button
            onClick={() => setSection("blacklist")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              section === "blacklist"
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Чёрный список ({excludedPhones.length})
          </button>
        </div>

        {section === "accounts" && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => loadAccounts(false)}
              disabled={accLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${accLoading ? "animate-spin" : ""}`} />
              Обновить
            </button>
            <button
              onClick={() => {
                setProxyTestMsg(null);
                setShowAdd(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Подключить аккаунт
            </button>
          </div>
        )}
      </div>

      {/* SECTION 1: ACCOUNTS */}
      {section === "accounts" && (
        <div className="space-y-4">
          {accError && (
            <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Ошибка подключения к DashChat</div>
                <div>{accError}</div>
              </div>
            </div>
          )}

          {accLoading && accounts.length === 0 ? (
            <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-xs text-slate-500 gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Подключаем DashChat для клуба (автоматически, без регистрации)...
            </div>
          ) : accounts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
                <Smartphone className="h-5 w-5" />
              </div>
              <div className="text-sm font-semibold text-slate-900">
                Нет подключённых мессенджеров
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Подключите рабочий WhatsApp, Telegram или MAX клуба — после этого заработают рассылки по базе,
                чекер номеров и «Чаты гостей» у админов на смене.
              </p>
              <button
                onClick={() => setShowAdd(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" /> Подключить первый аккаунт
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
                            <span className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${ch.badge}`}>
                              {ch.name}
                            </span>
                            <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>
                              {acc.status === "CONNECTING" && <Loader2 className="h-3 w-3 animate-spin" />}
                              {acc.status === "CONNECTED" && <CheckCircle2 className="h-3 w-3" />}
                              {st.label}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-slate-900">{acc.label}</div>
                          <div className="text-xs text-slate-500">
                            {acc.phone ? `Тел: ${acc.phone}` : "Номер определится после входа"} · Лимит: {acc.sentToday}/{acc.dailyLimit}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => {
                              setEditingAcc(acc);
                              setEditLabel(acc.label);
                              setEditPhone(acc.phone || "");
                              setEditProxy(acc.proxyUrl || "");
                              setEditLimit(acc.dailyLimit || 200);
                              setProxyTestMsg(null);
                            }}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            title="Настройки и прокси"
                          >
                            <Settings2 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteAccount(acc)}
                            disabled={isBusy}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Удалить"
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

                      {acc.status === "QR_READY" && acc.lastQr && (
                        <div className="flex flex-col items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-indigo-800">
                            <QrCode className="h-4 w-4" /> Отсканируйте QR в {ch.name}
                          </div>
                          <QrPreview value={acc.lastQr} />
                        </div>
                      )}

                      {acc.status === "CODE_REQUIRED" && (
                        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
                            <KeyRound className="h-3.5 w-3.5" /> Введите код из {ch.name}
                          </div>
                          <div className="flex gap-2">
                            <input
                              value={codeInputs[acc.id] || ""}
                              onChange={(e) => setCodeInputs((p) => ({ ...p, [acc.id]: e.target.value }))}
                              placeholder="12345"
                              className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm"
                            />
                            <button
                              onClick={() =>
                                callAccountAction(acc.id, "verify-code", {
                                  code: (codeInputs[acc.id] || "").trim(),
                                })
                              }
                              disabled={isBusy || !(codeInputs[acc.id] || "").trim()}
                              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                            >
                              Подтвердить
                            </button>
                          </div>
                        </div>
                      )}

                      {acc.status === "PASSWORD_REQUIRED" && (
                        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
                            <KeyRound className="h-3.5 w-3.5" /> Введите пароль 2FA
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="password"
                              value={passwordInputs[acc.id] || ""}
                              onChange={(e) => setPasswordInputs((p) => ({ ...p, [acc.id]: e.target.value }))}
                              placeholder="Пароль 2FA"
                              className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm"
                            />
                            <button
                              onClick={() =>
                                callAccountAction(acc.id, "verify-password", {
                                  password: passwordInputs[acc.id] || "",
                                })
                              }
                              disabled={isBusy || !passwordInputs[acc.id]}
                              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                            >
                              Войти
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                      {acc.status === "CONNECTED" ? (
                        <button
                          onClick={() => callAccountAction(acc.id, "disconnect")}
                          disabled={isBusy}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <PowerOff className="h-3.5 w-3.5 text-rose-500" /> Отключить
                        </button>
                      ) : (
                        <button
                          onClick={() =>
                            callAccountAction(acc.id, "connect", { phone: acc.phone || undefined })
                          }
                          disabled={isBusy}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                        >
                          {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}
                          Подключить
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-800">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>
              Интеграция DashChat работает бесшовно: рабочее пространство клуба создаётся автоматически, отдельная регистрация не нужна.
            </span>
          </div>
        </div>
      )}

      {/* SECTION 2: AI ASSISTANT */}
      {section === "ai" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
          {aiLoading || !ai ? (
            <div className="flex items-center justify-center py-10 text-xs text-slate-500 gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Загрузка настроек AI-ассистента...
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">AI-ассистент в чатах гостей</h3>
                  <p className="text-xs text-slate-500">
                    Автоответчик 24/7, подсказки админам на смене и «Уточнения AI» при сложных вопросах
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {aiSavedMsg && <span className="text-xs font-medium text-emerald-600">{aiSavedMsg}</span>}
                  <button
                    onClick={handleSaveAi}
                    disabled={aiSaving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {aiSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    Сохранить AI
                  </button>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Провайдер LLM</label>
                  <select
                    value={ai.provider}
                    onChange={(e) => {
                      const p = PROVIDER_PRESETS[e.target.value];
                      setAi({
                        ...ai,
                        provider: e.target.value,
                        baseUrl: p?.baseUrl || ai.baseUrl,
                        model: p?.model || ai.model,
                      });
                    }}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  >
                    {Object.entries(PROVIDER_PRESETS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    API-ключ {ai.hasApiKey ? "(сохранён)" : "(нужен для работы AI)"}
                  </label>
                  <input
                    type="password"
                    value={ai.apiKey || ""}
                    onChange={(e) => setAi({ ...ai, apiKey: e.target.value })}
                    placeholder="pza_... / sk-..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Модель</label>
                  <div className="flex gap-2">
                    <input
                      value={ai.model}
                      onChange={(e) => setAi({ ...ai, model: e.target.value })}
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleTestAi}
                      disabled={aiTesting}
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {aiTesting ? "..." : "Тест"}
                    </button>
                  </div>
                </div>
              </div>

              {aiTestRes && (
                <div
                  className={`rounded-xl border px-3 py-2 text-xs ${
                    aiTestRes.ok
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                  }`}
                >
                  {aiTestRes.text}
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Имя ассистента</label>
                  <input
                    value={ai.assistantName}
                    onChange={(e) => setAi({ ...ai, assistantName: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Роль</label>
                  <input
                    value={ai.assistantRole}
                    onChange={(e) => setAi({ ...ai, assistantRole: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Название клуба</label>
                  <input
                    value={ai.companyName}
                    onChange={(e) => setAi({ ...ai, companyName: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 p-3 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ai.autoReplyEnabled}
                    onChange={(e) => setAi({ ...ai, autoReplyEnabled: e.target.checked })}
                    className="h-4 w-4 accent-slate-900"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">AI-автоответчик 24/7</div>
                    <div className="text-[11px] text-slate-500">Сам отвечает на входящие сообщения гостей</div>
                  </div>
                </label>

                <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 p-3 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ai.escalationEnabled}
                    onChange={(e) => setAi({ ...ai, escalationEnabled: e.target.checked })}
                    className="h-4 w-4 accent-slate-900"
                  />
                  <div>
                    <div className="font-semibold text-slate-900">Уточнения у админа на смене</div>
                    <div className="text-[11px] text-slate-500">
                      При вопросах про свободные ПК/брони шлёт вопрос в «Чат → Уточнения AI»
                    </div>
                  </div>
                </label>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  База знаний клуба (цены, зоны, адрес, акции, правила)
                </label>
                <textarea
                  rows={5}
                  value={ai.knowledgeBase}
                  onChange={(e) => setAi({ ...ai, knowledgeBase: e.target.value })}
                  placeholder="Адрес, режим работы, цены тарифов и зон, правила бронирования..."
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  По каким темам AI должна уточнять у админа на смене
                </label>
                <input
                  value={ai.escalationTopics}
                  onChange={(e) => setAi({ ...ai, escalationTopics: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* SECTION 3: BLACKLIST */}
      {section === "blacklist" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Чёрный список номеров</h3>
            <p className="text-xs text-slate-500">
              Номера сотрудников, тестовые аккаунты и отписавшиеся гости — сохраняются в БД клуба и
              автоматически исключаются из аналитики и всех рассылок.
            </p>
          </div>

          <form onSubmit={handleAddExcludedPhone} className="flex flex-wrap gap-2">
            <input
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="+7 999 123-45-67"
              className="flex-1 min-w-[220px] rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-slate-900"
            />
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Добавить в исключения
            </button>
          </form>

          {blacklistError && <div className="text-xs text-rose-600">{blacklistError}</div>}

          {excludedPhones.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
              Список исключений пуст
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {excludedPhones.map((p) => (
                <span
                  key={p}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700"
                >
                  +7{p}
                  <button
                    onClick={() => onSaveExcludedPhones(excludedPhones.filter((x) => x !== p))}
                    className="text-slate-400 hover:text-rose-600"
                    title="Убрать из списка"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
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
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateAccount} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">Мессенджер</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["WHATSAPP", "TELEGRAM", "MAX"] as ChannelType[]).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setChannel(ch)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                        channel === ch
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      {CHANNEL_META[ch].name}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">{CHANNEL_META[channel].hint}</p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Название</label>
                <input
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder={`Основной ${CHANNEL_META[channel].name} клуба`}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Телефон {channel === "TELEGRAM" ? "(обязательно)" : "(опционально)"}
                </label>
                <input
                  required={channel === "TELEGRAM"}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+7 999 123-45-67"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">Прокси (опционально)</label>
                  {proxyUrl.trim() && (
                    <button
                      type="button"
                      onClick={() => handleTestProxy(proxyUrl)}
                      disabled={testingProxy}
                      className="text-[11px] font-medium text-indigo-600"
                    >
                      {testingProxy ? "Проверка..." : "Проверить"}
                    </button>
                  )}
                </div>
                <input
                  value={proxyUrl}
                  onChange={(e) => setProxyUrl(e.target.value)}
                  placeholder="socks5://user:pass@ip:port"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                {proxyTestMsg && (
                  <div className={`mt-1 text-[11px] ${proxyTestMsg.ok ? "text-emerald-600" : "text-rose-600"}`}>
                    {proxyTestMsg.text}
                  </div>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Дневной лимит</label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={creating || !label.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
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
      {editingAcc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Настройки аккаунта</h2>
              <button onClick={() => setEditingAcc(null)} className="rounded-lg p-1 text-slate-400">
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
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Телефон</label>
                <input
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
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
                      className="text-[11px] font-medium text-indigo-600"
                    >
                      {testingProxy ? "Проверка..." : "Проверить"}
                    </button>
                  )}
                </div>
                <input
                  value={editProxy}
                  onChange={(e) => setEditProxy(e.target.value)}
                  placeholder="socks5://user:pass@ip:port"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                {proxyTestMsg && (
                  <div className={`mt-1 text-[11px] ${proxyTestMsg.ok ? "text-emerald-600" : "text-rose-600"}`}>
                    {proxyTestMsg.text}
                  </div>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Дневной лимит</label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={editLimit}
                  onChange={(e) => setEditLimit(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingAcc(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white"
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
