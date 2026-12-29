import type { ClientProfile } from "./segmentation";

export type GuestStatusOption = "active" | "cooling" | "churned" | "newbie";
export type ValueCategoryOption = "diamond" | "loyal" | "standard" | "bonus_heavy";
export type GamerPersonaOption = "night_owl" | "console" | "bootcamp" | "vip" | "regular";
export type PreferredTimeOption = "morning" | "day" | "evening" | "night";
export type DayPatternOption = "" | "weekday" | "weekend" | "mixed";
export type MessengerFilterOption = "all" | "any" | "tg" | "wa" | "max";

export interface CustomPresetRules {
  statuses?: GuestStatusOption[];
  valueCategories?: ValueCategoryOption[];
  excludeValueCategories?: ValueCategoryOption[];
  personas?: GamerPersonaOption[];
  groups?: string[];
  zones?: string[];
  preferredTimes?: PreferredTimeOption[];
  dayPattern?: DayPatternOption;
  favoriteDay?: string;
  daysMin?: number | null;
  daysMax?: number | null;
  visitsMin?: number | null;
  visitsMax?: number | null;
  hoursMin?: number | null;
  hoursMax?: number | null;
  spentMin?: number | null;
  spentMax?: number | null;
  balanceMin?: number | null;
  bonusMin?: number | null;
  hasBarSpend?: boolean;
  ageMin?: number | null;
  ageMax?: number | null;
  gender?: "" | "male" | "female";
  onlyNoShow?: boolean;
  messengerFilter?: MessengerFilterOption;
}

