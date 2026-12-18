"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Save,
  Loader2,
  Plus,
  Trash2,
  Sparkles,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { ShiftFillSettings } from "@/lib/marketing-db";

const TAGS = [
  "{Имя}",
  "{Любимая_Зона}",
  "{Любимый_ПК}",
  "{Любимый_Тариф}",
  "{Категория_Баланса}",
  "{Общий_Баланс}",
];

export function ShiftFillSettingsSection({ clubId }: { clubId: string }) {
  const [settings, setSettings] = useState<ShiftFillSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/marketing/shift-fill-settings`, {
        cache: "no-store",
      });
      if (res.ok) {
        setSettings(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    if (!settings || saving) return;
    setSaving(true);
    setSavedMsg("");
    try {
      const res = await fetch(`/api/clubs/${clubId}/marketing/shift-fill-settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Ошибка сохранения");
      setSettings(data);
      setSavedMsg("Настройки сохранены!");
      setTimeout(() => setSavedMsg(""), 3000);
    } catch (err: any) {
      alert(err?.message || "Ошибка сохранения настроек");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-12 text-xs text-slate-500 gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Загрузка настроек «Заполнения зала»...
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Users className="h-4 w-4 text-indigo-600" />
            Заполнение зала (Инструмент админов на смене)
          </h3>
          <p className="text-xs text-slate-500">
            Полный контроль лимитов, анти-спам кулдаунов, приватности телефонов, AI-уникализации и шаблонов для сотрудников
          </p>
        </div>
        <div className="flex items-center gap-3">
          {savedMsg && <span className="text-xs font-semibold text-emerald-600">{savedMsg}</span>}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Сохранить
          </button>
        </div>
      </div>

      {/* Main enable + numeric limits */}
      <div className="grid gap-4 md:grid-cols-4">
        <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
            className="h-4 w-4 accent-slate-900"
          />
          <div>
            <div className="font-bold text-slate-900">Включить для админов</div>
            <div className="text-[11px] text-slate-500">Вкладка в «Чате» смены</div>
          </div>
        </label>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-slate-700">
              Кулдаун на гостя (дней)
            </label>
            <label className="inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer text-slate-700">
              <input
                type="checkbox"
                checked={settings.guestCooldownDays > 0}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    guestCooldownDays: e.target.checked
                      ? settings.guestCooldownDays > 0
                        ? settings.guestCooldownDays
                        : 7
                      : 0,
                  })
                }
                className="h-3.5 w-3.5 accent-slate-900"
              />
              {settings.guestCooldownDays > 0 ? "Вкл" : "Выкл"}
            </label>
          </div>
          <input
            type="number"
            min={0}
            max={90}
            disabled={settings.guestCooldownDays <= 0}
            value={settings.guestCooldownDays}
            onChange={(e) =>
              setSettings({ ...settings, guestCooldownDays: Math.max(0, Number(e.target.value)) })
            }
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold disabled:bg-slate-100 disabled:text-slate-400"
          />
          <p className="mt-0.5 text-[10px] text-slate-400">
            {settings.guestCooldownDays > 0
              ? "Общий анти-спам на клуб (рассылки + админы)"
              : "Кулдаун отключён — можно писать повторно без паузы"}
          </p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Лимит на админа в день
          </label>
          <input
            type="number"
            min={1}
            max={200}
            value={settings.dailyLimitPerEmployee}
            onChange={(e) =>
              setSettings({ ...settings, dailyLimitPerEmployee: Number(e.target.value) })
            }
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
          />
          <p className="mt-0.5 text-[10px] text-slate-400">Макс. приглашений за смену</p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Макс. за 1 отправку
          </label>
          <input
            type="number"
            min={1}
            max={50}
            value={settings.maxBatchSize}
            onChange={(e) =>
              setSettings({ ...settings, maxBatchSize: Number(e.target.value) })
            }
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
          />
          <p className="mt-0.5 text-[10px] text-slate-400">Размер пачки мини-рассылки</p>
        </div>
      </div>

      {/* Security & AI Toggles */}
      <div className="grid gap-3 md:grid-cols-2">
        <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={settings.hidePhonesFromEmployees}
            onChange={(e) =>
              setSettings({ ...settings, hidePhonesFromEmployees: e.target.checked })
            }
            className="mt-0.5 h-4 w-4 accent-slate-900"
          />
          <div>
            <div className="font-semibold text-slate-900 flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Скрывать номера телефонов от админов
            </div>
            <div className="text-[11px] text-slate-500">
              Сотрудник видит только маску +7 *** ***-45-67 (защита от слива базы)
            </div>
          </div>
        </label>

        <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={settings.allowCustomText}
            onChange={(e) => setSettings({ ...settings, allowCustomText: e.target.checked })}
            className="mt-0.5 h-4 w-4 accent-slate-900"
          />
          <div>
            <div className="font-semibold text-slate-900">
              Разрешить админам редактировать текст
            </div>
            <div className="text-[11px] text-slate-500">
              Если выключено — админ выбирает строго из одобренных шаблонов ниже
            </div>
          </div>
        </label>

        <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={settings.onlyVerifiedMessengers}
            onChange={(e) =>
              setSettings({ ...settings, onlyVerifiedMessengers: e.target.checked })
            }
            className="mt-0.5 h-4 w-4 accent-slate-900"
          />
          <div>
            <div className="font-semibold text-slate-900">
              Показывать только проверенных в чекере
            </div>
            <div className="text-[11px] text-slate-500">
              Отфильтрует гостей без подтверждённого TG / WA / MAX
            </div>
          </div>
        </label>

        <label className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={settings.useAiRewrite}
            onChange={(e) => setSettings({ ...settings, useAiRewrite: e.target.checked })}
            className="mt-0.5 h-4 w-4 accent-indigo-600"
          />
          <div>
            <div className="font-semibold text-slate-900 flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
              Пропускать приглашения через AI-перефразирование
            </div>
            <div className="text-[11px] text-slate-500">
              Каждому гостю уходит живой уникальный текст — выше отклик и защита от спам-блока
            </div>
          </div>
        </label>
      </div>

      {/* Cascade channel priority */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-slate-900">
              Приоритет мессенджеров (авто-каскад)
            </div>
            <div className="text-[11px] text-slate-500">
              Сначала система пишет в мессенджер, где гость уже отвечал. Если диалога нет — идёт по порядку ниже; при отказе (например, скрыт номер в TG) автоматически переключается на следующий и удаляет пустой чат с ошибкой.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {(settings.channelPriority && settings.channelPriority.length > 0
            ? settings.channelPriority
            : (["TELEGRAM", "WHATSAPP", "MAX"] as const)
          ).map((ch, idx, arr) => {
            const label = ch === "TELEGRAM" ? "Telegram" : ch === "WHATSAPP" ? "WhatsApp" : "MAX";
            const move = (dir: -1 | 1) => {
              const next = [...arr];
              const swapIdx = idx + dir;
              if (swapIdx < 0 || swapIdx >= next.length) return;
              [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
              setSettings({ ...settings, channelPriority: next });
            };
            return (
              <div key={ch} className="inline-flex items-center gap-1.5">
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                    {idx + 1}
                  </span>
                  <span>{label}</span>
                  <div className="ml-1 inline-flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => move(-1)}
                      title="Выше приоритет"
                      className="rounded px-1 py-0.5 text-[10px] text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      disabled={idx === arr.length - 1}
                      onClick={() => move(1)}
                      title="Ниже приоритет"
                      className="rounded px-1 py-0.5 text-[10px] text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                    >
                      →
                    </button>
                  </div>
                </div>
                {idx < arr.length - 1 && (
                  <span className="text-xs font-bold text-slate-400">→</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {settings.useAiRewrite && (
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Инструкция для AI при перефразировании приглашений
          </label>
          <textarea
            rows={2}
            value={settings.aiRewritePrompt}
            onChange={(e) => setSettings({ ...settings, aiRewritePrompt: e.target.value })}
            className="w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-slate-900"
          />
        </div>
      )}

      {/* Templates Manager */}
      <div className="space-y-3 border-t border-slate-100 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              Одобренные шаблоны приглашений ({settings.templates.length})
            </h4>
            <p className="text-[11px] text-slate-500">
              Доступные теги: {TAGS.join(" · ")}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setSettings({
                ...settings,
                templates: [
                  ...settings.templates,
                  {
                    id: `tpl_${Date.now()}`,
                    title: "Новый шаблон",
                    text: "Привет, {Имя}! Сегодня в {Любимая_Зона} свободно — забронировать тебе {Любимый_ПК}?",
                  },
                ],
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" /> Добавить шаблон
          </button>
        </div>

        <div className="space-y-3">
          {settings.templates.map((tpl, idx) => (
            <div
              key={tpl.id}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5"
            >
              <div className="flex items-center gap-2">
                <input
                  value={tpl.title}
                  onChange={(e) => {
                    const next = [...settings.templates];
                    next[idx] = { ...next[idx], title: e.target.value };
                    setSettings({ ...settings, templates: next });
                  }}
                  placeholder="Название шаблона"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold"
                />
                {settings.templates.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSettings({
                        ...settings,
                        templates: settings.templates.filter((_, i) => i !== idx),
                      })
                    }
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Удалить шаблон"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <textarea
                rows={2}
                value={tpl.text}
                onChange={(e) => {
                  const next = [...settings.templates];
                  next[idx] = { ...next[idx], text: e.target.value };
                  setSettings({ ...settings, templates: next });
                }}
                className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs outline-none focus:border-slate-900"
              />
              <div className="flex flex-wrap gap-1">
                {TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      const next = [...settings.templates];
                      const cur = next[idx].text;
                      next[idx] = {
                        ...next[idx],
                        text: `${cur}${cur.endsWith(" ") ? "" : " "}${tag}`,
                      };
                      setSettings({ ...settings, templates: next });
                    }}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
                  >
                    +{tag}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
