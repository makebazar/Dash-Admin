import { describe, it, expect } from "vitest";
import { convertLangameSchemaToSeats, normalizeLayout } from "@/lib/club-map";

describe("club-map", () => {
  it("converts LANGAME tablet seats with deduplicated UUIDs and zone/workstation matching", () => {
    const schema = {
      item: {
        data: [
          {
            UUID: "1EA7CD7B-518A-9EB2-5A0D-FC3497E5D043",
            text: "STANDART\u2800 9",
            display: "tablet",
            scheme_type: "seat",
            x: 10,
            y: 10,
            width: 3,
            height: 2,
          },
          {
            UUID: "1EA7CD7B-518A-9EB2-5A0D-FC3497E5D043",
            text: "STANDART 9",
            display: "mobile",
            scheme_type: "seat",
            x: 2,
            y: 2,
            width: 2,
            height: 2,
          },
          {
            UUID: "90D7E713-EE29-F759-5DB1-FC3497E54B0F",
            text: "B PRO 34",
            display: "tablet",
            scheme_type: "seat",
            x: 20,
            y: 14,
            width: 3,
            height: 2,
          },
          { scheme_type: "scheme_config", max_width: 980 },
        ],
      },
    };

    const seats = convertLangameSchemaToSeats(
      schema,
      [{ UUID: "1EA7CD7B-518A-9EB2-5A0D-FC3497E5D043", name: "PC09" }],
      new Map([["1EA7CD7B-518A-9EB2-5A0D-FC3497E5D043", "Standard"]]),
      [{ id: "ws-9", name: "PC-09", zone: "Стандарт" }]
    );

    expect(seats).toHaveLength(2);
    expect(seats[0].label).toBe("STANDART 9");
    expect(seats[0].zone).toBe("Standard");
    expect(seats[0].workstationId).toBe("ws-9");
    expect(seats[0].langameUuid).toBe("1EA7CD7B-518A-9EB2-5A0D-FC3497E5D043");
    expect(seats[1].x).toBeGreaterThan(seats[0].x);
    expect(seats[1].y).toBeGreaterThan(seats[0].y);
  });

  it("normalizes empty or partial layout safely", () => {
    const l = normalizeLayout(null);
    expect(l.canvasWidth).toBe(1000);
    expect(l.seats).toEqual([]);
    expect(l.elements).toEqual([]);
  });
});
