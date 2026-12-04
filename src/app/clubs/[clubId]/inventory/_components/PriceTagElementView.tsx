"use client"

import { useLayoutEffect, useRef } from "react"
import type { PriceTagElement, PriceTagFont, PriceTagTemplate, Product } from "../types"
import {
  formatProductPrice,
  getProductDisplayName,
  resolveFontFamily,
} from "./priceTagUtils"
import { ImageIcon } from "lucide-react"

interface PriceTagElementViewProps {
  element: PriceTagElement
  template: PriceTagTemplate
  product: Product | null
  fonts: PriceTagFont[]
  /** "px" in editor (multiplied by scale), "mm" in print (scale = 1) */
  unit: "px" | "mm"
  scale: number
  /** Override product display text (e.g. long-name test mode in editor) */
  overrideName?: string
  /** Show placeholder box for empty image elements (editor only) */
  isEditor?: boolean
}

function getAlignJustify(align?: "left" | "center" | "right") {
  if (align === "left") return "flex-start"
  if (align === "right") return "flex-end"
  return "center"
}

function getValignAlignItems(valign?: "top" | "middle" | "bottom") {
  if (valign === "top") return "flex-start"
  if (valign === "bottom") return "flex-end"
  return "center"
}

function getCurrencyAlignSelf(valign?: "baseline" | "top" | "middle" | "bottom") {
  if (valign === "top") return "flex-start"
  if (valign === "middle") return "center"
  if (valign === "bottom") return "flex-end"
  return "baseline"
}

/**
 * Shared WYSIWYG renderer for a single price tag element.
 * Renders identically in the interactive editor (px * zoom) and on A4 print (mm * 1).
 */
export function PriceTagElementView({
  element,
  template,
  product,
  fonts,
  unit,
  scale,
  overrideName,
  isEditor = false,
}: PriceTagElementViewProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)

  const templateFontFamily = resolveFontFamily(
    {
      fontId: template.font_id,
      legacyFamily: template.font_family,
      legacyUrl: template.font_url,
    },
    fonts,
  )

  const elementFontFamily = resolveFontFamily(
    {
      fontId: element.font_id,
      legacyFamily: element.font_family,
      legacyUrl: element.font_url,
      fallback: templateFontFamily,
    },
    fonts,
  )

  const currencyFontFamily = resolveFontFamily(
    {
      fontId: element.currency_font_id,
      legacyFamily: element.currency_font_family,
      legacyUrl: element.currency_font_url,
      fallback: elementFontFamily,
    },
    fonts,
  )

  const isPrice = element.type === "price" || element.field === "price"
  const isImage = element.type === "image"
  const isLegacyBarcode = element.type === "barcode" || element.field === "barcode"

  const targetFontSizeMm = Math.max(1.5, Number(element.fontSize) || (isPrice ? 12 : 5))
  const minFontSizeMm = Math.max(1.2, Math.min(targetFontSizeMm, Number(element.minFontSize) || (isPrice ? 3.5 : 2.2)))
  const autoScale = element.auto_scale ?? (element.field === "name" || isPrice)
  const wrapText = isPrice ? false : (element.wrap_text ?? true)
  const lineHeight = element.lineHeight || (isPrice ? 1 : 1.15)
  const letterSpacing = element.letterSpacing ?? 0
  const align = element.align || "center"
  const valign = element.valign || "middle"
  const uppercase = Boolean(element.uppercase)
  const maxLines = wrapText && element.max_lines && element.max_lines > 0 ? element.max_lines : undefined

  const currencySymbol = element.currency_symbol !== undefined ? element.currency_symbol : "₽"
  const currencyScale = element.currency_scale ?? 0.72
  const currencyPosition = element.currency_position || "after"
  const currencyGapMm = element.currency_gap_mm ?? 1
  const currencyValign = element.currency_valign || "baseline"
  const currencyColor = element.currency_color || element.color || "#0F172A"
  const currencyWeight = element.currency_font_weight || element.fontWeight || "700"

  let displayText = ""
  if (isPrice) {
    displayText = formatProductPrice(product, Boolean(template.show_decimals))
  } else if (element.field === "custom") {
    displayText = element.content || ""
  } else {
    displayText = overrideName !== undefined ? overrideName : getProductDisplayName(product)
  }

  // Deterministic measurement-based auto-fit inside the element box
  useLayoutEffect(() => {
    if (isImage || isLegacyBarcode) return
    const box = boxRef.current
    const content = contentRef.current
    if (!box || !content) return

    const fit = () => {
      const boxW = box.clientWidth
      const boxH = box.clientHeight
      if (boxW <= 1 || boxH <= 1) return

      const maxPx = unit === "px" ? targetFontSizeMm * scale : targetFontSizeMm * 3.7795275591
      const minPx = unit === "px" ? minFontSizeMm * scale : minFontSizeMm * 3.7795275591

      if (!autoScale) {
        content.style.fontSize = `${targetFontSizeMm * scale}${unit}`
        return
      }

      const fitsAt = (sizePx: number) => {
        content.style.fontSize = `${sizePx}px`
        const wOk = content.scrollWidth <= boxW + 0.5
        const hOk = content.scrollHeight <= boxH + 0.5
        return wOk && hOk
      }

      if (fitsAt(maxPx)) {
        content.style.fontSize = `${targetFontSizeMm * scale}${unit}`
        return
      }

      let low = minPx
      let high = maxPx
      for (let i = 0; i < 12; i++) {
        const mid = (low + high) / 2
        if (fitsAt(mid)) {
          low = mid
        } else {
          high = mid
        }
      }

      const finalMm = unit === "px" ? low / scale : low / 3.7795275591
      content.style.fontSize = `${Number((finalMm * scale).toFixed(3))}${unit}`
    }

    fit()

    let cancelled = false
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) fit()
      })
    }

    return () => {
      cancelled = true
    }
  }, [
    isImage,
    isLegacyBarcode,
    displayText,
    currencySymbol,
    currencyScale,
    currencyGapMm,
    currencyPosition,
    currencyFontFamily,
    elementFontFamily,
    element.fontWeight,
    currencyWeight,
    targetFontSizeMm,
    minFontSizeMm,
    autoScale,
    wrapText,
    lineHeight,
    letterSpacing,
    uppercase,
    maxLines,
    element.width,
    element.height,
    unit,
    scale,
  ])

  if (isLegacyBarcode) {
    return null
  }

  if (isImage) {
    if (!element.image_url) {
      if (!isEditor) return null
      return (
        <div className="w-full h-full flex flex-col items-center justify-center border border-dashed border-slate-300 bg-slate-100/60 text-slate-400 rounded-sm">
          <ImageIcon className="w-4 h-4 opacity-60" />
          <span className="text-[9px] font-medium mt-0.5">SVG / PNG</span>
        </div>
      )
    }

    return (
      <div className="w-full h-full flex items-center justify-center overflow-hidden">
        <img
          src={element.image_url}
          alt=""
          draggable={false}
          style={{
            width: "100%",
            height: "100%",
            objectFit: element.object_fit || "contain",
            opacity: element.opacity ?? 1,
            display: "block",
          }}
        />
      </div>
    )
  }

  const currencySpan =
    isPrice && currencySymbol ? (
      <span
        style={{
          fontFamily: currencyFontFamily,
          fontSize: `${currencyScale}em`,
          fontWeight: currencyWeight,
          color: currencyColor,
          lineHeight: 1,
          alignSelf: getCurrencyAlignSelf(currencyValign),
          whiteSpace: "nowrap",
        }}
      >
        {currencySymbol}
      </span>
    ) : null

  return (
    <div
      ref={boxRef}
      data-autofit-box={autoScale ? "1" : "0"}
      data-max-mm={targetFontSizeMm}
      data-min-mm={minFontSizeMm}
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: getValignAlignItems(valign),
        justifyContent: getAlignJustify(align),
        overflow: "hidden",
        boxSizing: "border-box",
      }}
    >
      <div
        ref={contentRef}
        data-autofit-content="1"
        style={{
          fontFamily: elementFontFamily,
          fontSize: `${targetFontSizeMm * scale}${unit}`,
          fontWeight: element.fontWeight || (isPrice ? "900" : "700"),
          color: element.color || "#0F172A",
          lineHeight,
          letterSpacing: letterSpacing ? `${letterSpacing}em` : undefined,
          textTransform: uppercase ? "uppercase" : undefined,
          textAlign: align,
          whiteSpace: wrapText ? "normal" : "nowrap",
          wordBreak: wrapText ? "break-word" : "normal",
          overflowWrap: wrapText ? "break-word" : "normal",
          maxWidth: "100%",
          ...(isPrice
            ? {
                display: "inline-flex",
                alignItems: currencyValign === "baseline" ? "baseline" : getValignAlignItems(currencyValign as "top" | "middle" | "bottom"),
                gap: `${currencyGapMm * scale}${unit}`,
              }
            : maxLines
              ? {
                  display: "-webkit-box",
                  WebkitLineClamp: maxLines,
                  WebkitBoxOrient: "vertical" as const,
                  overflow: "hidden",
                }
              : {}),
        }}
      >
        {isPrice ? (
          <>
            {currencyPosition === "before" && currencySpan}
            <span style={{ lineHeight: 1 }}>{displayText}</span>
            {currencyPosition === "after" && currencySpan}
          </>
        ) : (
          displayText
        )}
      </div>
    </div>
  )
}

