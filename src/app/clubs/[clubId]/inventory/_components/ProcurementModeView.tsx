"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Check, ClipboardList, Copy, Loader2, Minus, Plus, RotateCcw, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PillTabs } from "@/components/layout/PageShell"
import { cn } from "@/lib/utils"
import { getProcurementForecast } from "../actions"
import type { ProductProcurementForecast } from "../actions/analytics"
import type { Product } from "../types"

interface ProcurementItem {
    productId: number
    name: string
    costPrice: number
    qty: number
}

interface ProcurementModeViewProps {
    clubId: string
    products: Product[]
}

const DAY_OPTIONS = [
    { value: "7", label: "7 дн." },
    { value: "14", label: "14 дн." },
    { value: "30", label: "30 дн." },
] as const

function formatDailyOrWeeklyRate(dailyRate: number): string {
    if (dailyRate >= 2) {
        return `~${dailyRate.toFixed(1).replace(/\.0$/, "")} шт/д`
    }
    const perWeek = dailyRate * 7
    if (perWeek >= 10) return `~${Math.round(perWeek)} шт/нед`
    return `~${perWeek.toFixed(1).replace(/\.0$/, "")} шт/нед`
}

function formatSelloutDays(days: number): string {
    if (days < 1) return "<1 дн."
    return `${Math.round(days)} дн.`
}

function computeProductDemand(
    product: Product,
    forecast: ProductProcurementForecast | undefined,
    horizonDays: number,
    salesPeriodDays: number,
) {
    const stock = Math.max(0, Number(product.current_stock) || 0)
    const soldUnits = forecast ? forecast.sold_units : 0
    const inStockDays = forecast ? forecast.in_stock_days : salesPeriodDays
    const dailyRate = forecast
        ? forecast.daily_rate
        : Math.max(0, Number(product.sales_velocity) || 0)

    const targetStock = dailyRate > 0 ? Math.ceil(dailyRate * horizonDays * 1.15) : 0
    const neededQty = Math.max(0, targetStock - stock)
    const addQty = neededQty > 0 ? neededQty : 1

    if (dailyRate <= 0) {
        return {
            stock,
            soldUnits,
            inStockDays,
            dailyRate: 0,
            neededQty: 0,
            addQty: 1,
            daysLeft: Infinity,
            statusLabel: "Нет продаж",
            statusClass: "bg-slate-50 text-slate-400 border-slate-200",
            isUrgent: false,
            priority: 3,
        }
    }

    if (stock <= 0) {
        return {
            stock,
            soldUnits,
            inStockDays,
            dailyRate,
            neededQty,
            addQty,
            daysLeft: 0,
            statusLabel: "Разобрали",
            statusClass: "bg-rose-50 text-rose-700 border-rose-200",
            isUrgent: true,
            priority: 0,
        }
    }

    const daysLeft = stock / dailyRate
    if (daysLeft <= 4) {
        return {
            stock,
            soldUnits,
            inStockDays,
            dailyRate,
            neededQty,
            addQty,
            daysLeft,
            statusLabel: `На ~${Math.max(1, Math.round(daysLeft))} дн.`,
            statusClass: "bg-amber-50 text-amber-700 border-amber-200",
            isUrgent: true,
            priority: 1,
        }
    }

    const roundedDays = Math.round(daysLeft)
    return {
        stock,
        soldUnits,
        inStockDays,
        dailyRate,
        neededQty,
        addQty,
        daysLeft,
        statusLabel: roundedDays >= 30 ? "Запас 30+ дн." : `На ~${roundedDays} дн.`,
        statusClass: "bg-slate-50 text-slate-600 border-slate-200",
        isUrgent: neededQty > 0 && daysLeft < horizonDays,
        priority: 2,
    }
}

