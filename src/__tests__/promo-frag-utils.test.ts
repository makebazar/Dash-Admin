import { describe, it, expect } from "vitest";
import {
  getFragMatchRejectReason,
  isValidTournamentMatch,
  calculateMatchPoints,
} from "../lib/promo-frag-utils";

describe("promo-frag-utils anti-bot validation & scoring", () => {
  it("rejects CS2 bot/practice matches and 0:0 warmups", () => {
    // 13:0 bot farm (55/2)
    expect(
      isValidTournamentMatch({
        game: "CS2",
        map: "de_dust2",
        score: "13:0",
        kills: 55,
        deaths: 2,
        rounds_played: 13,
      })
    ).toBe(false);

    // 13:5 1v1+bots lobby (36/15 in 18 rounds, KPR = 2.0)
    expect(
      isValidTournamentMatch({
        game: "CS2",
        map: "de_dust2",
        score: "13:5",
        kills: 36,
        deaths: 15,
        rounds_played: 18,
      })
    ).toBe(false);

    // Short abandoned bot farm (4:0, 14/2, KPR = 3.5)
    expect(
      isValidTournamentMatch({
        game: "CS2",
        map: "de_dust2",
        score: "4:0",
        kills: 14,
        deaths: 2,
        rounds_played: 4,
      })
    ).toBe(false);

    // 0:0 warmup / DM
    expect(
      isValidTournamentMatch({
        game: "CS2",
        map: "de_inferno",
        score: "0:0",
        kills: 17,
        deaths: 7,
        rounds_played: 0,
      })
    ).toBe(false);

    // Abnormal Zeus farm
    expect(
      getFragMatchRejectReason({
        game: "CS2",
        map: "de_mirage",
        score: "13:10",
        kills: 20,
        deaths: 12,
        rounds_played: 23,
        events: [
          "[01:17:17] ⚡ Убийство с Zeus (Taser)! +3.00 руб.",
          "[01:18:17] ⚡ Убийство с Zeus (Taser)! +3.00 руб.",
          "[01:19:17] ⚡ Убийство с Zeus (Taser)! +3.00 руб.",
          "[01:20:17] ⚡ Убийство с Zeus (Taser)! +3.00 руб.",
        ],
      })
    ).toContain("Zeus");
  });

  it("allows legitimate CS2 competitive and Wingman matches", () => {
    expect(
      isValidTournamentMatch({
        game: "CS2",
        map: "de_anubis",
        score: "16:13",
        kills: 44,
        deaths: 22,
        rounds_played: 28,
      })
    ).toBe(true);

    expect(
      isValidTournamentMatch({
        game: "CS2",
        map: "de_dust2",
        score: "8:2",
        kills: 20,
        deaths: 4,
        rounds_played: 10,
      })
    ).toBe(true);
  });

  it("rejects Dota 2 custom/demo maps and impossible GPM, allows normal start map", () => {
    expect(
      isValidTournamentMatch({
        game: "Dota2",
        map: "camp",
        score: "0:33",
        kills: 0,
        deaths: 4,
        gpm: 897,
      })
    ).toBe(false);

    expect(
      isValidTournamentMatch({
        game: "Dota2",
        map: "hero_demo_frostivus",
        score: "197:9",
        kills: 28,
        deaths: 8,
        gpm: 32090,
      })
    ).toBe(false);

    expect(
      isValidTournamentMatch({
        game: "Dota2",
        map: "start",
        score: "45:25",
        kills: 14,
        deaths: 3,
        gpm: 1341,
      })
    ).toBe(true);
  });

  it("does not award Zeus bonus for Triple Kill lightning emoji", () => {
    const res = calculateMatchPoints({
      game: "CS2",
      kills: 3,
      deaths: 0,
      assists: 0,
      headshots: 0,
      events: [
        "[20:44:18] ⚡ Triple Kill! +2.00 руб. (В конце матча)",
        "[20:44:35] 🏆 Победа в матче CS2! +10.00 руб. (В конце матча)",
      ],
    });
    // 3 kills (3) + win (15) + triple kill (2) = 20 (NOT 23)
    expect(res.breakdown.specials).toBe(2);
    expect(res.points).toBe(20);

    const zeusRes = calculateMatchPoints({
      game: "CS2",
      kills: 1,
      deaths: 0,
      assists: 0,
      headshots: 0,
      events: [
        "[01:17:17] ⚡ Убийство с Zeus (Taser)! +3.00 руб. (В конце матча)",
        "[01:29:27] 🏆 Победа в матче CS2! +10.00 руб. (В конце матча)",
      ],
    });
    expect(zeusRes.breakdown.specials).toBe(3);
    expect(zeusRes.points).toBe(19);
  });
});
