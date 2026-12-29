import { describe, it, expect } from "vitest";
import {
  extractSlangSectionFromKb,
  generateHeuristicSlangForZones,
  parseSlangBlock,
  SLANG_SECTION_MARKER,
  upsertSlangBlockInKb,
} from "@/lib/ai-slang";

describe("ai-slang dictionary", () => {
  it("round-trips slang mappings and local rules cleanly", () => {
    const cfg = {
      mappings: [
        {
          target: "VIP TV 3",
          synonyms: "випка, 3 випка, плойка вип",
          note: 'Отдельная комната, ТВ 75", до 6 человек',
        },
        {
          target: "Bootcamp Pro",
          synonyms: "буткемп, прошка",
          note: "",
        },
      ],
      rules: [
        "Если гость говорит 3-я комната — это BootCamp Ultra, а не VIP TV 3",
        "Бонусами можно оплачивать и ПК, и PS",
      ],
    };

    const kbWithLangame = [
      "=== О КЛУБЕ ===\nColizeum Arena",
      "<!-- LANGAME_AUTO_SYNC_START -->\n## Прайс\n- VIP TV 3: 390 ₽\n<!-- LANGAME_AUTO_SYNC_END -->",
    ].join("\n\n");

    const updated = upsertSlangBlockInKb(kbWithLangame, cfg);
    expect(updated).toContain(SLANG_SECTION_MARKER);
    expect(updated).toContain("<!-- LANGAME_AUTO_SYNC_START -->");
    expect(updated).toContain("=== О КЛУБЕ ===");

    const parsed = parseSlangBlock(extractSlangSectionFromKb(updated));
    expect(parsed).toEqual(cfg);

    // Updating slang block again preserves LANGAME block and does not duplicate marker
    const updated2 = upsertSlangBlockInKb(updated, {
      mappings: [cfg.mappings[0]],
      rules: [cfg.rules[0]],
    });
    expect(updated2.split(SLANG_SECTION_MARKER).length).toBe(2);
    expect(updated2).toContain("<!-- LANGAME_AUTO_SYNC_START -->");
  });

  it("generates Russian gaming slang suggestions for common PC club zones", () => {
    const suggestions = generateHeuristicSlangForZones([
      "VIP TV 3",
      "Bootcamp Pro",
      "Standard+",
    ]);
    expect(suggestions.length).toBe(3);
    expect(suggestions[0].target).toBe("VIP TV 3");
    expect(suggestions[0].synonyms).toContain("плойка");
    expect(suggestions[1].synonyms).toContain("буткемп");
    expect(suggestions[2].synonyms).toContain("стандарт");
  });
});
