import type {
  PriceTagElement,
  PriceTagFont,
  PriceTagSettings,
  PriceTagTemplate,
  Product,
} from "../types";

export const A4_PORTRAIT_MM = { width: 210, height: 297 } as const;
export const A4_LANDSCAPE_MM = { width: 297, height: 210 } as const;

export const BUILTIN_FONTS: { id: string; name: string; family: string }[] = [
  { id: "builtin-sans", name: "Системный (Sans)", family: "Inter, system-ui, -apple-system, sans-serif" },
  { id: "builtin-arial", name: "Arial / Helvetica", family: "Arial, Helvetica, sans-serif" },
  { id: "builtin-verdana", name: "Verdana", family: "Verdana, Geneva, sans-serif" },
  { id: "builtin-trebuchet", name: "Trebuchet MS", family: "'Trebuchet MS', Helvetica, sans-serif" },
  { id: "builtin-georgia", name: "Georgia (с засечками)", family: "Georgia, 'Times New Roman', serif" },
  { id: "builtin-mono", name: "Monospace", family: "ui-monospace, SFMono-Regular, Menlo, monospace" },
];

export const TAG_SIZE_PRESETS: { label: string; width_mm: number; height_mm: number }[] = [
  { label: "58 × 40 мм", width_mm: 58, height_mm: 40 },
  { label: "70 × 40 мм", width_mm: 70, height_mm: 40 },
  { label: "52.5 × 37 мм", width_mm: 52.5, height_mm: 37 },
  { label: "60 × 35 мм", width_mm: 60, height_mm: 35 },
  { label: "50 × 30 мм", width_mm: 50, height_mm: 30 },
  { label: "70 × 50 мм", width_mm: 70, height_mm: 50 },
  { label: "42 × 30 мм", width_mm: 42, height_mm: 30 },
];

export const QUICK_COLORS = [
  "#FFFFFF",
  "#0F172A",
  "#18181B",
  "#FEFCE8",
  "#F1F5F9",
  "#EF4444",
  "#F59E0B",
  "#10B981",
  "#2563EB",
  "#7C3AED",
];

export const QUICK_CURRENCY_SYMBOLS = ["₽", "р.", "RUB", "$", "€", "₸", "BYN"];

export function getLegacyFontFamilyFromUrl(url: string): string {
  return `font-${url.replace(/[^a-z0-9]/gi, "")}`;
}

export function getCustomFontFamily(font: PriceTagFont): string {
  return `pt-font-${font.id.replace(/[^a-z0-9]/gi, "")}`;
}

export function getFontFormatHint(urlOrName: string): string | undefined {
  const lower = urlOrName.toLowerCase().split("?")[0];
  if (lower.endsWith(".woff2")) return "woff2";
  if (lower.endsWith(".woff")) return "woff";
  if (lower.endsWith(".otf")) return "opentype";
  if (lower.endsWith(".ttf")) return "truetype";
  return undefined;
}

export function buildFontFaceCss(
  fonts: PriceTagFont[] = [],
  templates: PriceTagTemplate[] = [],
): string {
  const rules: string[] = [];
  const seenFamilies = new Set<string>();

  for (const font of fonts) {
    if (!font.url) continue;
    const family = getCustomFontFamily(font);
    if (seenFamilies.has(family)) continue;
    seenFamilies.add(family);
    const fmt = font.format || getFontFormatHint(font.url);
    const formatClause = fmt ? ` format('${fmt}')` : "";
    rules.push(
      `@font-face { font-family: '${family}'; src: url('${font.url}')${formatClause}; font-display: swap; }`,
    );
  }

  // Backward compatibility for legacy templates with direct font_url / currency_font_url
  const legacyUrls = new Set<string>();
  for (const tpl of templates) {
    if (tpl.font_url) legacyUrls.add(tpl.font_url);
    for (const el of tpl.elements || []) {
      if (el.font_url) legacyUrls.add(el.font_url);
      if (el.currency_font_url) legacyUrls.add(el.currency_font_url);
    }
  }

  for (const url of legacyUrls) {
    const family = getLegacyFontFamilyFromUrl(url);
    if (seenFamilies.has(family)) continue;
    seenFamilies.add(family);
    const fmt = getFontFormatHint(url);
    const formatClause = fmt ? ` format('${fmt}')` : "";
    rules.push(
      `@font-face { font-family: '${family}'; src: url('${url}')${formatClause}; font-display: swap; }`,
    );
  }

  return rules.join("\n");
}

