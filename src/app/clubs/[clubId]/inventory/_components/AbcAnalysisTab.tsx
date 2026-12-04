"use client"

import { useState, useEffect, useTransition, useCallback, useMemo } from "react"
import { getAbcAnalysisData, getInventoryPeriodSummary, manualTriggerReplenishment } from "../actions"
import type { InventoryPeriodSummary } from "../actions/analytics"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FilterBar, PillTabs, StatCard } from "@/components/layout/PageShell"
import { cn } from "@/lib/utils"
import type { Product } from "../types"

interface AbcAnalysisTabProps {
    clubId: string
    products: Product[]
}

type PeriodMode = "month" | "preset" | "custom"

function getCurrentMonthValue() {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
}

function getDefaultDateRange() {
    const end = new Date()
    const start = new Date()
    start.setDate(end.getDate() - 29)
    return {
        from: start.toISOString().slice(0, 10),
        to: end.toISOString().slice(0, 10),
    }
}

export function AbcAnalysisTab({ clubId, products }: AbcAnalysisTabProps) {
    const [data, setData] = useState<any[]>([])
    const [periodSummary, setPeriodSummary] = useState<InventoryPeriodSummary | null>(null)
    const [isPending, startTransition] = useTransition()
    const [isLoading, setIsLoading] = useState(true)

    const [periodMode, setPeriodMode] = useState<PeriodMode>("month")
    const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthValue())
    const [presetDays, setPresetDays] = useState<number>(30)
    const [dateFrom, setDateFrom] = useState<string>(() => getDefaultDateRange().from)
    const [dateTo, setDateTo] = useState<string>(() => getDefaultDateRange().to)

    const fetchData = useCallback(async () => {
        setIsLoading(true)
        try {
            const period =
                periodMode === "month"
                    ? { month: selectedMonth }
                    : periodMode === "custom" && dateFrom && dateTo
                        ? { dateFrom, dateTo }
                        : { days: presetDays }
            const [abcRes, summaryRes] = await Promise.all([
                getAbcAnalysisData(clubId, period),
                getInventoryPeriodSummary(clubId, period),
            ])
            setData(abcRes)
            setPeriodSummary(summaryRes)
        } catch (err) {
            console.error(err)
        } finally {
            setIsLoading(false)
        }
    }, [clubId, periodMode, selectedMonth, presetDays, dateFrom, dateTo])

    useEffect(() => {
        fetchData()
    }, [fetchData])

    const handleRecalculate = () => {
        startTransition(async () => {
            await manualTriggerReplenishment(clubId)
            await fetchData()
        })
    }

    const shiftMonth = (delta: number) => {
        const [y, m] = selectedMonth.split("-").map(Number)
        const d = new Date(y, m - 1 + delta, 1)
        setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`)
    }

    const monthLabel = useMemo(() => {
        const [y, m] = selectedMonth.split("-").map(Number)
        const label = new Date(y, m - 1, 1).toLocaleString("ru-RU", { month: "long", year: "numeric" })
        return label.charAt(0).toUpperCase() + label.slice(1)
    }, [selectedMonth])

    const periodEmptyLabel = useMemo(() => {
        if (periodMode === "month") return `Нет данных о продажах за ${monthLabel.toLowerCase()}`
        if (periodMode === "custom") return `Нет данных о продажах за период с ${dateFrom} по ${dateTo}`
        return `Нет данных о продажах за последние ${presetDays} дн.`
    }, [periodMode, monthLabel, dateFrom, dateTo, presetDays])

    const stats = {
        A: data.filter(i => i.abc_category === "A"),
        B: data.filter(i => i.abc_category === "B"),
        C: data.filter(i => i.abc_category === "C"),
        totalRevenue: data.reduce((acc, curr) => acc + Number(curr.total_revenue), 0),
        totalProfit: data.reduce((acc, curr) => acc + Number(curr.total_profit), 0),
        totalSold: data.reduce((acc, curr) => acc + Number(curr.total_sold), 0),
        totalProducts: products.length,
        stockCost: products.reduce((acc, p) => acc + (p.cost_price * (p.current_stock || 0)), 0),
        stockValue: products.reduce((acc, p) => acc + (p.selling_price * (p.current_stock || 0)), 0),
    }

    const potentialProfit = stats.stockValue - stats.stockCost
    const stockMargin = stats.stockValue > 0 ? (potentialProfit / stats.stockValue * 100) : 0
    const avgMargin = stats.totalRevenue > 0 ? (stats.totalProfit / stats.totalRevenue * 100) : 0

    return (
        <div className="space-y-5">
            {/* Period Controls */}
            <FilterBar>
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                        <PillTabs
                            items={[
                                { value: "month", label: "По месяцам" },
                                { value: "preset", label: "За дней" },
                                { value: "custom", label: "Срез дат" },
                            ]}
                            value={periodMode}
                            onChange={(val) => setPeriodMode(val as PeriodMode)}
                            fullWidthOnMobile
                        />

                        {periodMode === "month" && (
                            <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl overflow-hidden h-10 w-full sm:w-48">
                                <button
                                    type="button"
                                    onClick={() => shiftMonth(-1)}
                                    className="px-2.5 h-full text-slate-400 hover:text-slate-900 hover:bg-slate-50 transition-colors"
                                >
                                    <ChevronLeft className="h-4 w-4" />
                                </button>
                                <span className="text-xs font-semibold text-slate-900 select-none whitespace-nowrap">
                                    {monthLabel}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => shiftMonth(1)}
                                    className="px-2.5 h-full text-slate-400 hover:text-slate-900 hover:bg-slate-50 transition-colors"
                                >
                                    <ChevronRight className="h-4 w-4" />
                                </button>
                            </div>
                        )}

                        {periodMode === "preset" && (
                            <div className="flex items-center gap-1.5">
                                {[7, 30, 90].map((days) => (
                                    <Button
                                        key={days}
                                        type="button"
                                        variant={presetDays === days ? "default" : "outline"}
                                        size="sm"
                                        onClick={() => setPresetDays(days)}
                                        className="h-10 px-3 text-xs"
                                    >
                                        {days} дн.
                                    </Button>
                                ))}
                            </div>
                        )}

                        {periodMode === "custom" && (
                            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                                <Input
                                    type="date"
                                    value={dateFrom}
                                    onChange={(e) => setDateFrom(e.target.value)}
                                    className="h-10 w-full sm:w-36 rounded-xl border-slate-200 bg-white text-xs"
                                />
                                <Input
                                    type="date"
                                    value={dateTo}
                                    onChange={(e) => setDateTo(e.target.value)}
                                    className="h-10 w-full sm:w-36 rounded-xl border-slate-200 bg-white text-xs"
                                />
                            </div>
                        )}
                    </div>

                    <Button
                        onClick={handleRecalculate}
                        disabled={isPending || isLoading}
                        variant="outline"
                        size="sm"
                        className="h-10 gap-2 text-xs self-start lg:self-auto"
                    >
                        <RefreshCw className={cn("h-3.5 w-3.5", (isPending || isLoading) && "animate-spin")} />
                        Обновить
                    </Button>
                </div>
            </FilterBar>

            {isLoading ? (
                <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-3 rounded-2xl border border-slate-200 bg-white">
                    <RefreshCw className="h-6 w-6 animate-spin" />
                    <p className="text-sm font-medium">Загрузка аналитики...</p>
                </div>
            ) : (
                <>
                    {/* Period Overview (dynamic per selected month / slice) */}
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
                        <StatCard
                            label="Выручка"
                            value={`${Math.round(stats.totalRevenue).toLocaleString("ru-RU")} ₽`}
                            hint={`${Math.round(stats.totalSold).toLocaleString("ru-RU")} шт`}
                        />
                        <StatCard
                            label="Прибыль"
                            value={`+${Math.round(stats.totalProfit).toLocaleString("ru-RU")} ₽`}
                            hint={`${avgMargin.toFixed(1)}%`}
                            tone={stats.totalProfit > 0 ? "success" : "neutral"}
                        />
                        <StatCard
                            label="Потрачено на закуп"
                            value={`${Math.round(periodSummary?.supplied_cost ?? 0).toLocaleString("ru-RU")} ₽`}
                            hint={`${(periodSummary?.supplied_units ?? 0).toLocaleString("ru-RU")} шт поступило`}
                        />
                        <StatCard
                            label="Остаток на конец"
                            value={`${(periodSummary?.end_stock_units ?? 0).toLocaleString("ru-RU")} шт`}
                            hint={`${Math.round(periodSummary?.end_stock_cost ?? 0).toLocaleString("ru-RU")} ₽`}
                        />
                    </div>

                    {/* Current Warehouse Snapshot */}
                    <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                        <span>
                            Сейчас на складе: <strong className="font-semibold text-slate-900">{stats.totalProducts} поз.</strong>
                        </span>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                            <span>Закуп: <strong className="font-semibold text-slate-900">{Math.round(stats.stockCost).toLocaleString("ru-RU")} ₽</strong></span>
                            <span>Продажа: <strong className="font-semibold text-slate-900">{Math.round(stats.stockValue).toLocaleString("ru-RU")} ₽</strong></span>
                            <span>Потенц. прибыль: <strong className="font-semibold text-emerald-600">{Math.round(potentialProfit).toLocaleString("ru-RU")} ₽ ({stockMargin.toFixed(1)}%)</strong></span>
                        </div>
                    </div>

                    {/* ABC Group Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                        <StatCard label="Группа A" value={stats.A.length} hint="локомотивы (~80%)" tone="success" />
                        <StatCard label="Группа B" value={stats.B.length} hint="стабильные (~15%)" tone="warning" />
                        <StatCard label="Группа C" value={stats.C.length} hint="малоценные (~5%)" />
                    </div>

                    {/* Detailed Table */}
                    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                        <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1.5">
                            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Детализация по товарам</h4>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
                                <span className="text-slate-600 font-medium">
                                    Выручка: <strong className="text-slate-900">{Math.round(stats.totalRevenue).toLocaleString("ru-RU")} ₽</strong>
                                </span>
                                <span className="text-emerald-600 font-medium">
                                    Прибыль: +{Math.round(stats.totalProfit).toLocaleString("ru-RU")} ₽ ({avgMargin.toFixed(1)}%)
                                </span>
                            </div>
                        </div>

                        {/* Mobile View */}
                        <div className="md:hidden divide-y divide-slate-100">
                            {data.map((item, index) => (
                                <div key={item.product_id} className="p-4 space-y-3">
                                    {/* Row 1: Rank + Full Title + ABC Badge */}
                                    <div className="flex items-start justify-between gap-2.5">
                                        <div className="flex items-start gap-2 min-w-0 flex-1">
                                            <span className="text-xs text-slate-400 font-mono shrink-0 mt-0.5">#{index + 1}</span>
                                            <h5 className="font-semibold text-[15px] text-slate-900 leading-snug break-words">{item.name}</h5>
                                        </div>
                                        <Badge
                                            variant="outline"
                                            className={cn(
                                                "h-5 px-1.5 text-[10px] font-semibold uppercase shrink-0",
                                                item.abc_category === "A" ? "border-emerald-200 bg-emerald-50 text-emerald-700" :
                                                item.abc_category === "B" ? "border-amber-200 bg-amber-50 text-amber-700" :
                                                "border-slate-200 bg-slate-50 text-slate-600"
                                            )}
                                        >
                                            {item.abc_category}
                                        </Badge>
                                    </div>

                                    {/* Row 2: Revenue & Profit */}
                                    <div className="grid grid-cols-2 gap-4 tabular-nums">
                                        <div>
                                            <div className="text-[10px] text-slate-400 uppercase font-semibold tracking-wider">Выручка</div>
                                            <div className="text-base font-bold text-slate-900 mt-0.5">
                                                {Math.round(Number(item.total_revenue)).toLocaleString("ru-RU")} ₽
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <div className="text-[10px] text-slate-400 uppercase font-semibold tracking-wider">Прибыль</div>
                                            <div className="text-base font-bold text-emerald-600 mt-0.5">
                                                +{Math.round(Number(item.total_profit)).toLocaleString("ru-RU")} ₽
                                            </div>
                                        </div>
                                    </div>

                                    {/* Row 3: Qty, Margin, Share, Stock Days */}
                                    <div className="grid grid-cols-4 gap-2 pt-2.5 border-t border-slate-100 text-xs tabular-nums">
                                        <div>
                                            <div className="text-[10px] text-slate-400 uppercase font-semibold">Продано</div>
                                            <div className="font-medium text-slate-900 mt-0.5">{Number(item.total_sold).toLocaleString("ru-RU")} шт</div>
                                        </div>
                                        <div>
                                            <div className="text-[10px] text-slate-400 uppercase font-semibold">Маржа</div>
                                            <div className="font-medium text-slate-900 mt-0.5">{item.margin_percent}%</div>
                                        </div>
                                        <div>
                                            <div className="text-[10px] text-slate-400 uppercase font-semibold">Доля</div>
                                            <div className="font-medium text-slate-900 mt-0.5">{item.revenue_share}%</div>
                                        </div>
                                        <div className="text-right">
                                            <div className="text-[10px] text-slate-400 uppercase font-semibold">Запас</div>
                                            <div className={cn(
                                                "font-medium mt-0.5",
                                                item.days_left === null ? "text-slate-400" :
                                                Number(item.days_left) < 3 ? "text-rose-600" :
                                                Number(item.days_left) < 7 ? "text-amber-600" :
                                                "text-slate-900"
                                            )}>
                                                {item.days_left !== null ? `${Math.round(item.days_left)} дн.` : "∞"}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                            {data.length === 0 && (
                                <div className="py-12 text-center text-slate-400 text-sm px-4">
                                    {periodEmptyLabel}
                                </div>
                            )}
                        </div>

                        {/* Desktop View */}
                        <div className="hidden md:block overflow-x-auto">
                            <Table>
                                <TableHeader className="bg-slate-50/70">
                                    <TableRow className="hover:bg-transparent border-b border-slate-100">
                                        <TableHead className="w-[50px] text-center text-[11px] uppercase font-semibold tracking-wider text-slate-500">#</TableHead>
                                        <TableHead className="text-[11px] uppercase font-semibold tracking-wider text-slate-500">Товар</TableHead>
                                        <TableHead className="text-center text-[11px] uppercase font-semibold tracking-wider text-slate-500">Группа</TableHead>
                                        <TableHead className="text-right text-[11px] uppercase font-semibold tracking-wider text-slate-500">Продано</TableHead>
                                        <TableHead className="text-right text-[11px] uppercase font-semibold tracking-wider text-slate-500">Выручка</TableHead>
                                        <TableHead className="text-right text-[11px] uppercase font-semibold tracking-wider text-slate-500">Прибыль</TableHead>
                                        <TableHead className="text-right text-[11px] uppercase font-semibold tracking-wider text-slate-500">Маржа</TableHead>
                                        <TableHead className="text-right text-[11px] uppercase font-semibold tracking-wider text-slate-500">Запас (дн)</TableHead>
                                        <TableHead className="text-right text-[11px] uppercase font-semibold tracking-wider text-slate-500">Доля</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody className="divide-y divide-slate-100">
                                    {data.map((item, index) => (
                                        <TableRow key={item.product_id} className="hover:bg-slate-50/50 transition-colors">
                                            <TableCell className="text-center text-slate-400 font-mono text-xs">
                                                {index + 1}
                                            </TableCell>
                                            <TableCell className="font-semibold text-slate-900">
                                                {item.name}
                                            </TableCell>
                                            <TableCell className="text-center">
                                                <Badge
                                                    variant="outline"
                                                    className={cn(
                                                        "h-5 px-2 text-[10px] font-semibold uppercase",
                                                        item.abc_category === "A" ? "border-emerald-200 bg-emerald-50 text-emerald-700" :
                                                        item.abc_category === "B" ? "border-amber-200 bg-amber-50 text-amber-700" :
                                                        "border-slate-200 bg-slate-50 text-slate-600"
                                                    )}
                                                >
                                                    {item.abc_category}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-right text-slate-600 tabular-nums">
                                                {Number(item.total_sold).toLocaleString("ru-RU")} шт.
                                            </TableCell>
                                            <TableCell className="text-right font-medium text-slate-900 tabular-nums">
                                                {Number(item.total_revenue).toLocaleString("ru-RU")} ₽
                                            </TableCell>
                                            <TableCell className="text-right font-medium text-emerald-600 tabular-nums">
                                                {Number(item.total_profit).toLocaleString("ru-RU")} ₽
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums">
                                                <Badge variant="outline" className="font-medium border-slate-200 text-slate-700">
                                                    {item.margin_percent}%
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums">
                                                {item.days_left !== null ? (
                                                    <span className={cn(
                                                        "text-xs font-medium",
                                                        Number(item.days_left) < 3 ? "text-rose-600" :
                                                        Number(item.days_left) < 7 ? "text-amber-600" :
                                                        "text-slate-500"
                                                    )}>
                                                        {Math.round(item.days_left)} дн.
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-300 text-xs">∞</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-right tabular-nums">
                                                <div className="flex flex-col items-end gap-1">
                                                    <span className="text-xs font-semibold text-slate-900">{item.revenue_share}%</span>
                                                    <div className="w-16 h-1 bg-slate-100 rounded-full overflow-hidden">
                                                        <div
                                                            className="h-full bg-slate-900"
                                                            style={{ width: `${item.revenue_share}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                    {data.length === 0 && (
                                        <TableRow>
                                            <TableCell colSpan={9} className="h-32 text-center text-slate-400 text-sm">
                                                {periodEmptyLabel}
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </div>
                </>
            )}
        </div>
    )
}
