"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import type { PriceTagSettings, PriceTagTemplate, Product } from "../types"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Printer, Info } from "lucide-react"
import {
  buildFontFaceCss,
  calculateA4SheetLayout,
  createDefaultPriceTagSettings,
  getTagCutBorders,
  paginateItems,
  resolveFontFamily,
} from "./priceTagUtils"
import { PRINT_AUTOFIT_SCRIPT, PriceTagElementView } from "./PriceTagElementView"

interface PriceTagPrinterProps {
  isOpen: boolean
  onClose: () => void
  products: Product[]
  template?: PriceTagTemplate
  settings?: PriceTagSettings
}

export function PriceTagPrinter({
  isOpen,
  onClose,
  products,
  template,
  settings,
}: PriceTagPrinterProps) {
  const printRef = useRef<HTMLDivElement>(null)

  const fallbackSettings = useMemo(() => createDefaultPriceTagSettings(), [])
  const allTemplates = settings?.templates?.length ? settings.templates : template ? [template] : fallbackSettings.templates
  const customFonts = settings?.fonts || []

  const initialTemplateId = template?.id || settings?.active_template_id || allTemplates[0]?.id || ""
  const [selectedTemplateId, setSelectedTemplateId] = useState(initialTemplateId)

  useEffect(() => {
    if (isOpen) {
      setSelectedTemplateId(template?.id || settings?.active_template_id || allTemplates[0]?.id || "")
    }
  }, [isOpen, template?.id, settings?.active_template_id, allTemplates])

  const activeTemplate = useMemo(
    () => allTemplates.find((t) => t.id === selectedTemplateId) || template || allTemplates[0],
    [allTemplates, selectedTemplateId, template],
  )

  const [orientation, setOrientation] = useState<"auto" | "portrait" | "landscape">(
    activeTemplate?.page_orientation || "auto",
  )

  useEffect(() => {
    setOrientation(activeTemplate?.page_orientation || "auto")
  }, [activeTemplate?.id, activeTemplate?.page_orientation])

  // Inject @font-face into current document for accurate preview
  const fontFaceCss = useMemo(
    () => buildFontFaceCss(customFonts, allTemplates),
    [customFonts, allTemplates],
  )

  useEffect(() => {
    if (!isOpen || !fontFaceCss) return
    const styleId = "pricetag-printer-fonts"
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null
    if (!styleEl) {
      styleEl = document.createElement("style")
      styleEl.id = styleId
      document.head.appendChild(styleEl)
    }
    styleEl.textContent = fontFaceCss
  }, [isOpen, fontFaceCss])

  const layout = useMemo(
    () =>
      calculateA4SheetLayout(
        activeTemplate?.width_mm || 58,
        activeTemplate?.height_mm || 40,
        orientation,
      ),
    [activeTemplate?.width_mm, activeTemplate?.height_mm, orientation],
  )

  const pages = useMemo(() => paginateItems(products, layout.perPage), [products, layout.perPage])

  const cutLineColor = activeTemplate?.cut_line_color || "#CBD5E1"
  const templateFontFamily = resolveFontFamily(
    {
      fontId: activeTemplate?.font_id,
      legacyFamily: activeTemplate?.font_family,
      legacyUrl: activeTemplate?.font_url,
    },
    customFonts,
  )

  const handlePrint = () => {
    const printContents = printRef.current?.innerHTML
    if (!printContents || !activeTemplate) return

    const printWindow = window.open("", "_blank")
    if (!printWindow) return

    const pageW = layout.pageWidthMm
    const pageH = layout.pageHeightMm

    printWindow.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Печать ценников (${products.length})</title>
  <style>
    ${fontFaceCss}
    @page {
      size: ${pageW}mm ${pageH}mm;
      margin: 0;
    }
    *, *::before, *::after {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: ${pageW}mm;
      background: #ffffff;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }
    .a4-page {
      width: ${pageW}mm;
      height: ${pageH}mm;
      margin: 0;
      padding: 0;
      overflow: hidden;
      background: #ffffff;
      display: grid;
      grid-template-columns: repeat(${layout.cols}, ${activeTemplate.width_mm}mm);
      grid-template-rows: repeat(${layout.rows}, ${activeTemplate.height_mm}mm);
      gap: 0;
      align-content: start;
      justify-content: start;
      page-break-after: always;
      break-after: page;
    }
    .a4-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .price-tag-cell {
      width: ${activeTemplate.width_mm}mm;
      height: ${activeTemplate.height_mm}mm;
      position: relative;
      overflow: hidden;
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
  </style>
</head>
<body>
  ${printContents}
  <script>${PRINT_AUTOFIT_SCRIPT}</script>
</body>
</html>`)
    printWindow.document.close()
  }

  if (!activeTemplate) return null

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-[96vw] w-[1120px] max-h-[95vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b bg-card shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Printer className="h-5 w-5 text-blue-600" />
              Печать ценников A4 ({products.length} шт.)
            </DialogTitle>

            <div className="flex flex-wrap items-center gap-2">
              {allTemplates.length > 1 && (
                <Select value={activeTemplate.id} onValueChange={setSelectedTemplateId}>
                  <SelectTrigger className="h-8 w-[190px] text-xs font-medium">
                    <SelectValue placeholder="Шаблон" />
                  </SelectTrigger>
                  <SelectContent>
                    {allTemplates.map((t) => (
                      <SelectItem key={t.id} value={t.id} className="text-xs">
                        {t.name} ({t.width_mm}×{t.height_mm} мм)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <Select
                value={orientation}
                onValueChange={(v) => setOrientation(v as "auto" | "portrait" | "landscape")}
              >
                <SelectTrigger className="h-8 w-[170px] text-xs font-medium">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto" className="text-xs">
                    A4 Авто ({layout.orientation === "portrait" ? "Книжная" : "Альбомная"})
                  </SelectItem>
                  <SelectItem value="portrait" className="text-xs">
                    A4 Книжная (210×297)
                  </SelectItem>
                  <SelectItem value="landscape" className="text-xs">
                    A4 Альбомная (297×210)
                  </SelectItem>
                </SelectContent>
              </Select>

              <div className="text-[11px] font-medium text-muted-foreground bg-muted px-2.5 py-1 rounded-md">
                {activeTemplate.width_mm}×{activeTemplate.height_mm} мм • {layout.cols}×{layout.rows} ({layout.perPage}/лист) • {pages.length} {pages.length === 1 ? "лист" : pages.length < 5 ? "листа" : "листов"}
              </div>
            </div>
          </div>
        </DialogHeader>

        {/* Print 1:1 tip */}
        <div className="px-6 py-2 bg-blue-50/70 dark:bg-blue-950/30 border-b text-xs text-blue-900 dark:text-blue-200 flex items-center gap-2 shrink-0">
          <Info className="h-3.5 w-3.5 shrink-0 text-blue-600" />
          <span>
            Для точного размера <b>1:1 на бумаге</b> в окне печати выберите <b>Масштаб: 100%</b> и <b>Поля: Нет</b> (без полей). Линия реза 1px рисуется только между ценниками, крайние прилегают вплотную к краю A4.
          </span>
        </div>

        {/* Visual A4 Sheets Preview */}
        <div className="flex-1 overflow-auto bg-slate-200/70 dark:bg-slate-900/60 p-6 flex flex-col items-center gap-6">
          {products.length === 0 ? (
            <div className="my-auto text-sm text-muted-foreground">
              Не выбрано ни одного товара для печати
            </div>
          ) : (
            <div ref={printRef} className="flex flex-col items-center gap-6">
              {pages.map((pageProducts, pageIdx) => (
                <div
                  key={pageIdx}
                  className="a4-page bg-white shadow-xl"
                  style={{
                    width: `${layout.pageWidthMm}mm`,
                    height: `${layout.pageHeightMm}mm`,
                    display: "grid",
                    gridTemplateColumns: `repeat(${layout.cols}, ${activeTemplate.width_mm}mm)`,
                    gridTemplateRows: `repeat(${layout.rows}, ${activeTemplate.height_mm}mm)`,
                    gap: 0,
                    padding: 0,
                    margin: 0,
                    overflow: "hidden",
                    alignContent: "start",
                    justifyContent: "start",
                    boxSizing: "border-box",
                  }}
                >
                  {pageProducts.map((product, idxOnPage) => {
                    const borders = getTagCutBorders(
                      idxOnPage,
                      layout,
                      activeTemplate.width_mm,
                      activeTemplate.height_mm,
                    )
                    return (
                      <div
                        key={`${product.id}-${pageIdx}-${idxOnPage}`}
                        className="price-tag-cell"
                        style={{
                          width: `${activeTemplate.width_mm}mm`,
                          height: `${activeTemplate.height_mm}mm`,
                          position: "relative",
                          overflow: "hidden",
                          backgroundColor: activeTemplate.background_color || "#ffffff",
                          backgroundImage: activeTemplate.background_image_url
                            ? `url(${activeTemplate.background_image_url})`
                            : "none",
                          backgroundSize: activeTemplate.background_size || "cover",
                          backgroundPosition: "center",
                          backgroundRepeat: "no-repeat",
                          fontFamily: templateFontFamily,
                          boxSizing: "border-box",
                          borderRight: borders.right ? `1px solid ${cutLineColor}` : "none",
                          borderBottom: borders.bottom ? `1px solid ${cutLineColor}` : "none",
                        }}
                      >
                        {(activeTemplate.elements || []).map((el) => {
                          if (el.type === "barcode" || el.field === "barcode") return null
                          return (
                            <div
                              key={el.id}
                              style={{
                                position: "absolute",
                                left: `${el.x}mm`,
                                top: `${el.y}mm`,
                                width: `${el.width || 20}mm`,
                                height: `${el.height || 10}mm`,
                                overflow: "hidden",
                                boxSizing: "border-box",
                              }}
                            >
                              <PriceTagElementView
                                element={el}
                                template={activeTemplate}
                                product={product}
                                fonts={customFonts}
                                unit="mm"
                                scale={1}
                              />
                            </div>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-card border-t flex items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-muted-foreground">
            {layout.touchesRightEdge ? "Крайние ценники прилегают к правому краю A4. " : ""}
            {layout.touchesBottomEdge ? "Нижний ряд прилегает к нижнему краю A4." : ""}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose}>
              Закрыть
            </Button>
            <Button
              onClick={handlePrint}
              disabled={products.length === 0}
              className="gap-2 font-bold bg-blue-600 hover:bg-blue-700 text-white"
            >
              <Printer className="h-4 w-4" />
              Распечатать ({pages.length} {pages.length === 1 ? "лист" : pages.length < 5 ? "листа" : "листов"})
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