export function resolveFontFamily(
  opts: {
    fontId?: string;
    legacyFamily?: string;
    legacyUrl?: string;
    fallback?: string;
  },
  fonts: PriceTagFont[] = [],
): string {
  if (opts.fontId) {
    const custom = fonts.find((f) => f.id === opts.fontId);
    if (custom) return `'${getCustomFontFamily(custom)}', sans-serif`;
    const builtin = BUILTIN_FONTS.find((f) => f.id === opts.fontId);
    if (builtin) return builtin.family;
  }
  if (opts.legacyFamily) {
    return opts.legacyFamily;
  }
  if (opts.legacyUrl) {
    return `'${getLegacyFontFamilyFromUrl(opts.legacyUrl)}', sans-serif`;
  }
  return opts.fallback || BUILTIN_FONTS[0].family;
}

export function normalizeHexColor(value: string, fallback = "#FFFFFF"): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  if (/^#[0-9a-fA-F]{6}$/.test(withHash)) return withHash.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(withHash)) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

export function isValidHexInput(value: string): boolean {
  const trimmed = value.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(withHash);
}

export function getBackgroundPxGuide(widthMm: number, heightMm: number) {
  const safeW = Math.max(1, Number(widthMm) || 58);
  const safeH = Math.max(1, Number(heightMm) || 40);
  const px300W = Math.round((safeW / 25.4) * 300);
  const px300H = Math.round((safeH / 25.4) * 300);
  const px150W = Math.round((safeW / 25.4) * 150);
  const px150H = Math.round((safeH / 25.4) * 150);
  const ratio = Number((safeW / safeH).toFixed(2));
  return {
    dpi300: { width: px300W, height: px300H },
    dpi150: { width: px150W, height: px150H },
    aspectRatio: ratio,
  };
}

export type A4SheetLayout = {
  orientation: "portrait" | "landscape";
  pageWidthMm: number;
  pageHeightMm: number;
  cols: number;
  rows: number;
  perPage: number;
  usedWidthMm: number;
  usedHeightMm: number;
  touchesRightEdge: boolean;
  touchesBottomEdge: boolean;
};

const EDGE_EPSILON_MM = 0.35;

export function calculateA4SheetLayout(
  widthMm: number,
  heightMm: number,
  preferredOrientation: "portrait" | "landscape" | "auto" = "auto",
): A4SheetLayout {
  const safeW = Math.max(5, Number(widthMm) || 58);
  const safeH = Math.max(5, Number(heightMm) || 40);

  const compute = (orientation: "portrait" | "landscape"): A4SheetLayout => {
    const page = orientation === "portrait" ? A4_PORTRAIT_MM : A4_LANDSCAPE_MM;
    const cols = Math.max(1, Math.floor((page.width + 0.05) / safeW));
    const rows = Math.max(1, Math.floor((page.height + 0.05) / safeH));
    const usedWidthMm = Number((cols * safeW).toFixed(2));
    const usedHeightMm = Number((rows * safeH).toFixed(2));
    return {
      orientation,
      pageWidthMm: page.width,
      pageHeightMm: page.height,
      cols,
      rows,
      perPage: cols * rows,
      usedWidthMm,
      usedHeightMm,
      touchesRightEdge: page.width - usedWidthMm <= EDGE_EPSILON_MM,
      touchesBottomEdge: page.height - usedHeightMm <= EDGE_EPSILON_MM,
    };
  };

  if (preferredOrientation === "portrait") return compute("portrait");
  if (preferredOrientation === "landscape") return compute("landscape");

  const portrait = compute("portrait");
  const landscape = compute("landscape");
  return landscape.perPage > portrait.perPage ? landscape : portrait;
}

export function paginateItems<T>(items: T[], perPage: number): T[][] {
  const safePerPage = Math.max(1, perPage);
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += safePerPage) {
    pages.push(items.slice(i, i + safePerPage));
  }
  return pages;
}

/**
 * Determines 1px cut lines for a tag placed at `indexOnPage` on an A4 sheet.
 * Tags flush to any outer page edge have NO border/gap on that outer edge.
 * Interior boundaries (and edges separating a tag from unused paper) get a 1px cut line.
 */
export function getTagCutBorders(
  indexOnPage: number,
  layout: A4SheetLayout,
  widthMm: number,
  heightMm: number,
): {
  top: boolean;
  left: boolean;
  right: boolean;
  bottom: boolean;
} {
  const col = indexOnPage % layout.cols;
  const row = Math.floor(indexOnPage / layout.cols);

  const rightEdgeMm = (col + 1) * widthMm;
  const bottomEdgeMm = (row + 1) * heightMm;

  return {
    top: false, // top row is flush to page edge (0mm); lower rows share previous row's bottom 1px cut line
    left: false, // left col is flush to page edge (0mm); right cols share previous col's right 1px cut line
    right: layout.pageWidthMm - rightEdgeMm > EDGE_EPSILON_MM,
    bottom: layout.pageHeightMm - bottomEdgeMm > EDGE_EPSILON_MM,
  };
}