/**
 * Inline script run inside the print popup right after fonts & images load,
 * guaranteeing every product name & price auto-fits cleanly on paper 1:1.
 */
export const PRINT_AUTOFIT_SCRIPT = `
(function() {
  function waitForImages() {
    var imgs = Array.prototype.slice.call(document.querySelectorAll('img'));
    return Promise.all(imgs.map(function(img) {
      if (img.complete) return Promise.resolve();
      return new Promise(function(res) {
        img.onload = res;
        img.onerror = res;
      });
    }));
  }

  function runAutoFit() {
    var MM_TO_PX = 3.7795275591;
    var boxes = document.querySelectorAll('[data-autofit-box="1"]');
    boxes.forEach(function(box) {
      var content = box.querySelector('[data-autofit-content="1"]');
      if (!content) return;
      var boxW = box.clientWidth;
      var boxH = box.clientHeight;
      if (boxW <= 1 || boxH <= 1) return;
      var maxMm = parseFloat(box.getAttribute('data-max-mm') || '10');
      var minMm = parseFloat(box.getAttribute('data-min-mm') || '2.2');
      var maxPx = maxMm * MM_TO_PX;
      var minPx = Math.min(maxPx, minMm * MM_TO_PX);

      function fits(px) {
        content.style.fontSize = px + 'px';
        return content.scrollWidth <= boxW + 0.5 && content.scrollHeight <= boxH + 0.5;
      }

      if (fits(maxPx)) {
        content.style.fontSize = maxMm + 'mm';
        return;
      }

      var lo = minPx, hi = maxPx;
      for (var i = 0; i < 12; i++) {
        var mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      content.style.fontSize = (lo / MM_TO_PX).toFixed(3) + 'mm';
    });
  }

  window.addEventListener('load', function() {
    var fontsReady = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
    Promise.all([fontsReady, waitForImages()]).then(function() {
      runAutoFit();
      setTimeout(function() {
        runAutoFit();
        window.print();
      }, 80);
    });
  });
})();
`
