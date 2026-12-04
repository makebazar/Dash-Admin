"use client"

import { useState, useRef, useEffect, useTransition, useMemo } from "react"
import { useParams, useRouter } from "next/navigation"
import { updateInventorySettings } from "../actions"
import type {
  PriceTagElement,
  PriceTagFont,
  PriceTagSettings,
  PriceTagTemplate,
  Product,
} from "../types"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"
import { v4 as uuidv4 } from "uuid"
import {
  Plus,
  Trash2,
  Upload,
  Loader2,
  Type,
  DollarSign,
  ImageIcon,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Copy,
  Edit2,
  Check,
  X,
  Printer,
  Layers,
  Sliders,
  ArrowUp,
  ArrowDown,
  Sparkles,
  Grid,
  Box,
  Search,
  Info,
  Save,
  Maximize2,
  Monitor,
} from "lucide-react"
import {
  BUILTIN_FONTS,
  QUICK_COLORS,
  QUICK_CURRENCY_SYMBOLS,
  TAG_SIZE_PRESETS,
  buildFontFaceCss,
  calculateA4SheetLayout,
  createDefaultPriceTagSettings,
  createLayoutPresetElements,
  getBackgroundPxGuide,
  getCustomFontFamily,
  getFontFormatHint,
  isValidHexInput,
  normalizeHexColor,
  resolveFontFamily,
  scaleElementsToNewSize,
  type LayoutPresetId,
} from "./priceTagUtils"
import { PriceTagElementView } from "./PriceTagElementView"
import { PriceTagPrinter } from "./PriceTagPrinter"

interface PriceTagTemplateTabProps {
  products: Product[]
  currentUserId?: string
  initialSettings?: PriceTagSettings
  inventorySettings?: Record<string, any>
  onSave?: (settings: PriceTagSettings) => void
  isPending?: boolean
}

const LONG_TEST_NAME = "Энергетический напиток Adrenaline Rush Ягодный Взрыв 0.449л ж/б"

const FONT_WEIGHTS = [
  { value: "400", label: "Обычный (400)" },
  { value: "500", label: "Средний (500)" },
  { value: "600", label: "Полужирный (600)" },
  { value: "700", label: "Жирный (700)" },
  { value: "800", label: "Очень жирный (800)" },
  { value: "900", label: "Максимум (900)" },
]

function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 0.5,
  disabled,
  className,
}: {
  value: number
  onChange: (val: number) => void
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  className?: string
}) {
  const [draft, setDraft] = useState(String(value))
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused) {
      setDraft(String(value))
    }
  }, [value, focused])

  const commit = (raw: string) => {
    const normalized = raw.replace(",", ".").trim()
    if (!normalized || normalized === "-" || normalized === ".") {
      setDraft(String(value))
      return
    }
    const parsed = Number(normalized)
    if (!Number.isFinite(parsed)) {
      setDraft(String(value))
      return
    }
    let clamped = parsed
    if (min !== undefined) clamped = Math.max(min, clamped)
    if (max !== undefined) clamped = Math.min(max, clamped)
    setDraft(String(clamped))
    if (clamped !== value) {
      onChange(clamped)
    }
  }

  return (
    <Input
      type="text"
      inputMode="decimal"
      value={draft}
      disabled={disabled}
      className={className}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false)
        commit(draft)
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          commit(draft)
          ;(e.target as HTMLInputElement).blur()
        } else if (e.key === "ArrowUp") {
          e.preventDefault()
          const next = Number(((Number(draft.replace(",", ".")) || 0) + step).toFixed(3))
          commit(String(next))
        } else if (e.key === "ArrowDown") {
          e.preventDefault()
          const next = Number(((Number(draft.replace(",", ".")) || 0) - step).toFixed(3))
          commit(String(next))
        }
      }}
      onChange={(e) => {
        const raw = e.target.value
        setDraft(raw)
        const normalized = raw.replace(",", ".").trim()
        if (!normalized || normalized === "-" || normalized === "." || normalized.endsWith(".")) {
          return
        }
        const parsed = Number(normalized)
        if (!Number.isFinite(parsed)) return
        if (min !== undefined && parsed < min) return
        if (max !== undefined && parsed > max) return
        onChange(parsed)
      }}
    />
  )
}