export function getProductDisplayName(product: Product | null | undefined): string {
  const custom = product?.price_tag_name?.trim();
  if (custom) return custom;
  return product?.name?.trim() || "Название товара";
}

export function formatProductPrice(
  product: Product | null | undefined,
  showDecimals: boolean,
): string {
  const raw = Number(product?.selling_price ?? 199);
  const safe = Number.isFinite(raw) ? raw : 0;
  return showDecimals ? safe.toFixed(2) : `${Math.round(safe)}`;
}

export type LayoutPresetId = "classic" | "logo-top" | "logo-left" | "big-price" | "dark-modern";

export function createLayoutPresetElements(
  preset: LayoutPresetId,
  widthMm: number,
  heightMm: number,
  opts?: { existingLogoUrl?: string; textColor?: string; accentColor?: string },
): { elements: PriceTagElement[]; background_color?: string } {
  const w = Math.max(20, widthMm);
  const h = Math.max(15, heightMm);
  const padX = Number(Math.max(2.5, w * 0.06).toFixed(1));
  const padY = Number(Math.max(2, h * 0.07).toFixed(1));
  const innerW = Number((w - padX * 2).toFixed(1));
  const innerH = Number((h - padY * 2).toFixed(1));
  const r = (v: number) => Math.round(v * 2) / 2;

  const isDark = preset === "dark-modern";
  const textColor = opts?.textColor || (isDark ? "#FFFFFF" : "#0F172A");
  const priceColor = opts?.accentColor || (isDark ? "#FACC15" : "#0F172A");

  if (preset === "logo-top") {
    const logoH = r(innerH * 0.24);
    const nameY = r(padY + logoH + 1);
    const nameH = r(innerH * 0.36);
    const priceY = r(nameY + nameH + 1);
    const priceH = r(Math.max(6, h - priceY - padY));
    return {
      elements: [
        {
          id: "el-logo",
          type: "image",
          x: padX,
          y: padY,
          width: innerW,
          height: logoH,
          image_url: opts?.existingLogoUrl,
          object_fit: "contain",
          opacity: 1,
        },
        {
          id: "el-name",
          type: "text",
          field: "name",
          x: padX,
          y: nameY,
          width: innerW,
          height: nameH,
          fontSize: r(Math.max(3.5, Math.min(7, nameH * 0.42))),
          minFontSize: 2.5,
          fontWeight: "700",
          color: textColor,
          align: "center",
          valign: "middle",
          lineHeight: 1.15,
          wrap_text: true,
          auto_scale: true,
          max_lines: 2,
        },
        {
          id: "el-price",
          type: "price",
          field: "price",
          x: padX,
          y: priceY,
          width: innerW,
          height: priceH,
          fontSize: r(Math.max(6, Math.min(16, priceH * 0.82))),
          minFontSize: 4,
          fontWeight: "900",
          color: priceColor,
          align: "center",
          valign: "middle",
          auto_scale: true,
          currency_symbol: "₽",
          currency_scale: 0.72,
          currency_font_weight: "700",
          currency_color: priceColor,
          currency_position: "after",
          currency_gap_mm: 1,
          currency_valign: "baseline",
        },
      ],
    };
  }

  if (preset === "logo-left") {
    const logoW = r(innerW * 0.28);
    const rightX = r(padX + logoW + 2);
    const rightW = r(Math.max(10, w - rightX - padX));
    const nameH = r(innerH * 0.48);
    const priceY = r(padY + nameH + 1);
    const priceH = r(Math.max(6, h - priceY - padY));
    return {
      elements: [
        {
          id: "el-logo",
          type: "image",
          x: padX,
          y: padY,
          width: logoW,
          height: innerH,
          image_url: opts?.existingLogoUrl,
          object_fit: "contain",
          opacity: 1,
        },
        {
          id: "el-name",
          type: "text",
          field: "name",
          x: rightX,
          y: padY,
          width: rightW,
          height: nameH,
          fontSize: r(Math.max(3.5, Math.min(6.5, nameH * 0.38))),
          minFontSize: 2.5,
          fontWeight: "700",
          color: textColor,
          align: "left",
          valign: "middle",
          lineHeight: 1.15,
          wrap_text: true,
          auto_scale: true,
          max_lines: 3,
        },
        {
          id: "el-price",
          type: "price",
          field: "price",
          x: rightX,
          y: priceY,
          width: rightW,
          height: priceH,
          fontSize: r(Math.max(6, Math.min(15, priceH * 0.85))),
          minFontSize: 4,
          fontWeight: "900",
          color: priceColor,
          align: "left",
          valign: "middle",
          auto_scale: true,
          currency_symbol: "₽",
          currency_scale: 0.72,
          currency_font_weight: "700",
          currency_color: priceColor,
          currency_position: "after",
          currency_gap_mm: 1,
          currency_valign: "baseline",
        },
      ],
    };
  }

  if (preset === "big-price") {
    const nameH = r(innerH * 0.34);
    const priceY = r(padY + nameH + 1);
    const priceH = r(Math.max(8, h - priceY - padY));
    return {
      elements: [
        {
          id: "el-name",
          type: "text",
          field: "name",
          x: padX,
          y: padY,
          width: innerW,
          height: nameH,
          fontSize: r(Math.max(3.5, Math.min(6, nameH * 0.45))),
          minFontSize: 2.5,
          fontWeight: "600",
          color: "#475569",
          align: "center",
          valign: "middle",
          lineHeight: 1.15,
          wrap_text: true,
          auto_scale: true,
          max_lines: 2,
          uppercase: true,
        },
        {
          id: "el-price",
          type: "price",
          field: "price",
          x: padX,
          y: priceY,
          width: innerW,
          height: priceH,
          fontSize: r(Math.max(8, Math.min(20, priceH * 0.88))),
          minFontSize: 4.5,
          fontWeight: "900",
          color: "#0F172A",
          align: "center",
          valign: "middle",
          auto_scale: true,
          currency_symbol: "₽",
          currency_scale: 0.65,
          currency_font_weight: "800",
          currency_color: "#0F172A",
          currency_position: "after",
          currency_gap_mm: 1,
          currency_valign: "baseline",
        },
      ],
    };
  }

  // classic & dark-modern
  const nameH = r(innerH * 0.46);
  const priceY = r(padY + nameH + 1.5);
  const priceH = r(Math.max(7, h - priceY - padY));
  return {
    ...(isDark ? { background_color: "#0F172A" } : { background_color: "#FFFFFF" }),
    elements: [
      {
        id: "el-name",
        type: "text",
        field: "name",
        x: padX,
        y: padY,
        width: innerW,
        height: nameH,
        fontSize: r(Math.max(4, Math.min(7.5, nameH * 0.4))),
        minFontSize: 2.5,
        fontWeight: "700",
        color: textColor,
        align: "center",
        valign: "middle",
        lineHeight: 1.15,
        wrap_text: true,
        auto_scale: true,
        max_lines: 3,
      },
      {
        id: "el-price",
        type: "price",
        field: "price",
        x: padX,
        y: priceY,
        width: innerW,
        height: priceH,
        fontSize: r(Math.max(7, Math.min(17, priceH * 0.82))),
        minFontSize: 4,
        fontWeight: "900",
        color: priceColor,
        align: "center",
        valign: "middle",
        auto_scale: true,
        currency_symbol: "₽",
        currency_scale: 0.72,
        currency_font_weight: "700",
        currency_color: priceColor,
        currency_position: "after",
        currency_gap_mm: 1,
        currency_valign: "baseline",
      },
    ],
  };
}