export interface CustomSegmentPreset {
  id: string;
  name: string;
  description: string;
  rules: CustomPresetRules;
  defaultTemplate?: string;
  defaultPromoCode?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface MessengerAvailability {
  hasTelegram: boolean | null;
  hasWhatsApp: boolean | null;
  hasMax: boolean | null;
}

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function normalizeGender(raw: string | undefined): "male" | "female" | "" {
  const g = String(raw || "").trim().toLowerCase();
  if (!g) return "";
  if (g === "м" || g === "m" || g.startsWith("муж") || g === "male") return "male";
  if (g === "ж" || g === "f" || g.startsWith("жен") || g === "female") return "female";
  return "";
}

export function matchesCustomPreset(
  p: ClientProfile,
  rules: CustomPresetRules,
  dc?: MessengerAvailability
): boolean {
  if (!rules || typeof rules !== "object") return true;

  if (Array.isArray(rules.statuses) && rules.statuses.length > 0) {
    if (!rules.statuses.includes(p.status as GuestStatusOption)) return false;
  }

  if (Array.isArray(rules.valueCategories) && rules.valueCategories.length > 0) {
    const isDiamond = p.valueCategory === "diamond" || Boolean(p.isWhale);
    const matched = rules.valueCategories.some((cat) =>
      cat === "diamond" ? isDiamond : p.valueCategory === cat
    );
    if (!matched) return false;
  }

  if (Array.isArray(rules.excludeValueCategories) && rules.excludeValueCategories.length > 0) {
    const isDiamond = p.valueCategory === "diamond" || Boolean(p.isWhale);
    const excluded = rules.excludeValueCategories.some((cat) =>
      cat === "diamond" ? isDiamond : p.valueCategory === cat
    );
    if (excluded) return false;
  }

  if (Array.isArray(rules.personas) && rules.personas.length > 0) {
    const matched = rules.personas.some((per) => {
      if (per === "night_owl") return p.gamerPersona === "night_owl" || p.preferredTime === "night";
      return p.gamerPersona === per;
    });
    if (!matched) return false;
  }

  if (Array.isArray(rules.groups) && rules.groups.length > 0) {
    const g = String(p.group || "").trim();
    if (!g || !rules.groups.includes(g)) return false;
  }

  if (Array.isArray(rules.zones) && rules.zones.length > 0) {
    const topZoneNames = Array.isArray(p.topZones) ? p.topZones.map((z) => z.zone) : [];
    const inZone = rules.zones.some(
      (z) => p.favoriteZone === z || topZoneNames.includes(z)
    );
    if (!inZone) return false;
  }

  if (Array.isArray(rules.preferredTimes) && rules.preferredTimes.length > 0) {
    if (!p.preferredTime || !rules.preferredTimes.includes(p.preferredTime)) return false;
  }

  if (rules.dayPattern) {
    if (p.dayPattern !== rules.dayPattern) return false;
  }

  if (rules.favoriteDay) {
    const topDays = Array.isArray(p.topDays) ? p.topDays : [];
    if (p.favoriteDay !== rules.favoriteDay && !topDays.includes(rules.favoriteDay)) return false;
  }

  if (isNum(rules.daysMin) && (p.daysSince === null || p.daysSince < rules.daysMin)) return false;
  if (isNum(rules.daysMax) && (p.daysSince === null || p.daysSince > rules.daysMax)) return false;

  const visits = Number(p.visits || 0);
  if (isNum(rules.visitsMin) && visits < rules.visitsMin) return false;
  if (isNum(rules.visitsMax) && visits > rules.visitsMax) return false;

  const hours = Number(p.playedHours || 0);
  if (isNum(rules.hoursMin) && hours < rules.hoursMin) return false;
  if (isNum(rules.hoursMax) && hours > rules.hoursMax) return false;

  const spent = Number(p.totalSpent || 0);
  if (isNum(rules.spentMin) && spent < rules.spentMin) return false;
  if (isNum(rules.spentMax) && spent > rules.spentMax) return false;

  const totalBal = Number(p.balance || 0) + Number(p.bonusBalance || 0);
  if (isNum(rules.balanceMin) && totalBal < rules.balanceMin) return false;
  if (isNum(rules.bonusMin) && Number(p.bonusBalance || 0) < rules.bonusMin) return false;

  if (rules.hasBarSpend && Number(p.spentShop || 0) <= 0) return false;

  if (isNum(rules.ageMin) && (p.age === null || p.age < rules.ageMin)) return false;
  if (isNum(rules.ageMax) && (p.age === null || p.age > rules.ageMax)) return false;

  if (rules.gender) {
    if (normalizeGender(p.gender) !== rules.gender) return false;
  }

  if (rules.onlyNoShow) {
    if (Number(p.noShowCount || 0) <= 0 && p.lastBookingStatus !== "no_show") return false;
  }

  if (rules.messengerFilter && rules.messengerFilter !== "all") {
    if (!dc) return false;
    if (rules.messengerFilter === "tg" && !dc.hasTelegram) return false;
    if (rules.messengerFilter === "wa" && !dc.hasWhatsApp) return false;
    if (rules.messengerFilter === "max" && !dc.hasMax) return false;
    if (rules.messengerFilter === "any" && !dc.hasTelegram && !dc.hasWhatsApp && !dc.hasMax) {
      return false;
    }
  }

  return true;
}

const VALUE_LABELS: Record<ValueCategoryOption, string> = {
  diamond: "VIP",
  loyal: "Лояльные",
  standard: "Обычные",
  bonus_heavy: "Бонусхантеры",
};

const STATUS_LABELS: Record<GuestStatusOption, string> = {
  active: "Активные",
  cooling: "Остывающие",
  churned: "Ушедшие",
  newbie: "Новички",
};

const TIME_LABELS: Record<PreferredTimeOption, string> = {
  morning: "Утро",
  day: "День",
  evening: "Вечер",
  night: "Ночь",
};

export function summarizePresetRules(rules: CustomPresetRules): string {
  const parts: string[] = [];

  if (isNum(rules.daysMin) || isNum(rules.daysMax)) {
    if (isNum(rules.daysMin) && isNum(rules.daysMax)) parts.push(`${rules.daysMin}–${rules.daysMax} дн.`);
    else if (isNum(rules.daysMin)) parts.push(`≥${rules.daysMin} дн.`);
    else if (isNum(rules.daysMax)) parts.push(`≤${rules.daysMax} дн.`);
  }
  if (rules.statuses?.length) {
    parts.push(rules.statuses.map((s) => STATUS_LABELS[s]).join("/"));
  }
  if (rules.valueCategories?.length) {
    parts.push(rules.valueCategories.map((c) => VALUE_LABELS[c]).join("/"));
  }
  if (rules.excludeValueCategories?.length) {
    parts.push(`кроме ${rules.excludeValueCategories.map((c) => VALUE_LABELS[c]).join("/")}`);
  }
  if (rules.zones?.length) {
    parts.push(rules.zones.slice(0, 2).join(", ") + (rules.zones.length > 2 ? ` +${rules.zones.length - 2}` : ""));
  }
  if (rules.preferredTimes?.length) {
    parts.push(rules.preferredTimes.map((t) => TIME_LABELS[t]).join("/"));
  }
  if (isNum(rules.spentMin)) parts.push(`LTV ≥${rules.spentMin} ₽`);
  if (isNum(rules.balanceMin)) parts.push(`баланс ≥${rules.balanceMin} ₽`);
  if (isNum(rules.bonusMin)) parts.push(`бонусы ≥${rules.bonusMin} ₽`);
  if (isNum(rules.visitsMin) || isNum(rules.visitsMax)) {
    if (isNum(rules.visitsMin) && isNum(rules.visitsMax)) parts.push(`${rules.visitsMin}–${rules.visitsMax} виз.`);
    else if (isNum(rules.visitsMin)) parts.push(`≥${rules.visitsMin} виз.`);
    else if (isNum(rules.visitsMax)) parts.push(`≤${rules.visitsMax} виз.`);
  }
  if (isNum(rules.ageMin) || isNum(rules.ageMax)) {
    if (isNum(rules.ageMin) && isNum(rules.ageMax)) parts.push(`${rules.ageMin}–${rules.ageMax} лет`);
    else if (isNum(rules.ageMin)) parts.push(`${rules.ageMin}+ лет`);
    else if (isNum(rules.ageMax)) parts.push(`до ${rules.ageMax} лет`);
  }
  if (rules.hasBarSpend) parts.push("бар");
  if (rules.onlyNoShow) parts.push("недоходы");
  if (rules.messengerFilter && rules.messengerFilter !== "all") {
    parts.push(rules.messengerFilter.toUpperCase());
  }

  return parts.slice(0, 4).join(" · ") || "Свои условия";
}
