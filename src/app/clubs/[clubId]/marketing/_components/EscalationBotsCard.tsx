"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Send,
  Unlink,
  AlertCircle,
} from "lucide-react";

interface BotStatus {
  enabled: boolean;
  username: string;
  linked: boolean;
  chatId: string | null;
  chatTitle: string | null;
}

interface NotifyBotsPayload {
  tg: BotStatus;
  max: BotStatus;
  linkCode: string | null;
  linkCodeExpiresAt: string | null;
  tgGroupLink: string | null;
  tgDmLink: string | null;
  maxDmLink: string | null;
}

export function EscalationBotsCard({ clubId }: { clubId: string }) {
  const [data, setData] = useState<NotifyBotsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [generatingChannel, setGeneratingChannel] = useState<"TELEGRAM" | "MAX" | null>(null);
  const [activeChannel, setActiveChannel] = useState<"TELEGRAM" | "MAX" | null>(null);
  const [busyChannel, setBusyChannel] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/notify-bots`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json: NotifyBotsPayload = await res.json();
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  // Auto-poll every 3s while user is linking a chat
  useEffect(() => {
    if (!activeChannel) return;
    const t = setInterval(() => {
      loadStatus();
    }, 3000);
    return () => clearInterval(t);
  }, [activeChannel, loadStatus]);

  // Close linking panel automatically once linked
  useEffect(() => {
    if (!data || !activeChannel) return;
    if (activeChannel === "TELEGRAM" && data.tg.linked) {
      setActiveChannel(null);
      setMsg({ ok: true, text: `Telegram-чат «${data.tg.chatTitle || data.tg.chatId}» успешно привязан!` });
    } else if (activeChannel === "MAX" && data.max.linked) {
      setActiveChannel(null);
      setMsg({ ok: true, text: `MAX-чат «${data.max.chatTitle || data.max.chatId}» успешно привязан!` });
    }
  }, [data, activeChannel]);

  const handleStartLink = async (channel: "TELEGRAM" | "MAX") => {
    setGeneratingChannel(channel);
    setMsg(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/notify-bots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "link-code" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || "Не удалось создать код привязки");
      await loadStatus();
      setActiveChannel(channel);
    } catch (err: any) {
      setMsg({ ok: false, text: err?.message || "Ошибка генерации кода" });
    } finally {
      setGeneratingChannel(null);
    }
  };

  const handleTest = async (channel: "TELEGRAM" | "MAX") => {
    setBusyChannel(`test:${channel}`);
    setMsg(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/notify-bots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", channel }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) throw new Error(json?.error || "Не удалось отправить тест");
      setMsg({
        ok: true,
        text: `Тестовое сообщение отправлено в ${channel === "MAX" ? "MAX" : "Telegram"}!`,
      });
    } catch (err: any) {
      setMsg({ ok: false, text: err?.message || "Ошибка отправки теста" });
    } finally {
      setBusyChannel(null);
    }
  };

  const handleUnlink = async (channel: "TELEGRAM" | "MAX") => {
    setBusyChannel(`unlink:${channel}`);
    setMsg(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/notify-bots`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unlink", channel }),
      });
      if (!res.ok) throw new Error("Не удалось отвязать чат");
      await loadStatus();
      setMsg({
        ok: true,
        text: `${channel === "MAX" ? "MAX-чат" : "Telegram-чат"} отвязан`,
      });
    } catch (err: any) {
      setMsg({ ok: false, text: err?.message || "Ошибка отвязки" });
    } finally {
      setBusyChannel(null);
    }
  };

  const copyCommand = async () => {
    if (!data?.linkCode) return;
    try {
      await navigator.clipboard.writeText(`/link ${data.linkCode}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Bell className="h-4 w-4 text-slate-700" />
            Куда присылать уточнения AI (Telegram / MAX бот)
          </div>
          <p className="text-[11px] text-slate-500">
            Привяжите чат админов на смене: AI пришлёт вопрос туда, админ сделает <b>Reply</b> — и AI сама ответит гостю.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Загружаем статус ботов...
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {/* Telegram Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-sky-100 text-xs font-bold text-sky-700">
                  TG
                </span>
                <div>
                  <div className="text-xs font-bold text-slate-900">Telegram-бот</div>
                  <div className="text-[11px] text-slate-500">
                    {data?.tg.username ? `@${data.tg.username}` : "Платформенный бот"}
                  </div>
                </div>
              </div>
              {data?.tg.linked ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="h-3 w-3" />
                  Привязан
                </span>
              ) : data?.tg.enabled === false ? (
                <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 border border-amber-200">
                  Отключён
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                  Не привязан
                </span>
              )}
            </div>

            {data?.tg.linked && (
              <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700 truncate">
                Чат: <b>{data.tg.chatTitle || data.tg.chatId}</b>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={Boolean(generatingChannel) || data?.tg.enabled === false}
                onClick={() => handleStartLink("TELEGRAM")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {generatingChannel === "TELEGRAM" ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Link2 className="h-3 w-3" />
                )}
                {data?.tg.enabled === false
                  ? "Не настроен на сервере"
                  : data?.tg.linked
                    ? "Перепривязать"
                    : "Привязать Telegram"}
              </button>

              {data?.tg.linked && (
                <>
                  <button
                    type="button"
                    disabled={busyChannel === "test:TELEGRAM"}
                    onClick={() => handleTest("TELEGRAM")}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {busyChannel === "test:TELEGRAM" ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Send className="h-3 w-3" />
                    )}
                    Тест
                  </button>
                  <button
                    type="button"
                    disabled={busyChannel === "unlink:TELEGRAM"}
                    onClick={() => handleUnlink("TELEGRAM")}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Unlink className="h-3 w-3" />
                    Отвязать
                  </button>
                </>
              )}
            </div>
          </div>

          {/* MAX Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-violet-100 text-xs font-bold text-violet-700">
                  M
                </span>
                <div>
                  <div className="text-xs font-bold text-slate-900">MAX-бот</div>
                  <div className="text-[11px] text-slate-500">
                    {data?.max.username ? `@${data.max.username}` : "Платформенный бот"}
                  </div>
                </div>
              </div>
              {data?.max.linked ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="h-3 w-3" />
                  Привязан
                </span>
              ) : data?.max.enabled === false ? (
                <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 border border-amber-200">
                  Отключён
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                  Не привязан
                </span>
              )}
            </div>

            {data?.max.linked && (
              <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700 truncate">
                Чат: <b>{data.max.chatTitle || data.max.chatId}</b>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={Boolean(generatingChannel) || data?.max.enabled === false}
                onClick={() => handleStartLink("MAX")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {generatingChannel === "MAX" ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Link2 className="h-3 w-3" />
                )}
                {data?.max.enabled === false
                  ? "Не настроен на сервере"
                  : data?.max.linked
                    ? "Перепривязать"
                    : "Привязать MAX"}
              </button>

              {data?.max.linked && (
                <>
                  <button
                    type="button"
                    disabled={busyChannel === "test:MAX"}
                    onClick={() => handleTest("MAX")}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {busyChannel === "test:MAX" ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Send className="h-3 w-3" />
                    )}
                    Тест
                  </button>
                  <button
                    type="button"
                    disabled={busyChannel === "unlink:MAX"}
                    onClick={() => handleUnlink("MAX")}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Unlink className="h-3 w-3" />
                    Отвязать
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Active Linking Instructions */}
      {activeChannel && data?.linkCode && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-indigo-950">
              Привязка {activeChannel === "MAX" ? "MAX" : "Telegram"} к этому клубу (код действует 15 мин)
            </div>
            <button
              type="button"
              onClick={() => setActiveChannel(null)}
              className="text-[11px] font-medium text-indigo-700 hover:underline"
            >
              Скрыть
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeChannel === "TELEGRAM" && data.tgGroupLink && (
              <a
                href={data.tgGroupLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Добавить бота в группу Telegram
              </a>
            )}
            {activeChannel === "TELEGRAM" && data.tgDmLink && (
              <a
                href={data.tgDmLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Открыть в личке
              </a>
            )}
            {activeChannel === "MAX" && data.maxDmLink && (
              <a
                href={data.maxDmLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Открыть MAX-бота
              </a>
            )}

            <button
              type="button"
              onClick={copyCommand}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-mono font-semibold text-indigo-900 hover:bg-indigo-50"
            >
              <Copy className="h-3.5 w-3.5" />
              {copied ? "Скопировано!" : `/link ${data.linkCode}`}
            </button>
          </div>

          <p className="text-[11px] text-indigo-900/80 leading-relaxed">
            {activeChannel === "MAX" ? (
              <>
                Для группового чата смены: добавьте бота{" "}
                <b>@{data.max.username || "id302501866145_1_bot"}</b> в чат и отправьте команду{" "}
                <code className="rounded bg-white px-1 py-0.5 font-mono">/link {data.linkCode}</code>.
                Статус обновится автоматически.
              </>
            ) : (
              <>
                Нажмите кнопку выше или добавьте <b>@{data.tg.username || "mydashchat_bot"}</b> в чат смены и отправьте{" "}
                <code className="rounded bg-white px-1 py-0.5 font-mono">/link {data.linkCode}</code>.
                Статус обновится автоматически.
              </>
            )}
          </p>
        </div>
      )}

      {msg && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
            msg.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {msg.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{msg.text}</span>
        </div>
      )}
    </div>
  );
}