export function scaleElementsToNewSize(
  elements: PriceTagElement[],
  oldW: number,
  oldH: number,
  newW: number,
  newH: number,
): PriceTagElement[] {
  if (oldW <= 0 || oldH <= 0 || newW <= 0 || newH <= 0) return elements;
  const sx = newW / oldW;
  const sy = newH / oldH;
  const sf = Math.min(sx, sy);
  const r = (v: number) => Math.max(0.5, Math.round(v * 2) / 2);

  return elements.map((el) => ({
    ...el,
    x: Math.round(el.x * sx * 2) / 2,
    y: Math.round(el.y * sy * 2) / 2,
    width: el.width ? r(el.width * sx) : undefined,
    height: el.height ? r(el.height * sy) : undefined,
    fontSize: el.fontSize ? Number(Math.max(2, el.fontSize * sf).toFixed(1)) : el.fontSize,
  }));
}

export function createDefaultPriceTagSettings(): PriceTagSettings {
  const preset = createLayoutPresetElements("classic", 58, 40);
  const id = "default-template";
  return {
    active_template_id: id,
    fonts: [],
    templates: [
      {
        id,
        name: "Стандартный 58×40",
        width_mm: 58,
        height_mm: 40,
        background_color: preset.background_color || "#FFFFFF",
        background_size: "cover",
        show_decimals: false,
        cut_line_color: "#CBD5E1",
        page_orientation: "auto",
        elements: preset.elements,
      },
    ],
  };
}
