"use client"

import { useMemo, useState } from "react"
import { useRouter, usePathname } from "next/navigation"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { PillTabs } from "@/components/layout/PageShell"
import { cn } from "@/lib/utils"

type RawRevenuePoint = {
    date: string
    revenue: number
    receiptsCount: number
    metrics?: Record<string, number>
}

type RevenuePoint = {
    date: string
    revenue: number
    isForecast?: boolean
}

type ChartPoint = RevenuePoint & {
    x: number
    y: number
}

interface RevenueTrendChartProps {
    currentData: RawRevenuePoint[]
    previousData: RawRevenuePoint[]
    days: number
    clubId: string
    metricMeta: Record<string, { category: string; label: string }>
    todayKey?: string
}

const chartWidth = 1080
const chartHeight = 330
const chartPaddingTop = 26
const chartPaddingRight = 64
const chartPaddingBottom = 36
const chartPaddingLeft = 14
const chartPlotWidth = chartWidth - chartPaddingLeft - chartPaddingRight
const chartPlotHeight = chartHeight - chartPaddingTop - chartPaddingBottom

const currencyFormatter = new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 0,
})

const compactCurrencyFormatter = new Intl.NumberFormat("ru-RU", {
    notation: "compact",
    maximumFractionDigits: 1,
})

function formatCurrency(value: number) {
    const safeValue = Number.isFinite(value) ? value : 0
    return `${currencyFormatter.format(Math.round(safeValue))} ₽`
}

function formatCompactCurrency(value: number) {
    const safeValue = Number.isFinite(value) ? value : 0
    return `${compactCurrencyFormatter.format(safeValue)} ₽`
}

function formatSignedPercent(value: number) {
    const safeValue = Number.isFinite(value) ? value : 0
    const sign = safeValue > 0 ? "+" : ""
    return `${sign}${safeValue.toFixed(1)}%`
}

function parseDateParts(dateStr?: string) {
    if (!dateStr || !dateStr.includes("-")) {
        const d = new Date()
        return {
            year: d.getFullYear(),
            month: d.getMonth() + 1,
            day: d.getDate(),
            dayOfWeek: d.getDay(),
        }
    }
    const [year, month, day] = dateStr.split("-").map(Number)
    const d = new Date(year, (month || 1) - 1, day || 1, 12, 0, 0)
    return {
        year: year || 2026,
        month: month || 1,
        day: day || 1,
        dayOfWeek: d.getDay(),
    }
}

function formatDate(value: string | Date) {
    if (!value) return ""
    if (value instanceof Date) {
        return value.toLocaleDateString("ru-RU", {
            day: "2-digit",
            month: "short",
        })
    }

    if (typeof value === "string" && value.includes("-")) {
        const [year, month, day] = value.split("-").map(Number)
        return new Date(year, (month || 1) - 1, day || 1, 12, 0).toLocaleDateString("ru-RU", {
            day: "2-digit",
            month: "short",
        })
    }

    return new Date(value).toLocaleDateString("ru-RU", {
        day: "2-digit",
        month: "short",
    })
}

function formatDateWithWeekday(value: string | Date) {
    if (!value) return ""
    let d: Date
    if (value instanceof Date) {
        d = value
    } else if (typeof value === "string" && value.includes("-")) {
        const [year, month, day] = value.split("-").map(Number)
        d = new Date(year, (month || 1) - 1, day || 1, 12, 0)
    } else {
        d = new Date(value)
    }
    const dayStr = d.toLocaleDateString("ru-RU", { weekday: "short", day: "2-digit", month: "short" })
    return dayStr.charAt(0).toUpperCase() + dayStr.slice(1)
}

function buildSmoothLinePath(points: ChartPoint[], baselineY?: number) {
    if (points.length === 0) return ""

    const maxY = chartPaddingTop + chartPlotHeight
    const minY = chartPaddingTop

    if (points.length === 1) {
        if (typeof baselineY === "number") {
            return [
                `M ${points[0].x} ${baselineY}`,
                `L ${points[0].x} ${points[0].y}`,
                `L ${points[0].x} ${baselineY}`,
                "Z",
            ].join(" ")
        }

        return `M ${points[0].x} ${points[0].y}`
    }

    const lineCommands = [`M ${points[0].x} ${points[0].y}`]

    for (let index = 0; index < points.length - 1; index += 1) {
        const previous = points[index - 1] || points[index]
        const current = points[index]
        const next = points[index + 1]
        const nextNext = points[index + 2] || next

        const controlPoint1X = current.x + (next.x - previous.x) / 6
        const rawCp1Y = current.y + (next.y - previous.y) / 6
        const controlPoint1Y = Math.min(maxY, Math.max(minY, rawCp1Y))

        const controlPoint2X = next.x - (nextNext.x - current.x) / 6
        const rawCp2Y = next.y - (nextNext.y - current.y) / 6
        const controlPoint2Y = Math.min(maxY, Math.max(minY, rawCp2Y))

        lineCommands.push(
            `C ${controlPoint1X} ${controlPoint1Y} ${controlPoint2X} ${controlPoint2Y} ${next.x} ${next.y}`
        )
    }

    if (typeof baselineY !== "number") {
        return lineCommands.join(" ")
    }

    return [
        `M ${points[0].x} ${baselineY}`,
        `L ${points[0].x} ${points[0].y}`,
        ...lineCommands.slice(1),
        `L ${points[points.length - 1].x} ${baselineY}`,
        "Z",
    ].join(" ")
}

function buildChartPoints(points: RevenuePoint[], maxRevenue: number, xAxisLength: number): ChartPoint[] {
    const totalSlots = Math.max(1, xAxisLength)
    return points.slice(0, totalSlots).map((point, index) => {
        const x = totalSlots > 1
            ? chartPaddingLeft + (index / (totalSlots - 1)) * chartPlotWidth
            : chartPaddingLeft
        const y = chartPaddingTop + chartPlotHeight - (maxRevenue > 0 ? (point.revenue / maxRevenue) * chartPlotHeight : 0)

        return {
            ...point,
            x,
            y,
        }
    })
}