export function ProcurementModeView({ clubId, products }: ProcurementModeViewProps) {
    const storageKey = `dashadmin:procurement_note:${clubId}`
    const noteSectionRef = useRef<HTMLDivElement>(null)

    const [salesPeriodDays, setSalesPeriodDays] = useState<number>(14)
    const [horizonDays, setHorizonDays] = useState<number>(7)
    const [onlyDeficit, setOnlyDeficit] = useState<boolean>(false)
    const [noteTab, setNoteTab] = useState<"list" | "text">("list")
    const [items, setItems] = useState<ProcurementItem[]>([])
    const [comment, setComment] = useState<string>("")
    const [customText, setCustomText] = useState<string | null>(null)
    const [copied, setCopied] = useState(false)
    const [hydrated, setHydrated] = useState(false)

    const [forecastMap, setForecastMap] = useState<Record<number, ProductProcurementForecast>>({})
    const [isLoadingForecast, setIsLoadingForecast] = useState(true)

    useEffect(() => {
        try {
            const raw = localStorage.getItem(storageKey)
            if (raw) {
                const parsed = JSON.parse(raw)
                if (Array.isArray(parsed.items)) setItems(parsed.items)
                if (typeof parsed.horizonDays === "number" && [7, 14, 30].includes(parsed.horizonDays)) {
                    setHorizonDays(parsed.horizonDays)
                }
                if (typeof parsed.salesPeriodDays === "number" && [7, 14, 30].includes(parsed.salesPeriodDays)) {
                    setSalesPeriodDays(parsed.salesPeriodDays)
                }
                if (typeof parsed.comment === "string") setComment(parsed.comment)
            }
        } catch {
            // ignore storage errors
        } finally {
            setHydrated(true)
        }
    }, [storageKey])

    useEffect(() => {
        if (!hydrated) return
        try {
            localStorage.setItem(storageKey, JSON.stringify({ items, horizonDays, salesPeriodDays, comment }))
        } catch {
            // ignore storage errors
        }
    }, [hydrated, storageKey, items, horizonDays, salesPeriodDays, comment])

    useEffect(() => {
        let cancelled = false
        setIsLoadingForecast(true)
        getProcurementForecast(clubId, salesPeriodDays)
            .then((data) => {
                if (!cancelled) setForecastMap(data || {})
            })
            .catch((err) => {
                console.error("Failed to load procurement forecast:", err)
            })
            .finally(() => {
                if (!cancelled) setIsLoadingForecast(false)
            })
        return () => {
            cancelled = true
        }
    }, [clubId, salesPeriodDays])

    const itemsMap = useMemo(() => {
        const map = new Map<number, ProcurementItem>()
        for (const item of items) map.set(item.productId, item)
        return map
    }, [items])

    const enrichedProducts = useMemo(() => {
        return products.map((product) => {
            const forecast = forecastMap[product.id]
            const demand = computeProductDemand(product, forecast, horizonDays, salesPeriodDays)
            return { product, forecast, demand }
        })
    }, [products, forecastMap, horizonDays, salesPeriodDays])

    const sortedProducts = useMemo(() => {
        const list = enrichedProducts.filter(({ demand }) => {
            if (!onlyDeficit) return true
            return demand.isUrgent || (demand.stock === 0 && demand.dailyRate > 0)
        })

        return [...list].sort((a, b) => {
            if (a.demand.priority !== b.demand.priority) return a.demand.priority - b.demand.priority
            if (a.demand.priority === 0) return b.demand.dailyRate - a.demand.dailyRate
            if (a.demand.priority === 1 || a.demand.priority === 2) {
                if (a.demand.daysLeft !== b.demand.daysLeft) return a.demand.daysLeft - b.demand.daysLeft
                return b.demand.dailyRate - a.demand.dailyRate
            }
            const stockDiff = a.demand.stock - b.demand.stock
            if (stockDiff !== 0) return stockDiff
            return (a.product.name || "").localeCompare(b.product.name || "", "ru")
        })
    }, [enrichedProducts, onlyDeficit])

    const urgentCount = useMemo(
        () => enrichedProducts.filter(({ demand }) => demand.isUrgent).length,
        [enrichedProducts]
    )

    const addOrIncrementProduct = (product: Product, qtyToAdd: number) => {
        const amount = Math.max(1, Math.round(qtyToAdd))
        setItems((prev) => {
            const existing = prev.find((i) => i.productId === product.id)
            if (existing) {
                return prev.map((i) =>
                    i.productId === product.id
                        ? { ...i, qty: i.qty + amount, costPrice: Number(product.cost_price) || i.costPrice }
                        : i
                )
            }
            return [
                ...prev,
                {
                    productId: product.id,
                    name: product.name,
                    costPrice: Number(product.cost_price) || 0,
                    qty: amount,
                },
            ]
        })
        setCustomText(null)
    }

    const updateItemQty = (productId: number, nextQty: number) => {
        if (nextQty <= 0) {
            setItems((prev) => prev.filter((i) => i.productId !== productId))
        } else {
            setItems((prev) =>
                prev.map((i) => (i.productId === productId ? { ...i, qty: Math.round(nextQty) } : i))
            )
        }
        setCustomText(null)
    }

    const removeItem = (productId: number) => {
        setItems((prev) => prev.filter((i) => i.productId !== productId))
        setCustomText(null)
    }

    const clearAll = () => {
        setItems([])
        setComment("")
        setCustomText(null)
    }

    const generatedText = useMemo(() => {
        if (items.length === 0) return ""
        const lines = [
            "Список закупа:",
            ...items.map((item, idx) => `${idx + 1}. ${item.name} — ${item.qty} шт`),
        ]
        if (comment.trim()) {
            lines.push("", comment.trim())
        }
        return lines.join("\n")
    }, [items, comment])

    const activeText = customText !== null ? customText : generatedText

    const totalUnits = useMemo(() => items.reduce((sum, i) => sum + i.qty, 0), [items])
    const totalCost = useMemo(() => items.reduce((sum, i) => sum + i.qty * i.costPrice, 0), [items])

    const handleCopy = async () => {
        if (!activeText.trim()) return
        try {
            await navigator.clipboard.writeText(activeText)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
        } catch {
            const textarea = document.createElement("textarea")
            textarea.value = activeText
            textarea.style.position = "fixed"
            textarea.style.opacity = "0"
            document.body.appendChild(textarea)
            textarea.select()
            document.execCommand("copy")
            document.body.removeChild(textarea)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
        }
    }

    const getAbcBadgeClass = (abc?: string) => {
        if (abc === "A") return "bg-emerald-50 text-emerald-700 border-emerald-200"
        if (abc === "B") return "bg-amber-50 text-amber-700 border-amber-200"
        return "bg-slate-50 text-slate-500 border-slate-200"
    }

    return (
        <div className="space-y-4 pb-20 lg:pb-0">
            {/* Procurement Controls Bar */}
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
                    <div className="flex items-center gap-2.5">
                        <span className="text-xs font-medium text-slate-500 whitespace-nowrap">Продажи за:</span>
                        <PillTabs
                            items={DAY_OPTIONS}
                            value={String(salesPeriodDays)}
                            onChange={(v) => setSalesPeriodDays(Number(v))}
                        />
                    </div>
                    <div className="flex items-center gap-2.5">
                        <span className="text-xs font-medium text-slate-500 whitespace-nowrap">Закупить на:</span>
                        <PillTabs
                            items={DAY_OPTIONS}
                            value={String(horizonDays)}
                            onChange={(v) => setHorizonDays(Number(v))}
                        />
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {isLoadingForecast && (
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Считаем спрос...
                        </span>
                    )}
                    <Button
                        type="button"
                        variant={onlyDeficit ? "default" : "outline"}
                        size="sm"
                        onClick={() => setOnlyDeficit((prev) => !prev)}
                        className={cn(
                            "h-9 rounded-xl px-3 text-xs font-medium",
                            onlyDeficit
                                ? "bg-slate-900 text-white hover:bg-slate-800"
                                : "border-slate-200 text-slate-700 hover:bg-slate-50"
                        )}
                    >
                        Только дефицит
                        {urgentCount > 0 && (
                            <span
                                className={cn(
                                    "ml-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                                    onlyDeficit ? "bg-white/20 text-white" : "bg-rose-50 text-rose-700"
                                )}
                            >
                                {urgentCount}
                            </span>
                        )}
                    </Button>
                </div>
            </div>

            {/* Main 2-column Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Left: Products Catalog for Quick Picking */}
                <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50/70 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        <span className="w-6 shrink-0 text-center">ABC</span>
                        <span className="flex-1 min-w-0">Товар и актуальный спрос</span>
                        <span className="w-16 shrink-0 text-right">Остаток</span>
                        <span className="w-28 shrink-0 text-right">В список</span>
                    </div>

                    {sortedProducts.length === 0 ? (
                        <div className="px-6 py-12 text-center text-sm text-slate-500">
                            {onlyDeficit ? "Дефицитных товаров за выбранный период не найдено" : "Товары не найдены"}
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {sortedProducts.map(({ product, forecast, demand }) => {
                                const inList = itemsMap.get(product.id)
                                const cost = Number(product.cost_price) || 0
                                const wasOutOfStockOften =
                                    demand.soldUnits > 0 &&
                                    demand.inStockDays > 0 &&
                                    demand.inStockDays < salesPeriodDays - 1.5
                                const showSelloutStory =
                                    demand.stock === 0 &&
                                    forecast?.last_supply_qty !== null &&
                                    forecast?.last_supply_qty !== undefined &&
                                    forecast.last_supply_qty > 0 &&
                                    forecast.sellout_days !== null

                                return (
                                    <div
                                        key={product.id}
                                        onClick={() => !inList && addOrIncrementProduct(product, demand.addQty)}
                                        className={cn(
                                            "flex items-center gap-3 px-4 py-3 transition-colors",
                                            inList
                                                ? "bg-slate-50/80"
                                                : "hover:bg-slate-50/60 cursor-pointer"
                                        )}
                                    >
                                        {/* Col 1: ABC */}
                                        <span
                                            className={cn(
                                                "w-6 h-6 shrink-0 rounded-md border text-[11px] font-bold flex items-center justify-center",
                                                getAbcBadgeClass(product.abc_category)
                                            )}
                                        >
                                            {product.abc_category || "C"}
                                        </span>

                                        {/* Col 2: Name + Real Demand Signals */}
                                        <div className="flex-1 min-w-0">
                                            <div className="text-sm font-medium text-slate-900 truncate">
                                                {product.name}
                                            </div>
                                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                                <span
                                                    className={cn(
                                                        "inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none shrink-0",
                                                        demand.statusClass
                                                    )}
                                                >
                                                    {demand.statusLabel}
                                                </span>

                                                {demand.soldUnits > 0 && (
                                                    <span className="text-slate-700 font-medium tabular-nums whitespace-nowrap">
                                                        Продано {Math.round(demand.soldUnits)} шт
                                                        {wasOutOfStockOften
                                                            ? ` за ${Math.max(1, Math.round(demand.inStockDays))} дн.`
                                                            : ` за ${salesPeriodDays} дн.`}
                                                    </span>
                                                )}

                                                {demand.dailyRate > 0 && (
                                                    <span className="text-slate-500 tabular-nums whitespace-nowrap">
                                                        ({formatDailyOrWeeklyRate(demand.dailyRate)})
                                                    </span>
                                                )}

                                                {showSelloutStory && forecast && (
                                                    <span className="text-rose-600/90 tabular-nums whitespace-nowrap">
                                                        · завоз {Math.round(forecast.last_supply_qty!)} шт ушёл за {formatSelloutDays(forecast.sellout_days!)}
                                                    </span>
                                                )}

                                                <span className="text-slate-400 tabular-nums whitespace-nowrap">
                                                    {Math.round(cost).toLocaleString("ru-RU")} ₽
                                                </span>
                                            </div>
                                        </div>

                                        {/* Col 3: Stock */}
                                        <div
                                            className={cn(
                                                "w-16 shrink-0 text-right text-sm font-semibold tabular-nums whitespace-nowrap",
                                                demand.stock === 0 && demand.dailyRate > 0 ? "text-rose-600" : "text-slate-900"
                                            )}
                                        >
                                            {demand.stock} <span className="text-xs font-normal text-slate-400">шт</span>
                                        </div>

                                        {/* Col 4: Add / In List */}
                                        <div
                                            className="w-28 shrink-0 flex justify-end"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            {inList ? (
                                                <div className="inline-flex items-center rounded-lg border border-slate-900 bg-slate-900 text-white h-8 overflow-hidden">
                                                    <button
                                                        type="button"
                                                        onClick={() => updateItemQty(product.id, inList.qty - 1)}
                                                        className="h-8 w-7 flex items-center justify-center hover:bg-slate-800"
                                                        title="Уменьшить"
                                                    >
                                                        <Minus className="h-3 w-3" />
                                                    </button>
                                                    <span className="min-w-[2rem] text-center text-xs font-semibold tabular-nums px-1">
                                                        {inList.qty}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => updateItemQty(product.id, inList.qty + 1)}
                                                        className="h-8 w-7 flex items-center justify-center hover:bg-slate-800"
                                                        title="Увеличить"
                                                    >
                                                        <Plus className="h-3 w-3" />
                                                    </button>
                                                </div>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => addOrIncrementProduct(product, demand.addQty)}
                                                    className={cn(
                                                        "h-8 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap tabular-nums",
                                                        demand.neededQty > 0
                                                            ? "border-slate-300 text-slate-900 hover:bg-slate-100"
                                                            : "border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                                                    )}
                                                >
                                                    <Plus className="mr-1 h-3.5 w-3.5 shrink-0" />
                                                    {demand.addQty} шт
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </div>

                {/* Right: Sticky Procurement Note */}
                <div
                    ref={noteSectionRef}
                    className="lg:col-span-5 lg:sticky lg:top-6 rounded-2xl border border-slate-200 bg-white overflow-hidden"
                >
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <ClipboardList className="h-4 w-4 text-slate-500 shrink-0" />
                            <h3 className="text-sm font-bold text-slate-900 truncate">Список закупа</h3>
                            {items.length > 0 && (
                                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                                    {items.length}
                                </span>
                            )}
                        </div>
                        <div className="flex p-0.5 bg-slate-100 rounded-lg shrink-0">
                            <button
                                type="button"
                                onClick={() => setNoteTab("list")}
                                className={cn(
                                    "px-2.5 py-1 rounded-md text-xs font-medium transition-colors",
                                    noteTab === "list" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"
                                )}
                            >
                                Список
                            </button>
                            <button
                                type="button"
                                onClick={() => setNoteTab("text")}
                                className={cn(
                                    "px-2.5 py-1 rounded-md text-xs font-medium transition-colors",
                                    noteTab === "text" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"
                                )}
                            >
                                Текст
                            </button>
                        </div>
                    </div>

                    {items.length === 0 ? (
                        <div className="px-5 py-12 text-center space-y-1.5">
                            <p className="text-sm font-medium text-slate-700">Заметка пока пуста</p>
                            <p className="text-xs text-slate-400">
                                Нажимайте на товары слева — они сразу добавятся сюда с расчётным количеством
                            </p>
                        </div>
                    ) : noteTab === "list" ? (
                        <div className="divide-y divide-slate-100 max-h-[55vh] overflow-y-auto">
                            {items.map((item) => (
                                <div key={item.productId} className="px-4 py-3 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-sm font-medium text-slate-900 truncate">
                                            {item.name}
                                        </span>
                                        <div className="flex items-center gap-2 shrink-0">
                                            {item.costPrice > 0 && (
                                                <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                                                    ~{Math.round(item.qty * item.costPrice).toLocaleString("ru-RU")} ₽
                                                </span>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => removeItem(item.productId)}
                                                className="h-6 w-6 rounded-md flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                                title="Убрать"
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-2">
                                        <div className="inline-flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => updateItemQty(item.productId, item.qty - 1)}
                                                className="h-7 w-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50"
                                            >
                                                <Minus className="h-3 w-3" />
                                            </button>
                                            <Input
                                                type="number"
                                                min={1}
                                                value={item.qty}
                                                onChange={(e) => {
                                                    const val = parseInt(e.target.value, 10)
                                                    if (Number.isFinite(val) && val > 0) {
                                                        updateItemQty(item.productId, val)
                                                    }
                                                }}
                                                className="h-7 w-14 rounded-lg border-slate-200 px-1.5 text-center text-xs font-semibold tabular-nums"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => updateItemQty(item.productId, item.qty + 1)}
                                                className="h-7 w-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50"
                                            >
                                                <Plus className="h-3 w-3" />
                                            </button>
                                        </div>

                                        <div className="flex items-center gap-1">
                                            {[6, 12, 24].map((step) => (
                                                <button
                                                    key={step}
                                                    type="button"
                                                    onClick={() => updateItemQty(item.productId, item.qty + step)}
                                                    className="h-7 px-2 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 tabular-nums"
                                                >
                                                    +{step}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            ))}

                            <div className="px-4 py-3">
                                <Input
                                    value={comment}
                                    onChange={(e) => {
                                        setComment(e.target.value)
                                        setCustomText(null)
                                    }}
                                    placeholder="Комментарий поставщику (необязательно)..."
                                    className="h-9 rounded-xl border-slate-200 bg-slate-50/50 text-xs"
                                />
                            </div>
                        </div>
                    ) : (
                        <div className="p-4 space-y-2.5">
                            <textarea
                                value={activeText}
                                onChange={(e) => setCustomText(e.target.value)}
                                rows={11}
                                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-sm leading-relaxed text-slate-800 focus:border-slate-400 focus:bg-white focus:outline-none resize-y"
                            />
                            {customText !== null && (
                                <button
                                    type="button"
                                    onClick={() => setCustomText(null)}
                                    className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900"
                                >
                                    <RotateCcw className="h-3 w-3" />
                                    Обновить текст из списка
                                </button>
                            )}
                        </div>
                    )}

                    {/* Footer Summary + Actions */}
                    <div className="px-4 py-3.5 border-t border-slate-100 bg-slate-50/50 space-y-3">
                        <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                            <span>
                                Позиций: <strong className="text-slate-900">{items.length}</strong> · {totalUnits} шт
                            </span>
                            <span className="font-semibold text-slate-900">
                                ~{Math.round(totalCost).toLocaleString("ru-RU")} ₽
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                onClick={handleCopy}
                                disabled={items.length === 0}
                                className="flex-1 h-10 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-sm font-medium"
                            >
                                {copied ? (
                                    <>
                                        <Check className="mr-2 h-4 w-4" />
                                        Скопировано
                                    </>
                                ) : (
                                    <>
                                        <Copy className="mr-2 h-4 w-4" />
                                        Скопировать для поставщика
                                    </>
                                )}
                            </Button>
                            <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                disabled={items.length === 0}
                                onClick={clearAll}
                                className="h-10 w-10 shrink-0 rounded-xl border-slate-200 text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                                title="Очистить список"
                            >
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Mobile Sticky Summary Bar */}
            {items.length > 0 && (
                <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
                    <div className="flex items-center justify-between gap-2">
                        <button
                            type="button"
                            onClick={() => noteSectionRef.current?.scrollIntoView({ behavior: "smooth" })}
                            className="text-left min-w-0"
                        >
                            <div className="text-xs font-semibold text-slate-900 truncate">
                                Список закупа: {items.length} поз. ({totalUnits} шт)
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                                ~{Math.round(totalCost).toLocaleString("ru-RU")} ₽ · Нажмите чтобы открыть
                            </div>
                        </button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={handleCopy}
                            className="h-9 rounded-xl px-4 bg-slate-900 text-white hover:bg-slate-800 shrink-0 text-xs font-medium"
                        >
                            {copied ? <Check className="mr-1.5 h-3.5 w-3.5" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
                            {copied ? "Скопировано" : "Скопировать"}
                        </Button>
                    </div>
                </div>
            )}
        </div>
    )
}
