/**
 * Structured LANGAME price matrix types and pure calculator math.
 * Used by:
 * - LANGAME MCP sync & AI knowledge base formatter
 * - Dashboard "Прайс и калькулятор" modal (Owner & Employee)
 * - Unit tests
 */

export interface PriceTimeSlot {
  from: string; // "HH:MM"
  to: string; // "HH:MM"
  price: number; // RUB
}

export interface PriceDayGroup {
  id: number;
  name: string;
  /** JS weekdays: 0 = Sun, 1 = Mon, ..., 6 = Sat */
  weekdays: number[];
  rawDayNames?: string[];
}

export interface PriceTariffEntry {
  id: number;
  name: string;
  type: "basic" | "package";
  /** Minutes; 60 for basic hourly tariff */
  durationMinutes: number;
  /** Optional cutoff time like "08:00" for night packages */
  stopTime: string | null;
  useBonuses: boolean;
  /** Keyed by String(dayGroup.id) */
  slotsByDayGroup: Record<string, PriceTimeSlot[]>;
}

export interface PriceZoneEntry {
  id: number;
  name: string;
  pcCount: number;
  tariffs: PriceTariffEntry[];
}

export interface LangamePriceMatrix {
  fetchedAt: string;
  clubId: number;
  dayGroups: PriceDayGroup[];
  zones: PriceZoneEntry[];
}

export interface HourlyBreakdownSegment {
  from: string;
  to: string;
  minutes: number;
  hourlyRate: number;
  cost: number;
  dayGroupName: string;
}

export interface PackageRecommendation {
  tariffId: number;
  name: string;
  packagePricePerPc: number;
  effectiveMinutes: number;
  extraHourlyMinutes: number;
  extraHourlyCostPerPc: number;
  totalPerPc: number;
  totalAllPcs: number;
  savingsPerPc: number;
  savingsAllPcs: number;
  stopTime: string | null;
}

export interface SessionQuoteResult {
  zoneName: string;
  pcCount: number;
  durationMinutes: number;
  hourlyPerPc: number | null;
  hourlyAllPcs: number | null;
  segments: HourlyBreakdownSegment[];
  bestPackage: PackageRecommendation | null;
  allPackages: PackageRecommendation[];
}

export interface ZoneCurrentSnapshot {
  zoneId: number;
  zoneName: string;
  pcCount: number;
  dayGroupName: string | null;
  currentHourlyPrice: number | null;
  currentSlot: PriceTimeSlot | null;
  nextChange: { at: string; price: number } | null;
  packages: Array<{
    id: number;
    name: string;
    durationMinutes: number;
    stopTime: string | null;
    price: number;
    availableNow: boolean;
    windowLabel: string;
  }>;
}

const WEEKDAY_TOKENS: Array<[RegExp, number]> = [
  [/^(вс|воскр|sun)/i, 0],
  [/^(пн|понед|mon)/i, 1],
  [/^(вт|втор|tue)/i, 2],
  [/^(ср|сред|wed)/i, 3],
  [/^(чт|четв|thu)/i, 4],
  [/^(пт|пятн|fri)/i, 5],
  [/^(сб|субб|sat)/i, 6],
];

export function parseWeekdaysFromNames(names?: string[] | null, groupName?: string): number[] {
  const found = new Set<number>();
  if (Array.isArray(names)) {
    for (const raw of names) {
      const s = String(raw || "").trim();
      for (const [re, wd] of WEEKDAY_TOKENS) {
        if (re.test(s)) {
          found.add(wd);
          break;
        }
      }
    }
  }
  if (found.size > 0) return Array.from(found).sort((a, b) => a - b);

  // Fallback heuristics from Russian group name
  const n = String(groupName || "").toLowerCase();
  if (/будн/.test(n)) return [1, 2, 3, 4];
  if (/перед выходн|пятн/.test(n)) return [5];
  if (/последн.*выходн|воскр/.test(n)) return [0];
  if (/субб/.test(n)) return [6];
  if (/выходн/.test(n)) return [6, 0];
  return [0, 1, 2, 3, 4, 5, 6];
}