function ColorHexInput({
  value,
  onChange,
  showSwatches = false,
}: {
  value: string
  onChange: (hex: string) => void
  showSwatches?: boolean
}) {
  const safeHex = normalizeHexColor(value, "#FFFFFF")
  const [draft, setDraft] = useState(safeHex)

  useEffect(() => {
    setDraft(normalizeHexColor(value, "#FFFFFF"))
  }, [value])

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <label className="relative h-8 w-8 rounded-md border border-border overflow-hidden shrink-0 cursor-pointer shadow-xs">
          <input
            type="color"
            value={safeHex}
            onChange={(e) => {
              const next = e.target.value.toUpperCase()
              setDraft(next)
              onChange(next)
            }}
            className="absolute -inset-2 w-12 h-12 cursor-pointer border-none bg-transparent"
          />
        </label>
        <Input
          value={draft}
          onChange={(e) => {
            const raw = e.target.value
            setDraft(raw)
            if (isValidHexInput(raw)) {
              onChange(normalizeHexColor(raw, safeHex))
            }
          }}
          onBlur={() => setDraft(normalizeHexColor(draft, safeHex))}
          placeholder="#FFFFFF"
          className="h-8 text-xs font-mono uppercase"
          maxLength={7}
        />
      </div>
      {showSwatches && (
        <div className="flex flex-wrap gap-1">
          {QUICK_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => {
                setDraft(hex)
                onChange(hex)
              }}
              title={hex}
              className={cn(
                "w-5 h-5 rounded border transition-transform hover:scale-110",
                safeHex === hex ? "ring-2 ring-blue-500 ring-offset-1 border-blue-500" : "border-slate-300",
              )}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function FontSelect({
  value,
  onChange,
  fonts,
  allowInherit = false,
  inheritLabel = "По умолчанию",
}: {
  value?: string
  onChange: (fontId: string | undefined) => void
  fonts: PriceTagFont[]
  allowInherit?: boolean
  inheritLabel?: string
}) {
  return (
    <Select
      value={value || (allowInherit ? "__inherit__" : BUILTIN_FONTS[0].id)}
      onValueChange={(v) => onChange(v === "__inherit__" ? undefined : v)}
    >
      <SelectTrigger className="h-8 text-xs bg-card">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {allowInherit && (
          <SelectItem value="__inherit__" className="text-xs text-muted-foreground">
            {inheritLabel}
          </SelectItem>
        )}
        {fonts.length > 0 && (
          <>
            <div className="px-2 py-1 text-[10px] font-bold uppercase text-blue-600">
              Загруженные шрифты
            </div>
            {fonts.map((f) => (
              <SelectItem
                key={f.id}
                value={f.id}
                className="text-xs"
                style={{ fontFamily: `'${getCustomFontFamily(f)}', sans-serif` }}
              >
                {f.name}
              </SelectItem>
            ))}
          </>
        )}
        <div className="px-2 py-1 text-[10px] font-bold uppercase text-muted-foreground">
          Встроенные шрифты
        </div>
        {BUILTIN_FONTS.map((f) => (
          <SelectItem
            key={f.id}
            value={f.id}
            className="text-xs"
            style={{ fontFamily: f.family }}
          >
            {f.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function getElementLabel(el: PriceTagElement): string {
  if (el.type === "image") return "Лого / Картинка"
  if (el.type === "price" || el.field === "price") return "Цена"
  if (el.field === "custom") return el.content?.trim() ? `Текст: ${el.content.slice(0, 16)}` : "Свой текст"
  return "Название товара"
}

export function PriceTagTemplateTab({
  products,
  currentUserId = "",
  initialSettings,
  inventorySettings,
  onSave,
  isPending,
}: PriceTagTemplateTabProps) {
  const params = useParams()
  const router = useRouter()
  const clubId = params.clubId as string
  const [isInternalPending, startInternalTransition] = useTransition()
  const saving = Boolean(isPending || isInternalPending)

  const [settings, setSettings] = useState<PriceTagSettings>(() => {
    if (initialSettings?.templates?.length) {
      return {
        ...initialSettings,
        fonts: initialSettings.fonts || [],
        templates: initialSettings.templates.map((t) => ({
          ...t,
          elements: (t.elements || []).filter((e) => e.type !== "barcode" && e.field !== "barcode"),
        })),
      }
    }
    return createDefaultPriceTagSettings()
  })

  const [activeTemplateId, setActiveTemplateId] = useState<string>(
    settings.active_template_id || settings.templates[0]?.id || "",
  )
  const [sidebarTab, setSidebarTab] = useState<"canvas" | "elements" | "fonts">("canvas")
  const [isEditingName, setIsEditingName] = useState(false)
  const [tempName, setTempName] = useState("")
  const [savedNotice, setSavedNotice] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [resizeHandle, setResizeHandle] = useState<string | null>(null)
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(6)
  const [showGrid, setShowGrid] = useState(true)
  const [previewProduct, setPreviewProduct] = useState<Product | null>(products[0] || null)
  const [testLongName, setTestLongName] = useState(false)
  const [scaleOnResize, setScaleOnResize] = useState(true)

  // Print picker modal state
  const [isPrintPickerOpen, setIsPrintPickerOpen] = useState(false)
  const [isPrinterOpen, setIsPrinterOpen] = useState(false)
  const [printSearch, setPrintSearch] = useState("")
  const [selectedPrintIds, setSelectedPrintIds] = useState<Set<number>>(
    () => new Set(products.slice(0, 12).map((p) => p.id)),
  )

  const containerRef = useRef<HTMLDivElement>(null)
  const canvasAreaRef = useRef<HTMLDivElement>(null)

  const activeTemplate = useMemo(
    () => settings.templates.find((t) => t.id === activeTemplateId) || settings.templates[0],
    [settings.templates, activeTemplateId],
  )
  const customFonts = settings.fonts || []

  const selectedElement = useMemo(
    () => activeTemplate?.elements.find((e) => e.id === selectedElementId) || null,
    [activeTemplate, selectedElementId],
  )

  // Inject @font-face rules for all custom & legacy fonts
  const fontFaceCss = useMemo(
    () => buildFontFaceCss(customFonts, settings.templates),
    [customFonts, settings.templates],
  )

  useEffect(() => {
    const styleId = "pricetag-editor-fonts"
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null
    if (!styleEl) {
      styleEl = document.createElement("style")
      styleEl.id = styleId
      document.head.appendChild(styleEl)
    }
    styleEl.textContent = fontFaceCss
  }, [fontFaceCss])

  const handleSaveTemplates = (next: PriceTagSettings) => {
    if (onSave) {
      onSave(next)
      setSavedNotice(true)
      setTimeout(() => setSavedNotice(false), 2000)
      return
    }
    startInternalTransition(async () => {
      await updateInventorySettings(clubId, currentUserId, {
        ...(inventorySettings || {}),
        price_tag_settings: next,
      })
      setSavedNotice(true)
      setTimeout(() => setSavedNotice(false), 2000)
      router.refresh()
    })
  }

  const updateActiveTemplate = (updates: Partial<PriceTagTemplate>) => {
    setSettings((prev) => ({
      ...prev,
      templates: prev.templates.map((t) =>
        t.id === activeTemplateId ? { ...t, ...updates } : t,
      ),
    }))
  }

  const updateDimensions = (newW: number, newH: number) => {
    if (!activeTemplate) return
    const safeW = Math.max(15, Math.min(210, Number(newW) || activeTemplate.width_mm))
    const safeH = Math.max(10, Math.min(297, Number(newH) || activeTemplate.height_mm))
    const nextElements = scaleOnResize
      ? scaleElementsToNewSize(
          activeTemplate.elements,
          activeTemplate.width_mm,
          activeTemplate.height_mm,
          safeW,
          safeH,
        )
      : activeTemplate.elements
    updateActiveTemplate({
      width_mm: safeW,
      height_mm: safeH,
      elements: nextElements,
    })
  }

  const updateElement = (id: string, updates: Partial<PriceTagElement>) => {
    if (!activeTemplate) return
    updateActiveTemplate({
      elements: activeTemplate.elements.map((e) => (e.id === id ? { ...e, ...updates } : e)),
    })
  }

  const addElement = (kind: "name" | "price" | "custom" | "image", imageUrl?: string) => {
    if (!activeTemplate) return
    const w = activeTemplate.width_mm
    const h = activeTemplate.height_mm
    const r = (v: number) => Math.round(v * 2) / 2

    let newEl: PriceTagElement
    if (kind === "price") {
      newEl = {
        id: uuidv4(),
        type: "price",
        field: "price",
        x: r(w * 0.1),
        y: r(h * 0.55),
        width: r(w * 0.8),
        height: r(Math.max(8, h * 0.35)),
        fontSize: r(Math.max(6, h * 0.28)),
        minFontSize: 4,
        fontWeight: "900",
        color: "#0F172A",
        align: "center",
        valign: "middle",
        auto_scale: true,
        currency_symbol: "₽",
        currency_scale: 0.72,
        currency_font_weight: "700",
        currency_color: "#0F172A",
        currency_position: "after",
        currency_gap_mm: 1,
        currency_valign: "baseline",
      }
    } else if (kind === "image") {
      newEl = {
        id: uuidv4(),
        type: "image",
        x: r(w * 0.3),
        y: r(h * 0.08),
        width: r(Math.min(w * 0.4, 24)),
        height: r(Math.min(h * 0.25, 12)),
        image_url: imageUrl,
        object_fit: "contain",
        opacity: 1,
      }
    } else if (kind === "custom") {
      newEl = {
        id: uuidv4(),
        type: "text",
        field: "custom",
        content: "АКЦИЯ",
        x: r(w * 0.1),
        y: r(h * 0.08),
        width: r(w * 0.8),
        height: r(Math.max(5, h * 0.18)),
        fontSize: 4,
        minFontSize: 2,
        fontWeight: "700",
        color: "#0F172A",
        align: "center",
        valign: "middle",
        lineHeight: 1.15,
        wrap_text: true,
        auto_scale: true,
      }
    } else {
      newEl = {
        id: uuidv4(),
        type: "text",
        field: "name",
        x: r(w * 0.06),
        y: r(h * 0.1),
        width: r(w * 0.88),
        height: r(Math.max(8, h * 0.4)),
        fontSize: r(Math.max(4, h * 0.14)),
        minFontSize: 2.5,
        fontWeight: "700",
        color: "#0F172A",
        align: "center",
        valign: "middle",
        lineHeight: 1.15,
        wrap_text: true,
        auto_scale: true,
        max_lines: 3,
      }
    }

    updateActiveTemplate({ elements: [...activeTemplate.elements, newEl] })
    setSelectedElementId(newEl.id)
    setSidebarTab("elements")
  }

  const removeElement = (id: string) => {
    if (!activeTemplate) return
    updateActiveTemplate({ elements: activeTemplate.elements.filter((e) => e.id !== id) })
    if (selectedElementId === id) setSelectedElementId(null)
  }

  const duplicateElement = (id: string) => {
    if (!activeTemplate) return
    const el = activeTemplate.elements.find((e) => e.id === id)
    if (!el) return
    const copy: PriceTagElement = {
      ...el,
      id: uuidv4(),
      x: Math.min(activeTemplate.width_mm - 5, el.x + 2),
      y: Math.min(activeTemplate.height_mm - 5, el.y + 2),
    }
    updateActiveTemplate({ elements: [...activeTemplate.elements, copy] })
    setSelectedElementId(copy.id)
  }

  const moveElementLayer = (id: string, dir: -1 | 1) => {
    if (!activeTemplate) return
    const idx = activeTemplate.elements.findIndex((e) => e.id === id)
    if (idx < 0) return
    const target = idx + dir
    if (target < 0 || target >= activeTemplate.elements.length) return
    const next = [...activeTemplate.elements]
    const [item] = next.splice(idx, 1)
    next.splice(target, 0, item)
    updateActiveTemplate({ elements: next })
  }

  const applyPreset = (presetId: LayoutPresetId) => {
    if (!activeTemplate) return
    const existingLogo = activeTemplate.elements.find((e) => e.type === "image" && e.image_url)?.image_url
    const preset = createLayoutPresetElements(
      presetId,
      activeTemplate.width_mm,
      activeTemplate.height_mm,
      { existingLogoUrl: existingLogo },
    )
    updateActiveTemplate({
      ...(preset.background_color ? { background_color: preset.background_color } : {}),
      elements: preset.elements,
    })
    setSelectedElementId(preset.elements[0]?.id || null)
  }

  // Upload helper (preserveOriginal=1 for crisp print backgrounds, SVG/PNG logos & font files)
  const uploadRawFile = async (file: File): Promise<{ url: string; fileName: string }> => {
    const formData = new FormData()
    formData.append("file", file)
    formData.append("preserveOriginal", "1")
    const res = await fetch("/api/upload", { method: "POST", body: formData })
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Ошибка загрузки" }))
      throw new Error(err.error || `Upload failed (${res.status})`)
    }
    return res.json()
  }

  const handleBackgroundUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setIsUploading(true)
    try {
      const data = await uploadRawFile(file)
      updateActiveTemplate({ background_image_url: data.url })
    } catch (err) {
      console.error(err)
      alert("Ошибка при загрузке фона")
    } finally {
      setIsUploading(false)
    }
  }

  const handleLogoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    targetElementId?: string,
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setIsUploading(true)
    try {
      const data = await uploadRawFile(file)
      if (targetElementId) {
        updateElement(targetElementId, { image_url: data.url })
      } else {
        addElement("image", data.url)
      }
    } catch (err) {
      console.error(err)
      alert("Ошибка при загрузке изображения")
    } finally {
      setIsUploading(false)
    }
  }

  const handleFontsUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ""
    if (!files.length) return
    setIsUploading(true)
    try {
      const uploaded: PriceTagFont[] = []
      for (const file of files) {
        const data = await uploadRawFile(file)
        const cleanName = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Шрифт"
        uploaded.push({
          id: uuidv4(),
          name: cleanName,
          url: data.url,
          format: getFontFormatHint(file.name),
        })
      }
      setSettings((prev) => ({
        ...prev,
        fonts: [...(prev.fonts || []), ...uploaded],
      }))
    } catch (err) {
      console.error(err)
      alert("Ошибка при загрузке шрифта")
    } finally {
      setIsUploading(false)
    }
  }

  const renameCustomFont = (fontId: string, name: string) => {
    setSettings((prev) => ({
      ...prev,
      fonts: (prev.fonts || []).map((f) => (f.id === fontId ? { ...f, name } : f)),
    }))
  }

  const deleteCustomFont = (fontId: string) => {
    setSettings((prev) => ({
      ...prev,
      fonts: (prev.fonts || []).filter((f) => f.id !== fontId),
      templates: prev.templates.map((t) => ({
        ...t,
        font_id: t.font_id === fontId ? undefined : t.font_id,
        elements: t.elements.map((el) => ({
          ...el,
          font_id: el.font_id === fontId ? undefined : el.font_id,
          currency_font_id: el.currency_font_id === fontId ? undefined : el.currency_font_id,
        })),
      })),
    }))
  }

  // Template CRUD
  const addTemplate = () => {
    const preset = createLayoutPresetElements("classic", 58, 40)
    const newTpl: PriceTagTemplate = {
      id: uuidv4(),
      name: `Шаблон ${settings.templates.length + 1}`,
      width_mm: 58,
      height_mm: 40,
      background_color: preset.background_color || "#FFFFFF",
      background_size: "cover",
      show_decimals: false,
      cut_line_color: "#CBD5E1",
      page_orientation: "auto",
      elements: preset.elements,
    }
    setSettings((prev) => ({ ...prev, templates: [...prev.templates, newTpl] }))
    setActiveTemplateId(newTpl.id)
    setSelectedElementId(null)
  }

  const duplicateTemplate = () => {
    if (!activeTemplate) return
    const newTpl: PriceTagTemplate = {
      ...activeTemplate,
      id: uuidv4(),
      name: `${activeTemplate.name} (копия)`,
      elements: activeTemplate.elements.map((e) => ({ ...e, id: uuidv4() })),
    }
    setSettings((prev) => ({ ...prev, templates: [...prev.templates, newTpl] }))
    setActiveTemplateId(newTpl.id)
    setSelectedElementId(null)
  }

  const deleteTemplate = () => {
    if (settings.templates.length <= 1) return
    const nextTemplates = settings.templates.filter((t) => t.id !== activeTemplateId)
    setSettings((prev) => ({ ...prev, templates: nextTemplates }))
    setActiveTemplateId(nextTemplates[0]?.id || "")
    setSelectedElementId(null)
  }

  // Drag & resize on canvas
  const handleMouseDown = (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    setSelectedElementId(id)
    setSidebarTab("elements")
    const el = activeTemplate?.elements.find((item) => item.id === id)
    if (el && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      const mouseX = (e.clientX - rect.left) / zoom
      const mouseY = (e.clientY - rect.top) / zoom
      setDragOffset({ x: mouseX - el.x, y: mouseY - el.y })
      setIsDragging(true)
      setResizeHandle(null)
    }
  }

  const handleResizeMouseDown = (e: React.MouseEvent, id: string, handle: string) => {
    e.stopPropagation()
    setSelectedElementId(id)
    setResizeHandle(handle)
    setIsDragging(false)
  }

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!selectedElementId || !containerRef.current || !activeTemplate) return
      if (!isDragging && !resizeHandle) return

      const rect = containerRef.current.getBoundingClientRect()
      const mouseX = (e.clientX - rect.left) / zoom
      const mouseY = (e.clientY - rect.top) / zoom

      if (isDragging) {
        const el = activeTemplate.elements.find((item) => item.id === selectedElementId)
        if (!el) return
        const elW = el.width || 20
        const elH = el.height || 10
        const roundedX = Math.round((mouseX - dragOffset.x) * 2) / 2
        const roundedY = Math.round((mouseY - dragOffset.y) * 2) / 2
        const safeX = Math.max(-elW + 3, Math.min(roundedX, activeTemplate.width_mm - 3))
        const safeY = Math.max(-elH + 3, Math.min(roundedY, activeTemplate.height_mm - 3))
        updateElement(selectedElementId, { x: safeX, y: safeY })
      } else if (resizeHandle) {
        const el = activeTemplate.elements.find((item) => item.id === selectedElementId)
        if (!el) return
        const h = resizeHandle.toLowerCase()
        let newX = el.x
        let newY = el.y
        let newW = el.width || 20
        let newH = el.height || 10

        if (h.includes("right")) {
          newW = Math.max(4, mouseX - el.x)
        } else if (h.includes("left")) {
          const fixedRight = el.x + (el.width || 20)
          newW = Math.max(4, fixedRight - mouseX)
          newX = fixedRight - newW
        }

        if (h.includes("bottom")) {
          newH = Math.max(4, mouseY - el.y)
        } else if (h.includes("top")) {
          const fixedBottom = el.y + (el.height || 10)
          newH = Math.max(4, fixedBottom - mouseY)
          newY = fixedBottom - newH
        }

        updateElement(selectedElementId, {
          x: Math.round(newX * 2) / 2,
          y: Math.round(newY * 2) / 2,
          width: Math.round(newW * 2) / 2,
          height: Math.round(newH * 2) / 2,
        })
      }
    }

    const handleMouseUp = () => {
      setIsDragging(false)
      setResizeHandle(null)
    }

    if (isDragging || resizeHandle) {
      window.addEventListener("mousemove", handleMouseMove)
      window.addEventListener("mouseup", handleMouseUp)
    }
    return () => {
      window.removeEventListener("mousemove", handleMouseMove)
      window.removeEventListener("mouseup", handleMouseUp)
    }
  }, [isDragging, resizeHandle, selectedElementId, zoom, activeTemplate, dragOffset])

  // Keyboard nudging & delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!selectedElementId || !activeTemplate) return
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      const el = activeTemplate.elements.find((item) => item.id === selectedElementId)
      if (!el) return

      const step = e.shiftKey ? 2 : 0.5
      if (e.key === "ArrowLeft") {
        e.preventDefault()
        updateElement(el.id, { x: Math.round((el.x - step) * 2) / 2 })
      } else if (e.key === "ArrowRight") {
        e.preventDefault()
        updateElement(el.id, { x: Math.round((el.x + step) * 2) / 2 })
      } else if (e.key === "ArrowUp") {
        e.preventDefault()
        updateElement(el.id, { y: Math.round((el.y - step) * 2) / 2 })
      } else if (e.key === "ArrowDown") {
        e.preventDefault()
        updateElement(el.id, { y: Math.round((el.y + step) * 2) / 2 })
      } else if (e.key === "Delete") {
        e.preventDefault()
        removeElement(el.id)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [selectedElementId, activeTemplate])

  const fitZoom = () => {
    if (!canvasAreaRef.current || !activeTemplate) return
    const rect = canvasAreaRef.current.getBoundingClientRect()
    const availW = Math.max(200, rect.width - 96)
    const availH = Math.max(200, rect.height - 140)
    const next = Math.max(2, Math.min(12, Math.floor(Math.min(availW / activeTemplate.width_mm, availH / activeTemplate.height_mm))))
    setZoom(next)
  }

  const alignElementX = (el: PriceTagElement, mode: "left" | "center" | "right") => {
    if (!activeTemplate) return
    const elW = el.width || 20
    const nextX =
      mode === "left" ? 0 : mode === "right" ? activeTemplate.width_mm - elW : (activeTemplate.width_mm - elW) / 2
    updateElement(el.id, { x: Math.round(nextX * 2) / 2 })
  }

  const alignElementY = (el: PriceTagElement, mode: "top" | "middle" | "bottom") => {
    if (!activeTemplate) return
    const elH = el.height || 10
    const nextY =
      mode === "top" ? 0 : mode === "bottom" ? activeTemplate.height_mm - elH : (activeTemplate.height_mm - elH) / 2
    updateElement(el.id, { y: Math.round(nextY * 2) / 2 })
  }

  if (!activeTemplate) return null

  const pxGuide = getBackgroundPxGuide(activeTemplate.width_mm, activeTemplate.height_mm)
  const a4Layout = calculateA4SheetLayout(
    activeTemplate.width_mm,
    activeTemplate.height_mm,
    activeTemplate.page_orientation || "auto",
  )
  const templateFontFamily = resolveFontFamily(
    {
      fontId: activeTemplate.font_id,
      legacyFamily: activeTemplate.font_family,
      legacyUrl: activeTemplate.font_url,
    },
    customFonts,
  )

  const filteredPrintProducts = products.filter((p) => {
    if (!printSearch.trim()) return true
    const q = printSearch.toLowerCase()
    return (
      p.name.toLowerCase().includes(q) ||
      (p.price_tag_name || "").toLowerCase().includes(q)
    )
  })

  const selectedPrintProducts = products.filter((p) => selectedPrintIds.has(p.id))

  return (
    <>
      {/* Mobile / Tablet Stub */}
      <div className="lg:hidden bg-card rounded-2xl border border-border p-8 text-center space-y-3 shadow-xs">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 flex items-center justify-center">
          <Monitor className="h-6 w-6" />
        </div>
        <div className="space-y-1 max-w-sm mx-auto">
          <h3 className="text-base font-bold text-foreground">
            Редактор ценников доступен только с ПК
          </h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Для точной настройки макета в миллиметрах, загрузки шрифтов и печати на A4 откройте этот раздел на компьютере или ноутбуке.
          </p>
        </div>
      </div>

      {/* Desktop Editor */}
      <div className="hidden lg:block space-y-4">
        {/* Top Bar: Template Management & Actions */}
        <div className="bg-card p-3.5 rounded-xl border border-border shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Select
              value={activeTemplateId}
              onValueChange={(id) => {
                setActiveTemplateId(id)
                setSelectedElementId(null)
              }}
            >
              <SelectTrigger className="h-9 w-[200px] bg-muted/50 border-border font-semibold text-xs">
                <SelectValue placeholder="Шаблон" />
              </SelectTrigger>
              <SelectContent>
                {settings.templates.map((t) => (
                  <SelectItem key={t.id} value={t.id} className="text-xs font-medium">
                    {t.name} ({t.width_mm}×{t.height_mm} мм)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {isEditingName ? (
              <div className="flex items-center gap-1">
                <Input
                  value={tempName}
                  onChange={(e) => setTempName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      updateActiveTemplate({ name: tempName.trim() || activeTemplate.name })
                      setIsEditingName(false)
                    }
                  }}
                  className="h-8 w-[180px] text-xs"
                  autoFocus
                />
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 text-emerald-600"
                  onClick={() => {
                    updateActiveTemplate({ name: tempName.trim() || activeTemplate.name })
                    setIsEditingName(false)
                  }}
                >
                  <Check className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 text-rose-500"
                  onClick={() => setIsEditingName(false)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setTempName(activeTemplate.name)
                  setIsEditingName(true)
                }}
                title="Переименовать шаблон"
              >
                <Edit2 className="h-3.5 w-3.5 mr-1.5" />
                Переименовать
              </Button>
            )}

            <div className="flex items-center gap-1 border-l pl-3">
              <Button variant="outline" size="sm" className="h-8 text-xs" onClick={duplicateTemplate}>
                <Copy className="h-3.5 w-3.5 mr-1.5" />
                Копия
              </Button>
              <Button variant="outline" size="sm" className="h-8 text-xs" onClick={addTemplate}>
                <Plus className="h-3.5 w-3.5 mr-1.5" />
                Новый
              </Button>
              {settings.templates.length > 1 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-rose-500"
                  onClick={deleteTemplate}
                  title="Удалить шаблон"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-9 text-xs font-semibold"
              onClick={() => setIsPrintPickerOpen(true)}
            >
              <Printer className="h-3.5 w-3.5 mr-1.5" />
              Печать A4
            </Button>
            <Button
              size="sm"
              className="h-9 px-4 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white"
              onClick={() => handleSaveTemplates({ ...settings, active_template_id: activeTemplateId })}
              disabled={saving}
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
              ) : savedNotice ? (
                <Check className="h-3.5 w-3.5 mr-1.5" />
              ) : (
                <Save className="h-3.5 w-3.5 mr-1.5" />
              )}
              {savedNotice ? "Сохранено" : "Сохранить"}
            </Button>
          </div>
        </div>
      </div>

      {/* Main Editor Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Sidebar */}
        <Card className="lg:col-span-4 border-border shadow-xs overflow-hidden">
          {/* Sidebar Tabs */}
          <div className="grid grid-cols-3 border-b bg-muted/40 p-1 gap-1">
            <button
              type="button"
              onClick={() => setSidebarTab("canvas")}
              className={cn(
                "flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold transition-colors",
                sidebarTab === "canvas"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Sliders className="h-3.5 w-3.5" />
              Холст
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab("elements")}
              className={cn(
                "flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold transition-colors",
                sidebarTab === "elements"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Layers className="h-3.5 w-3.5" />
              Элементы ({activeTemplate.elements.length})
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab("fonts")}
              className={cn(
                "flex items-center justify-center gap-1.5 py-2 rounded-md text-xs font-semibold transition-colors",
                sidebarTab === "fonts"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Type className="h-3.5 w-3.5" />
              Шрифты ({customFonts.length})
            </button>
          </div>

          <CardContent className="p-4 space-y-5 max-h-[72vh] overflow-y-auto">
            {/* TAB 1: CANVAS */}
            {sidebarTab === "canvas" && (
              <>
                {/* Size in mm */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Размер ценника (1:1 мм)
                    </Label>
                    <span className="text-[11px] font-semibold text-blue-600 bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 rounded">
                      A4: {a4Layout.perPage} шт. ({a4Layout.cols}×{a4Layout.rows})
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground">Ширина (мм)</Label>
                      <NumberInput
                        step={0.5}
                        min={15}
                        max={210}
                        value={activeTemplate.width_mm}
                        onChange={(val) => updateDimensions(val, activeTemplate.height_mm)}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground">Высота (мм)</Label>
                      <NumberInput
                        step={0.5}
                        min={10}
                        max={297}
                        value={activeTemplate.height_mm}
                        onChange={(val) => updateDimensions(activeTemplate.width_mm, val)}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {TAG_SIZE_PRESETS.map((preset) => {
                      const active =
                        activeTemplate.width_mm === preset.width_mm &&
                        activeTemplate.height_mm === preset.height_mm
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => updateDimensions(preset.width_mm, preset.height_mm)}
                          className={cn(
                            "px-2 py-1 rounded text-[10px] font-medium border transition-colors",
                            active
                              ? "bg-blue-600 text-white border-blue-600"
                              : "bg-muted/40 hover:bg-muted text-foreground border-border",
                          )}
                        >
                          {preset.label}
                        </button>
                      )
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <Label className="text-[11px] text-muted-foreground">
                      Пропорционально сдвигать элементы при смене размера
                    </Label>
                    <Switch checked={scaleOnResize} onCheckedChange={setScaleOnResize} />
                  </div>
                </div>

                {/* Layout Presets */}
                <div className="space-y-2 pt-3 border-t">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                    Готовые раскладки
                  </Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: "classic", label: "Классический" },
                        { id: "logo-top", label: "Лого сверху" },
                        { id: "logo-left", label: "Лого слева" },
                        { id: "big-price", label: "Крупная цена" },
                        { id: "dark-modern", label: "Тёмный стиль" },
                      ] as { id: LayoutPresetId; label: string }[]
                    ).map((p) => (
                      <Button
                        key={p.id}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-[11px] justify-start"
                        onClick={() => applyPreset(p.id)}
                      >
                        {p.label}
                      </Button>
                    ))}
                  </div>
                </div>

                {/* Background Color (Picker + HEX) */}
                <div className="space-y-2 pt-3 border-t">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Цвет фона (код и палитра)
                  </Label>
                  <ColorHexInput
                    value={activeTemplate.background_color || "#FFFFFF"}
                    onChange={(hex) => updateActiveTemplate({ background_color: hex })}
                    showSwatches
                  />
                </div>

                {/* Background Image + PX Cheat-Sheet */}
                <div className="space-y-2.5 pt-3 border-t">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Изображение фона
                  </Label>
                  <div className="rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/50 p-2.5 text-[11px] space-y-1">
                    <div className="font-semibold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                      <Info className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                      Памятка размера фона для {activeTemplate.width_mm}×{activeTemplate.height_mm} мм
                    </div>
                    <div className="text-blue-800/90 dark:text-blue-300 leading-relaxed">
                      • <b>300 DPI (идеально для печати):</b>{" "}
                      <span className="font-mono font-bold">
                        {pxGuide.dpi300.width} × {pxGuide.dpi300.height} px
                      </span>
                      <br />
                      • <b>150 DPI (минимум):</b>{" "}
                      <span className="font-mono">
                        {pxGuide.dpi150.width} × {pxGuide.dpi150.height} px
                      </span>
                      <br />
                      • Пропорция сторон: <span className="font-mono">{pxGuide.aspectRatio}:1</span>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1 h-8 text-xs relative" disabled={isUploading}>
                      {isUploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                      ) : (
                        <Upload className="h-3.5 w-3.5 mr-1.5" />
                      )}
                      {activeTemplate.background_image_url ? "Заменить фон" : "Загрузить фон"}
                      <input
                        type="file"
                        accept="image/*,.svg"
                        className="absolute inset-0 opacity-0 cursor-pointer"
                        onChange={handleBackgroundUpload}
                      />
                    </Button>
                    {activeTemplate.background_image_url && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-rose-500"
                        onClick={() => updateActiveTemplate({ background_image_url: undefined })}
                        title="Убрать фон"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>

                  {activeTemplate.background_image_url && (
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground">Масштабирование фона</Label>
                      <Select
                        value={activeTemplate.background_size || "cover"}
                        onValueChange={(v) =>
                          updateActiveTemplate({
                            background_size: v as "cover" | "contain" | "100% 100%",
                          })
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="cover" className="text-xs">Заполнить без полей (cover)</SelectItem>
                          <SelectItem value="contain" className="text-xs">Вместить целиком (contain)</SelectItem>
                          <SelectItem value="100% 100%" className="text-xs">Растянуть точно по размеру</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>

                {/* Default Font, Decimals, A4 Settings */}
                <div className="space-y-3 pt-3 border-t">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Базовый шрифт шаблона
                    </Label>
                    <FontSelect
                      value={activeTemplate.font_id}
                      onChange={(font_id) => updateActiveTemplate({ font_id })}
                      fonts={customFonts}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <Label className="text-xs font-medium">Показывать копейки</Label>
                      <p className="text-[10px] text-muted-foreground">199.00 или 199</p>
                    </div>
                    <Switch
                      checked={Boolean(activeTemplate.show_decimals)}
                      onCheckedChange={(val) => updateActiveTemplate({ show_decimals: val })}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground">Ориентация A4</Label>
                      <Select
                        value={activeTemplate.page_orientation || "auto"}
                        onValueChange={(v) =>
                          updateActiveTemplate({
                            page_orientation: v as "auto" | "portrait" | "landscape",
                          })
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="auto" className="text-xs">Авто (макс. шт.)</SelectItem>
                          <SelectItem value="portrait" className="text-xs">Книжная</SelectItem>
                          <SelectItem value="landscape" className="text-xs">Альбомная</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground">Цвет линии реза (1px)</Label>
                      <ColorHexInput
                        value={activeTemplate.cut_line_color || "#CBD5E1"}
                        onChange={(hex) => updateActiveTemplate({ cut_line_color: hex })}
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* TAB 2: ELEMENTS & INSPECTOR */}
            {sidebarTab === "elements" && (
              <>
                {/* Add Buttons (NO barcode) */}
                <div className="space-y-2">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Добавить элемент
                  </Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs justify-start"
                      onClick={() => addElement("name")}
                    >
                      <Type className="h-3.5 w-3.5 mr-1.5 text-blue-600" />
                      Название
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs justify-start"
                      onClick={() => addElement("price")}
                    >
                      <DollarSign className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                      Цена
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs justify-start"
                      onClick={() => addElement("custom")}
                    >
                      <Plus className="h-3.5 w-3.5 mr-1.5 text-violet-600" />
                      Свой текст
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs justify-start relative"
                      disabled={isUploading}
                    >
                      <ImageIcon className="h-3.5 w-3.5 mr-1.5 text-amber-600" />
                      Лого SVG/PNG
                      <input
                        type="file"
                        accept=".svg,.png,.webp,.jpg,.jpeg,image/svg+xml,image/png"
                        className="absolute inset-0 opacity-0 cursor-pointer"
                        onChange={(e) => handleLogoUpload(e)}
                      />
                    </Button>
                  </div>
                </div>

                {/* Layers list */}
                <div className="space-y-1.5 pt-2 border-t">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Слои на ценнике
                  </Label>
                  <div className="space-y-1 max-h-[160px] overflow-y-auto">
                    {activeTemplate.elements.map((el, idx) => (
                      <div
                        key={el.id}
                        onClick={() => setSelectedElementId(el.id)}
                        className={cn(
                          "flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors",
                          selectedElementId === el.id
                            ? "border-blue-500 bg-blue-50/60 dark:bg-blue-950/30 font-semibold"
                            : "border-border hover:bg-muted/50",
                        )}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {el.type === "image" ? (
                            <ImageIcon className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                          ) : el.type === "price" || el.field === "price" ? (
                            <DollarSign className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <Type className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                          )}
                          <span className="truncate">{getElementLabel(el)}</span>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation()
                              moveElementLayer(el.id, -1)
                            }}
                            title="Ниже"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            disabled={idx === activeTemplate.elements.length - 1}
                            onClick={(e) => {
                              e.stopPropagation()
                              moveElementLayer(el.id, 1)
                            }}
                            title="Выше"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            onClick={(e) => {
                              e.stopPropagation()
                              duplicateElement(el.id)
                            }}
                            title="Дублировать"
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-rose-500 hover:text-rose-600"
                            onClick={(e) => {
                              e.stopPropagation()
                              removeElement(el.id)
                            }}
                            title="Удалить"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Selected Element Inspector */}
                {selectedElement ? (
                  <div className="space-y-4 pt-3 border-t">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-blue-600">
                        Настройки: {getElementLabel(selectedElement)}
                      </span>
                    </div>

                    {/* Geometry (X, Y, W, H in mm) */}
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { key: "x", label: "X мм", min: -50, max: 300 },
                          { key: "y", label: "Y мм", min: -50, max: 300 },
                          { key: "width", label: "Ш мм", min: 4, max: 300 },
                          { key: "height", label: "В мм", min: 4, max: 300 },
                        ] as const
                      ).map((f) => (
                        <div key={f.key} className="space-y-0.5">
                          <Label className="text-[9px] uppercase text-muted-foreground">{f.label}</Label>
                          <NumberInput
                            step={0.5}
                            min={f.min}
                            max={f.max}
                            className="h-7 text-[11px] font-mono px-1.5"
                            value={selectedElement[f.key] ?? 0}
                            onChange={(val) =>
                              updateElement(selectedElement.id, {
                                [f.key]: val,
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>

                    {/* Quick Canvas Alignment */}
                    <div className="flex items-center justify-between gap-2 bg-muted/40 rounded-lg px-2 py-1.5">
                      <div className="flex items-center gap-0.5">
                        <span className="text-[9px] font-bold text-muted-foreground mr-1">X:</span>
                        <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => alignElementX(selectedElement, "left")} title="К левому краю">
                          <AlignLeft className="h-3 w-3" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => alignElementX(selectedElement, "center")} title="По центру X">
                          <AlignCenter className="h-3 w-3" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => alignElementX(selectedElement, "right")} title="К правому краю">
                          <AlignRight className="h-3 w-3" />
                        </Button>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <span className="text-[9px] font-bold text-muted-foreground mr-1">Y:</span>
                        <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => alignElementY(selectedElement, "top")} title="К верхнему краю">
                          <div className="rotate-90"><AlignLeft className="h-3 w-3" /></div>
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => alignElementY(selectedElement, "middle")} title="По центру Y">
                          <div className="rotate-90"><AlignCenter className="h-3 w-3" /></div>
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => alignElementY(selectedElement, "bottom")} title="К нижнему краю">
                          <div className="rotate-90"><AlignRight className="h-3 w-3" /></div>
                        </Button>
                      </div>
                    </div>

                    {/* IMAGE INSPECTOR */}
                    {selectedElement.type === "image" ? (
                      <div className="space-y-3">
                        <div className="flex gap-2">
                          <Button variant="outline" size="sm" className="flex-1 h-8 text-xs relative" disabled={isUploading}>
                            {isUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Upload className="h-3.5 w-3.5 mr-1.5" />}
                            {selectedElement.image_url ? "Заменить SVG / PNG" : "Загрузить SVG / PNG"}
                            <input
                              type="file"
                              accept=".svg,.png,.webp,.jpg,.jpeg,image/svg+xml,image/png"
                              className="absolute inset-0 opacity-0 cursor-pointer"
                              onChange={(e) => handleLogoUpload(e, selectedElement.id)}
                            />
                          </Button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground">Вписывание</Label>
                            <Select
                              value={selectedElement.object_fit || "contain"}
                              onValueChange={(v) =>
                                updateElement(selectedElement.id, {
                                  object_fit: v as "contain" | "cover" | "fill",
                                })
                              }
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="contain" className="text-xs">Вместить (пропорции)</SelectItem>
                                <SelectItem value="cover" className="text-xs">Заполнить (обрезка)</SelectItem>
                                <SelectItem value="fill" className="text-xs">Растянуть</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground">
                              Прозрачность ({Math.round((selectedElement.opacity ?? 1) * 100)}%)
                            </Label>
                            <input
                              type="range"
                              min={10}
                              max={100}
                              value={Math.round((selectedElement.opacity ?? 1) * 100)}
                              onChange={(e) =>
                                updateElement(selectedElement.id, {
                                  opacity: Number(e.target.value) / 100,
                                })
                              }
                              className="w-full h-8 accent-blue-600"
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* TEXT / PRICE INSPECTOR */
                      <div className="space-y-3">
                        {selectedElement.field === "custom" && (
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground">Свой текст</Label>
                            <Input
                              value={selectedElement.content || ""}
                              onChange={(e) => updateElement(selectedElement.id, { content: e.target.value })}
                              placeholder="Например: ХИТ ПРОДАЖ"
                              className="h-8 text-xs"
                            />
                          </div>
                        )}

                        {selectedElement.field === "name" && (
                          <div className="text-[11px] text-muted-foreground bg-muted/50 rounded-md px-2.5 py-1.5">
                            Берётся «Название для ценника» из карточки товара, а если оно пустое — обычное название.
                          </div>
                        )}

                        {/* Font family */}
                        <div className="space-y-1">
                          <Label className="text-[10px] text-muted-foreground">
                            {selectedElement.type === "price" || selectedElement.field === "price"
                              ? "Шрифт цифр цены"
                              : "Шрифт текста"}
                          </Label>
                          <FontSelect
                            value={selectedElement.font_id}
                            onChange={(font_id) =>
                              updateElement(selectedElement.id, {
                                font_id,
                                font_family: undefined,
                                font_url: undefined,
                              })
                            }
                            fonts={customFonts}
                            allowInherit
                            inheritLabel="Как у шаблона"
                          />
                        </div>

                        {/* Size, Min size, Weight */}
                        <div className="grid grid-cols-3 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground">Размер (мм)</Label>
                            <NumberInput
                              step={0.5}
                              min={1.5}
                              max={60}
                              className="h-8 text-xs font-mono"
                              value={selectedElement.fontSize ?? 6}
                              onChange={(val) =>
                                updateElement(selectedElement.id, {
                                  fontSize: val,
                                })
                              }
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground">Мин. (мм)</Label>
                            <NumberInput
                              step={0.5}
                              min={1.5}
                              max={30}
                              disabled={!(selectedElement.auto_scale ?? true)}
                              className="h-8 text-xs font-mono"
                              value={selectedElement.minFontSize ?? (selectedElement.type === "price" ? 4 : 2.5)}
                              onChange={(val) =>
                                updateElement(selectedElement.id, {
                                  minFontSize: val,
                                })
                              }
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground">Насыщенность</Label>
                            <Select
                              value={String(selectedElement.fontWeight || (selectedElement.type === "price" ? "900" : "700"))}
                              onValueChange={(v) => updateElement(selectedElement.id, { fontWeight: v })}
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {FONT_WEIGHTS.map((w) => (
                                  <SelectItem key={w.value} value={w.value} className="text-xs">
                                    {w.value}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        {/* Color */}
                        <div className="space-y-1">
                          <Label className="text-[10px] text-muted-foreground">
                            {selectedElement.type === "price" || selectedElement.field === "price"
                              ? "Цвет цифр цены"
                              : "Цвет текста"}
                          </Label>
                          <ColorHexInput
                            value={selectedElement.color || "#0F172A"}
                            onChange={(hex) => updateElement(selectedElement.id, { color: hex })}
                          />
                        </div>

                        {/* Text Alignment & Auto-fit */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground">Выравнивание X</Label>
                            <div className="grid grid-cols-3 gap-1">
                              {(["left", "center", "right"] as const).map((a) => (
                                <Button
                                  key={a}
                                  type="button"
                                  size="sm"
                                  variant={(selectedElement.align || "center") === a ? "default" : "outline"}
                                  className="h-7 px-0"
                                  onClick={() => updateElement(selectedElement.id, { align: a })}
                                >
                                  {a === "left" ? <AlignLeft className="h-3.5 w-3.5" /> : a === "center" ? <AlignCenter className="h-3.5 w-3.5" /> : <AlignRight className="h-3.5 w-3.5" />}
                                </Button>
                              ))}
                            </div>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[10px] text-muted-foreground">Выравнивание Y</Label>
                            <Select
                              value={selectedElement.valign || "middle"}
                              onValueChange={(v) =>
                                updateElement(selectedElement.id, {
                                  valign: v as "top" | "middle" | "bottom",
                                })
                              }
                            >
                              <SelectTrigger className="h-7 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="top" className="text-xs">Сверху</SelectItem>
                                <SelectItem value="middle" className="text-xs">По центру</SelectItem>
                                <SelectItem value="bottom" className="text-xs">Снизу</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <div>
                            <Label className="text-xs font-medium">Авто-подгонка размера</Label>
                            <p className="text-[10px] text-muted-foreground">
                              Автоматически уменьшает шрифт, чтобы текст поместился
                            </p>
                          </div>
                          <Switch
                            checked={selectedElement.auto_scale ?? true}
                            onCheckedChange={(v) => updateElement(selectedElement.id, { auto_scale: v })}
                          />
                        </div>

                        {selectedElement.type !== "price" && selectedElement.field !== "price" && (
                          <div className="space-y-2.5 pt-2 border-t">
                            <div className="flex items-center justify-between">
                              <Label className="text-xs font-medium">Перенос по словам</Label>
                              <Switch
                                checked={selectedElement.wrap_text ?? true}
                                onCheckedChange={(v) => updateElement(selectedElement.id, { wrap_text: v })}
                              />
                            </div>
                            <div className="flex items-center justify-between">
                              <Label className="text-xs font-medium">Заглавные буквы (CAPS)</Label>
                              <Switch
                                checked={Boolean(selectedElement.uppercase)}
                                onCheckedChange={(v) => updateElement(selectedElement.id, { uppercase: v })}
                              />
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground">Макс. строк</Label>
                                <Select
                                  value={String(selectedElement.max_lines || 0)}
                                  onValueChange={(v) =>
                                    updateElement(selectedElement.id, {
                                      max_lines: Number(v) || undefined,
                                    })
                                  }
                                >
                                  <SelectTrigger className="h-7 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="0" className="text-xs">Авто</SelectItem>
                                    <SelectItem value="1" className="text-xs">1</SelectItem>
                                    <SelectItem value="2" className="text-xs">2</SelectItem>
                                    <SelectItem value="3" className="text-xs">3</SelectItem>
                                    <SelectItem value="4" className="text-xs">4</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground">Интервал строк</Label>
                                <NumberInput
                                  step={0.05}
                                  min={0.8}
                                  max={2}
                                  className="h-7 text-xs font-mono"
                                  value={selectedElement.lineHeight ?? 1.15}
                                  onChange={(val) =>
                                    updateElement(selectedElement.id, {
                                      lineHeight: val,
                                    })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground">Трекинг (em)</Label>
                                <NumberInput
                                  step={0.02}
                                  min={-0.1}
                                  max={0.5}
                                  className="h-7 text-xs font-mono"
                                  value={selectedElement.letterSpacing ?? 0}
                                  onChange={(val) =>
                                    updateElement(selectedElement.id, {
                                      letterSpacing: val,
                                    })
                                  }
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {/* CURRENCY SETTINGS (Only for Price element) */}
                        {(selectedElement.type === "price" || selectedElement.field === "price") && (
                          <div className="space-y-3 pt-3 border-t border-blue-200/60 dark:border-blue-900/40">
                            <Label className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
                              Знак валюты (свой символ и шрифт)
                            </Label>

                            <div className="space-y-1.5">
                              <Label className="text-[10px] text-muted-foreground">
                                Символ / текст валюты (введите любой символ с клавиатуры)
                              </Label>
                              <div className="flex gap-1.5">
                                <Input
                                  value={
                                    selectedElement.currency_symbol !== undefined
                                      ? selectedElement.currency_symbol
                                      : "₽"
                                  }
                                  onChange={(e) =>
                                    updateElement(selectedElement.id, {
                                      currency_symbol: e.target.value,
                                    })
                                  }
                                  placeholder="₽, р., RUB или символ шрифта"
                                  className="h-8 text-xs font-semibold"
                                />
                                {selectedElement.currency_symbol !== "" && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 px-2 text-[10px] text-muted-foreground"
                                    onClick={() =>
                                      updateElement(selectedElement.id, { currency_symbol: "" })
                                    }
                                    title="Скрыть знак валюты"
                                  >
                                    Убрать
                                  </Button>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {QUICK_CURRENCY_SYMBOLS.map((sym) => (
                                  <button
                                    key={sym}
                                    type="button"
                                    onClick={() =>
                                      updateElement(selectedElement.id, { currency_symbol: sym })
                                    }
                                    className={cn(
                                      "px-2 py-0.5 rounded border text-[11px] font-medium transition-colors",
                                      (selectedElement.currency_symbol ?? "₽") === sym
                                        ? "bg-blue-600 text-white border-blue-600"
                                        : "bg-muted/40 hover:bg-muted border-border",
                                    )}
                                  >
                                    {sym}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="space-y-1">
                              <Label className="text-[10px] text-muted-foreground">Шрифт знака валюты</Label>
                              <FontSelect
                                value={selectedElement.currency_font_id}
                                onChange={(currency_font_id) =>
                                  updateElement(selectedElement.id, {
                                    currency_font_id,
                                    currency_font_family: undefined,
                                    currency_font_url: undefined,
                                  })
                                }
                                fonts={customFonts}
                                allowInherit
                                inheritLabel="Как у цены"
                              />
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground">
                                  Размер ({Math.round((selectedElement.currency_scale ?? 0.72) * 100)}%)
                                </Label>
                                <NumberInput
                                  step={5}
                                  min={30}
                                  max={140}
                                  className="h-7 text-xs font-mono"
                                  value={Math.round((selectedElement.currency_scale ?? 0.72) * 100)}
                                  onChange={(val) =>
                                    updateElement(selectedElement.id, {
                                      currency_scale: val / 100,
                                    })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground">Отступ (мм)</Label>
                                <NumberInput
                                  step={0.5}
                                  min={0}
                                  max={10}
                                  className="h-7 text-xs font-mono"
                                  value={selectedElement.currency_gap_mm ?? 1}
                                  onChange={(val) =>
                                    updateElement(selectedElement.id, {
                                      currency_gap_mm: val,
                                    })
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground">Жирность</Label>
                                <Select
                                  value={String(selectedElement.currency_font_weight || selectedElement.fontWeight || "700")}
                                  onValueChange={(v) =>
                                    updateElement(selectedElement.id, { currency_font_weight: v })
                                  }
                                >
                                  <SelectTrigger className="h-7 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {FONT_WEIGHTS.map((w) => (
                                      <SelectItem key={w.value} value={w.value} className="text-xs">
                                        {w.value}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground">Позиция</Label>
                                <Select
                                  value={selectedElement.currency_position || "after"}
                                  onValueChange={(v) =>
                                    updateElement(selectedElement.id, {
                                      currency_position: v as "after" | "before",
                                    })
                                  }
                                >
                                  <SelectTrigger className="h-7 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="after" className="text-xs">После цены (199 ₽)</SelectItem>
                                    <SelectItem value="before" className="text-xs">До цены ($ 199)</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[10px] text-muted-foreground">По вертикали</Label>
                                <Select
                                  value={selectedElement.currency_valign || "baseline"}
                                  onValueChange={(v) =>
                                    updateElement(selectedElement.id, {
                                      currency_valign: v as "baseline" | "top" | "middle" | "bottom",
                                    })
                                  }
                                >
                                  <SelectTrigger className="h-7 text-xs">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="baseline" className="text-xs">По базовой линии</SelectItem>
                                    <SelectItem value="top" className="text-xs">Сверху (как индекс)</SelectItem>
                                    <SelectItem value="middle" className="text-xs">По центру</SelectItem>
                                    <SelectItem value="bottom" className="text-xs">Снизу</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>

                            <div className="space-y-1">
                              <Label className="text-[10px] text-muted-foreground">Цвет знака валюты</Label>
                              <ColorHexInput
                                value={selectedElement.currency_color || selectedElement.color || "#0F172A"}
                                onChange={(hex) => updateElement(selectedElement.id, { currency_color: hex })}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-center py-6 text-xs text-muted-foreground border-t">
                    Кликните по элементу на холсте или в списке выше, чтобы настроить его.
                  </div>
                )}
              </>
            )}

            {/* TAB 3: CUSTOM FONTS LIBRARY */}
            {sidebarTab === "fonts" && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Свои шрифты клуба
                  </Label>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Загрузите один или несколько шрифтов (<b>.ttf, .otf, .woff, .woff2</b>). После загрузки их можно выбрать отдельно для заголовка, цены и знака валюты.
                  </p>
                  <Button variant="outline" size="sm" className="w-full h-9 text-xs font-semibold relative" disabled={isUploading}>
                    {isUploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    ) : (
                      <Upload className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Загрузить шрифты (можно несколько)
                    <input
                      type="file"
                      multiple
                      accept=".ttf,.otf,.woff,.woff2"
                      className="absolute inset-0 opacity-0 cursor-pointer"
                      onChange={handleFontsUpload}
                    />
                  </Button>
                </div>

                {customFonts.length === 0 ? (
                  <div className="text-center py-8 text-xs text-muted-foreground border border-dashed rounded-xl">
                    Свои шрифты ещё не загружены
                  </div>
                ) : (
                  <div className="space-y-2">
                    {customFonts.map((font) => (
                      <div
                        key={font.id}
                        className="p-2.5 rounded-lg border bg-muted/30 space-y-1.5"
                      >
                        <div className="flex items-center gap-1.5">
                          <Input
                            value={font.name}
                            onChange={(e) => renameCustomFont(font.id, e.target.value)}
                            className="h-7 text-xs font-semibold bg-card"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-rose-500 shrink-0"
                            onClick={() => deleteCustomFont(font.id)}
                            title="Удалить шрифт"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <div
                          className="text-sm px-2 py-1 bg-card rounded border truncate"
                          style={{ fontFamily: `'${getCustomFontFamily(font)}', sans-serif` }}
                        >
                          АБВГД абвгд 199 ₽ $
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right Panel: Interactive WYSIWYG Canvas */}
        <div
          ref={canvasAreaRef}
          className="lg:col-span-8 bg-slate-100/80 dark:bg-slate-900/40 rounded-2xl border border-border min-h-[620px] flex flex-col items-center justify-center p-6 relative overflow-auto"
          onClick={() => setSelectedElementId(null)}
        >
          {/* Top-Left: Preview Product Picker & Long-Name Test */}
          <div
            className="absolute top-3.5 left-3.5 z-10 flex flex-wrap items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-card rounded-lg shadow-xs border px-2 py-1 flex items-center gap-1.5">
              <Box className="h-3.5 w-3.5 text-muted-foreground" />
              <Select
                value={previewProduct?.id?.toString() || ""}
                onValueChange={(val) => {
                  const p = products.find((item) => item.id === Number(val))
                  if (p) {
                    setPreviewProduct(p)
                    setTestLongName(false)
                  }
                }}
              >
                <SelectTrigger className="h-6 border-none bg-transparent focus:ring-0 text-[11px] font-semibold pr-2 min-w-[140px] max-w-[230px] shadow-none">
                  <SelectValue placeholder="Товар для примера" />
                </SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id.toString()} className="text-xs">
                      {p.price_tag_name ? `${p.price_tag_name} (${p.name})` : p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              type="button"
              size="sm"
              variant={testLongName ? "default" : "outline"}
              className="h-8 text-[11px] bg-card"
              onClick={() => setTestLongName((v) => !v)}
              title="Проверить как поместится очень длинное название"
            >
              {testLongName ? "✓ Длинное имя" : "Тест длинного имени"}
            </Button>
          </div>

          {/* Top-Right: Zoom & Grid */}
          <div
            className="absolute top-3.5 right-3.5 z-10 flex items-center gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              type="button"
              variant={showGrid ? "secondary" : "outline"}
              size="icon"
              className="h-8 w-8 bg-card"
              onClick={() => setShowGrid((v) => !v)}
              title="Сетка 1 мм"
            >
              <Grid className="h-3.5 w-3.5" />
            </Button>
            <div className="bg-card rounded-lg shadow-xs border p-0.5 flex items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => setZoom((z) => Math.max(2, z - 1))}
              >
                −
              </Button>
              <span className="text-[11px] font-bold w-11 text-center font-mono">
                {zoom}×
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => setZoom((z) => Math.min(12, z + 1))}
              >
                +
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={fitZoom}
                title="Подогнать масштаб"
              >
                <Maximize2 className="h-3 w-3" />
              </Button>
            </div>
          </div>

          {/* Tag Canvas */}
          <div
            ref={containerRef}
            className="relative shadow-2xl overflow-hidden border border-slate-300 dark:border-slate-700 select-none"
            style={{
              width: `${activeTemplate.width_mm * zoom}px`,
              height: `${activeTemplate.height_mm * zoom}px`,
              backgroundColor: activeTemplate.background_color || "#ffffff",
              backgroundImage: activeTemplate.background_image_url
                ? `url(${activeTemplate.background_image_url})`
                : "none",
              backgroundSize: activeTemplate.background_size || "cover",
              backgroundPosition: "center",
              backgroundRepeat: "no-repeat",
              fontFamily: templateFontFamily,
              boxSizing: "border-box",
            }}
            onClick={(e) => {
              e.stopPropagation()
              setSelectedElementId(null)
            }}
          >
            {/* 1mm / 5mm subtle grid */}
            {showGrid && (
              <div
                className="absolute inset-0 pointer-events-none opacity-[0.07]"
                style={{
                  backgroundImage:
                    "linear-gradient(to right, #000 1px, transparent 1px), linear-gradient(to bottom, #000 1px, transparent 1px)",
                  backgroundSize: `${5 * zoom}px ${5 * zoom}px`,
                }}
              />
            )}

            {activeTemplate.elements.map((el) => {
              const isSelected = selectedElementId === el.id
              return (
                <div
                  key={el.id}
                  id={`preview-el-${el.id}`}
                  className={cn(
                    "absolute cursor-move",
                    isSelected ? "z-20" : "hover:outline hover:outline-1 hover:outline-blue-400/60",
                  )}
                  style={{
                    left: `${el.x * zoom}px`,
                    top: `${el.y * zoom}px`,
                    width: `${(el.width || 20) * zoom}px`,
                    height: `${(el.height || 10) * zoom}px`,
                  }}
                  onMouseDown={(e) => handleMouseDown(e, el.id)}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    className={cn(
                      "w-full h-full",
                      isSelected && "ring-1 ring-blue-500",
                    )}
                  >
                    <PriceTagElementView
                      element={el}
                      template={activeTemplate}
                      product={previewProduct}
                      fonts={customFonts}
                      unit="px"
                      scale={zoom}
                      overrideName={testLongName ? LONG_TEST_NAME : undefined}
                      isEditor
                    />
                  </div>

                  {/* Resize Handles */}
                  {isSelected && (
                    <>
                      <div className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-blue-500 rounded-full cursor-nwse-resize z-30" onMouseDown={(e) => handleResizeMouseDown(e, el.id, "topLeft")} />
                      <div className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-blue-500 rounded-full cursor-nesw-resize z-30" onMouseDown={(e) => handleResizeMouseDown(e, el.id, "topRight")} />
                      <div className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-white border-2 border-blue-500 rounded-full cursor-nesw-resize z-30" onMouseDown={(e) => handleResizeMouseDown(e, el.id, "bottomLeft")} />
                      <div className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-white border-2 border-blue-500 rounded-full cursor-nwse-resize z-30" onMouseDown={(e) => handleResizeMouseDown(e, el.id, "bottomRight")} />
                      <div className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-2 h-3 bg-white border border-blue-500 rounded-xs cursor-ew-resize z-30" onMouseDown={(e) => handleResizeMouseDown(e, el.id, "right")} />
                      <div className="absolute top-1/2 -translate-y-1/2 -left-1.5 w-2 h-3 bg-white border border-blue-500 rounded-xs cursor-ew-resize z-30" onMouseDown={(e) => handleResizeMouseDown(e, el.id, "left")} />
                      <div className="absolute left-1/2 -translate-x-1/2 -top-1.5 w-3 h-2 bg-white border border-blue-500 rounded-xs cursor-ns-resize z-30" onMouseDown={(e) => handleResizeMouseDown(e, el.id, "top")} />
                      <div className="absolute left-1/2 -translate-x-1/2 -bottom-1.5 w-3 h-2 bg-white border border-blue-500 rounded-xs cursor-ns-resize z-30" onMouseDown={(e) => handleResizeMouseDown(e, el.id, "bottom")} />
                    </>
                  )}

                  {/* Distance guides when dragging */}
                  {isDragging && isSelected && (
                    <>
                      <div className="absolute top-1/2 -translate-y-1/2 border-t border-rose-500 z-30 pointer-events-none" style={{ right: "100%", width: `${Math.max(0, el.x * zoom)}px` }}>
                        <span className="absolute left-1/2 -translate-x-1/2 -top-4 bg-rose-500 text-white text-[9px] px-1 rounded font-bold whitespace-nowrap">
                          {el.x} мм
                        </span>
                      </div>
                      <div className="absolute left-1/2 -translate-x-1/2 border-l border-rose-500 z-30 pointer-events-none" style={{ bottom: "100%", height: `${Math.max(0, el.y * zoom)}px` }}>
                        <span className="absolute top-1/2 -translate-y-1/2 -left-11 bg-rose-500 text-white text-[9px] px-1 rounded font-bold whitespace-nowrap">
                          {el.y} мм
                        </span>
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>

          {/* Bottom Status Bar */}
          <div className="absolute bottom-3.5 left-3.5 right-3.5 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="bg-card/90 backdrop-blur-xs rounded-full px-3.5 py-1 border shadow-xs text-[11px] font-medium text-muted-foreground flex flex-wrap items-center gap-3">
              <span className="font-mono font-bold text-foreground">
                {activeTemplate.width_mm} × {activeTemplate.height_mm} мм (1:1)
              </span>
              <span className="border-l pl-3">
                A4: {a4Layout.perPage} шт. ({a4Layout.cols}×{a4Layout.rows})
              </span>
              {selectedElement && (
                <span className="border-l pl-3 text-blue-600 font-semibold">
                  {getElementLabel(selectedElement)}: {selectedElement.x}, {selectedElement.y} мм ({selectedElement.width}×{selectedElement.height})
                </span>
              )}
            </div>
            {previewProduct?.price_tag_name && !testLongName && (
              <div className="bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full px-3 py-1 text-[10px] font-semibold">
                Имя для ценника: «{previewProduct.price_tag_name}»
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick Product Selector Dialog before A4 Print */}
      <Dialog open={isPrintPickerOpen} onOpenChange={setIsPrintPickerOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">Выберите товары для печати A4</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-2.5 top-2.5" />
              <Input
                value={printSearch}
                onChange={(e) => setPrintSearch(e.target.value)}
                placeholder="Поиск товара..."
                className="pl-8 h-9 text-xs"
              />
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                Выбрано: <b>{selectedPrintIds.size}</b> из {products.length} (на 1 лист A4 помещается {a4Layout.perPage})
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="text-blue-600 hover:underline font-medium"
                  onClick={() => setSelectedPrintIds(new Set(filteredPrintProducts.map((p) => p.id)))}
                >
                  Выбрать все
                </button>
                <button
                  type="button"
                  className="text-muted-foreground hover:underline"
                  onClick={() => setSelectedPrintIds(new Set())}
                >
                  Снять
                </button>
              </div>
            </div>

            <div className="border rounded-lg divide-y max-h-[300px] overflow-y-auto">
              {filteredPrintProducts.map((p) => {
                const checked = selectedPrintIds.has(p.id)
                return (
                  <label
                    key={p.id}
                    className="flex items-center justify-between px-3 py-2 text-xs hover:bg-muted/50 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(val) => {
                          setSelectedPrintIds((prev) => {
                            const next = new Set(prev)
                            if (val) next.add(p.id)
                            else next.delete(p.id)
                            return next
                          })
                        }}
                      />
                      <div className="truncate">
                        <div className="font-medium truncate">{p.price_tag_name || p.name}</div>
                        {p.price_tag_name && (
                          <div className="text-[10px] text-muted-foreground truncate">{p.name}</div>
                        )}
                      </div>
                    </div>
                    <span className="font-mono font-semibold shrink-0 ml-2">{p.selling_price} ₽</span>
                  </label>
                )
              })}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsPrintPickerOpen(false)}>
              Отмена
            </Button>
            <Button
              disabled={selectedPrintProducts.length === 0}
              className="bg-blue-600 hover:bg-blue-700 text-white"
              onClick={() => {
                setIsPrintPickerOpen(false)
                setIsPrinterOpen(true)
              }}
            >
              <Printer className="h-4 w-4 mr-1.5" />
              Открыть предпросмотр A4 ({selectedPrintProducts.length})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* A4 Print Modal using live editor state */}
      <PriceTagPrinter
        isOpen={isPrinterOpen}
        onClose={() => setIsPrinterOpen(false)}
        products={selectedPrintProducts}
        template={activeTemplate}
        settings={{ ...settings, active_template_id: activeTemplateId }}
      />
      </div>
    </>
  )
}
