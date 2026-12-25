import type { ClientProfile } from "./segmentation";
import type { MarketingCampaignRecord } from "./types";

export interface RecipientDeliveryInfo {
  status: string;
  usedChannel: string | null;
  sentAt: string | null;
  error: string | null;
}

export type DormancyTier = "sleeping_60" | "sleeping_30" | "cooling_14" | "recent" | "unknown";

export interface ReturnedGuestRow {
  campaignId: string;
  campaignName: string;
  campaignDate: string;
  campaignChannel: string;
  segmentLabel: string;
  profile: ClientProfile;
  normPhone: string;
  prevLastAuth: string | null;
  baselineSpent: number;
  baselineVisits: number;
  daysAbsentBefore: number | null;
  daysToReturn: number | null;
  deltaRevenue: number;
  deltaVisits: number;
  avgCheckAfter: number | null;
  dormancyTier: DormancyTier;
  usedChannel: string | null;
  repliedInChat: boolean;
  sentAt: string | null;
}

export interface ComputedCampaign extends MarketingCampaignRecord {
  returnedCount: number;
  returnedRevenue: number;
  returnedVisits: number;
  awakenedCount: number;
  awakenedRevenue: number;
  deliveryRate: number;
  replyRate: number;
  conversionRate: number;
  avgCheckReturned: number;
  revenuePerSent: number;
  avgDaysAbsent: number | null;
  avgDaysToReturn: number | null;
  returnedRows: ReturnedGuestRow[];
}

export interface MetricBucket {
  key: string;
  label: string;
  count: number;
  revenue: number;
  sharePct: number;
}

export interface ChannelAttributionStat {
  channel: string;
  sent: number;
  replied: number;
  returned: number;
  revenue: number;
  conversionRate: number;
}

export interface OverallAttributionSummary {
  totalTargeted: number;
  totalSent: number;
  totalFailed: number;
  totalReplied: number;
  totalReturned: number;
  uniqueReturnedCount: number;
  totalRevenue: number;
  totalReturnedVisits: number;
  awakenedCount: number;
  awakenedRevenue: number;
  paidReturnedCount: number;
  deliveryRate: number;
  replyRate: number;
  avgConversion: number;
  avgCheckReturned: number;
  revenuePerSent: number;
  avgDaysAbsent: number | null;
  avgDaysToReturn: number | null;
  bestByRevenue: ComputedCampaign | null;
  bestByConversion: ComputedCampaign | null;
  absenceBuckets: MetricBucket[];
  returnSpeedBuckets: MetricBucket[];
  allReturnedRows: ReturnedGuestRow[];
}

const MS_PER_DAY = 86_400_000;

export function normPhone10(phone: unknown): string {
  return String(phone || "").replace(/\D/g, "").slice(-10);
}

export function formatPhoneRu(phone: string): string {
  const d = normPhone10(phone);
  if (d.length !== 10) return phone || "—";
  return `+7 (${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6, 8)}-${d.slice(8, 10)}`;
}

