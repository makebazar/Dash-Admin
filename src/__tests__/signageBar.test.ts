import { describe, expect, it } from "vitest";
import {
  buildBarFontFaceCss,
  createBarBlock,
  formatBarPrice,
  normalizeSignageBarConfig,
  resolveBarBlockItems,
  resolveBarFontFamily,
  type SignageBarProduct,
} from "@/lib/signage-bar";

const sampleProducts: SignageBarProduct[] = [
  {
    id: 1,
    name: "Red Bull 0.25",
    categoryId: 10,
    categoryName: "Напитки",
    sellingPrice: 250,
    totalStock: 12,
    stocksByWarehouse: { "1": 10, "2": 2 },
  },
  {
    id: 2,
    name: "Adrenaline Rush",
    categoryId: 10,
    categoryName: "Напитки",
    sellingPrice: 190,
    totalStock: 0,
    stocksByWarehouse: { "1": 0, "2": 0 },
  },
  {
    id: 3,
    name: "Cola 0.5",
    categoryId: 10,
    categoryName: "Напитки",
    sellingPrice: 150,
    totalStock: 3,
    stocksByWarehouse: { "1": 0, "2": 3 },
  },
  {
    id: 4,
    name: "Чипсы Lays",
    categoryId: 20,
    categoryName: "Снеки",
    sellingPrice: 180,
    totalStock: 8,
    stocksByWarehouse: { "1": 8 },
  },
];

describe("signage-bar helpers", () => {
  it("generates @font-face CSS and resolves custom font families", () => {
    const fonts = [
      { id: "abc-123", name: "Club Display", url: "https://cdn.test/club.woff2" },
    ];
    const css = buildBarFontFaceCss(fonts);
    expect(css).toContain("@font-face");
    expect(css).toContain("font-family: 'sb-font-abc123'");
    expect(css).toContain("format('woff2')");
    expect(resolveBarFontFamily("abc-123", fonts)).toBe("'sb-font-abc123', sans-serif");
    expect(resolveBarFontFamily("missing", fonts)).toContain("Inter");
  });

  it("filters by category, warehouse, and in-stock threshold", () => {
    const block = createBarBlock("category_list", {
      categoryId: 10,
      warehouseId: 1,
      onlyInStock: true,
      minStock: 1,
      outOfStockMode: "hide",
      sortBy: "price_asc",
    });

    const items = resolveBarBlockItems(block, sampleProducts);
    expect(items.map((i) => i.product.id)).toEqual([1]);
    expect(items[0].stock).toBe(10);
    expect(items[0].inStock).toBe(true);
  });

  it("keeps out-of-stock items dimmed when outOfStockMode is dim", () => {
    const block = createBarBlock("category_list", {
      categoryId: 10,
      warehouseId: null,
      onlyInStock: true,
      minStock: 1,
      outOfStockMode: "dim",
      sortBy: "price_desc",
    });

    const items = resolveBarBlockItems(block, sampleProducts);
    expect(items.map((i) => [i.product.id, i.inStock])).toEqual([
      [1, true],
      [2, false],
      [3, true],
    ]);
  });

  it("normalizes partial/empty config safely and formats prices", () => {
    const cfg = normalizeSignageBarConfig({ orientation: "portrait" });
    expect(cfg.orientation).toBe("portrait");
    expect(cfg.blocks.length).toBeGreaterThan(0);
    expect(formatBarPrice(1250, "₽")).toBe("1 250 ₽");
  });
});
