"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Globe,
  Plus,
  RefreshCw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Copy,
  Check,
  Server,
  ShieldCheck,
  X,
} from "lucide-react";

interface ProxyServerItem {
  id: string;
  url: string;
  label: string | null;
  country: string | null;
  isAlive: boolean;
  latencyMs: number | null;
  lastError: string | null;
  lastCheckedAt: string | null;
}

interface VpsProvisionResult {
  socks5Url: string;
  httpUrl: string | null;
  osInfo: string;
  bbrEnabled: boolean;
  registerWarning?: string | null;
}

export function ProxyPoolCard({ clubId }: { clubId: string }) {
  const [proxies, setProxies] = useState<ProxyServerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [urlsInput, setUrlsInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [checkingAll, setCheckingAll] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // VPS Auto-Provision state
  const [showVpsForm, setShowVpsForm] = useState(false);
  const [vpsHost, setVpsHost] = useState("");
  const [vpsPort, setVpsPort] = useState("22");
  const [vpsUser, setVpsUser] = useState("root");
  const [vpsPassword, setVpsPassword] = useState("");
  const [vpsAllowedIp, setVpsAllowedIp] = useState("");
  const [vpsIncludeHttp, setVpsIncludeHttp] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionResult, setProvisionResult] = useState<VpsProvisionResult | null>(null);

  const loadProxies = useCallback(async () => {
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/proxies`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setProxies(Array.isArray(data) ? data : []);
      }
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    loadProxies();
  }, [loadProxies]);

  const handleAddProxies = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlsInput.trim() || adding) return;
    setAdding(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/proxies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls: urlsInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось добавить прокси");
      const addedCount = Array.isArray(data) ? data.length : 1;
      setUrlsInput("");
      await loadProxies();
      setMsg({ ok: true, text: `Добавлено и проверено прокси: ${addedCount}` });
    } catch (err: any) {
      setMsg({ ok: false, text: err?.message || "Ошибка добавления прокси" });
    } finally {
      setAdding(false);
    }
  };

  const handleProvisionVps = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vpsHost.trim() || !vpsUser.trim() || !vpsPassword || provisioning) return;
    setProvisioning(true);
    setMsg(null);
    setProvisionResult(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/proxies/provision-vps`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          host: vpsHost.trim(),
          sshPort: Number(vpsPort) || 22,
          username: vpsUser.trim(),
          password: vpsPassword,
          allowedIp: vpsAllowedIp.trim() || undefined,
          includeHttp: vpsIncludeHttp,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Не удалось развернуть прокси на VPS");
      }

      setProvisionResult({
        socks5Url: data.socks5Url,
        httpUrl: data.httpUrl || null,
        osInfo: data.osInfo || "Ubuntu",
        bbrEnabled: Boolean(data.bbrEnabled),
        registerWarning: data.registerWarning || null,
      });
      // Immediately clear password from memory/UI
      setVpsPassword("");
      await loadProxies();
      setMsg({
        ok: true,
        text: data.registerWarning
          ? `Прокси поднят на VPS, но есть предупреждение: ${data.registerWarning}`
          : `Прокси успешно развёрнут на ${vpsHost.trim()} и добавлен в пул DashChat!`,
      });
    } catch (err: any) {
      setMsg({ ok: false, text: err?.message || "Ошибка развёртывания прокси на VPS" });
    } finally {
      setProvisioning(false);
    }
  };

  const handleCheckAll = async () => {
    if (checkingAll || proxies.length === 0) return;
    setCheckingAll(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/proxies/check-all`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Ошибка проверки прокси");
      await loadProxies();
      const alive = typeof data?.alive === "number" ? data.alive : null;
      const total = typeof data?.total === "number" ? data.total : proxies.length;
      setMsg({
        ok: true,
        text:
          alive !== null
            ? `Проверка завершена: живых ${alive} из ${total}`
            : "Все прокси проверены",
      });
    } catch (err: any) {
      setMsg({ ok: false, text: err?.message || "Ошибка проверки прокси" });
    } finally {
      setCheckingAll(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/messenger/proxies/${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || "Не удалось удалить прокси");
      }
      setProxies((prev) => prev.filter((p) => p.id !== id));
    } catch (err: any) {
      setMsg({ ok: false, text: err?.message || "Ошибка удаления" });
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // ignore
    }
  };

  const aliveCount = proxies.filter((p) => p.isAlive).length;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Globe className="h-4 w-4 text-slate-700" />
            Общий пул прокси (SOCKS5 / HTTP)
            {proxies.length > 0 && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                Живых: {aliveCount} / {proxies.length}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            DashChat автоматически использует живые прокси из пула для резервного переключения и обхода блокировок Telegram/WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowVpsForm((v) => !v);
              setMsg(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              showVpsForm
                ? "border border-indigo-200 bg-indigo-50 text-indigo-700"
                : "bg-indigo-600 text-white hover:bg-indigo-700"
            }`}
          >
            <Server className="h-3.5 w-3.5" />
            {showVpsForm ? "Скрыть настройку VPS" : "Создать прокси на VPS"}
          </button>

          <button
            type="button"
            onClick={handleCheckAll}
            disabled={checkingAll || proxies.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingAll ? "animate-spin" : ""}`} />
            Проверить все
          </button>
        </div>
      </div>

      {/* Auto-Provision Proxy on Ubuntu 25 VPS */}
      {showVpsForm && (
        <form
          onSubmit={handleProvisionVps}
          className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                <ShieldCheck className="h-4 w-4 text-indigo-600" />
                Автоматическое создание прокси на своём VPS (Ubuntu 22 / 24 / 25)
              </div>
              <p className="text-[11px] text-indigo-900/75 mt-0.5 leading-relaxed">
                Устанавливает <b>gost v3</b> (SOCKS5 + UDP), генерирует случайный высокий порт (25000–58999) и сложный пароль,
                включает <b>TCP BBR</b> (устойчивость к ТСПУ/DPI в РФ), чистый DNS (1.1.1.1 / 8.8.8.8), приоритет IPv4 и
                автоматически добавляет прокси в пул клуба. Пароль от VPS <b>не сохраняется</b>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowVpsForm(false)}
              className="rounded-lg p-1 text-indigo-400 hover:bg-indigo-100 hover:text-indigo-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                IP-адрес VPS *
              </label>
              <input
                required
                value={vpsHost}
                onChange={(e) => setVpsHost(e.target.value)}
                placeholder="45.12.34.56"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                SSH порт
              </label>
              <input
                type="number"
                min={1}
                max={65535}
                value={vpsPort}
                onChange={(e) => setVpsPort(e.target.value)}
                placeholder="22"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Логин *
              </label>
              <input
                required
                value={vpsUser}
                onChange={(e) => setVpsUser(e.target.value)}
                placeholder="root"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Пароль SSH *
              </label>
              <input
                required
                type="password"
                value={vpsPassword}
                onChange={(e) => setVpsPassword(e.target.value)}
                placeholder="••••••••••••"
                autoComplete="new-password"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 items-end">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Ограничить доступ только с IP (опционально, макс. защита от DPI-проб)
              </label>
              <input
                value={vpsAllowedIp}
                onChange={(e) => setVpsAllowedIp(e.target.value)}
                placeholder="Напр. IP сервера DashChat (194.87.161.199) или пусто"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={vpsIncludeHttp}
                  onChange={(e) => setVpsIncludeHttp(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Также поднять HTTP CONNECT
              </label>

              <button
                type="submit"
                disabled={provisioning || !vpsHost.trim() || !vpsUser.trim() || !vpsPassword}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {provisioning ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Настраиваем VPS (15–30 сек)...
                  </>
                ) : (
                  <>
                    <Server className="h-3.5 w-3.5" />
                    Развернуть прокси
                  </>
                )}
              </button>
            </div>
          </div>

          {provisionResult && (
            <div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-emerald-800 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>Прокси готов!</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                  {provisionResult.osInfo}
                </span>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    provisionResult.bbrEnabled
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {provisionResult.bbrEnabled ? "TCP BBR активен" : "BBR не поддерживается ядром"}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                  <span className="font-mono text-[11px] text-slate-800 truncate">
                    {provisionResult.socks5Url}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy("res-socks5", provisionResult.socks5Url)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    {copiedKey === "res-socks5" ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600" /> Скопировано
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Копировать
                      </>
                    )}
                  </button>
                </div>

                {provisionResult.httpUrl && (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                    <span className="font-mono text-[11px] text-slate-800 truncate">
                      {provisionResult.httpUrl}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy("res-http", provisionResult.httpUrl!)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                    >
                      {copiedKey === "res-http" ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" /> Скопировано
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Копировать
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </form>
      )}

      <form onSubmit={handleAddProxies} className="space-y-2">
        <textarea
          rows={2}
          value={urlsInput}
          onChange={(e) => setUrlsInput(e.target.value)}
          placeholder="Вставьте один или несколько готовых прокси (по одному на строку): socks5://user:pass@ip:port или http://ip:port"
          className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs outline-none focus:border-slate-900"
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={adding || !urlsInput.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Добавить и проверить
          </button>
        </div>
      </form>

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

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Загружаем прокси...
        </div>
      ) : proxies.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
          Пул прокси пуст. Нажмите «Создать прокси на VPS» выше или добавьте готовые прокси вручную.
        </div>
      ) : (
        <div className="space-y-1.5">
          {proxies.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    p.isAlive ? "bg-emerald-500" : "bg-rose-500"
                  }`}
                />
                <span className="font-mono text-slate-800 truncate">{p.url}</span>
                {p.country && (
                  <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 shrink-0">
                    {p.country}
                  </span>
                )}
                {p.isAlive && typeof p.latencyMs === "number" && (
                  <span className="text-[11px] text-emerald-700 font-medium shrink-0">
                    {p.latencyMs} мс
                  </span>
                )}
                {!p.isAlive && p.lastError && (
                  <span className="text-[11px] text-rose-600 truncate" title={p.lastError}>
                    {p.lastError}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(p.id, p.url)}
                  title="Скопировать URL прокси"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
                >
                  {copiedKey === p.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(p.id)}
                  disabled={deletingId === p.id}
                  title="Удалить прокси"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                >
                  {deletingId === p.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
