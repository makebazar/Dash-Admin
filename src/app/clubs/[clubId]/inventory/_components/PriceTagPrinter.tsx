"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import type { PriceTagSettings, PriceTagTemplate, Product } from "../types"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { Printer, Info, Eye, ListChecks, Search, Plus, RotateCcw, Trash2 } from "lucide-react"
import {
  buildFontFaceCss,
  calculateA4SheetLayout,
  createDefaultPriceTagSettings,
  getProductDisplayName,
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

type PrintItem = {
  key: string
  product: Product
  enabled: boolean
  customName: string
  customPrice: string
  originalName: string
  originalPrice: string
  isCustom?: boolean
}

function buildInitialPrintItems(products: Product[]): PrintItem[] {
  return products.map((product) => {
    const displayName = getProductDisplayName(product)
    const priceStr = String(product.selling_price ?? 0)
    return {
      key: `p-${product.id}`,
      product,
      enabled: true,
      customName: displayName,
      customPrice: priceStr,
      originalName: displayName,
      originalPrice: priceStr,
    }
  })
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
  const allTemplates = settings?.templates?.length
    ? settings.templates
    : template
      ? [template]
      : fallbackSettings.templates
  const customFonts = settings?.fonts || []

  const initialTemplateId =
    template?.id || settings?.active_template_id || allTemplates[0]?.id || ""
  const [selectedTemplateId, setSelectedTemplateId] = useState(initialTemplateId)
  const [activeTab, setActiveTab] = useState<"preview" | "list">("preview")
  const [listSearch, setListSearch] = useState("")
  const [printItems, setPrintItems] = useState<PrintItem[]>(() =>
    buildInitialPrintItems(products),
  )

  useEffect(() => {
    if (isOpen) {
      setSelectedTemplateId(
        template?.id || settings?.active_template_id || allTemplates[0]?.id || "",
      )
      setPrintItems(buildInitialPrintItems(products))
      setActiveTab("preview")
      setListSearch("")
    }
  }, [isOpen, products, template?.id, settings?.active_template_id, allTemplates])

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

  const activePrintEntries = useMemo(() => {
    return printItems
      .filter((item) => item.enabled)
      .map((item) => {
        const parsedPrice = Number(item.customPrice.replace(",", ".").trim())
        const effectivePrice = Number.isFinite(parsedPrice)
          ? parsedPrice
          : item.product.selling_price
        return {
          key: item.key,
          product: {
            ...item.product,
            price_tag_name: item.customName,
            selling_price: effectivePrice,
          } as Product,
        }
      })
  }, [printItems])

  const filteredListItems = useMemo(() => {
    const q = listSearch.trim().toLowerCase()
    if (!q) return printItems
    return printItems.filter(
      (item) =>
        item.customName.toLowerCase().includes(q) ||
        item.product.name.toLowerCase().includes(q),
    )
  }, [printItems, listSearch])

  const updateItem = (key: string, patch: Partial<PrintItem>) => {
    setPrintItems((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    )
  }

  const addCustomTag = () => {
    const id = Date.now()
    const customProduct = {
      id: -id,
      club_id: 0,
      category_id: null,
      name: "Новый ценник",
      price_tag_name: "Новый ценник",
      cost_price: 0,
      selling_price: 100,
      current_stock: 0,
      min_stock_level: 0,
      is_active: true,
      sales_velocity: 0,
      ideal_stock_days: 0,
      units_per_box: 1,
    } as Product
    setPrintItems((prev) => [
      {
        key: `custom-${id}`,
        product: customProduct,
        enabled: true,
        customName: "Новый ценник",
        customPrice: "100",
        originalName: "Новый ценник",
        originalPrice: "100",
        isCustom: true,
      },
      ...prev,
    ])
  }

  const removeCustomTag = (key: string) => {
    setPrintItems((prev) => prev.filter((item) => item.key !== key))
  }

  const layout = useMemo(
    () =>
      calculateA4SheetLayout(
        activeTemplate?.width_mm || 58,
        activeTemplate?.height_mm || 40,
        orientation,
      ),
    [activeTemplate?.width_mm, activeTemplate?.height_mm, orientation],
  )

  const pages = useMemo(
    () => paginateItems(activePrintEntries, layout.perPage),
    [activePrintEntries, layout.perPage],
  )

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
    if (!printContents || !activeTemplate || activePrintEntries.length === 0) return

    const printWindow = window.open("", "_blank")
    if (!printWindow) return

    const pageW = layout.pageWidthMm
    const pageH = layout.pageHeightMm

    printWindow.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Печать ценников (${activePrintEntries.length})</title>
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
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="max-w-[96vw] w-[1120px] max-h-[95vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="px-6 py-3.5 border-b bg-card shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
            <div className="flex flex-wrap items-center gap-3">
              <DialogTitle className="flex items-center gap-2 text-base">
                <Printer className="h-5 w-5 text-blue-600" />
                Печать ценников A4 ({activePrintEntries.length} шт.)
              </DialogTitle>

              {/* View Tabs: Preview vs Editable Print List */}
              <div className="flex items-center bg-muted p-0.5 rounded-lg border">
                <button
                  type="button"
                  onClick={() => setActiveTab("preview")}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors",
                    activeTab === "preview"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Предпросмотр A4
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("list")}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors",
                    activeTab === "list"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <ListChecks className="h-3.5 w-3.5" />
                  Список для печати ({activePrintEntries.length}/{printItems.length})
                </button>
              </div>
            </div>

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
            {activeTab === "list"
              ? "Здесь можно переименовать любой ценник только для этой печати (например, сделать один общий на все вкусы) и снять галочки с лишних позиций."
              : <>Для точного размера <b>1:1 на бумаге</b> в окне печати выберите <b>Масштаб: 100%</b> и <b>Поля: Нет</b> (без полей). Линия реза 1px рисуется только между ценниками, крайние прилегают вплотную к краю A4.</>}
          </span>
        </div>

        {/* TAB 2: Editable Print List */}
        {activeTab === "list" && (
          <div className="flex-1 overflow-hidden flex flex-col bg-background">
            <div className="px-6 py-3 border-b flex flex-wrap items-center justify-between gap-2 bg-muted/20 shrink-0">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                <Input
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                  placeholder="Поиск по товарам..."
                  className="pl-8 h-8 text-xs bg-card"
                />
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    const keys = new Set(filteredListItems.map((i) => i.key))
                    setPrintItems((prev) =>
                      prev.map((i) => (keys.has(i.key) ? { ...i, enabled: true } : i)),
                    )
                  }}
                >
                  Включить все
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    const keys = new Set(filteredListItems.map((i) => i.key))
                    setPrintItems((prev) =>
                      prev.map((i) => (keys.has(i.key) ? { ...i, enabled: false } : i)),
                    )
                  }}
                >
                  Снять все
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs font-semibold text-blue-600 border-blue-200 hover:bg-blue-50"
                  onClick={addCustomTag}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Свой ценник
                </Button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-3">
              {filteredListItems.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  Ничего не найдено
                </div>
              ) : (
                <div className="border rounded-xl divide-y bg-card">
                  {filteredListItems.map((item) => {
                    const isEdited =
                      item.customName !== item.originalName ||
                      item.customPrice !== item.originalPrice
                    return (
                      <div
                        key={item.key}
                        className={cn(
                          "flex items-center gap-3 px-3.5 py-2.5 transition-colors",
                          !item.enabled && "opacity-45 bg-muted/30",
                        )}
                      >
                        <Checkbox
                          checked={item.enabled}
                          onCheckedChange={(val) =>
                            updateItem(item.key, { enabled: Boolean(val) })
                          }
                        />

                        <div className="flex-1 min-w-0 space-y-1">
                          <Input
                            value={item.customName}
                            onChange={(e) =>
                              updateItem(item.key, { customName: e.target.value })
                            }
                            placeholder="Название на ценнике"
                            className="h-8 text-xs font-medium"
                          />
                          {!item.isCustom && item.customName !== item.product.name && (
                            <div className="text-[10px] text-muted-foreground truncate pl-1">
                              В каталоге: {item.product.name}
                            </div>
                          )}
                        </div>

                        <div className="w-[100px] shrink-0">
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={item.customPrice}
                            onChange={(e) =>
                              updateItem(item.key, { customPrice: e.target.value })
                            }
                            placeholder="Цена"
                            className="h-8 text-xs font-mono text-right"
                          />
                        </div>

                        <div className="w-8 flex justify-end shrink-0">
                          {item.isCustom ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-rose-500"
                              onClick={() => removeCustomTag(item.key)}
                              title="Удалить"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          ) : isEdited ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              onClick={() =>
                                updateItem(item.key, {
                                  customName: item.originalName,
                                  customPrice: item.originalPrice,
                                })
                              }
                              title="Сбросить к исходному"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 1: Visual A4 Sheets Preview (kept mounted so Print works from both tabs) */}
        <div
          className={cn(
            "flex-1 overflow-auto bg-slate-200/70 dark:bg-slate-900/60 p-6 flex flex-col items-center gap-6",
            activeTab !== "preview" && "hidden",
          )}
        >
          {activePrintEntries.length === 0 ? (
            <div className="my-auto text-sm text-muted-foreground">
              Не выбрано ни одного ценника для печати
            </div>
          ) : (
            <div ref={printRef} className="flex flex-col items-center gap-6">
              {pages.map((pageEntries, pageIdx) => (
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
                  {pageEntries.map(({ key, product }, idxOnPage) => {
                    const borders = getTagCutBorders(
                      idxOnPage,
                      layout,
                      activeTemplate.width_mm,
                      activeTemplate.height_mm,
                    )
                    return (
                      <div
                        key={`${key}-${pageIdx}-${idxOnPage}`}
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
              disabled={activePrintEntries.length === 0}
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
