export type SignageBarFont = {
  id: string;
  name: string;
  url: string;
  format?: string;
};

export type SignageBarBlockType = "category_list" | "product_price" | "text";

export type SignageBarBlock = {
  id: string;
  type: SignageBarBlockType;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  fontId: string;
  fontSize: number;
  fontWeight: string;
  color: string;
  priceColor: string;
  align: "left" | "center" | "right";
  uppercase: boolean;
  letterSpacing: number;
  lineHeight: number;
  textShadow: boolean;
  backdropColor: string;
  backdropOpacity: number;
  backdropRadius: number;
  padding: number;
  // category_list binding
  warehouseId: number | null;
  categoryId: number | null;
  onlyInStock: boolean;
  minStock: number;
  outOfStockMode: "hide" | "dim";
  sortBy: "name" | "price_asc" | "price_desc";
  maxItems: number;
  showHeader: boolean;
  headerText: string;
  headerColor: string;
  headerFontSize: number;
  showDots: boolean;
  currency: string;
  rowGap: number;
  // product_price binding
  productId: number | null;
  displayMode: "name_and_price" | "price_only" | "name_only";
  // static text
  text: string;
};

export type SignageBarConfig = {
  version: 1;
  orientation: "landscape" | "portrait";
  backgroundColor: string;
  backgroundImageUrl: string | null;
  backgroundFit: "cover" | "contain";
  fonts: SignageBarFont[];
  blocks: SignageBarBlock[];
};

export type SignageBarWarehouse = {
  id: number;
  name: string;
  isDefault: boolean;
};

export type SignageBarCategory = {
  id: number;
  name: string;
};

export type SignageBarProduct = {
  id: number;
  name: string;
  categoryId: number | null;
  categoryName: string | null;
  sellingPrice: number;
  totalStock: number;
  stocksByWarehouse: Record<string, number>;
};

export type SignageBarCatalog = {
  warehouses: SignageBarWarehouse[];
  categories: SignageBarCategory[];
  products: SignageBarProduct[];
};

export type ResolvedBarListItem = {
  product: SignageBarProduct;
  stock: number;
  inStock: boolean;
};

export const BAR_BUILTIN_FONTS: { id: string; name: string; family: string }[] = [
  { id: "builtin-sans", name: "Системный (Sans)", family: "Inter, system-ui, -apple-system, sans-serif" },
  { id: "builtin-arial", name: "Arial / Helvetica", family: "Arial, Helvetica, sans-serif" },
  { id: "builtin-verdana", name: "Verdana", family: "Verdana, Geneva, sans-serif" },
  { id: "builtin-trebuchet", name: "Trebuchet MS", family: "'Trebuchet MS', Helvetica, sans-serif" },
  { id: "builtin-georgia", name: "Georgia (с засечками)", family: "Georgia, 'Times New Roman', serif" },
  { id: "builtin-mono", name: "Monospace", family: "ui-monospace, SFMono-Regular, Menlo, monospace" },
];

export const BAR_QUICK_COLORS = [
  "#FFFFFF",
  "#F8FAFC",
  "#FACC15",
  "#FB923C",
  "#34D399",
  "#38BDF8",
  "#A78BFA",
  "#F43F5E",
  "#0F172A",
  "#000000",
];

export const BAR_QUICK_CURRENCIES = ["₽", "р.", "RUB", "₸", "BYN", "$", "€"];

export const BAR_FONT_WEIGHTS = [
  { value: "400", label: "Обычный (400)" },
  { value: "500", label: "Средний (500)" },
  { value: "600", label: "Полужирный (600)" },
  { value: "700", label: "Жирный (700)" },
  { value: "800", label: "Очень жирный (800)" },
  { value: "900", label: "Максимум (900)" },
];

export function getBarCanvasDimensions(orientation: "landscape" | "portrait") {
  return orientation === "portrait"
    ? { width: 1080, height: 1920 }
    : { width: 1920, height: 1080 };
}

export function getBarFontFormatHint(urlOrName: string): string | undefined {
  const lower = urlOrName.toLowerCase().split("?")[0];
  if (lower.endsWith(".woff2")) return "woff2";
  if (lower.endsWith(".woff")) return "woff";
  if (lower.endsWith(".otf")) return "opentype";
  if (lower.endsWith(".ttf")) return "truetype";
  return undefined;
}

export function getBarCustomFontFamily(font: SignageBarFont): string {
  return `sb-font-${font.id.replace(/[^a-z0-9]/gi, "")}`;
}