export function parseTimeToMinutes(timeStr: string): number {
  const m = String(timeStr || "").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return 0;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h === 24 && min === 0) return 1440;
  return (h % 24) * 60 + Math.min(59, Math.max(0, min));
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const norm = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Checks if `minuteOfDay` (0..1439) falls inside `[from, to)` handling wraparound (e.g. 22:00–08:00)
 * and full-day slots (00:00–00:00, 00:00–23:59, 00:00–24:00).
 */
export function isMinuteInSlot(minuteOfDay: number, slot: PriceTimeSlot): boolean {
  const from = parseTimeToMinutes(slot.from);
  const rawTo = parseTimeToMinutes(slot.to);
  const m = ((minuteOfDay % 1440) + 1440) % 1440;

  if (from === rawTo) return true; // 00:00-00:00 means full day
  if (rawTo === 1440 && from === 0) return true;
  if (from < rawTo) {
    // Handle 23:59 inclusive as end-of-day
    if (rawTo === 1439 && m === 1439) return true;
    return m >= from && m < rawTo;
  }
  // Overnight wrap (e.g. 22:00 -> 08:00)
  return m >= from || m < rawTo;
}

export function getDayGroupForWeekday(
  matrix: LangamePriceMatrix,
  weekday: number
): PriceDayGroup | null {
  const wd = ((weekday % 7) + 7) % 7;
  // Prefer the most specific day group (fewest weekdays) matching `wd`
  let best: PriceDayGroup | null = null;
  for (const dg of matrix.dayGroups) {
    if (dg.weekdays.includes(wd)) {
      if (!best || dg.weekdays.length < best.weekdays.length) {
        best = dg;
      }
    }
  }
  return best || matrix.dayGroups[0] || null;
}

function findSlotAt(
  tariff: PriceTariffEntry,
  matrix: LangamePriceMatrix,
  weekday: number,
  minuteOfDay: number
): { slot: PriceTimeSlot; dayGroup: PriceDayGroup } | null {
  const dg = getDayGroupForWeekday(matrix, weekday);
  if (!dg) return null;
  const slots = tariff.slotsByDayGroup[String(dg.id)] || [];
  for (const s of slots) {
    if (isMinuteInSlot(minuteOfDay, s)) {
      return { slot: s, dayGroup: dg };
    }
  }
  // Fallback: if no slot matched in preferred group, check any group with slots
  if (slots.length === 0) {
    for (const other of matrix.dayGroups) {
      const otherSlots = tariff.slotsByDayGroup[String(other.id)] || [];
      for (const s of otherSlots) {
        if (isMinuteInSlot(minuteOfDay, s)) {
          return { slot: s, dayGroup: other };
        }
      }
    }
  }
  return null;
}

function getBasicTariff(zone: PriceZoneEntry): PriceTariffEntry | null {
  return (
    zone.tariffs.find((t) => t.type === "basic") ||
    zone.tariffs.find((t) => /базов|почас/i.test(t.name)) ||
    null
  );
}

/**
 * Builds the "Текущий прайс" card data for a zone at a given weekday & time.
 */