export default function RevenueTrendChart({
    currentData,
    previousData,
    days,
    clubId,
    metricMeta,
    todayKey,
}: RevenueTrendChartProps) {
    const router = useRouter()
    const pathname = usePathname()

    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
    const [pinnedIndex, setPinnedIndex] = useState<number | null>(null)
    const [activeMetric, setActiveMetric] = useState<'revenue' | 'averageCheck' | 'receiptsCount'>('revenue')
    const [chartMode, setChartMode] = useState<'daily' | 'cumulative'>('daily')
    const [activeRevenueSubMetric, setActiveRevenueSubMetric] = useState<string>('total')
    const [showForecast, setShowForecast] = useState(true)
    const [showPrevious, setShowPrevious] = useState(true)

    // Whether average check makes sense for the current selection
    const showAverageCheck = activeRevenueSubMetric === 'total'

    // Mouse Drag-to-Scroll & Horizontal Wheel Scroll Handlers (No React state changes for 60fps)
    const handleDragStart = (e: React.MouseEvent<HTMLDivElement>) => {
        const container = e.currentTarget
        container.setAttribute('data-down', 'true')
        container.setAttribute('data-startx', String(e.pageX - container.offsetLeft))
        container.setAttribute('data-scrollleft', String(container.scrollLeft))
    }

    const handleDragEnd = (e: React.MouseEvent<HTMLDivElement>) => {
        e.currentTarget.removeAttribute('data-down')
    }

    const handleDragMove = (e: React.MouseEvent<HTMLDivElement>) => {
        const container = e.currentTarget
        if (container.getAttribute('data-down') !== 'true') return
        e.preventDefault()
        const startX = Number(container.getAttribute('data-startx') || '0')
        const scrollLeft = Number(container.getAttribute('data-scrollleft') || '0')
        const x = e.pageX - container.offsetLeft
        const walk = (x - startX) * 1.5
        container.scrollLeft = scrollLeft - walk
    }

    const handleWheelScroll = (e: React.WheelEvent<HTMLDivElement>) => {
        if (e.deltaY !== 0) {
            e.currentTarget.scrollLeft += e.deltaY
        }
    }

    // Find available sub-metrics present in the data dictionary
    const availableSubMetrics = useMemo(() => {
        const keys = new Set<string>()
        currentData.forEach(item => {
            if (item.metrics) {
                Object.keys(item.metrics).forEach(k => keys.add(k))
            }
        })
        previousData.forEach(item => {
            if (item.metrics) {
                Object.keys(item.metrics).forEach(k => keys.add(k))
            }
        })

        const EXCLUDED_KEYS = new Set([
            'actual_cash',
            'cash_diff',
            'expenses',
            'expenses_cash',
            'bonuses',
            'receipts_count',
            'shift_comment',
            'comment',
            'non_revenue'
        ])

        return Array.from(keys).map(key => {
            const meta = metricMeta[key]
            const label = meta?.label || key
            const category = meta?.category || 'OTHER'
            let suffix = ''
            if (category === 'EXPENSE') suffix = ' (расход)'
            return { key, label: label + suffix, rawLabel: label, category }
        })
        .filter(item => {
            if (item.category === 'EXPENSE') return false
            if (EXCLUDED_KEYS.has(item.key.toLowerCase())) return false
            const keyLower = item.key.toLowerCase()
            if (keyLower.includes('comment')) return false
            if (keyLower.includes('diff')) return false
            if (keyLower.includes('actual')) return false
            if (keyLower.includes('expense')) return false
            return true
        })
        .sort((a, b) => a.rawLabel.localeCompare(b.rawLabel))
    }, [currentData, previousData, metricMeta])

    // Helper to extract active revenue depending on metric variable selection
    const getActiveRevenue = (item: RawRevenuePoint) => {
        if (activeMetric === 'revenue' && activeRevenueSubMetric !== 'total') {
            return item.metrics?.[activeRevenueSubMetric] || 0
        }
        return item.revenue
    }

    // 1. KPI Calculations (using like-for-like MTD slice for previous month to make comparison fair)
    const currentRevenueTotal = useMemo(() => {
        return currentData.reduce((sum, item) => sum + getActiveRevenue(item), 0)
    }, [currentData, activeMetric, activeRevenueSubMetric])
    
    // Slice previousData to match MTD length of current month
    const previousDataMTD = useMemo(() => previousData.slice(0, currentData.length), [previousData, currentData])
    const previousRevenueTotalMTD = useMemo(() => {
        return previousDataMTD.reduce((sum, item) => sum + getActiveRevenue(item), 0)
    }, [previousDataMTD, activeMetric, activeRevenueSubMetric])
    const previousRevenueTotal = useMemo(() => {
        return previousData.reduce((sum, item) => sum + getActiveRevenue(item), 0)
    }, [previousData, activeMetric, activeRevenueSubMetric]) // Full previous month total

    const revenueChange = useMemo(() => {
        return previousRevenueTotalMTD > 0
            ? ((currentRevenueTotal - previousRevenueTotalMTD) / previousRevenueTotalMTD) * 100
            : 0
    }, [currentRevenueTotal, previousRevenueTotalMTD])

    const currentReceiptsTotal = useMemo(() => currentData.reduce((sum, item) => sum + item.receiptsCount, 0), [currentData])
    const previousReceiptsTotalMTD = useMemo(() => previousDataMTD.reduce((sum, item) => sum + item.receiptsCount, 0), [previousDataMTD])
    const previousReceiptsTotal = useMemo(() => previousData.reduce((sum, item) => sum + item.receiptsCount, 0), [previousData]) // Full previous month total

    const receiptsChange = useMemo(() => {
        return previousReceiptsTotalMTD > 0
            ? ((currentReceiptsTotal - previousReceiptsTotalMTD) / previousReceiptsTotalMTD) * 100
            : 0
    }, [currentReceiptsTotal, previousReceiptsTotalMTD])

    const currentAverageCheck = useMemo(() => {
        return currentReceiptsTotal > 0 ? currentRevenueTotal / currentReceiptsTotal : 0
    }, [currentRevenueTotal, currentReceiptsTotal])
    const previousAverageCheckMTD = useMemo(() => {
        return previousReceiptsTotalMTD > 0 ? previousRevenueTotalMTD / previousReceiptsTotalMTD : 0
    }, [previousRevenueTotalMTD, previousReceiptsTotalMTD])
    const previousAverageCheck = useMemo(() => {
        return previousReceiptsTotal > 0 ? previousRevenueTotal / previousReceiptsTotal : 0
    }, [previousRevenueTotal, previousReceiptsTotal]) // Full previous month avg check

    const averageCheckChange = useMemo(() => {
        return previousAverageCheckMTD > 0
            ? ((currentAverageCheck - previousAverageCheckMTD) / previousAverageCheckMTD) * 100
            : 0
    }, [currentAverageCheck, previousAverageCheckMTD])

    // 2. Days in month and X-axis scale length
    const totalDaysInCurrentMonth = useMemo(() => {
        if (currentData.length === 0) return 30
        const firstPointParts = parseDateParts(currentData[0].date)
        return new Date(firstPointParts.year, firstPointParts.month, 0).getDate()
    }, [currentData])

    const xAxisLength = days === 7 ? currentData.length : totalDaysInCurrentMonth

    // 3. Blended Weekday + Trend Pacing forecast logic
    const forecastStats = useMemo(() => {
        if (days === 7 || currentData.length === 0) {
            return {
                forecastedRevenue: 0,
                forecastedAverageCheck: 0,
                forecastedReceiptsCount: 0,
                forecastRevDaily: [],
                forecastRecDaily: [],
                forecastCheckDaily: []
            }
        }

        const firstPointParts = parseDateParts(currentData[0]?.date)
        const year = firstPointParts.year
        const month = firstPointParts.month

        // Group completed historical days in current month by weekday
        const weekdayRevenues: Record<number, number[]> = {}
        const weekdayReceipts: Record<number, number[]> = {}
        for (let i = 0; i < 7; i++) {
            weekdayRevenues[i] = []
            weekdayReceipts[i] = []
        }

        let mtdCompletedRev = 0
        let mtdCompletedRec = 0

        currentData.forEach(item => {
            const isToday = todayKey ? item.date === todayKey : false
            const rev = getActiveRevenue(item)
            // Exclude today and days with 0 revenue from baseline average calculation
            if (!isToday && rev > 0) {
                const parts = parseDateParts(item.date)
                weekdayRevenues[parts.dayOfWeek].push(rev)
                weekdayReceipts[parts.dayOfWeek].push(item.receiptsCount)
                mtdCompletedRev += rev
                mtdCompletedRec += item.receiptsCount
            }
        })

        // Group previous full month by weekday
        const prevWeekdayRevenues: Record<number, number[]> = {}
        const prevWeekdayReceipts: Record<number, number[]> = {}
        for (let i = 0; i < 7; i++) {
            prevWeekdayRevenues[i] = []
            prevWeekdayReceipts[i] = []
        }

        let prevMTDRev = 0
        const completedDaysCount = currentData.filter(item => (!todayKey || item.date !== todayKey)).length
        const prevDataMTD = previousData.slice(0, completedDaysCount)
        prevDataMTD.forEach(item => {
            prevMTDRev += getActiveRevenue(item)
        })

        previousData.forEach(item => {
            const rev = getActiveRevenue(item)
            if (rev > 0) {
                const parts = parseDateParts(item.date)
                prevWeekdayRevenues[parts.dayOfWeek].push(rev)
                prevWeekdayReceipts[parts.dayOfWeek].push(item.receiptsCount)
            }
        })

        // Current month pacing factor relative to previous month
        let pacingFactor = 1
        if (prevMTDRev > 0 && mtdCompletedRev > 0) {
            pacingFactor = mtdCompletedRev / prevMTDRev
            // Clamp pacing within [0.65, 1.55] to prevent runaway projections from anomalies
            pacingFactor = Math.min(1.55, Math.max(0.65, pacingFactor))
        }

        const prevTotalRev = previousData.reduce((s, it) => s + getActiveRevenue(it), 0)
        const prevTotalRec = previousData.reduce((s, it) => s + it.receiptsCount, 0)
        const prevDaysWithData = previousData.filter(it => getActiveRevenue(it) > 0).length || previousData.length || 1
        const fallbackDailyRev = (prevTotalRev / prevDaysWithData) * pacingFactor
        const fallbackDailyRec = (prevTotalRec / prevDaysWithData) * pacingFactor

        // Compute blended expected values per weekday
        const expectedRevByWeekday: Record<number, number> = {}
        const expectedRecByWeekday: Record<number, number> = {}

        for (let w = 0; w < 7; w++) {
            const curRevArr = weekdayRevenues[w]
            const curRecArr = weekdayReceipts[w]
            const prevRevArr = prevWeekdayRevenues[w]
            const prevRecArr = prevWeekdayReceipts[w]

            const curAvgRev = curRevArr.length > 0 ? curRevArr.reduce((s, v) => s + v, 0) / curRevArr.length : 0
            const curAvgRec = curRecArr.length > 0 ? curRecArr.reduce((s, v) => s + v, 0) / curRecArr.length : 0

            const prevAvgRev = prevRevArr.length > 0 ? (prevRevArr.reduce((s, v) => s + v, 0) / prevRevArr.length) * pacingFactor : fallbackDailyRev
            const prevAvgRec = prevRecArr.length > 0 ? (prevRecArr.reduce((s, v) => s + v, 0) / prevRecArr.length) * pacingFactor : fallbackDailyRec

            // Weight increases with more current month samples: 0->0, 1->0.4, 2->0.7, 3+->0.9
            const weight = curRevArr.length === 0 ? 0 : curRevArr.length === 1 ? 0.4 : curRevArr.length === 2 ? 0.7 : 0.9

            expectedRevByWeekday[w] = weight * curAvgRev + (1 - weight) * prevAvgRev
            expectedRecByWeekday[w] = weight * curAvgRec + (1 - weight) * prevAvgRec
        }

        // Project forward
        let forecastedRevenueSum = 0
        let forecastedReceiptsSum = 0

        currentData.forEach(item => {
            const isToday = todayKey ? item.date === todayKey : false
            const rev = getActiveRevenue(item)
            const rec = item.receiptsCount

            if (isToday) {
                // If today is in progress, ensure projected day total is at least expected end-of-day
                const parts = parseDateParts(item.date)
                const expRev = expectedRevByWeekday[parts.dayOfWeek] || fallbackDailyRev
                const expRec = expectedRecByWeekday[parts.dayOfWeek] || fallbackDailyRec
                forecastedRevenueSum += Math.max(rev, expRev)
                forecastedReceiptsSum += Math.max(rec, expRec)
            } else {
                forecastedRevenueSum += rev
                forecastedReceiptsSum += rec
            }
        })

        const forecastRevDaily: number[] = []
        const forecastRecDaily: number[] = []
        const forecastCheckDaily: number[] = []

        for (let index = currentData.length; index < totalDaysInCurrentMonth; index++) {
            const dayNum = index + 1
            const monthStr = String(month).padStart(2, '0')
            const dayStr = String(dayNum).padStart(2, '0')
            const dateStr = `${year}-${monthStr}-${dayStr}`
            const parts = parseDateParts(dateStr)

            const rev = expectedRevByWeekday[parts.dayOfWeek] || fallbackDailyRev
            const rec = expectedRecByWeekday[parts.dayOfWeek] || fallbackDailyRec

            forecastedRevenueSum += rev
            forecastedReceiptsSum += rec

            forecastRevDaily.push(rev)
            forecastRecDaily.push(rec)
            forecastCheckDaily.push(rec > 0 ? rev / rec : 0)
        }

        const forecastedAverageCheck = forecastedReceiptsSum > 0 ? forecastedRevenueSum / forecastedReceiptsSum : 0

        return {
            forecastedRevenue: forecastedRevenueSum,
            forecastedAverageCheck,
            forecastedReceiptsCount: forecastedReceiptsSum,
            forecastRevDaily,
            forecastRecDaily,
            forecastCheckDaily
        }
    }, [days, currentData, previousData, activeMetric, activeRevenueSubMetric, totalDaysInCurrentMonth, todayKey])

    // 4. Calculate active current trend data (daily or cumulative)
    const activeCurrentData = useMemo(() => {
        let accumulatedRevenue = 0
        let accumulatedReceipts = 0

        const firstPointParts = parseDateParts(currentData[0]?.date)
        const year = firstPointParts.year
        const month = firstPointParts.month

        return Array.from({ length: xAxisLength }, (_, index) => {
            let dailyRev = 0
            let dailyRec = 0
            let isForecast = false
            let dateString = ""

            if (index < currentData.length) {
                // Actual day
                const item = currentData[index]
                dailyRev = getActiveRevenue(item)
                dailyRec = item.receiptsCount
                dateString = item.date
            } else {
                // Forecast day
                isForecast = true
                const fIndex = index - currentData.length
                dailyRev = forecastStats.forecastRevDaily[fIndex] || 0
                dailyRec = forecastStats.forecastRecDaily[fIndex] || 0

                const dayNum = index + 1
                const monthStr = String(month).padStart(2, '0')
                const dayStr = String(dayNum).padStart(2, '0')
                dateString = `${year}-${monthStr}-${dayStr}`
            }

            accumulatedRevenue += dailyRev
            accumulatedReceipts += dailyRec

            let val = 0
            if (chartMode === 'daily') {
                if (activeMetric === 'revenue') {
                    val = dailyRev
                } else if (activeMetric === 'averageCheck') {
                    val = dailyRec > 0 ? dailyRev / dailyRec : 0
                } else if (activeMetric === 'receiptsCount') {
                    val = dailyRec
                }
            } else {
                // cumulative
                if (activeMetric === 'revenue') {
                    val = accumulatedRevenue
                } else if (activeMetric === 'averageCheck') {
                    val = accumulatedReceipts > 0 ? accumulatedRevenue / accumulatedReceipts : 0
                } else if (activeMetric === 'receiptsCount') {
                    val = accumulatedReceipts
                }
            }

            return { date: dateString, revenue: val, isForecast }
        })
    }, [currentData, activeMetric, chartMode, forecastStats, xAxisLength, activeRevenueSubMetric])

    // 5. Calculate active previous trend data (daily or cumulative)
    const activePreviousData = useMemo(() => {
        let accumulatedRevenue = 0
        let accumulatedReceipts = 0

        return previousData.map((item) => {
            const dailyRev = getActiveRevenue(item)
            accumulatedRevenue += dailyRev
            accumulatedReceipts += item.receiptsCount

            let val = 0
            if (chartMode === 'daily') {
                if (activeMetric === 'revenue') {
                    val = dailyRev
                } else if (activeMetric === 'averageCheck') {
                    val = item.receiptsCount > 0 ? dailyRev / item.receiptsCount : 0
                } else if (activeMetric === 'receiptsCount') {
                    val = item.receiptsCount
                }
            } else {
                // cumulative
                if (activeMetric === 'revenue') {
                    val = accumulatedRevenue
                } else if (activeMetric === 'averageCheck') {
                    val = accumulatedReceipts > 0 ? accumulatedRevenue / accumulatedReceipts : 0
                } else if (activeMetric === 'receiptsCount') {
                    val = accumulatedReceipts
                }
            }

            return { date: item.date, revenue: val }
        })
    }, [previousData, activeMetric, chartMode, activeRevenueSubMetric])

    // 7. Scale max bounds and axis ticks (with 15% top headroom so peaks never clip the ceiling)
    const maxRevenue = useMemo(() => {
        const currentValues = activeCurrentData
            .filter((item) => showForecast || !item.isForecast)
            .map((item) => item.revenue)
        const previousValues = showPrevious
            ? activePreviousData.map((item) => item.revenue)
            : []
        const rawMax = Math.max(...currentValues, ...previousValues, 1)
        return Math.ceil(rawMax * 1.15)
    }, [activeCurrentData, activePreviousData, showForecast, showPrevious])

    const revenueScaleTicks = useMemo(() => {
        return [1, 0.75, 0.5, 0.25, 0].map(multiplier => Math.round(maxRevenue * multiplier))
    }, [maxRevenue])

    // 8. Generate exact chart coordinates
    const currentRevenueChartPoints = useMemo(() => buildChartPoints(activeCurrentData, maxRevenue, xAxisLength), [activeCurrentData, maxRevenue, xAxisLength])
    const previousRevenueChartPoints = useMemo(() => buildChartPoints(activePreviousData, maxRevenue, xAxisLength), [activePreviousData, maxRevenue, xAxisLength])

    // Split current curve into solid (actual) and dashed (forecast) segments
    const actualPoints = useMemo(() => currentRevenueChartPoints.slice(0, currentData.length), [currentRevenueChartPoints, currentData])
    const forecastPoints = useMemo(() => currentRevenueChartPoints.slice(Math.max(0, currentData.length - 1)), [currentRevenueChartPoints, currentData])

    const revenueLinePath = useMemo(() => buildSmoothLinePath(actualPoints), [actualPoints])
    const forecastLinePath = useMemo(() => days === 30 ? buildSmoothLinePath(forecastPoints) : "", [forecastPoints, days])
    
    const previousRevenueLinePath = useMemo(() => buildSmoothLinePath(previousRevenueChartPoints), [previousRevenueChartPoints])
    const revenueAreaPath = useMemo(
        () => buildSmoothLinePath(actualPoints, chartPaddingTop + chartPlotHeight),
        [actualPoints]
    )
    const forecastAreaPath = useMemo(
        () => (days === 30 && forecastPoints.length > 1)
            ? buildSmoothLinePath(forecastPoints, chartPaddingTop + chartPlotHeight)
            : "",
        [forecastPoints, days]
    )

    // Group contiguous Fri–Sun (Пт–Вс) weekend bands for clean labeling
    const dayStep = xAxisLength > 1 ? chartPlotWidth / (xAxisLength - 1) : chartPlotWidth

    const weekendSpans = useMemo(() => {
        const spans: Array<{ x1: number; x2: number; label: string }> = []
        let startIdx: number | null = null

        const flushSpan = (endIdx: number) => {
            if (startIdx === null) return
            const firstPt = currentRevenueChartPoints[startIdx]
            const lastPt = currentRevenueChartPoints[endIdx]
            if (!firstPt || !lastPt) return
            const x1 = Math.max(chartPaddingLeft, firstPt.x - dayStep / 2)
            const x2 = Math.min(chartPaddingLeft + chartPlotWidth, lastPt.x + dayStep / 2)
            const count = endIdx - startIdx + 1
            spans.push({
                x1,
                x2,
                label: count >= 2 ? "Пт–Вс" : "Вых",
            })
            startIdx = null
        }

        currentRevenueChartPoints.forEach((point, index) => {
            if (!point.date) {
                flushSpan(index - 1)
                return
            }
            const dow = parseDateParts(point.date).dayOfWeek
            const isFriSun = dow === 5 || dow === 6 || dow === 0
            if (isFriSun) {
                if (startIdx === null) startIdx = index
            } else {
                flushSpan(index - 1)
            }
        })
        flushSpan(currentRevenueChartPoints.length - 1)
        return spans
    }, [currentRevenueChartPoints, dayStep])

    // Average of fact days (shown in daily mode)
    const factDailyAverage = useMemo(() => {
        if (chartMode !== 'daily' || actualPoints.length < 2) return null
        const sum = actualPoints.reduce((acc, p) => acc + p.revenue, 0)
        return sum / actualPoints.length
    }, [chartMode, actualPoints])

    // Divider X at the last fact day in 30-day view
    const todayBoundaryX = useMemo(() => {
        if (days !== 30) return null
        if (currentData.length === 0 || currentData.length >= currentRevenueChartPoints.length) return null
        const lastFact = currentRevenueChartPoints[currentData.length - 1]
        return lastFact ? lastFact.x : null
    }, [days, currentData.length, currentRevenueChartPoints])

    const activeIndex = hoveredIndex ?? pinnedIndex
    const activeCurrentPoint = activeIndex !== null ? currentRevenueChartPoints[activeIndex] : null
    const activePreviousPoint = activeIndex !== null ? previousRevenueChartPoints[activeIndex] : null
    const activeRawCurrent = activeIndex !== null && activeIndex < currentData.length ? currentData[activeIndex] : null
    const isForecastPoint = activeIndex !== null && activeIndex >= currentData.length

    const tooltip = useMemo(() => {
        if (!activeCurrentPoint) return null
        if (isForecastPoint && !showForecast) return null

        const hasExtraRow = !isForecastPoint && activeMetric === 'revenue' && (activeRawCurrent?.receiptsCount ?? 0) > 0
        const tooltipWidth = 268
        const tooltipHeight = hasExtraRow ? 86 : 70
        const anchorY = showPrevious && activePreviousPoint
            ? Math.min(activeCurrentPoint.y, activePreviousPoint.y)
            : activeCurrentPoint.y
        const x = Math.min(
            Math.max(activeCurrentPoint.x - tooltipWidth / 2, chartPaddingLeft + 4),
            chartWidth - chartPaddingRight - tooltipWidth + 16
        )
        const y = Math.max(chartPaddingTop + 4, anchorY - tooltipHeight - 12)

        return {
            x,
            y,
            width: tooltipWidth,
            height: tooltipHeight,
            hasExtraRow,
        }
    }, [activeCurrentPoint, activePreviousPoint, isForecastPoint, showForecast, showPrevious, activeMetric, activeRawCurrent])

    const interactionBands = useMemo(() => {
        return currentRevenueChartPoints.map((point, index) => {
            const previousPoint = currentRevenueChartPoints[index - 1]
            const nextPoint = currentRevenueChartPoints[index + 1]
            const leftBoundary = previousPoint ? (previousPoint.x + point.x) / 2 : chartPaddingLeft
            const rightBoundary = nextPoint ? (nextPoint.x + point.x) / 2 : chartPaddingLeft + chartPlotWidth

            return {
                index,
                x: leftBoundary,
                width: rightBoundary - leftBoundary,
            }
        })
    }, [currentRevenueChartPoints, chartPlotWidth])

    const handleDaysChange = (newDays: number) => {
        router.push(`${pathname}?days=${newDays}`)
    }

    function formatMetricValue(val: number) {
        if (activeMetric === 'receiptsCount') {
            return `${Math.round(val)} шт.`
        }
        return formatCurrency(val)
    }

    function formatCompactMetricValue(val: number) {
        if (activeMetric === 'receiptsCount') {
            return `${Math.round(val)} шт.`
        }
        return formatCompactCurrency(val)
    }

    return (
        <section className="flex flex-col gap-5">
            {/* Header: Title + Period Selector */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-lg font-semibold tracking-tight text-slate-900">Финансы за период</h2>
                <div className="flex items-center justify-between sm:justify-end gap-4 w-full sm:w-auto">
                    <PillTabs
                        items={[
                            { value: "7", label: "7 дней" },
                            { value: "30", label: "30 дней" },
                        ]}
                        value={String(days)}
                        onChange={(v) => handleDaysChange(Number(v))}
                    />
                    <Link
                        href={`/clubs/${clubId}/shifts`}
                        className="group flex items-center justify-center sm:justify-start text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
                    >
                        Все смены{" "}
                        <ArrowRight className="ml-1 h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                </div>
            </div>

            <div className="flex flex-col gap-5">
                {/* Top Row: Horizontal KPI Cards Grid */}
                <div className={cn(
                    "grid gap-3 w-full",
                    days === 30 && showAverageCheck 
                        ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" 
                        : (days === 30 || showAverageCheck)
                            ? "grid-cols-1 sm:grid-cols-3"
                            : "grid-cols-1 sm:grid-cols-2"
                )}>
                    {/* Card 1: Revenue */}
                    <button
                        type="button"
                        onClick={() => setActiveMetric('revenue')}
                        className={cn(
                            "w-full text-left rounded-2xl border bg-white p-4 transition-colors cursor-pointer focus:outline-hidden",
                            activeMetric === 'revenue' 
                                ? "border-slate-900 ring-1 ring-slate-900" 
                                : "border-slate-200 hover:border-slate-300"
                        )}
                    >
                        <p className="text-[11px] uppercase font-semibold tracking-wider text-slate-500 mb-1.5">Выручка</p>
                        <p className="text-2xl leading-none font-bold tracking-tight text-slate-900 tabular-nums mb-2">
                            {formatCurrency(currentRevenueTotal)}
                        </p>
                        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                            <span
                                className={cn(
                                    "text-xs font-semibold tabular-nums",
                                    revenueChange >= 0 ? "text-emerald-700" : "text-rose-600"
                                )}
                            >
                                {formatSignedPercent(revenueChange)}
                            </span>
                            <span className="text-[11px] text-slate-400">
                                было {formatCurrency(previousRevenueTotalMTD)}
                            </span>
                        </div>
                    </button>

                    {/* Card 2: Average Check (hidden when sub-metric selected) */}
                    {showAverageCheck && (
                    <button
                        type="button"
                        onClick={() => setActiveMetric('averageCheck')}
                        className={cn(
                            "w-full text-left rounded-2xl border bg-white p-4 transition-colors cursor-pointer focus:outline-hidden",
                            activeMetric === 'averageCheck' 
                                ? "border-slate-900 ring-1 ring-slate-900" 
                                : "border-slate-200 hover:border-slate-300"
                        )}
                    >
                        <p className="text-[11px] uppercase font-semibold tracking-wider text-slate-500 mb-1.5">Средний чек</p>
                        <p className="text-2xl leading-none font-bold tracking-tight text-slate-900 tabular-nums mb-2">
                            {formatCurrency(currentAverageCheck)}
                        </p>
                        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                            <span
                                className={cn(
                                    "text-xs font-semibold tabular-nums",
                                    averageCheckChange >= 0 ? "text-emerald-700" : "text-rose-600"
                                )}
                            >
                                {formatSignedPercent(averageCheckChange)}
                            </span>
                            <span className="text-[11px] text-slate-400">
                                было {formatCurrency(previousAverageCheckMTD)}
                            </span>
                        </div>
                    </button>
                    )}

                    {/* Card 3: Receipts Count */}
                    <button
                        type="button"
                        onClick={() => setActiveMetric('receiptsCount')}
                        className={cn(
                            "w-full text-left rounded-2xl border bg-white p-4 transition-colors cursor-pointer focus:outline-hidden",
                            activeMetric === 'receiptsCount' 
                                ? "border-slate-900 ring-1 ring-slate-900" 
                                : "border-slate-200 hover:border-slate-300"
                        )}
                    >
                        <p className="text-[11px] uppercase font-semibold tracking-wider text-slate-500 mb-1.5">Чеки</p>
                        <p className="text-2xl leading-none font-bold tracking-tight text-slate-900 tabular-nums mb-2">
                            {Math.round(currentReceiptsTotal)} шт.
                        </p>
                        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                            <span
                                className={cn(
                                    "text-xs font-semibold tabular-nums",
                                    receiptsChange >= 0 ? "text-emerald-700" : "text-rose-600"
                                )}
                            >
                                {formatSignedPercent(receiptsChange)}
                            </span>
                            <span className="text-[11px] text-slate-400">
                                было {Math.round(previousReceiptsTotalMTD)} шт.
                            </span>
                        </div>
                    </button>

                    {/* Card 4: Forecast (only visible in Month view) */}
                    {days === 30 && (
                        <div
                            className="w-full text-left rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-4"
                        >
                            <p className="text-[11px] uppercase font-semibold tracking-wider text-slate-500 mb-1.5 truncate">
                                {activeMetric === 'revenue' && activeRevenueSubMetric !== 'total'
                                    ? `Прогноз: ${availableSubMetrics.find(s => s.key === activeRevenueSubMetric)?.label || 'выручка'}`
                                    : 'Прогноз на месяц'
                                }
                            </p>
                            <p className="text-2xl leading-none font-bold tracking-tight text-slate-900 tabular-nums mb-2">
                                {activeMetric === 'revenue' 
                                    ? formatCurrency(forecastStats.forecastedRevenue)
                                    : activeMetric === 'averageCheck'
                                        ? formatCurrency(forecastStats.forecastedAverageCheck)
                                        : `${Math.round(forecastStats.forecastedReceiptsCount)} шт.`
                                }
                            </p>
                            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                                <span className="text-[11px] text-slate-500">
                                    прошлый мес.: {activeMetric === 'revenue'
                                        ? formatCurrency(previousRevenueTotal)
                                        : activeMetric === 'averageCheck'
                                            ? formatCurrency(previousAverageCheck)
                                            : `${Math.round(previousReceiptsTotal)} шт.`
                                    }
                                </span>
                            </div>
                        </div>
                    )}
                </div>

                {/* Bottom Row: Full-Width Chart */}
                <div className="w-full min-w-0 bg-white rounded-2xl border border-slate-200 p-4 md:p-5">
                    {/* Chart Header (Mode toggles) */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 px-0 md:px-1">
                        <div className="flex flex-col gap-2 min-w-0 w-full sm:w-auto">
                            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider truncate">
                                {activeMetric === 'revenue' 
                                    ? (chartMode === 'cumulative' ? 'Накопительная выручка' : 'Тренд выручки') 
                                    : activeMetric === 'averageCheck' 
                                        ? (chartMode === 'cumulative' ? 'Накопительный средний чек' : 'Тренд среднего чека') 
                                        : (chartMode === 'cumulative' ? 'Накопительно чеков' : 'Динамика количества чеков')}
                            </span>
                            {activeMetric === 'revenue' && availableSubMetrics.length > 0 && (
                                <div 
                                    onMouseDown={handleDragStart}
                                    onMouseLeave={handleDragEnd}
                                    onMouseUp={handleDragEnd}
                                    onMouseMove={handleDragMove}
                                    onWheel={handleWheelScroll}
                                    className="flex items-center gap-1.5 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-0.5 max-w-full select-none cursor-grab active:cursor-grabbing"
                                >
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setActiveRevenueSubMetric('total')
                                        }}
                                        className={cn(
                                            "px-2.5 py-1 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer transition-colors",
                                            activeRevenueSubMetric === 'total'
                                                ? "bg-slate-900 text-white"
                                                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                        )}
                                    >
                                        Общая выручка
                                    </button>
                                    {availableSubMetrics.map(sub => (
                                        <button
                                            type="button"
                                            key={sub.key}
                                            onClick={() => {
                                                setActiveRevenueSubMetric(sub.key)
                                                if ((activeMetric as string) === 'averageCheck') {
                                                    setActiveMetric('revenue')
                                                }
                                            }}
                                            className={cn(
                                                "px-2.5 py-1 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer transition-colors",
                                                activeRevenueSubMetric === sub.key
                                                    ? "bg-slate-900 text-white"
                                                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                            )}
                                        >
                                            {sub.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                        <div className="flex bg-slate-100 p-0.5 rounded-lg text-[11px] font-medium shrink-0 self-start sm:self-auto">
                            <button
                                type="button"
                                onClick={() => setChartMode('daily')}
                                className={cn(
                                    "px-3 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap",
                                    chartMode === 'daily'
                                        ? "bg-white text-slate-900"
                                        : "text-slate-500 hover:text-slate-900"
                                )}
                            >
                                По дням
                            </button>
                            <button
                                type="button"
                                onClick={() => setChartMode('cumulative')}
                                className={cn(
                                    "px-3 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap",
                                    chartMode === 'cumulative'
                                        ? "bg-white text-slate-900"
                                        : "text-slate-500 hover:text-slate-900"
                                )}
                            >
                                Накопительно
                            </button>
                        </div>
                    </div>

                    {/* Interactive Legend */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mb-3 px-0 md:px-1 text-xs text-slate-600">
                        <div className="inline-flex items-center gap-1.5 font-medium text-slate-900">
                            <span className="inline-block w-3.5 border-t-2 border-slate-900" />
                            <span>Факт</span>
                        </div>
                        {days === 30 && currentData.length < currentRevenueChartPoints.length && (
                            <button
                                type="button"
                                onClick={() => setShowForecast((v) => !v)}
                                className={cn(
                                    "inline-flex items-center gap-1.5 transition-opacity cursor-pointer",
                                    showForecast ? "text-slate-700 font-medium" : "text-slate-400 opacity-75 hover:text-slate-700"
                                )}
                            >
                                <span className="inline-block w-3.5 border-t-2 border-dashed border-slate-500" />
                                <span>Прогноз</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setShowPrevious((v) => !v)}
                            className={cn(
                                "inline-flex items-center gap-1.5 transition-opacity cursor-pointer",
                                showPrevious ? "text-slate-700 font-medium" : "text-slate-400 line-through opacity-60"
                            )}
                        >
                            <span className="inline-block w-3.5 border-t-2 border-slate-300" />
                            <span>Прошлый период</span>
                        </button>
                        <div className="inline-flex items-center gap-1.5 text-slate-400">
                            <span className="inline-block h-2.5 w-3.5 rounded-[2px] bg-slate-100 border border-slate-200/80" />
                            <span>Пт–Вс</span>
                        </div>
                    </div>

                    <div 
                        onMouseDown={handleDragStart}
                        onMouseLeave={handleDragEnd}
                        onMouseUp={handleDragEnd}
                        onMouseMove={handleDragMove}
                        onWheel={handleWheelScroll}
                        className="min-w-0 overflow-x-auto overscroll-x-contain pb-2 [-webkit-overflow-scrolling:touch] select-none cursor-grab active:cursor-grabbing"
                    >
                        <svg
                            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                            className="block h-[260px] w-[960px] min-w-[960px] max-w-none sm:h-auto sm:min-w-0 sm:w-full"
                            role="img"
                            aria-label="График финансовой аналитики за выбранный период"
                        >
                            {/* Fri–Sun Weekend Highlights */}
                            {weekendSpans.map((span, idx) => {
                                const width = Math.max(0, span.x2 - span.x1)
                                return (
                                    <g key={`weekend-span-${idx}`}>
                                        <rect
                                            x={span.x1}
                                            y={chartPaddingTop}
                                            width={width}
                                            height={chartPlotHeight}
                                            rx="4"
                                            fill="#F1F5F9"
                                            opacity="0.85"
                                        />
                                        {width >= 26 && (
                                            <text
                                                x={span.x1 + width / 2}
                                                y={chartPaddingTop + 11}
                                                textAnchor="middle"
                                                fontSize="9"
                                                fontWeight="600"
                                                className="fill-slate-400"
                                            >
                                                {span.label}
                                            </text>
                                        )}
                                    </g>
                                )
                            })}

                            {/* Y-axis scale gridlines */}
                            {revenueScaleTicks.map((tick, index) => {
                                const y = chartPaddingTop + chartPlotHeight - (tick / maxRevenue) * chartPlotHeight

                                return (
                                    <g key={`${tick}-${index}`}>
                                        <line
                                            x1={chartPaddingLeft}
                                            x2={chartPaddingLeft + chartPlotWidth}
                                            y1={y}
                                            y2={y}
                                            className="stroke-slate-100"
                                            strokeWidth="1"
                                            strokeDasharray="4 4"
                                        />
                                        <text
                                            x={chartWidth - 4}
                                            y={y + 4}
                                            textAnchor="end"
                                            fontSize="11"
                                            className="fill-slate-400 font-medium"
                                        >
                                            {formatCompactMetricValue(tick)}
                                        </text>
                                    </g>
                                )
                            })}

                            {/* Fact Daily Average reference line */}
                            {factDailyAverage !== null && factDailyAverage > 0 && (
                                (() => {
                                    const avgY = chartPaddingTop + chartPlotHeight - (factDailyAverage / maxRevenue) * chartPlotHeight
                                    return (
                                        <g>
                                            <line
                                                x1={chartPaddingLeft}
                                                x2={chartPaddingLeft + chartPlotWidth}
                                                y1={avgY}
                                                y2={avgY}
                                                stroke="#CBD5E1"
                                                strokeWidth="1"
                                                strokeDasharray="3 3"
                                            />
                                        </g>
                                    )
                                })()
                            )}

                            {/* Today / Fact-to-Forecast Vertical Divider */}
                            {todayBoundaryX !== null && (
                                <g>
                                    <line
                                        x1={todayBoundaryX}
                                        x2={todayBoundaryX}
                                        y1={chartPaddingTop - 4}
                                        y2={chartPaddingTop + chartPlotHeight}
                                        stroke="#94A3B8"
                                        strokeWidth="1"
                                        strokeDasharray="3 3"
                                    />
                                    <rect
                                        x={todayBoundaryX - 24}
                                        y={4}
                                        width="48"
                                        height="15"
                                        rx="4"
                                        fill="#0F172A"
                                    />
                                    <text
                                        x={todayBoundaryX}
                                        y={14.5}
                                        textAnchor="middle"
                                        fontSize="9"
                                        fontWeight="600"
                                        fill="#FFFFFF"
                                    >
                                        Сегодня
                                    </text>
                                </g>
                            )}

                            {/* Active hover vertical guide */}
                            {activeCurrentPoint && (!isForecastPoint || showForecast) ? (
                                <line
                                    x1={activeCurrentPoint.x}
                                    x2={activeCurrentPoint.x}
                                    y1={chartPaddingTop}
                                    y2={chartPaddingTop + chartPlotHeight}
                                    className="stroke-slate-300"
                                    strokeWidth="1"
                                    strokeDasharray="3 3"
                                />
                            ) : null}

                            {/* Clean Monochrome Line/Area Chart (Fact solid, Forecast dashed, Previous calm gray) */}
                            {showPrevious && previousRevenueLinePath ? (
                                <path
                                    d={previousRevenueLinePath}
                                    fill="none"
                                    stroke="#CBD5E1"
                                    strokeWidth="1.75"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            ) : null}

                            {revenueAreaPath ? (
                                <path
                                    d={revenueAreaPath}
                                    fill="url(#revenueAreaGradient)"
                                />
                            ) : null}

                            {showForecast && forecastAreaPath ? (
                                <path
                                    d={forecastAreaPath}
                                    fill="url(#forecastAreaGradient)"
                                />
                            ) : null}

                            {revenueLinePath ? (
                                <path
                                    d={revenueLinePath}
                                    fill="none"
                                    stroke="#0F172A"
                                    strokeWidth="2.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            ) : null}

                            {showForecast && forecastLinePath ? (
                                <path
                                    d={forecastLinePath}
                                    fill="none"
                                    stroke="#64748B"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeDasharray="5 5"
                                />
                            ) : null}

                            {/* Last actual point anchor dot */}
                            {actualPoints.length > 0 && (
                                <circle
                                    cx={actualPoints[actualPoints.length - 1].x}
                                    cy={actualPoints[actualPoints.length - 1].y}
                                    r={4}
                                    className="fill-slate-900 stroke-white"
                                    strokeWidth="2"
                                />
                            )}

                            {/* Active hover dots only (zero dot clutter) */}
                            {showPrevious && activePreviousPoint && (
                                <circle
                                    cx={activePreviousPoint.x}
                                    cy={activePreviousPoint.y}
                                    r={3.5}
                                    className="fill-white stroke-slate-400"
                                    strokeWidth="2"
                                />
                            )}
                            {activeCurrentPoint && (!isForecastPoint || showForecast) && (
                                <circle
                                    cx={activeCurrentPoint.x}
                                    cy={activeCurrentPoint.y}
                                    r={5}
                                    className={cn(
                                        isForecastPoint
                                            ? "fill-white stroke-slate-600"
                                            : "fill-slate-900 stroke-white"
                                    )}
                                    strokeWidth="2"
                                />
                            )}

                            {/* X-Axis Date Labels (highlight Fri–Sun) */}
                            {currentRevenueChartPoints.map((point, index) => {
                                const showLabel =
                                    days === 7 ||
                                    index === 0 ||
                                    index === currentRevenueChartPoints.length - 1 ||
                                    (index % 5 === 0 && index < currentRevenueChartPoints.length - 2)
                                if (!showLabel || !point.date) return null

                                const dow = parseDateParts(point.date).dayOfWeek
                                const isFriSun = dow === 5 || dow === 6 || dow === 0
                                const labelText =
                                    days === 7
                                        ? formatDateWithWeekday(point.date).replace(".", "")
                                        : formatDate(point.date)

                                return (
                                    <text
                                        key={`xlabel-${point.date}-${index}`}
                                        x={index === 0 ? chartPaddingLeft : point.x}
                                        y={chartHeight - 10}
                                        textAnchor={index === 0 ? "start" : "middle"}
                                        fontSize="11"
                                        className={cn(
                                            isFriSun
                                                ? "fill-slate-700 font-semibold"
                                                : "fill-slate-400 font-medium"
                                        )}
                                    >
                                        {labelText}
                                    </text>
                                )
                            })}

                            {/* Smart Tooltip */}
                            {tooltip && activeCurrentPoint ? (() => {
                                const prevVal = activePreviousPoint?.revenue ?? 0
                                const diffPct = prevVal > 0 ? ((activeCurrentPoint.revenue - prevVal) / prevVal) * 100 : null
                                const badgeLabel = isForecastPoint ? "Прогноз" : "Факт"
                                const badgeWidth = isForecastPoint ? 54 : 38
                                const receipts = activeRawCurrent?.receiptsCount ?? 0
                                const dayAvgCheck = receipts > 0 ? activeCurrentPoint.revenue / receipts : 0

                                return (
                                    <g>
                                        <rect
                                            x={tooltip.x}
                                            y={tooltip.y}
                                            width={tooltip.width}
                                            height={tooltip.height}
                                            rx="10"
                                            className="fill-white stroke-slate-200"
                                            strokeWidth="1"
                                        />
                                        {/* Row 1: Date + Fact/Forecast Badge */}
                                        <text
                                            x={tooltip.x + 12}
                                            y={tooltip.y + 18}
                                            fontSize="11"
                                            fontWeight="600"
                                            className="fill-slate-500"
                                        >
                                            {formatDateWithWeekday(activeCurrentPoint.date)}
                                        </text>
                                        <rect
                                            x={tooltip.x + tooltip.width - badgeWidth - 10}
                                            y={tooltip.y + 7}
                                            width={badgeWidth}
                                            height="16"
                                            rx="4"
                                            fill={isForecastPoint ? "#F1F5F9" : "#0F172A"}
                                        />
                                        <text
                                            x={tooltip.x + tooltip.width - badgeWidth / 2 - 10}
                                            y={tooltip.y + 18}
                                            textAnchor="middle"
                                            fontSize="9.5"
                                            fontWeight="600"
                                            fill={isForecastPoint ? "#475569" : "#FFFFFF"}
                                        >
                                            {badgeLabel}
                                        </text>

                                        {/* Row 2: Main value + % delta */}
                                        <text
                                            x={tooltip.x + 12}
                                            y={tooltip.y + 39}
                                            fontSize="12"
                                            fontWeight="700"
                                            fill="#0F172A"
                                        >
                                            {isForecastPoint ? "Прогноз: " : "Факт: "}
                                            {formatMetricValue(activeCurrentPoint.revenue)}
                                        </text>
                                        {showPrevious && diffPct !== null && (
                                            <text
                                                x={tooltip.x + tooltip.width - 10}
                                                y={tooltip.y + 39}
                                                textAnchor="end"
                                                fontSize="11"
                                                fontWeight="600"
                                                fill={diffPct >= 0 ? "#047857" : "#E11D48"}
                                            >
                                                {formatSignedPercent(diffPct)}
                                            </text>
                                        )}

                                        {/* Row 3: Previous period with weekday & weekend marker */}
                                        {showPrevious && (() => {
                                            const prevDateStr = activePreviousPoint?.date || ""
                                            const prevDow = prevDateStr ? parseDateParts(prevDateStr).dayOfWeek : -1
                                            const prevWasWeekend = prevDow === 5 || prevDow === 6 || prevDow === 0
                                            return (
                                                <text
                                                    x={tooltip.x + 12}
                                                    y={tooltip.y + 56}
                                                    fontSize="11"
                                                    fontWeight="500"
                                                    className="fill-slate-500"
                                                >
                                                    Прошлый
                                                    {prevDateStr
                                                        ? ` (${formatDateWithWeekday(prevDateStr)}${prevWasWeekend ? ", вых." : ""})`
                                                        : ""}:{" "}
                                                    {formatMetricValue(prevVal)}
                                                </text>
                                            )
                                        })()}

                                        {/* Row 4: Receipts & Avg Check for fact days */}
                                        {tooltip.hasExtraRow && (
                                            <text
                                                x={tooltip.x + 12}
                                                y={tooltip.y + 73}
                                                fontSize="10.5"
                                                fontWeight="500"
                                                className="fill-slate-400"
                                            >
                                                Чеков: {receipts} · Ср. чек: {formatCurrency(dayAvgCheck)}
                                            </text>
                                        )}
                                    </g>
                                )
                            })() : null}

                            {/* Hover interaction bands */}
                            {interactionBands.map(band => (
                                <rect
                                    key={`band-${band.index}`}
                                    x={band.x}
                                    y={0}
                                    width={band.width}
                                    height={chartHeight}
                                    fill="transparent"
                                    onMouseEnter={() => setHoveredIndex(band.index)}
                                    onMouseMove={() => setHoveredIndex(band.index)}
                                    onMouseLeave={() => setHoveredIndex(null)}
                                    onClick={() => setPinnedIndex(current => current === band.index ? null : band.index)}
                                    style={{ cursor: "pointer" }}
                                />
                            ))}

                            <defs>
                                <linearGradient id="revenueAreaGradient" x1="0" x2="0" y1="0" y2="1">
                                    <stop offset="0%" stopColor="#0F172A" stopOpacity="0.12" />
                                    <stop offset="100%" stopColor="#0F172A" stopOpacity="0.00" />
                                </linearGradient>
                                <linearGradient id="forecastAreaGradient" x1="0" x2="0" y1="0" y2="1">
                                    <stop offset="0%" stopColor="#64748B" stopOpacity="0.08" />
                                    <stop offset="100%" stopColor="#64748B" stopOpacity="0.00" />
                                </linearGradient>
                            </defs>
                        </svg>
                    </div>
                    <p className="mt-2 text-xs text-slate-400 sm:hidden">Нажми на столбец или точку, чтобы увидеть подробную информацию</p>
                </div>
            </div>
        </section>
    )
}
