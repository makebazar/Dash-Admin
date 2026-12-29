"use client";

import { useMemo, useState } from "react";
import { X, Loader2, RotateCcw, Users, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ClientProfile } from "./segmentation";
import {
  matchesCustomPreset,
  summarizePresetRules,
  type CustomPresetRules,
  type CustomSegmentPreset,
  type GamerPersonaOption,
  type GuestStatusOption,
  type MessengerAvailability,
  type MessengerFilterOption,
  type PreferredTimeOption,
  type ValueCategoryOption,
} from "./segmentPresets";

interface Props {
  initialPreset?: CustomSegmentPreset | null;
  initialRules?: CustomPresetRules;
  baseProfiles: ClientProfile[];
  recentlyContacted: Set<string>;
  excludeActiveBookings: boolean;
  dcContacts: Map<string, MessengerAvailability>;
  availableZones: string[];
  availableGroups: string[];
  saving: boolean;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    name: string;
    description: string;
    rules: CustomPresetRules;
    defaultTemplate: string;
    defaultPromoCode: string;
  }) => Promise<void>;
}

function norm10(raw: string): string {
  return String(raw || "").replace(/\D/g, "").slice(-10);
}

function numOrNull(v: string): number | null {
  const s = v.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function toggleInArr<T>(arr: T[] | undefined, item: T): T[] {
  const cur = Array.isArray(arr) ? arr : [];
  return cur.includes(item) ? cur.filter((x) => x !== item) : [...cur, item];
}

const STATUS_ITEMS: Array<{ id: GuestStatusOption; label: string }> = [
  { id: "active", label: "Активные" },
  { id: "cooling", label: "Остывают" },
  { id: "churned", label: "Ушедшие" },
  { id: "newbie", label: "Новички" },
];

const VALUE_ITEMS: Array<{ id: ValueCategoryOption; label: string }> = [
  { id: "diamond", label: "VIP / Diamond" },
  { id: "loyal", label: "Лояльные" },
  { id: "standard", label: "Обычные" },
  { id: "bonus_heavy", label: "Бонусхантеры" },
];

const PERSONA_ITEMS: Array<{ id: GamerPersonaOption; label: string }> = [
  { id: "night_owl", label: "Ночники" },
  { id: "console", label: "Консольщики (PS)" },
  { id: "bootcamp", label: "Буткемп" },
  { id: "vip", label: "VIP-игроки" },
  { id: "regular", label: "Постоянные" },
];

const TIME_ITEMS: Array<{ id: PreferredTimeOption; label: string }> = [
  { id: "morning", label: "Утро" },
  { id: "day", label: "День" },
  { id: "evening", label: "Вечер" },
  { id: "night", label: "Ночь" },
];

const DAYS_OF_WEEK = [
  "Понедельник",
  "Вторник",
  "Среда",
  "Четверг",
  "Пятница",
  "Суббота",
  "Воскресенье",
];

export function PresetEditorModal({
  initialPreset,
  initialRules,
  baseProfiles,
  recentlyContacted,
  excludeActiveBookings,
  dcContacts,
  availableZones,
  availableGroups,
  saving,
  onClose,
  onSave,
}: Props) {
  const [name, setName] = useState(initialPreset?.name || "");
  const [description, setDescription] = useState(initialPreset?.description || "");
  const [defaultTemplate, setDefaultTemplate] = useState(initialPreset?.defaultTemplate || "");
  const [defaultPromoCode, setDefaultPromoCode] = useState(initialPreset?.defaultPromoCode || "");
  const [rules, setRules] = useState<CustomPresetRules>(
    initialPreset?.rules || initialRules || {}
  );
  const [showTemplateBlock, setShowTemplateBlock] = useState(
    Boolean(initialPreset?.defaultTemplate || initialPreset?.defaultPromoCode)
  );
  const [error, setError] = useState<string | null>(null);

  const liveCounts = useMemo(() => {
    let matched = 0;
    let afterSafety = 0;
    for (const p of baseProfiles) {
      const k = norm10(p.phone);
      const dc = dcContacts.get(k);
      if (!matchesCustomPreset(p, rules, dc)) continue;
      matched++;
      if (excludeActiveBookings && p.activeBooking) continue;
      if (recentlyContacted.has(k)) continue;
      afterSafety++;
    }
    return { matched, afterSafety };
  }, [baseProfiles, rules, dcContacts, excludeActiveBookings, recentlyContacted]);

  const autoSummary = useMemo(() => summarizePresetRules(rules), [rules]);

  const handleSubmit = async () => {
    if (!name.trim()) {
      setError("Введите название пресета");
      return;
    }
    setError(null);
    try {
      await onSave({
        id: initialPreset?.id,
        name: name.trim(),
        description: description.trim(),
        rules,
        defaultTemplate: defaultTemplate.trim(),
        defaultPromoCode: defaultPromoCode.trim(),
      });
    } catch (e: any) {
      setError(e?.message || "Не удалось сохранить пресет");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Sticky Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {initialPreset ? "Редактировать пресет" : "Новый пресет гостей"}
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">{autoSummary}</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs">
              <Users className="h-3.5 w-3.5 text-violet-600" />
              <span className="font-semibold text-violet-900">{liveCounts.matched}</span>
              <span className="text-[11px] text-violet-600">
                (к отправке: <b>{liveCounts.afterSafety}</b>)
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          {/* 1. Name & Description */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Название пресета *
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Например: Ушедшие буткемперы (без VIP)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Короткое описание (необязательно)
              </label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={`Авто: ${autoSummary}`}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-slate-900"
              />
            </div>
          </div>

          {/* 2. Categories, Statuses, Personas, Groups */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3.5">
            <div className="text-xs font-bold text-slate-900">Категории и портрет гостя</div>

            <div>
              <div className="mb-1.5 text-[11px] font-medium text-slate-500">Статус активности</div>
              <div className="flex flex-wrap gap-1.5">
                {STATUS_ITEMS.map((it) => {
                  const active = rules.statuses?.includes(it.id);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() =>
                        setRules((r) => ({ ...r, statuses: toggleInArr(r.statuses, it.id) }))
                      }
                      className={cn(
                        "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                        active
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      )}
                    >
                      {it.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-slate-500">
                  Включить категории (только эти)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {VALUE_ITEMS.map((it) => {
                    const active = rules.valueCategories?.includes(it.id);
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() =>
                          setRules((r) => ({
                            ...r,
                            valueCategories: toggleInArr(r.valueCategories, it.id),
                          }))
                        }
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                          active
                            ? "border-emerald-700 bg-emerald-600 text-white"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        )}
                      >
                        {it.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-medium text-slate-500">
                  Исключить категории (анти-фильтр)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {VALUE_ITEMS.map((it) => {
                    const active = rules.excludeValueCategories?.includes(it.id);
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() =>
                          setRules((r) => ({
                            ...r,
                            excludeValueCategories: toggleInArr(r.excludeValueCategories, it.id),
                          }))
                        }
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                          active
                            ? "border-rose-700 bg-rose-600 text-white"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        )}
                      >
                        Кроме: {it.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[11px] font-medium text-slate-500">Игровая персона</div>
              <div className="flex flex-wrap gap-1.5">
                {PERSONA_ITEMS.map((it) => {
                  const active = rules.personas?.includes(it.id);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() =>
                        setRules((r) => ({ ...r, personas: toggleInArr(r.personas, it.id) }))
                      }
                      className={cn(
                        "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                        active
                          ? "border-violet-700 bg-violet-600 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      )}
                    >
                      {it.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {availableGroups.length > 0 && (
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-slate-500">
                  Группа из LANGAME
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableGroups.map((grp) => {
                    const active = rules.groups?.includes(grp);
                    return (
                      <button
                        key={grp}
                        type="button"
                        onClick={() =>
                          setRules((r) => ({ ...r, groups: toggleInArr(r.groups, grp) }))
                        }
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                          active
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        )}
                      >
                        {grp}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 3. Activity, Money, Age & Flags */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3.5">
            <div className="text-xs font-bold text-slate-900">Активность, деньги и демография</div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Не был в клубе (дней)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={0}
                    placeholder="от"
                    value={rules.daysMin ?? ""}
                    onChange={(e) => setRules((r) => ({ ...r, daysMin: numOrNull(e.target.value) }))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-slate-900"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="до"
                    value={rules.daysMax ?? ""}
                    onChange={(e) => setRules((r) => ({ ...r, daysMax: numOrNull(e.target.value) }))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Количество визитов
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={0}
                    placeholder="от"
                    value={rules.visitsMin ?? ""}
                    onChange={(e) => setRules((r) => ({ ...r, visitsMin: numOrNull(e.target.value) }))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-slate-900"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="до"
                    value={rules.visitsMax ?? ""}
                    onChange={(e) => setRules((r) => ({ ...r, visitsMax: numOrNull(e.target.value) }))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Наиграно часов
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={0}
                    placeholder="от"
                    value={rules.hoursMin ?? ""}
                    onChange={(e) => setRules((r) => ({ ...r, hoursMin: numOrNull(e.target.value) }))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-slate-900"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="до"
                    value={rules.hoursMax ?? ""}
                    onChange={(e) => setRules((r) => ({ ...r, hoursMax: numOrNull(e.target.value) }))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Пополнения (LTV, ₽)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={0}
                    placeholder="от ₽"
                    value={rules.spentMin ?? ""}
                    onChange={(e) => setRules((r) => ({ ...r, spentMin: numOrNull(e.target.value) }))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-slate-900"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="до ₽"
                    value={rules.spentMax ?? ""}
                    onChange={(e) => setRules((r) => ({ ...r, spentMax: numOrNull(e.target.value) }))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Остаток баланса / бонусов
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={0}
                    placeholder="общ. ≥ ₽"
                    value={rules.balanceMin ?? ""}
                    onChange={(e) => setRules((r) => ({ ...r, balanceMin: numOrNull(e.target.value) }))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-slate-900"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="бонус ≥ ₽"
                    value={rules.bonusMin ?? ""}
                    onChange={(e) => setRules((r) => ({ ...r, bonusMin: numOrNull(e.target.value) }))}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500">
                  Возраст и пол
                </label>
                <div className="grid grid-cols-3 gap-1">
                  <input
                    type="number"
                    min={0}
                    placeholder="от"
                    value={rules.ageMin ?? ""}
                    onChange={(e) => setRules((r) => ({ ...r, ageMin: numOrNull(e.target.value) }))}
                    className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:border-slate-900"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="до"
                    value={rules.ageMax ?? ""}
                    onChange={(e) => setRules((r) => ({ ...r, ageMax: numOrNull(e.target.value) }))}
                    className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:border-slate-900"
                  />
                  <select
                    value={rules.gender || ""}
                    onChange={(e) =>
                      setRules((r) => ({ ...r, gender: e.target.value as "" | "male" | "female" }))
                    }
                    className="rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-xs outline-none focus:border-slate-900"
                  >
                    <option value="">Пол</option>
                    <option value="male">М</option>
                    <option value="female">Ж</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(rules.hasBarSpend)}
                  onChange={(e) => setRules((r) => ({ ...r, hasBarSpend: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-slate-900"
                />
                Покупает в баре / магазине
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(rules.onlyNoShow)}
                  onChange={(e) => setRules((r) => ({ ...r, onlyNoShow: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-slate-900"
                />
                Были недоходы / отмены брони
              </label>
            </div>
          </div>

          {/* 4. Zones, Time, Days & Messenger */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3.5">
            <div className="text-xs font-bold text-slate-900">Зоны, время визитов и мессенджер</div>

            {availableZones.length > 0 && (
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-slate-500">
                  Зоны клуба (можно выбрать несколько)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableZones.map((z) => {
                    const active = rules.zones?.includes(z);
                    return (
                      <button
                        key={z}
                        type="button"
                        onClick={() =>
                          setRules((r) => ({ ...r, zones: toggleInArr(r.zones, z) }))
                        }
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                          active
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        )}
                      >
                        {z}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-slate-500">Время суток</div>
                <div className="flex flex-wrap gap-1">
                  {TIME_ITEMS.map((t) => {
                    const active = rules.preferredTimes?.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setRules((r) => ({
                            ...r,
                            preferredTimes: toggleInArr(r.preferredTimes, t.id),
                          }))
                        }
                        className={cn(
                          "rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors",
                          active
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        )}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-medium text-slate-500">
                  Дни недели
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={rules.dayPattern || ""}
                    onChange={(e) =>
                      setRules((r) => ({ ...r, dayPattern: e.target.value as any }))
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-slate-900"
                  >
                    <option value="">Любые</option>
                    <option value="weekday">Будни</option>
                    <option value="weekend">Выходные</option>
                    <option value="mixed">Смешанно</option>
                  </select>
                  <select
                    value={rules.favoriteDay || ""}
                    onChange={(e) => setRules((r) => ({ ...r, favoriteDay: e.target.value }))}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-slate-900"
                  >
                    <option value="">День</option>
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-medium text-slate-500">
                  Канал связи
                </label>
                <select
                  value={rules.messengerFilter || "all"}
                  onChange={(e) =>
                    setRules((r) => ({
                      ...r,
                      messengerFilter: e.target.value as MessengerFilterOption,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-slate-900"
                >
                  <option value="all">Любой (включая непроверенных)</option>
                  <option value="any">Любой подтверждённый (TG/WA/MAX)</option>
                  <option value="tg">Только Telegram</option>
                  <option value="wa">Только WhatsApp</option>
                  <option value="max">Только MAX</option>
                </select>
              </div>
            </div>
          </div>

          {/* 5. Optional Default Template & Promo */}
          <div className="rounded-xl border border-slate-200 p-4">
            <button
              type="button"
              onClick={() => setShowTemplateBlock((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-bold text-slate-900"
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-violet-600" />
                Привязать шаблон текста и промокод (необязательно)
              </span>
              <span className="text-[11px] font-normal text-slate-500">
                {showTemplateBlock ? "Скрыть" : "Настроить"}
              </span>
            </button>
            {showTemplateBlock && (
              <div className="mt-3 space-y-2.5">
                <input
                  value={defaultPromoCode}
                  onChange={(e) => setDefaultPromoCode(e.target.value)}
                  placeholder="Промокод по умолчанию (например: BOOTCAMP300)"
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-slate-900"
                />
                <textarea
                  rows={3}
                  value={defaultTemplate}
                  onChange={(e) => setDefaultTemplate(e.target.value)}
                  placeholder="Текст, который автоматически подставится при выборе этого пресета (можно использовать {Имя}, {Любимая_Зона}, {Промокод}...)"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-slate-900"
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          <button
            type="button"
            onClick={() => setRules({})}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Сбросить условия
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {initialPreset ? "Сохранить изменения" : "Создать пресет"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
