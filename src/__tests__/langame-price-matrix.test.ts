import { describe, it, expect } from "vitest";
import {
  calculateSessionQuote,
  getCurrentZoneSnapshot,
  parseWeekdaysFromNames,
  type LangamePriceMatrix,
} from "@/lib/langame-price-matrix";

const SAMPLE_MATRIX: LangamePriceMatrix = {
  fetchedAt: "2026-12-19T12:00:00.000Z",
  clubId: 1,
  dayGroups: [
    { id: 74, name: "Будние дни", weekdays: [1, 2, 3, 4] },
    { id: 75, name: "Пятница", weekdays: [5] },
    { id: 76, name: "Суббота", weekdays: [6] },
    { id: 73, name: "Воскресенье", weekdays: [0] },
  ],
  zones: [
    {
      id: 1,
      name: "Standard",
      pcCount: 20,
      tariffs: [
        {
          id: 10,
          name: "Базовый тариф",
          type: "basic",
          durationMinutes: 60,
          stopTime: null,
          useBonuses: true,
          slotsByDayGroup: {
            "74": [
              { from: "08:00", to: "17:00", price: 100 },
              { from: "17:00", to: "23:00", price: 140 },
              { from: "23:00", to: "08:00", price: 90 },
            ],
            "75": [
              { from: "08:00", to: "17:00", price: 110 },
              { from: "17:00", to: "00:00", price: 160 },
              { from: "00:00", to: "08:00", price: 100 },
            ],
            "76": [
              { from: "00:00", to: "08:00", price: 120 },
              { from: "08:00", to: "24:00", price: 170 },
            ],
          },
        },
        {
          id: 20,
          name: "Пакет 3 часа",
          type: "package",
          durationMinutes: 180,
          stopTime: null,
          useBonuses: true,
          slotsByDayGroup: {
            "74": [{ from: "00:00", to: "24:00", price: 270 }],
            "75": [{ from: "00:00", to: "24:00", price: 320 }],
          },
        },
        {
          id: 30,
          name: "10 часов ночь",
          type: "package",
          durationMinutes: 600,
          stopTime: "08:00",
          useBonuses: true,
          slotsByDayGroup: {
            "74": [{ from: "22:00", to: "08:00", price: 420 }],
          },
        },
      ],
    },
  ],
};

describe("langame-price-matrix", () => {
  it("parses Russian weekday names and group fallbacks", () => {
    expect(parseWeekdaysFromNames(["Понедельник", "Вторник", "Среда", "Четверг"])).toEqual([1, 2, 3, 4]);
    expect(parseWeekdaysFromNames([], "Пятница (перед выходными)")).toEqual([5]);
    expect(parseWeekdaysFromNames([], "Последний выходной")).toEqual([0]);
  });

  it("computes current zone snapshot and next price change", () => {
    // Tuesday 15:30 -> 100 RUB/h, next change at 17:00 -> 140 RUB/h
    const snap = getCurrentZoneSnapshot(SAMPLE_MATRIX, 1, 2, 15 * 60 + 30);
    expect(snap).not.toBeNull();
    expect(snap!.currentHourlyPrice).toBe(100);
    expect(snap!.nextChange).toEqual({ at: "17:00", price: 140 });
    expect(snap!.packages.length).toBe(2);
    const pack3 = snap!.packages.find((p) => p.id === 20);
    const night = snap!.packages.find((p) => p.id === 30);
    expect(pack3?.availableNow).toBe(true);
    expect(night?.availableNow).toBe(false);
  });

  it("calculates exact hourly cost across slot boundary and recommends cheaper package + extra hour", () => {
    // Tuesday 15:00 for 4 hours (2h @ 100 + 2h @ 140 = 480 RUB/PC) for 2 PCs = 960 RUB
    // Package 3h (270 RUB) + 1h @ 140 (18:00-19:00) = 410 RUB/PC -> 820 RUB for 2 PCs (saves 140 RUB)
    const quote = calculateSessionQuote(SAMPLE_MATRIX, {
      zoneId: 1,
      pcCount: 2,
      weekday: 2,
      startMinutes: 15 * 60,
      durationMinutes: 240,
    });
    expect(quote).not.toBeNull();
    expect(quote!.hourlyPerPc).toBe(480);
    expect(quote!.hourlyAllPcs).toBe(960);
    expect(quote!.segments).toHaveLength(2);
    expect(quote!.bestPackage?.tariffId).toBe(20);
    expect(quote!.bestPackage?.totalPerPc).toBe(410);
    expect(quote!.bestPackage?.totalAllPcs).toBe(820);
    expect(quote!.bestPackage?.savingsAllPcs).toBe(140);
  });

  it("handles midnight rollover into next weekday tariff", () => {
    // Friday 23:00 for 3 hours: 1h Friday (160) + 2h Saturday 00:00-02:00 (2 * 120 = 240) = 400 RUB
    const quote = calculateSessionQuote(SAMPLE_MATRIX, {
      zoneId: 1,
      pcCount: 1,
      weekday: 5,
      startMinutes: 23 * 60,
      durationMinutes: 180,
    });
    expect(quote!.hourlyPerPc).toBe(400);
    expect(quote!.segments).toHaveLength(2);
  });

  it("respects night package stopTime (08:00) when calculating overnight quote", () => {
    // Tuesday 22:00 for 10 hours: 1h @ 140 + 9h @ 90 = 950 RUB vs Night package = 420 RUB
    const quote = calculateSessionQuote(SAMPLE_MATRIX, {
      zoneId: 1,
      pcCount: 1,
      weekday: 2,
      startMinutes: 22 * 60,
      durationMinutes: 600,
    });
    expect(quote!.hourlyPerPc).toBe(950);
    expect(quote!.bestPackage?.tariffId).toBe(30);
    expect(quote!.bestPackage?.totalPerPc).toBe(420);
    expect(quote!.bestPackage?.savingsPerPc).toBe(530);
  });
});
