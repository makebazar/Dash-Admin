import { describe, it, expect } from "vitest";
import {
  validateLangameMcpUrl,
  mergeLangameAutoSyncBlock,
} from "@/lib/langame-mcp";
import { formatClubProfileNote } from "@/lib/guest-crm-note";

describe("langame-mcp helpers", () => {
  it("validates MCP URL requires https", () => {
    expect(() => validateLangameMcpUrl("")).toThrow();
    expect(() => validateLangameMcpUrl("http://188-0.cls.expert/master_api/mcp")).toThrow();
    expect(() => validateLangameMcpUrl("not-a-url")).toThrow();
    expect(validateLangameMcpUrl("https://188-0.cls.expert/master_api/mcp")).toBe(
      "https://188-0.cls.expert/master_api/mcp"
    );
  });

  it("merges LANGAME auto-sync block without overwriting manual AI knowledge base notes", () => {
    const manualBefore = "Правило клуба: вход строго 18+ после 22:00.";
    const v1 = mergeLangameAutoSyncBlock(manualBefore, "Тариф 1: 100 ₽");
    expect(v1).toContain(manualBefore);
    expect(v1).toContain("Тариф 1: 100 ₽");

    const withFooter = `${v1}\n\nДоп. заметка: скидка именинникам 20%.`;
    const v2 = mergeLangameAutoSyncBlock(withFooter, "Тариф 1: 120 ₽");
    expect(v2).toContain(manualBefore);
    expect(v2).toContain("Доп. заметка: скидка именинникам 20%.");
    expect(v2).toContain("Тариф 1: 120 ₽");
    expect(v2).not.toContain("Тариф 1: 100 ₽");
  });

  it("includes active booking and no-show count in guest CRM note", () => {
    const noteWithBooking = formatClubProfileNote({
      status: "active",
      balance: 300,
      activeBooking: {
        pc: "PC32",
        zone: "VIP",
        dateStart: "18.12.2026 22:00",
        dateStop: "19.12.2026 00:00",
        status: "created",
      },
    });
    expect(noteWithBooking).toContain("Активная бронь: PC32 [VIP], 18.12.2026 22:00–19.12.2026 00:00");

    const noteWithNoShow = formatClubProfileNote({
      status: "cooling",
      noShowCount: 2,
    });
    expect(noteWithNoShow).toContain("Неявки по броням: 2");
  });
});
