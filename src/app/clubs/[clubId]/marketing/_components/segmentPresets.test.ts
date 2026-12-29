import { describe, it, expect } from "vitest";
import { matchesCustomPreset, summarizePresetRules } from "./segmentPresets";
import type { ClientProfile } from "./segmentation";

function makeProfile(overrides: Partial<ClientProfile> = {}): ClientProfile {
  return {
    name: "Иван",
    phone: "9963058814",
    email: "",
    gender: "М",
    age: 22,
    group: "Постоянные",
    balance: 250,
    totalSpent: 6500,
    txCount: 10,
    avgTx: 650,
    bonusBalance: 150,
    bonusAccrued: 400,
    bonusSpent: 250,
    bonusGivenRatio: 6,
    cashShare: 94,
    valueCategory: "loyal",
    lastAuth: new Date(),
    regDate: new Date(),
    daysSince: 20,
    status: "cooling",
    isWhale: false,
    visits: 8,
    playedHours: 24,
    spentShop: 300,
    favoriteZone: "Bootcamp Pro",
    preferredTime: "night",
    dayPattern: "weekend",
    favoriteDay: "Суббота",
    gamerPersona: "night_owl",
    noShowCount: 0,
    ...overrides,
  };
}

describe("segmentPresets", () => {
  it("matches combined include/exclude categories, ranges, zones, bar, and messenger", () => {
    const guest = makeProfile();
    expect(
      matchesCustomPreset(
        guest,
        {
          statuses: ["cooling", "churned"],
          excludeValueCategories: ["diamond", "bonus_heavy"],
          zones: ["Bootcamp Pro", "VIP"],
          daysMin: 14,
          daysMax: 45,
          spentMin: 5000,
          hasBarSpend: true,
          ageMin: 18,
          gender: "male",
          messengerFilter: "tg",
        },
        { hasTelegram: true, hasWhatsApp: false, hasMax: false }
      )
    ).toBe(true);

    // Excluded by anti-filter when VIP
    const vip = makeProfile({ isWhale: true, valueCategory: "diamond" });
    expect(
      matchesCustomPreset(vip, { excludeValueCategories: ["diamond"] })
    ).toBe(false);

    // Fails when messenger doesn't match
    expect(
      matchesCustomPreset(
        guest,
        { messengerFilter: "wa" },
        { hasTelegram: true, hasWhatsApp: false, hasMax: false }
      )
    ).toBe(false);
  });

  it("summarizes preset rules into a concise Russian subtitle", () => {
    const summary = summarizePresetRules({
      daysMin: 14,
      daysMax: 45,
      excludeValueCategories: ["diamond"],
      zones: ["Bootcamp Pro"],
      spentMin: 3000,
    });
    expect(summary).toContain("14–45 дн.");
    expect(summary).toContain("кроме VIP");
    expect(summary).toContain("Bootcamp Pro");
    expect(summary).toContain("LTV ≥3000 ₽");
  });
});
