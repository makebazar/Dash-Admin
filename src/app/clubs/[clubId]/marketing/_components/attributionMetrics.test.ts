import { describe, expect, it } from "vitest";
import {
  buildGuestStory,
  computeCampaignAttributions,
  computeChannelStats,
  computeOverallSummary,
  formatAbsenceDuration,
  formatPhoneRu,
  pluralDaysRu,
} from "./attributionMetrics";
import type { ClientProfile } from "./segmentation";
import type { MarketingCampaignRecord } from "./types";

function makeProfile(overrides: Partial<ClientProfile> = {}): ClientProfile {
  return {
    name: "Алексей",
    phone: "9991234567",
    email: "",
    gender: "M",
    age: 24,
    group: "",
    balance: 500,
    totalSpent: 10000,
    txCount: 5,
    avgTx: 2000,
    bonusBalance: 0,
    bonusAccrued: 0,
    bonusSpent: 0,
    bonusGivenRatio: 0,
    cashShare: 100,
    valueCategory: "loyal",
    lastAuth: new Date("2026-05-12T18:00:00Z"),
    regDate: new Date("2025-01-01T10:00:00Z"),
    daysSince: 2,
    status: "active",
    isWhale: false,
    visits: 12,
    favoriteZone: "VIP",
    favoriteSeat: "PC-14",
    ...overrides,
  };
}

describe("attributionMetrics", () => {
  it("computes absence duration, return speed, delta revenue, and story", () => {
    const campaign: MarketingCampaignRecord = {
      id: "camp-1",
      name: "Возврат спящих VIP",
      channel: "messenger",
      segmentLabel: "Спящие 30+ дн.",
      targetPhones: ["9991234567", "9990000001"],
      baselineMap: {
        "9991234567": {
          spent: 7200,
          visits: 10,
          lastAuth: "2026-03-20T12:00:00Z", // 51 days before May 10
        },
        "9990000001": {
          spent: 5000,
          visits: 4,
          lastAuth: "2026-04-01T12:00:00Z",
        },
      },
      sentCount: 2,
      repliedCount: 1,
      createdAt: "2026-05-10T12:00:00Z",
    };

    const profileMap = new Map<string, ClientProfile>([
      ["9991234567", makeProfile({ totalSpent: 10000, visits: 12, lastAuth: new Date("2026-05-12T18:00:00Z") })],
      ["9990000001", makeProfile({ phone: "9990000001", totalSpent: 5000, visits: 4, lastAuth: new Date("2026-04-01T12:00:00Z") })],
    ]);

    const delivery = {
      "camp-1": {
        "9991234567": {
          status: "REPLIED",
          usedChannel: "TELEGRAM",
          sentAt: "2026-05-10T12:00:00Z",
          error: null,
        },
        "9990000001": {
          status: "SENT",
          usedChannel: "WHATSAPP",
          sentAt: "2026-05-10T12:05:00Z",
          error: null,
        },
      },
    };

    const computed = computeCampaignAttributions([campaign], profileMap, "2026-01-01", delivery);
    expect(computed).toHaveLength(1);
    const c = computed[0];
    expect(c.returnedCount).toBe(1);
    expect(c.returnedRevenue).toBe(2800);
    expect(c.returnedVisits).toBe(2);
    expect(c.awakenedCount).toBe(1);
    expect(c.awakenedRevenue).toBe(2800);
    expect(c.conversionRate).toBe(50);
    expect(c.avgCheckReturned).toBe(2800);
    expect(c.revenuePerSent).toBe(1400);

    const row = c.returnedRows[0];
    expect(row.daysAbsentBefore).toBe(51);
    expect(row.daysToReturn).toBe(2);
    expect(row.dormancyTier).toBe("sleeping_30");
    expect(row.repliedInChat).toBe(true);
    expect(row.usedChannel).toBe("TELEGRAM");

    const story = buildGuestStory(row);
    expect(story).toContain("Не был 51 день");
    expect(story).toContain("Возврат спящих VIP");
    expect(story).toContain("(TG)");
    expect(story).toContain("через 2 дня");
    expect(story).toContain("+2");

    const summary = computeOverallSummary(computed);
    expect(summary.uniqueReturnedCount).toBe(1);
    expect(summary.awakenedCount).toBe(1);
    expect(summary.absenceBuckets.find((b) => b.key === "sleeping_30")?.count).toBe(1);
    expect(summary.returnSpeedBuckets.find((b) => b.key === "day1_3")?.count).toBe(1);

    const channels = computeChannelStats(c, delivery["camp-1"]);
    expect(channels.find((ch) => ch.channel === "TG")?.returned).toBe(1);
    expect(channels.find((ch) => ch.channel === "WA")?.returned).toBe(0);
  });

  it("formats Russian days, absence durations, and phone numbers cleanly", () => {
    expect(pluralDaysRu(1)).toBe("1 день");
    expect(pluralDaysRu(2)).toBe("2 дня");
    expect(pluralDaysRu(5)).toBe("5 дней");
    expect(pluralDaysRu(21)).toBe("21 день");
    expect(formatAbsenceDuration(75)).toBe("2 мес. 15 дн.");
    expect(formatPhoneRu("89991234567")).toBe("+7 (999) 123-45-67");
  });
});