export function getCurrentZoneSnapshot(
  matrix: LangamePriceMatrix,
  zoneId: number,
  weekday: number,
  minuteOfDay: number
): ZoneCurrentSnapshot | null {
  const zone = matrix.zones.find((z) => z.id === zoneId);
  if (!zone) return null;

  const dg = getDayGroupForWeekday(matrix, weekday);
  const basic = getBasicTariff(zone);

  let currentHourlyPrice: number | null = null;
  let currentSlot: PriceTimeSlot | null = null;
  let nextChange: { at: string; price: number } | null = null;

  if (basic) {
    const found = findSlotAt(basic, matrix, weekday, minuteOfDay);
    if (found) {
      currentHourlyPrice = found.slot.price;
      currentSlot = found.slot;

      // Scan forward in 15-min steps (up to 24h) to find next price change
      for (let offset = 15; offset <= 1440; offset += 15) {
        const probeTotal = minuteOfDay + offset;
        const probeDay = (weekday + Math.floor(probeTotal / 1440)) % 7;
        const probeMin = probeTotal % 1440;
        const next = findSlotAt(basic, matrix, probeDay, probeMin);
        if (next && next.slot.price !== currentHourlyPrice) {
          nextChange = {
            at: next.slot.from.slice(0, 5),
            price: next.slot.price,
          };
          break;
        }
      }
    }
  }

  const packages: ZoneCurrentSnapshot["packages"] = [];
  for (const t of zone.tariffs) {
    if (basic && t.id === basic.id) continue;
    const dgSlots = dg ? t.slotsByDayGroup[String(dg.id)] || [] : [];
    const fallbackSlots =
      dgSlots.length > 0
        ? dgSlots
        : Object.values(t.slotsByDayGroup).find((arr) => arr.length > 0) || [];
    if (fallbackSlots.length === 0) continue;

    const activeSlot = fallbackSlots.find((s) => isMinuteInSlot(minuteOfDay, s)) || null;
    const displaySlot = activeSlot || fallbackSlots[0];
    const windowLabel =
      displaySlot.from.slice(0, 5) === displaySlot.to.slice(0, 5) ||
      (displaySlot.from.startsWith("00:00") && (displaySlot.to.startsWith("23:59") || displaySlot.to.startsWith("24:00")))
        ? "Круглосуточно"
        : `${displaySlot.from.slice(0, 5)}–${displaySlot.to.slice(0, 5)}`;

    packages.push({
      id: t.id,
      name: t.name,
      durationMinutes: t.durationMinutes,
      stopTime: t.stopTime,
      price: displaySlot.price,
      availableNow: Boolean(activeSlot),
      windowLabel,
    });
  }

  packages.sort((a, b) => a.durationMinutes - b.durationMinutes || a.price - b.price);

  return {
    zoneId: zone.id,
    zoneName: zone.name,
    pcCount: zone.pcCount,
    dayGroupName: dg?.name || null,
    currentHourlyPrice,
    currentSlot,
    nextChange,
    packages,
  };
}

function computeHourlyCost(
  basic: PriceTariffEntry,
  matrix: LangamePriceMatrix,
  weekday: number,
  startMinutes: number,
  durationMinutes: number
): { total: number; segments: HourlyBreakdownSegment[] } | null {
  if (durationMinutes <= 0) return { total: 0, segments: [] };

  const segments: HourlyBreakdownSegment[] = [];
  let totalExact = 0;

  // Walk in 1-minute increments for exact accuracy on any minute input & slot boundaries
  const step = 1;
  let elapsed = 0;
  while (elapsed < durationMinutes) {
    const chunk = Math.min(step, durationMinutes - elapsed);
    const absMin = startMinutes + elapsed;
    const curWeekday = (weekday + Math.floor(absMin / 1440)) % 7;
    const curMinOfDay = absMin % 1440;
    const found = findSlotAt(basic, matrix, curWeekday, curMinOfDay);
    if (!found) return null;

    const rate = found.slot.price;
    const chunkCost = (rate * chunk) / 60;
    totalExact += chunkCost;

    const last = segments[segments.length - 1];
    if (last && last.hourlyRate === rate && last.dayGroupName === found.dayGroup.name) {
      last.minutes += chunk;
      last.to = formatMinutesToHHMM(absMin + chunk);
      last.cost = Math.round((last.hourlyRate * last.minutes) / 60);
    } else {
      segments.push({
        from: formatMinutesToHHMM(absMin),
        to: formatMinutesToHHMM(absMin + chunk),
        minutes: chunk,
        hourlyRate: rate,
        cost: Math.round(chunkCost),
        dayGroupName: found.dayGroup.name,
      });
    }

    elapsed += chunk;
  }

  return {
    total: Math.round(totalExact),
    segments,
  };
}