export function pluralDaysRu(n: number): string {
  const abs = Math.abs(Math.trunc(n));
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return `${abs} день`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${abs} дня`;
  return `${abs} дней`;
}

export function formatAbsenceDuration(days: number | null): string {
  if (days === null || !Number.isFinite(days)) return "Нет данных";
  if (days <= 0) return "Был накануне";
  if (days >= 60) {
    const months = Math.floor(days / 30);
    const rem = days % 30;
    return rem > 0 ? `${months} мес. ${rem} дн.` : `${months} мес.`;
  }
  return `${days} дн.`;
}

export function formatReturnSpeed(days: number | null): string {
  if (days === null || !Number.isFinite(days)) return "—";
  if (days <= 0) return "В тот же день";
  return `Через ${pluralDaysRu(days)}`;
}

export function formatChannelBadge(channel: string | null | undefined): string {
  const up = String(channel || "").toUpperCase();
  if (up === "TELEGRAM" || up === "TG") return "TG";
  if (up === "WHATSAPP" || up === "WA") return "WA";
  if (up === "MAX") return "MAX";
  if (up === "SMS") return "SMS";
  if (!up || up === "MESSENGER") return "Чат";
  return up;
}

export function getDormancyTier(daysAbsent: number | null): DormancyTier {
  if (daysAbsent === null || !Number.isFinite(daysAbsent)) return "unknown";
  if (daysAbsent >= 60) return "sleeping_60";
  if (daysAbsent >= 30) return "sleeping_30";
  if (daysAbsent >= 14) return "cooling_14";
  return "recent";
}

export function buildGuestStory(row: ReturnedGuestRow): string {
  const absencePart =
    row.daysAbsentBefore !== null
      ? row.daysAbsentBefore > 0
        ? `Не был ${pluralDaysRu(row.daysAbsentBefore)}`
        : "Был накануне"
      : "Предыдущий визит неизвестен";

  const channelPart = row.usedChannel ? ` (${formatChannelBadge(row.usedChannel)})` : "";
  const speedPart =
    row.daysToReturn !== null
      ? row.daysToReturn <= 0
        ? "пришёл в тот же день"
        : `пришёл через ${pluralDaysRu(row.daysToReturn)}`
      : "пришёл после рассылки";

  const moneyPart =
    row.deltaRevenue > 0
      ? `и оставил +${Math.round(row.deltaRevenue).toLocaleString("ru-RU")} ₽`
      : "без зафиксированного пополнения";

  const visitsPart = row.deltaVisits > 1 ? ` (+${row.deltaVisits} виз.)` : "";

  return `${absencePart} → рассылка «${row.campaignName}»${channelPart} → ${speedPart} ${moneyPart}${visitsPart}`;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function pct1(part: number, total: number): number {
  if (total <= 0) return 0;
  return round1((part / total) * 100);
}

export function computeCampaignAttributions(
  campaigns: MarketingCampaignRecord[],
  profileMap: Map<string, ClientProfile>,
  reportDateFrom?: string | Date | null,
  recipientsByCampaign?: Record<string, Record<string, RecipientDeliveryInfo>>
): ComputedCampaign[] {
  const snapStart = reportDateFrom ? new Date(reportDateFrom) : null;
  const snapStartMs = snapStart && !isNaN(snapStart.getTime()) ? snapStart.getTime() : null;

  return campaigns.map((camp) => {
    const campDate = new Date(camp.createdAt);
    const campMs = !isNaN(campDate.getTime()) ? campDate.getTime() : Date.now();
    const isFreshPeriodSnapshot = Boolean(snapStartMs !== null && snapStartMs >= campMs - MS_PER_DAY);
    const deliveryMap = recipientsByCampaign?.[camp.id] || {};

    let returnedCount = 0;
    let returnedRevenue = 0;
    let returnedVisits = 0;
    let awakenedCount = 0;
    let awakenedRevenue = 0;
    let absentSum = 0;
    let absentCount = 0;
    let speedSum = 0;
    let speedCount = 0;
    const returnedRows: ReturnedGuestRow[] = [];

    for (const phone of camp.targetPhones || []) {
      const norm = normPhone10(phone);
      const p = profileMap.get(norm);
      if (!p) continue;

      const base = camp.baselineMap?.[norm];
      const delivery = deliveryMap[norm];
      const refMs =
        delivery?.sentAt && !isNaN(new Date(delivery.sentAt).getTime())
          ? new Date(delivery.sentAt).getTime()
          : campMs;

      const lastVisit = p.lastAuth ? new Date(p.lastAuth) : null;
      const lastVisitMs = lastVisit && !isNaN(lastVisit.getTime()) ? lastVisit.getTime() : null;

      const prevLastAuth = base?.lastAuth ? new Date(base.lastAuth) : null;
      const prevLastAuthMs =
        prevLastAuth && !isNaN(prevLastAuth.getTime()) ? prevLastAuth.getTime() : null;

      const visitedAfterCampaign = Boolean(
        lastVisitMs !== null &&
          lastVisitMs >= campMs - 3_600_000 &&
          (prevLastAuthMs === null || lastVisitMs > prevLastAuthMs)
      );

      const deltaVisits = isFreshPeriodSnapshot
        ? Math.max(0, p.visits || 0)
        : base
          ? Math.max(0, (p.visits || 0) - (base.visits || 0))
          : 0;
      const visitsIncreased = deltaVisits > 0;

      if (visitedAfterCampaign || visitsIncreased) {
        returnedCount++;
        const deltaRevenue = isFreshPeriodSnapshot
          ? Math.max(0, p.totalSpent || 0)
          : base
            ? Math.max(0, (p.totalSpent || 0) - (base.spent || 0))
            : 0;

        const effectiveVisits = deltaVisits > 0 ? deltaVisits : visitedAfterCampaign ? 1 : 0;
        returnedRevenue += deltaRevenue;
        returnedVisits += effectiveVisits;

        const daysAbsentBefore =
          prevLastAuthMs !== null
            ? Math.max(0, Math.floor((refMs - prevLastAuthMs) / MS_PER_DAY))
            : null;

        const daysToReturn =
          lastVisitMs !== null && lastVisitMs >= refMs - 3_600_000
            ? Math.max(0, Math.floor((lastVisitMs - refMs) / MS_PER_DAY))
            : null;

        if (daysAbsentBefore !== null) {
          absentSum += daysAbsentBefore;
          absentCount++;
          if (daysAbsentBefore >= 30) {
            awakenedCount++;
            awakenedRevenue += deltaRevenue;
          }
        }
        if (daysToReturn !== null) {
          speedSum += daysToReturn;
          speedCount++;
        }

        returnedRows.push({
          campaignId: camp.id,
          campaignName: camp.name,
          campaignDate: camp.createdAt,
          campaignChannel: camp.channel,
          segmentLabel: camp.segmentLabel || "",
          profile: p,
          normPhone: norm,
          prevLastAuth: base?.lastAuth || null,
          baselineSpent: base?.spent || 0,
          baselineVisits: base?.visits || 0,
          daysAbsentBefore,
          daysToReturn,
          deltaRevenue,
          deltaVisits: effectiveVisits,
          avgCheckAfter: effectiveVisits > 0 && deltaRevenue > 0 ? deltaRevenue / effectiveVisits : null,
          dormancyTier: getDormancyTier(daysAbsentBefore),
          usedChannel: delivery?.usedChannel || null,
          repliedInChat: delivery?.status === "REPLIED",
          sentAt: delivery?.sentAt || null,
        });
      }
    }

    returnedRows.sort((a, b) => b.deltaRevenue - a.deltaRevenue);

    const targeted = camp.targetPhones?.length || 0;
    const sent = camp.sentCount || 0;
    const replied = camp.repliedCount || 0;
    const convBase = sent > 0 ? sent : targeted;

    return {
      ...camp,
      returnedCount,
      returnedRevenue,
      returnedVisits,
      awakenedCount,
      awakenedRevenue,
      deliveryRate: pct1(sent, targeted),
      replyRate: pct1(replied, sent),
      conversionRate: pct1(returnedCount, convBase),
      avgCheckReturned: returnedCount > 0 ? Math.round(returnedRevenue / returnedCount) : 0,
      revenuePerSent: convBase > 0 ? Math.round(returnedRevenue / convBase) : 0,
      avgDaysAbsent: absentCount > 0 ? round1(absentSum / absentCount) : null,
      avgDaysToReturn: speedCount > 0 ? round1(speedSum / speedCount) : null,
      returnedRows,
    };
  });
}

export function computeOverallSummary(computedCampaigns: ComputedCampaign[]): OverallAttributionSummary {
  const totalTargeted = computedCampaigns.reduce((s, c) => s + (c.targetPhones?.length || 0), 0);
  const totalSent = computedCampaigns.reduce((s, c) => s + (c.sentCount || 0), 0);
  const totalFailed = computedCampaigns.reduce((s, c) => s + (c.failedCount || 0), 0);
  const totalReplied = computedCampaigns.reduce((s, c) => s + (c.repliedCount || 0), 0);
  const totalReturned = computedCampaigns.reduce((s, c) => s + c.returnedCount, 0);
  const totalRevenue = computedCampaigns.reduce((s, c) => s + c.returnedRevenue, 0);
  const totalReturnedVisits = computedCampaigns.reduce((s, c) => s + c.returnedVisits, 0);
  const awakenedCount = computedCampaigns.reduce((s, c) => s + c.awakenedCount, 0);
  const awakenedRevenue = computedCampaigns.reduce((s, c) => s + c.awakenedRevenue, 0);

  const allReturnedRows: ReturnedGuestRow[] = [];
  const uniquePhones = new Set<string>();
  let absentSum = 0;
  let absentCount = 0;
  let speedSum = 0;
  let speedCount = 0;
  let paidReturnedCount = 0;

  const absMap: Record<DormancyTier, { label: string; count: number; revenue: number }> = {
    sleeping_60: { label: "60+ дн. (давно пропали)", count: 0, revenue: 0 },
    sleeping_30: { label: "30–59 дн. (спящие)", count: 0, revenue: 0 },
    cooling_14: { label: "14–29 дн. (остывшие)", count: 0, revenue: 0 },
    recent: { label: "до 14 дн. (недавние)", count: 0, revenue: 0 },
    unknown: { label: "Нет даты прошлого визита", count: 0, revenue: 0 },
  };

  const speedMap = {
    day0: { label: "В первые 24 ч", count: 0, revenue: 0 },
    day1_3: { label: "За 1–3 дня", count: 0, revenue: 0 },
    day4_7: { label: "За 4–7 дней", count: 0, revenue: 0 },
    day8plus: { label: "Через 8+ дней", count: 0, revenue: 0 },
  };

  for (const camp of computedCampaigns) {
    for (const row of camp.returnedRows) {
      allReturnedRows.push(row);
      uniquePhones.add(row.normPhone);
      if (row.deltaRevenue > 0) paidReturnedCount++;

      absMap[row.dormancyTier].count++;
      absMap[row.dormancyTier].revenue += row.deltaRevenue;

      if (row.daysAbsentBefore !== null) {
        absentSum += row.daysAbsentBefore;
        absentCount++;
      }

      if (row.daysToReturn !== null) {
        speedSum += row.daysToReturn;
        speedCount++;
        if (row.daysToReturn <= 0) {
          speedMap.day0.count++;
          speedMap.day0.revenue += row.deltaRevenue;
        } else if (row.daysToReturn <= 3) {
          speedMap.day1_3.count++;
          speedMap.day1_3.revenue += row.deltaRevenue;
        } else if (row.daysToReturn <= 7) {
          speedMap.day4_7.count++;
          speedMap.day4_7.revenue += row.deltaRevenue;
        } else {
          speedMap.day8plus.count++;
          speedMap.day8plus.revenue += row.deltaRevenue;
        }
      }
    }
  }

  allReturnedRows.sort((a, b) => b.deltaRevenue - a.deltaRevenue);

  const conversionBase = totalSent > 0 ? totalSent : totalTargeted;

  const campaignsWithRevenue = computedCampaigns.filter((c) => c.returnedRevenue > 0);
  const bestByRevenue =
    campaignsWithRevenue.length > 0
      ? campaignsWithRevenue.reduce((best, c) => (c.returnedRevenue > best.returnedRevenue ? c : best))
      : null;

  const campaignsWithReturns = computedCampaigns.filter((c) => c.returnedCount > 0);
  const bestByConversion =
    campaignsWithReturns.length > 0
      ? campaignsWithReturns.reduce((best, c) => (c.conversionRate > best.conversionRate ? c : best))
      : null;

  const absenceBuckets: MetricBucket[] = (
    ["sleeping_60", "sleeping_30", "cooling_14", "recent", "unknown"] as DormancyTier[]
  )
    .filter((k) => k !== "unknown" || absMap[k].count > 0)
    .map((k) => ({
      key: k,
      label: absMap[k].label,
      count: absMap[k].count,
      revenue: absMap[k].revenue,
      sharePct: pct1(absMap[k].count, totalReturned),
    }));

  const returnSpeedBuckets: MetricBucket[] = (
    ["day0", "day1_3", "day4_7", "day8plus"] as const
  ).map((k) => ({
    key: k,
    label: speedMap[k].label,
    count: speedMap[k].count,
    revenue: speedMap[k].revenue,
    sharePct: pct1(speedMap[k].count, speedCount),
  }));

  return {
    totalTargeted,
    totalSent,
    totalFailed,
    totalReplied,
    totalReturned,
    uniqueReturnedCount: uniquePhones.size,
    totalRevenue,
    totalReturnedVisits,
    awakenedCount,
    awakenedRevenue,
    paidReturnedCount,
    deliveryRate: pct1(totalSent, totalTargeted),
    replyRate: pct1(totalReplied, totalSent),
    avgConversion: pct1(totalReturned, conversionBase),
    avgCheckReturned: totalReturned > 0 ? Math.round(totalRevenue / totalReturned) : 0,
    revenuePerSent: conversionBase > 0 ? Math.round(totalRevenue / conversionBase) : 0,
    avgDaysAbsent: absentCount > 0 ? round1(absentSum / absentCount) : null,
    avgDaysToReturn: speedCount > 0 ? round1(speedSum / speedCount) : null,
    bestByRevenue,
    bestByConversion,
    absenceBuckets,
    returnSpeedBuckets,
    allReturnedRows,
  };
}

export function computeChannelStats(
  campaign: ComputedCampaign,
  deliveryMap?: Record<string, RecipientDeliveryInfo>
): ChannelAttributionStat[] {
  if (!deliveryMap) return [];
  const returnedByPhone = new Map<string, ReturnedGuestRow>();
  for (const row of campaign.returnedRows) {
    returnedByPhone.set(row.normPhone, row);
  }

  const byChannel = new Map<string, { sent: number; replied: number; returned: number; revenue: number }>();

  for (const [phone, info] of Object.entries(deliveryMap)) {
    if (info.status !== "SENT" && info.status !== "REPLIED") continue;
    const ch = formatChannelBadge(info.usedChannel);
    const entry = byChannel.get(ch) || { sent: 0, replied: 0, returned: 0, revenue: 0 };
    entry.sent++;
    if (info.status === "REPLIED") entry.replied++;
    const ret = returnedByPhone.get(phone);
    if (ret) {
      entry.returned++;
      entry.revenue += ret.deltaRevenue;
    }
    byChannel.set(ch, entry);
  }

  return Array.from(byChannel.entries())
    .map(([channel, s]) => ({
      channel,
      sent: s.sent,
      replied: s.replied,
      returned: s.returned,
      revenue: s.revenue,
      conversionRate: pct1(s.returned, s.sent),
    }))
    .sort((a, b) => b.revenue - a.revenue || b.returned - a.returned);
}