export function buildBarFontFaceCss(fonts: SignageBarFont[] = []): string {
  const rules: string[] = [];
  const seen = new Set<string>();

  for (const font of fonts) {
    if (!font.url) continue;
    const family = getBarCustomFontFamily(font);
    if (seen.has(family)) continue;
    seen.add(family);
    const fmt = font.format || getBarFontFormatHint(font.url);
    const formatClause = fmt ? ` format('${fmt}')` : "";
    rules.push(
      `@font-face { font-family: '${family}'; src: url('${font.url}')${formatClause}; font-display: swap; }`,
    );
  }

  return rules.join("\n");
}

export function resolveBarFontFamily(
  fontId: string | undefined,
  fonts: SignageBarFont[] = [],
): string {
  if (fontId) {
    const custom = fonts.find((f) => f.id === fontId);
    if (custom) return `'${getBarCustomFontFamily(custom)}', sans-serif`;
    const builtin = BAR_BUILTIN_FONTS.find((f) => f.id === fontId);
    if (builtin) return builtin.family;
  }
  return BAR_BUILTIN_FONTS[0].family;
}

export function normalizeBarHex(value: string, fallback = "#FFFFFF"): string {
  const trimmed = String(value || "").trim();
  if (!trimmed) return fallback;
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  if (/^#[0-9a-fA-F]{6}$/.test(withHash)) return withHash.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(withHash)) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

export function isValidBarHex(value: string): boolean {
  const trimmed = String(value || "").trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(withHash);
}

export function hexToRgba(hex: string, opacityPercent: number): string {
  const clean = normalizeBarHex(hex, "#000000").slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const a = Math.max(0, Math.min(100, opacityPercent)) / 100;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function createBarBlock(
  type: SignageBarBlockType,
  overrides: Partial<SignageBarBlock> = {},
): SignageBarBlock {
  const id = overrides.id || `blk_${Math.random().toString(36).slice(2, 10)}`;

  if (type === "category_list") {
    return {
      id,
      type: "category_list",
      label: "Список со склада",
      x: 120,
      y: 220,
      w: 760,
      h: 680,
      zIndex: 10,
      fontId: "builtin-sans",
      fontSize: 34,
      fontWeight: "600",
      color: "#FFFFFF",
      priceColor: "#FACC15",
      align: "left",
      uppercase: false,
      letterSpacing: 0,
      lineHeight: 1.35,
      textShadow: true,
      backdropColor: "#0F172A",
      backdropOpacity: 55,
      backdropRadius: 24,
      padding: 28,
      warehouseId: null,
      categoryId: null,
      onlyInStock: true,
      minStock: 1,
      outOfStockMode: "hide",
      sortBy: "name",
      maxItems: 10,
      showHeader: true,
      headerText: "НАПИТКИ",
      headerColor: "#FACC15",
      headerFontSize: 44,
      showDots: true,
      currency: "₽",
      rowGap: 14,
      productId: null,
      displayMode: "name_and_price",
      text: "",
      ...overrides,
    };
  }

  if (type === "product_price") {
    return {
      id,
      type: "product_price",
      label: "Цена товара",
      x: 120,
      y: 120,
      w: 420,
      h: 110,
      zIndex: 15,
      fontId: "builtin-sans",
      fontSize: 48,
      fontWeight: "800",
      color: "#FFFFFF",
      priceColor: "#FACC15",
      align: "center",
      uppercase: false,
      letterSpacing: 0,
      lineHeight: 1.15,
      textShadow: true,
      backdropColor: "#0F172A",
      backdropOpacity: 0,
      backdropRadius: 18,
      padding: 16,
      warehouseId: null,
      categoryId: null,
      onlyInStock: true,
      minStock: 1,
      outOfStockMode: "hide",
      sortBy: "name",
      maxItems: 1,
      showHeader: false,
      headerText: "",
      headerColor: "#FACC15",
      headerFontSize: 36,
      showDots: false,
      currency: "₽",
      rowGap: 8,
      productId: null,
      displayMode: "price_only",
      text: "",
      ...overrides,
    };
  }

  return {
    id,
    type: "text",
    label: "Текст",
    x: 120,
    y: 80,
    w: 720,
    h: 110,
    zIndex: 20,
    fontId: "builtin-sans",
    fontSize: 64,
    fontWeight: "800",
    color: "#FFFFFF",
    priceColor: "#FACC15",
    align: "left",
    uppercase: true,
    letterSpacing: 2,
    lineHeight: 1.15,
    textShadow: true,
    backdropColor: "#0F172A",
    backdropOpacity: 0,
    backdropRadius: 16,
    padding: 12,
    warehouseId: null,
    categoryId: null,
    onlyInStock: false,
    minStock: 1,
    outOfStockMode: "hide",
    sortBy: "name",
    maxItems: 10,
    showHeader: false,
    headerText: "",
    headerColor: "#FACC15",
    headerFontSize: 36,
    showDots: false,
    currency: "₽",
    rowGap: 8,
    productId: null,
    displayMode: "name_and_price",
    text: "МЕНЮ БАРА",
    ...overrides,
  };
}

export function createDefaultSignageBarConfig(
  orientation: "landscape" | "portrait" = "landscape",
): SignageBarConfig {
  const isPortrait = orientation === "portrait";
  return {
    version: 1,
    orientation,
    backgroundColor: "#090D16",
    backgroundImageUrl: null,
    backgroundFit: "cover",
    fonts: [],
    blocks: [
      createBarBlock("text", {
        id: "blk_title",
        label: "Заголовок",
        x: isPortrait ? 80 : 100,
        y: isPortrait ? 80 : 64,
        w: isPortrait ? 920 : 900,
        h: 110,
        text: "МЕНЮ БАРА",
        fontSize: isPortrait ? 72 : 68,
      }),
      createBarBlock("category_list", {
        id: "blk_list_1",
        label: "Позиции в наличии",
        x: isPortrait ? 80 : 100,
        y: isPortrait ? 240 : 210,
        w: isPortrait ? 920 : 820,
        h: isPortrait ? 1520 : 780,
        headerText: "В НАЛИЧИИ",
        maxItems: isPortrait ? 16 : 10,
      }),
    ],
  };
}

export function normalizeSignageBarConfig(raw: unknown): SignageBarConfig {
  const source = raw && typeof raw === "object" ? (raw as Record<string, any>) : {};
  const orientation: "landscape" | "portrait" =
    source.orientation === "portrait" ? "portrait" : "landscape";
  const fallback = createDefaultSignageBarConfig(orientation);

  const fonts: SignageBarFont[] = Array.isArray(source.fonts)
    ? source.fonts
        .filter((f: any) => f && typeof f.url === "string" && f.url.trim())
        .map((f: any) => ({
          id: String(f.id || `font_${Math.random().toString(36).slice(2, 8)}`),
          name: String(f.name || "Шрифт"),
          url: String(f.url),
          format: typeof f.format === "string" ? f.format : getBarFontFormatHint(String(f.url)),
        }))
    : [];

  const blocks: SignageBarBlock[] = Array.isArray(source.blocks)
    ? source.blocks
        .filter((b: any) => b && typeof b === "object")
        .map((b: any, idx: number) => {
          const type: SignageBarBlockType =
            b.type === "product_price" || b.type === "text" ? b.type : "category_list";
          const base = createBarBlock(type, { id: String(b.id || `blk_${idx}`) });
          return {
            ...base,
            label: typeof b.label === "string" ? b.label : base.label,
            x: Number.isFinite(Number(b.x)) ? Number(b.x) : base.x,
            y: Number.isFinite(Number(b.y)) ? Number(b.y) : base.y,
            w: Math.max(80, Number.isFinite(Number(b.w)) ? Number(b.w) : base.w),
            h: Math.max(40, Number.isFinite(Number(b.h)) ? Number(b.h) : base.h),
            zIndex: Number.isFinite(Number(b.zIndex)) ? Number(b.zIndex) : idx + 1,
            fontId: typeof b.fontId === "string" ? b.fontId : base.fontId,
            fontSize: Math.max(10, Math.min(240, Number(b.fontSize) || base.fontSize)),
            fontWeight: typeof b.fontWeight === "string" ? b.fontWeight : base.fontWeight,
            color: normalizeBarHex(b.color, base.color),
            priceColor: normalizeBarHex(b.priceColor, base.priceColor),
            align: b.align === "center" || b.align === "right" ? b.align : "left",
            uppercase: Boolean(b.uppercase),
            letterSpacing: Number.isFinite(Number(b.letterSpacing)) ? Number(b.letterSpacing) : base.letterSpacing,
            lineHeight: Number.isFinite(Number(b.lineHeight)) && Number(b.lineHeight) > 0.5 ? Number(b.lineHeight) : base.lineHeight,
            textShadow: b.textShadow !== false,
            backdropColor: typeof b.backdropColor === "string" ? b.backdropColor : base.backdropColor,
            backdropOpacity: Math.max(0, Math.min(100, Number.isFinite(Number(b.backdropOpacity)) ? Number(b.backdropOpacity) : base.backdropOpacity)),
            backdropRadius: Math.max(0, Number.isFinite(Number(b.backdropRadius)) ? Number(b.backdropRadius) : base.backdropRadius),
            padding: Math.max(0, Number.isFinite(Number(b.padding)) ? Number(b.padding) : base.padding),
            warehouseId: b.warehouseId != null && Number.isFinite(Number(b.warehouseId)) ? Number(b.warehouseId) : null,
            categoryId: b.categoryId != null && Number.isFinite(Number(b.categoryId)) ? Number(b.categoryId) : null,
            onlyInStock: b.onlyInStock !== false,
            minStock: Math.max(0, Number.isFinite(Number(b.minStock)) ? Number(b.minStock) : 1),
            outOfStockMode: b.outOfStockMode === "dim" ? "dim" : "hide",
            sortBy: b.sortBy === "price_asc" || b.sortBy === "price_desc" ? b.sortBy : "name",
            maxItems: Math.max(1, Math.min(60, Number(b.maxItems) || base.maxItems)),
            showHeader: Boolean(b.showHeader),
            headerText: typeof b.headerText === "string" ? b.headerText : base.headerText,
            headerColor: normalizeBarHex(b.headerColor, base.headerColor),
            headerFontSize: Math.max(12, Math.min(200, Number(b.headerFontSize) || base.headerFontSize)),
            showDots: b.showDots !== false,
            currency: typeof b.currency === "string" ? b.currency : base.currency,
            rowGap: Math.max(0, Number.isFinite(Number(b.rowGap)) ? Number(b.rowGap) : base.rowGap),
            productId: b.productId != null && Number.isFinite(Number(b.productId)) ? Number(b.productId) : null,
            displayMode:
              b.displayMode === "price_only" || b.displayMode === "name_only"
                ? b.displayMode
                : "name_and_price",
            text: typeof b.text === "string" ? b.text : base.text,
          };
        })
    : fallback.blocks;

  return {
    version: 1,
    orientation,
    backgroundColor: normalizeBarHex(source.backgroundColor, fallback.backgroundColor),
    backgroundImageUrl:
      typeof source.backgroundImageUrl === "string" && source.backgroundImageUrl.trim()
        ? source.backgroundImageUrl.trim()
        : null,
    backgroundFit: source.backgroundFit === "contain" ? "contain" : "cover",
    fonts,
    blocks,
  };
}

export function getProductStockForWarehouse(
  product: SignageBarProduct,
  warehouseId: number | null,
): number {
  if (warehouseId === null) {
    return Number(product.totalStock) || 0;
  }
  return Number(product.stocksByWarehouse?.[String(warehouseId)]) || 0;
}

export function resolveBarBlockItems(
  block: SignageBarBlock,
  products: SignageBarProduct[],
): ResolvedBarListItem[] {
  const minThreshold = Math.max(1, block.minStock || 1);

  const filtered = products
    .filter((product) => {
      if (block.categoryId !== null && product.categoryId !== block.categoryId) {
        return false;
      }
      return true;
    })
    .map((product) => {
      const stock = getProductStockForWarehouse(product, block.warehouseId);
      const inStock = stock >= minThreshold;
      return { product, stock, inStock };
    })
    .filter((item) => {
      if (!block.onlyInStock) return true;
      if (block.outOfStockMode === "dim") return true;
      return item.inStock;
    });

  filtered.sort((a, b) => {
    if (block.sortBy === "price_asc") {
      return a.product.sellingPrice - b.product.sellingPrice || a.product.name.localeCompare(b.product.name, "ru");
    }
    if (block.sortBy === "price_desc") {
      return b.product.sellingPrice - a.product.sellingPrice || a.product.name.localeCompare(b.product.name, "ru");
    }
    return a.product.name.localeCompare(b.product.name, "ru");
  });

  return filtered.slice(0, Math.max(1, block.maxItems || 10));
}

export function formatBarPrice(price: number, currency: string): string {
  const rounded = Number.isInteger(price) ? String(price) : price.toFixed(0);
  const spaced = rounded.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return currency ? `${spaced} ${currency}` : spaced;
}