/**
 * Calculates exact hourly session cost across slot boundaries + recommends best package(s).
 */
export function calculateSessionQuote(
  matrix: LangamePriceMatrix,
  input: {
    zoneId: number;
    pcCount: number;
    weekday: number;
    startMinutes: number;
    durationMinutes: number;
  }
): SessionQuoteResult | null {
  const zone = matrix.zones.find((z) => z.id === input.zoneId);
  if (!zone) return null;
  if (!input.durationMinutes || input.durationMinutes <= 0) return null;

  const pcCount = Math.max(1, Math.min(50, Math.round(input.pcCount || 1)));
  const durationMinutes = Math.max(1, Math.min(24 * 60, Math.round(input.durationMinutes)));
  const startMinutes = ((Math.round(input.startMinutes) % 1440) + 1440) % 1440;
  const weekday = ((Math.round(input.weekday) % 7) + 7) % 7;

  const basic = getBasicTariff(zone);
  const hourly = basic
    ? computeHourlyCost(basic, matrix, weekday, startMinutes, durationMinutes)
    : null;

  const hourlyPerPc = hourly ? hourly.total : null;
  const hourlyAllPcs = hourlyPerPc !== null ? hourlyPerPc * pcCount : null;

  const allPackages: PackageRecommendation[] = [];

  for (const t of zone.tariffs) {
    if (basic && t.id === basic.id) continue;
    if (t.durationMinutes <= 0) continue;

    const found = findSlotAt(t, matrix, weekday, startMinutes);
    if (!found) continue;

    // Effective package duration considering optional stopTime (e.g. night package until 08:00)
    let effectiveMinutes = t.durationMinutes;
    if (t.stopTime) {
      const stopMin = parseTimeToMinutes(t.stopTime);
      let untilStop = stopMin - startMinutes;
      if (untilStop <= 0) untilStop += 1440;
      if (untilStop < effectiveMinutes) {
        effectiveMinutes = untilStop;
      }
    }
    if (effectiveMinutes < 30) continue;

    let extraHourlyMinutes = 0;
    let extraHourlyCostPerPc = 0;

    if (durationMinutes > effectiveMinutes) {
      extraHourlyMinutes = durationMinutes - effectiveMinutes;
      if (!basic) continue;
      const extraStartAbs = startMinutes + effectiveMinutes;
      const extraWeekday = (weekday + Math.floor(extraStartAbs / 1440)) % 7;
      const extraCost = computeHourlyCost(
        basic,
        matrix,
        extraWeekday,
        extraStartAbs % 1440,
        extraHourlyMinutes
      );
      if (!extraCost) continue;
      extraHourlyCostPerPc = extraCost.total;
    }

    const totalPerPc = found.slot.price + extraHourlyCostPerPc;
    const savingsPerPc = hourlyPerPc !== null ? hourlyPerPc - totalPerPc : 0;

    allPackages.push({
      tariffId: t.id,
      name: t.name,
      packagePricePerPc: found.slot.price,
      effectiveMinutes,
      extraHourlyMinutes,
      extraHourlyCostPerPc,
      totalPerPc,
      totalAllPcs: totalPerPc * pcCount,
      savingsPerPc,
      savingsAllPcs: savingsPerPc * pcCount,
      stopTime: t.stopTime,
    });
  }

  allPackages.sort((a, b) => a.totalPerPc - b.totalPerPc);
  const bestPackage =
    allPackages.find((p) => (hourlyPerPc === null ? true : p.totalPerPc < hourlyPerPc)) ||
    (hourlyPerPc === null ? allPackages[0] || null : null);

  return {
    zoneName: zone.name,
    pcCount,
    durationMinutes,
    hourlyPerPc,
    hourlyAllPcs,
    segments: hourly?.segments || [],
    bestPackage,
    allPackages,
  };
}
