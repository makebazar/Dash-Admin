"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  RefreshCw,
  Save,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Plug,
  Database,
  Sparkles,
  ShieldAlert,
  CalendarClock,
  Clock,
  Ticket,
  Calculator,
  ExternalLink,
} from "lucide-react";

interface LangameSettingsState {
  enabled: boolean;
  mcpUrl: string;
  hasToken: boolean;
  tokenPreview: string;
  langameClubId: number;
  lookbackDays: number;
  syncIntervalHours: number;
  syncGuests: boolean;
  syncAiKnowledge: boolean;
  syncBlacklist: boolean;
  syncBookings: boolean;
  promoEnabled: boolean;
  priceCalcEnabled: boolean;
  priceMatrixUpdatedAt: string | null;
  lastPromoSyncAt: string | null;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  lastSyncSummary: Record<string, any>;
  lastSyncError: string | null;
}

interface DiscoveredClub {
  id: number;
  name: string;
  is_active?: boolean;
}

interface Props {
  clubId: string;
  variant?: "general" | "marketing";
  onSynced?: () => void;
}

export function LangameSettingsSection({ clubId, variant = "marketing", onSynced }: Props) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncingPromo, setSyncingPromo] = useState(false);

  const [enabled, setEnabled] = useState(false);
  const [mcpUrl, setMcpUrl] = useState("");
  const [bearerToken, setBearerToken] = useState("");
  const [hasToken, setHasToken] = useState(false);
  const [tokenPreview, setTokenPreview] = useState("");
  const [langameClubId, setLangameClubId] = useState(1);
  const [lookbackDays, setLookbackDays] = useState(90);
  const [syncIntervalHours, setSyncIntervalHours] = useState(12);
  const [syncGuests, setSyncGuests] = useState(true);
  const [syncAiKnowledge, setSyncAiKnowledge] = useState(true);
  const [syncBlacklist, setSyncBlacklist] = useState(true);
  const [syncBookings, setSyncBookings] = useState(true);
  const [promoEnabled, setPromoEnabled] = useState(false);
  const [priceCalcEnabled, setPriceCalcEnabled] = useState(true);
  const [lastPromoSyncAt, setLastPromoSyncAt] = useState<string | null>(null);

  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [lastSyncStatus, setLastSyncStatus] = useState<string | null>(null);
  const [lastSyncSummary, setLastSyncSummary] = useState<Record<string, any>>({});
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const [clubs, setClubs] = useState<DiscoveredClub[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/marketing/langame-settings`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data: LangameSettingsState = await res.json();
      setEnabled(Boolean(data.enabled));
      setMcpUrl(data.mcpUrl || "");
      setHasToken(Boolean(data.hasToken));
      setTokenPreview(data.tokenPreview || "");
      setLangameClubId(Number(data.langameClubId || 1));
      setLookbackDays(Number(data.lookbackDays || 90));
      setSyncIntervalHours(Number(data.syncIntervalHours || 12));
      setSyncGuests(data.syncGuests !== false);
      setSyncAiKnowledge(data.syncAiKnowledge !== false);
      setSyncBlacklist(data.syncBlacklist !== false);
      setSyncBookings(data.syncBookings !== false);
      setPromoEnabled(Boolean(data.promoEnabled));
      setPriceCalcEnabled(data.priceCalcEnabled !== false);
      setLastPromoSyncAt(data.lastPromoSyncAt || null);
      setLastSyncAt(data.lastSyncAt || null);
      setLastSyncStatus(data.lastSyncStatus || null);
      setLastSyncSummary(data.lastSyncSummary || {});
      setLastSyncError(data.lastSyncError || null);
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/marketing/langame-settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          mcpUrl,
          ...(bearerToken.trim() ? { bearerToken: bearerToken.trim() } : {}),
          langameClubId,
          lookbackDays,
          syncIntervalHours,
          syncGuests,
          syncAiKnowledge,
          syncBlacklist,
          syncBookings,
          promoEnabled,
          priceCalcEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Ошибка сохранения");
      setBearerToken("");
      setHasToken(Boolean(data.settings?.hasToken));
      setTokenPreview(data.settings?.tokenPreview || "");
      setNotice({ ok: true, text: "Настройки LANGAME сохранены" });
    } catch (e: any) {
      setNotice({ ok: false, text: e?.message || "Не удалось сохранить настройки" });
    } finally {
      setSaving(false);
    }
  };

  const handleSyncPromoNow = async () => {
    setSyncingPromo(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/promo/admin/sync-langame`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clubId }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || data?.message || "Ошибка синхронизации Промо");
      }
      await loadSettings();
      setNotice({ ok: true, text: data.message || "Синхронизация Промо завершена" });
    } catch (e: any) {
      setNotice({ ok: false, text: e?.message || "Ошибка синхронизации Промо" });
    } finally {
      setSyncingPromo(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/marketing/langame-settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mcpUrl: mcpUrl.trim() || undefined,
          bearerToken: bearerToken.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Не удалось подключиться");
      }
      const list: DiscoveredClub[] = Array.isArray(data.clubs) ? data.clubs : [];
      setClubs(list);
      if (list.length > 0 && !list.some((c) => c.id === langameClubId)) {
        setLangameClubId(list[0].id);
      }
      setNotice({
        ok: true,
        text: `Подключение успешно! Доступно ${data.toolsCount} операций, найдено клубов: ${list.length}`,
      });
    } catch (e: any) {
      setNotice({ ok: false, text: e?.message || "Ошибка проверки подключения" });
    } finally {
      setTesting(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/marketing/langame-sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: false }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Ошибка синхронизации");
      }
      await loadSettings();
      onSynced?.();
      setNotice({
        ok: true,
        text: `Синхронизация завершена: гостей ${data.guestsSynced}, пакетов ${data.packagesSynced}, броней ${data.bookingsSynced}${data.aiKnowledgeUpdated ? ", прайс и игры обновлены в ИИ" : ""}`,
      });
    } catch (e: any) {
      setNotice({ ok: false, text: e?.message || "Ошибка синхронизации" });
      await loadSettings();
    } finally {
      setSyncing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-xs text-slate-500 gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        Загрузка настроек LANGAME...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Database className="h-4 w-4 text-violet-600" />
              Интеграция LANGAME (MCP)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Автоматически подтягивает базу гостей, покупки пакетов, брони, чёрный список и актуальный
              прайс/бар/игры для ИИ-агента — без ручной загрузки отчётов.
            </p>
          </div>

          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
            />
            <span className="text-xs font-semibold text-slate-800">
              Автосинхронизация включена
            </span>
          </label>
        </div>

        {notice && (
          <div
            className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
              notice.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {notice.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {variant === "marketing" ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs">
            <div className="space-y-0.5">
              <div className="font-semibold text-slate-900">
                {hasToken && mcpUrl
                  ? `Подключение настроено (клуб #${langameClubId})`
                  : "Подключение LANGAME не настроено"}
              </div>
              <div className="text-[11px] text-slate-500">
                URL, токен и модули (Промо, Прайс-калькулятор) настраиваются централизованно в Общих настройках клуба.
              </div>
            </div>
            <Link
              href={`/clubs/${clubId}/settings/general`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Общие настройки
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                MCP URL сервера LANGAME
              </label>
              <input
                value={mcpUrl}
                onChange={(e) => setMcpUrl(e.target.value)}
                placeholder="https://188-0.cls.expert/master_api/mcp"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-mono outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700">Bearer-токен</label>
                {hasToken && (
                  <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    Сохранён: {tokenPreview}
                  </span>
                )}
              </div>
              <input
                type="password"
                value={bearerToken}
                onChange={(e) => setBearerToken(e.target.value)}
                placeholder={hasToken ? "Оставьте пустым, чтобы не менять" : "lgmcp_..."}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-mono outline-none focus:border-slate-900"
              />
            </div>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-3">
          {variant === "general" && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Клуб в LANGAME (ID)
              </label>
              {clubs.length > 0 ? (
                <select
                  value={langameClubId}
                  onChange={(e) => setLangameClubId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-slate-900"
                >
                  {clubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.id} — {c.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  min={1}
                  value={langameClubId}
                  onChange={(e) => setLangameClubId(Number(e.target.value) || 1)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-slate-900"
                />
              )}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Глубина данных маркетинга (дней)
            </label>
            <select
              value={lookbackDays}
              onChange={(e) => setLookbackDays(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-slate-900"
            >
              <option value={30}>30 дней</option>
              <option value={60}>60 дней</option>
              <option value={90}>90 дней (рекомендуется)</option>
              <option value={180}>180 дней</option>
              <option value={365}>365 дней (1 год)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Частота автообновления маркетинга
            </label>
            <select
              value={syncIntervalHours}
              onChange={(e) => setSyncIntervalHours(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-slate-900"
            >
              <option value={6}>Каждые 6 часов (4 раза/сутки)</option>
              <option value={12}>Каждые 12 часов (2 раза/сутки)</option>
              <option value={24}>Раз в сутки</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2 pt-1">
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
            <input
              type="checkbox"
              checked={promoEnabled}
              onChange={(e) => setPromoEnabled(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900"
            />
            <div>
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Ticket className="h-3.5 w-3.5 text-orange-500" />
                Промо: автоначисление билетов и квестов (без бара)
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Начисляет билеты за реальные рубли (тарифы/пакеты), подтягивает зоны и тарифы. Сотрудникам остаётся только выдача призов.
                {lastPromoSyncAt && (
                  <span className="block text-[10px] text-emerald-700 mt-1">
                    Последний синк Промо: {new Date(lastPromoSyncAt).toLocaleString("ru-RU")}
                  </span>
                )}
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
            <input
              type="checkbox"
              checked={priceCalcEnabled}
              onChange={(e) => setPriceCalcEnabled(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900"
            />
            <div>
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Calculator className="h-3.5 w-3.5 text-emerald-600" />
                Кнопка «Прайс и калькулятор» на дашборде
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Текущие цены по зонам и быстрый расчёт сессий/пакетов для владельца и сотрудников на смене.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
            <input
              type="checkbox"
              checked={syncGuests}
              onChange={(e) => setSyncGuests(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900"
            />
            <div>
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5 text-violet-600" />
                База гостей, пакеты и ПК → Срез маркетинга
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Обновляет вкладку «Гости», «Рассылки», «Сквозную» и карточки гостей в Чате.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
            <input
              type="checkbox"
              checked={syncAiKnowledge}
              onChange={(e) => setSyncAiKnowledge(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900"
            />
            <div>
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                Прайс, бар, комбо и игры → База знаний ИИ
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Обновляет только авто-блок в Базе знаний ИИ-агента, не затирая ваши ручные заметки.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
            <input
              type="checkbox"
              checked={syncBookings}
              onChange={(e) => setSyncBookings(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900"
            />
            <div>
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <CalendarClock className="h-3.5 w-3.5 text-sky-600" />
                Бронирования и неявки (no-show)
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Исключает гостей с активной бронью из рассылок, даёт сегмент «Не дошли» и слоты в ИИ.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/70">
            <input
              type="checkbox"
              checked={syncBlacklist}
              onChange={(e) => setSyncBlacklist(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900"
            />
            <div>
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />
                Чёрный список телефонов LANGAME
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Автоматически добавляет заблокированные номера в исключения рассылок.
              </div>
            </div>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {variant === "general" && (
              <button
                type="button"
                onClick={handleTest}
                disabled={testing || (!mcpUrl.trim() && !hasToken)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}
                Проверить подключение
              </button>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Сохранить настройки
            </button>

            {promoEnabled && hasToken && mcpUrl.trim() && (
              <button
                type="button"
                onClick={handleSyncPromoNow}
                disabled={syncingPromo}
                className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-100 disabled:opacity-50"
              >
                {syncingPromo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ticket className="h-3.5 w-3.5" />}
                Синхронизировать Промо
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing || !hasToken || !mcpUrl.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 shadow-xs"
          >
            {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {syncing ? "Синхронизация (до 2 мин)..." : "Синхронизировать сейчас"}
          </button>
        </div>
      </div>

      {/* Last Sync Status Card */}
      {(lastSyncAt || lastSyncError || lastSyncStatus) && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Clock className="h-4 w-4 text-slate-500" />
              Последняя синхронизация
            </div>
            <div className="flex items-center gap-2">
              {lastSyncAt && (
                <span className="text-xs text-slate-500">
                  {new Date(lastSyncAt).toLocaleString("ru-RU")}
                </span>
              )}
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                  lastSyncStatus === "ok"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : lastSyncStatus === "running"
                      ? "bg-amber-50 text-amber-700 border-amber-200"
                      : "bg-rose-50 text-rose-700 border-rose-200"
                }`}
              >
                {lastSyncStatus === "ok"
                  ? "Успешно"
                  : lastSyncStatus === "running"
                    ? "Выполняется..."
                    : "Ошибка"}
              </span>
            </div>
          </div>

          {lastSyncError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
              {lastSyncError}
            </div>
          )}

          {lastSyncStatus === "ok" && lastSyncSummary && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <div className="text-[11px] text-slate-500">Гостей</div>
                <div className="text-sm font-bold text-slate-900">
                  {Number(lastSyncSummary.guestsSynced || 0).toLocaleString("ru")}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <div className="text-[11px] text-slate-500">Покупок тарифов</div>
                <div className="text-sm font-bold text-slate-900">
                  {Number(lastSyncSummary.packagesSynced || 0).toLocaleString("ru")}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <div className="text-[11px] text-slate-500">Активных броней</div>
                <div className="text-sm font-bold text-slate-900">
                  {Number(lastSyncSummary.activeBookingsCount || 0).toLocaleString("ru")}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <div className="text-[11px] text-slate-500">В ЧС добавлено</div>
                <div className="text-sm font-bold text-slate-900">
                  +{Number(lastSyncSummary.blacklistAdded || 0)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                <div className="text-[11px] text-slate-500">База знаний ИИ</div>
                <div className="text-sm font-bold text-emerald-700">
                  {lastSyncSummary.aiKnowledgeUpdated ? "Обновлена" : "Не менялась"}
                </div>
              </div>
            </div>
          )}

          {Array.isArray(lastSyncSummary?.warnings) && lastSyncSummary.warnings.length > 0 && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-[11px] text-amber-800 space-y-1">
              <div className="font-semibold">Предупреждения:</div>
              {lastSyncSummary.warnings.map((w: string, idx: number) => (
                <div key={idx}>• {w}</div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
