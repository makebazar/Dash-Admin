import { describe, expect, it } from "vitest"
import {
  buildFontFaceCss,
  calculateA4SheetLayout,
  getBackgroundPxGuide,
  getProductDisplayName,
  getTagCutBorders,
  normalizeHexColor,
  paginateItems,
  resolveFontFamily,
} from "@/app/clubs/[clubId]/inventory/_components/priceTagUtils"
import type { Product } from "@/app/clubs/[clubId]/inventory/types"

describe("priceTagUtils", () => {
  it("computes accurate 300/150 DPI pixel guides from mm", () => {
    const guide = getBackgroundPxGuide(58, 40)
    expect(guide.dpi300).toEqual({ width: 685, height: 472 })
    expect(guide.dpi150).toEqual({ width: 343, height: 236 })
    expect(guide.aspectRatio).toBe(1.45)
  })

  it("packs A4 sheets 1:1 with flush outer edges and 1px interior cut lines", () => {
    // 70mm * 3 = 210mm exact fit across portrait A4 width
    const layout = calculateA4SheetLayout(70, 40, "portrait")
    expect(layout.cols).toBe(3)
    expect(layout.rows).toBe(7)
    expect(layout.perPage).toBe(21)
    expect(layout.touchesRightEdge).toBe(true)
    expect(layout.touchesBottomEdge).toBe(false)

    // Top-left tag: flush to top & left, cut lines on right & bottom
    expect(getTagCutBorders(0, layout, 70, 40)).toEqual({
      top: false,
      left: false,
      right: true,
      bottom: true,
    })

    // Top-right tag (col 2, rightEdge = 210mm): NO right border (flush to page edge!)
    expect(getTagCutBorders(2, layout, 70, 40)).toEqual({
      top: false,
      left: false,
      right: false,
      bottom: true,
    })
  })

  it("picks landscape automatically when it fits more tags on A4", () => {
    // 99mm x 70mm: portrait fits 2x4=8, landscape (297x210) fits 3x3=9
    const autoLayout = calculateA4SheetLayout(99, 70, "auto")
    expect(autoLayout.orientation).toBe("landscape")
    expect(autoLayout.cols).toBe(3)
    expect(autoLayout.rows).toBe(3)
    expect(autoLayout.perPage).toBe(9)
    expect(autoLayout.touchesRightEdge).toBe(true)
    expect(autoLayout.touchesBottomEdge).toBe(true)
  })

  it("paginates products without splitting across A4 pages", () => {
    const pages = paginateItems([1, 2, 3, 4, 5], 2)
    expect(pages).toEqual([[1, 2], [3, 4], [5]])
  })

  it("uses price_tag_name when present and falls back to product name", () => {
    const base = { id: 1, name: "Вода Аква Минерале 0.5л негаз" } as Product
    expect(getProductDisplayName(base)).toBe("Вода Аква Минерале 0.5л негаз")
    expect(getProductDisplayName({ ...base, price_tag_name: "Аква 0.5л" })).toBe("Аква 0.5л")
    expect(getProductDisplayName({ ...base, price_tag_name: "   " })).toBe("Вода Аква Минерале 0.5л негаз")
  })

  it("resolves custom uploaded fonts and generates @font-face rules", () => {
    const fonts = [{ id: "f-1", name: "Bebas", url: "https://cdn.example.com/bebas.woff2" }]
    const css = buildFontFaceCss(fonts, [])
    expect(css).toContain("@font-face")
    expect(css).toContain("bebas.woff2")
    expect(css).toContain("format('woff2')")
    expect(resolveFontFamily({ fontId: "f-1" }, fonts)).toBe("'pt-font-f1', sans-serif")
  })

  it("normalizes 3-digit and 6-digit hex colors", () => {
    expect(normalizeHexColor("abc")).toBe("#AABBCC")
    expect(normalizeHexColor("#1e293b")).toBe("#1E293B")
    expect(normalizeHexColor("invalid", "#FFFFFF")).toBe("#FFFFFF")
  })
})
