"use client"

import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import { useParams } from "next/navigation"
import { Info, PackageCheck, PackageX, Wallet, X, Loader2 } from "lucide-react"
import { EmptyState, PageHeader, PageShell, PageSkeleton, PillTabs, StatCard } from "@/components/layout/PageShell"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

interface ShiftInfo {
    id: string
    employee_name: string
    check_in: string
    check_out: string | null
    status: string
}

interface HandoverSourceInfo {
    accepted_from_shift_id: string | null
    accepted_from_employee_id: string | null
    accepted_from_employee_name: string | null
    accepted_from_shift_check_in: string | null
    accepted_from_shift_check_out: string | null
}

interface ShiftZoneResolution {
    id: number
    resolution_type: "SALARY_DEDUCTION" | "LOSS" | "NO_DEDUCTION"
    resolution_amount: number
    discrepancy_quantity: number
    unit_price: number
    notes?: string | null
    salary_payment_id?: number | null
    finance_transaction_id?: number | null
    resolved_by?: string
    resolved_by_name?: string | null
    resolved_at: string
}

interface ShiftZoneDiscrepancy {
    warehouse_id: number
    warehouse_name: string
    shift_zone_label: string
    product_id: number
    product_name: string
    selling_price: number
    opening_counted_quantity: number | null
    opening_system_quantity?: number | null
    inflow_quantity: number
    outflow_quantity: number
    expected_closing_quantity: number | null
    actual_closing_quantity: number | null
    closing_system_quantity?: number | null
    difference_quantity: number | null
    responsibility_type: string
    responsibility_label: string
    explanation: string
    movement_window_started_at: string | null
    movement_window_ended_at: string | null
    movements: Array<{
        created_at: string
        type: string
        change_amount: number
        reason: string | null
        related_entity_type: string | null
        related_entity_id: string | number | null
        shift_id: string | null
        user_id: string | null
    }>
    resolution?: ShiftZoneResolution | null
}

interface ShiftHandoverDetailsResponse {
    shift: ShiftInfo
    handover_source?: HandoverSourceInfo | null
    shift_zone_discrepancies: ShiftZoneDiscrepancy[]
    shift_zone_matched_items?: ShiftZoneDiscrepancy[]
}

function formatDateTime(value: string | null) {
    if (!value) return "—"
    return new Date(value).toLocaleString("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    })
}

function formatMoney(amount: number | string | null | undefined) {
    const num = Number(amount || 0)
    return `${num.toLocaleString("ru-RU", { maximumFractionDigits: 0 })} ₽`
}

function getRowMode(row: ShiftZoneDiscrepancy) {
    const hasOpening = row.opening_counted_quantity !== null
    const hasClosing = row.actual_closing_quantity !== null
    if (hasOpening && hasClosing) return "full"
    if (hasOpening) return "open_only"
    if (hasClosing) return "close_only"
    return "unknown"
}

function hasOpeningDiscrepancy(row: ShiftZoneDiscrepancy) {
    return row.opening_counted_quantity !== null
        && row.opening_system_quantity !== null
        && Number(row.opening_counted_quantity) !== Number(row.opening_system_quantity)
}

function hasClosingDiscrepancy(row: ShiftZoneDiscrepancy) {
    return row.actual_closing_quantity !== null
        && row.expected_closing_quantity !== null
        && Number(row.actual_closing_quantity) !== Number(row.expected_closing_quantity)
}

function getDiscrepancyValue(row: ShiftZoneDiscrepancy) {
    return Number(row.difference_quantity || 0)
}

function isShortage(row: ShiftZoneDiscrepancy) {
    return getDiscrepancyValue(row) < 0
}

function isSurplus(row: ShiftZoneDiscrepancy) {
    return getDiscrepancyValue(row) > 0
}

function isResolved(row: ShiftZoneDiscrepancy) {
    return row.resolution !== null
}

function getMovementMeta(type: string) {
    if (type === "SALE") return { label: "Продажа", className: "border-red-200 bg-red-50 text-red-700" }
    if (type === "RETURN") return { label: "Возврат", className: "border-emerald-200 bg-emerald-50 text-emerald-700" }
    if (type === "TRANSFER") return { label: "Перемещение", className: "border-sky-200 bg-sky-50 text-sky-700" }
    if (type === "ADJUSTMENT") return { label: "Корректировка", className: "border-amber-200 bg-amber-50 text-amber-700" }
    if (type === "INVENTORY_GAIN") return { label: "Инв. излишек", className: "border-emerald-200 bg-emerald-50 text-emerald-700" }
    if (type === "INVENTORY_LOSS") return { label: "Инв. недостача", className: "border-rose-200 bg-rose-50 text-rose-700" }
    return { label: type, className: "border-border bg-muted text-foreground" }
}

function getBaseQuantity(row: ShiftZoneDiscrepancy) {
    const candidates = [row.opening_system_quantity, row.opening_counted_quantity]
    for (const c of candidates) {
        const v = Number(c)
        if (Number.isFinite(v)) return v
    }
    return null
}

function getExpectedQuantity(row: ShiftZoneDiscrepancy) {
    const expected = Number(row.expected_closing_quantity)
    if (Number.isFinite(expected)) return expected
    const base = getBaseQuantity(row)
    if (base === null) return null
    return base + Number(row.inflow_quantity || 0) - Number(row.outflow_quantity || 0)
}

function getActualQuantity(row: ShiftZoneDiscrepancy) {
    const candidates = [row.actual_closing_quantity, row.opening_counted_quantity]
    for (const c of candidates) {
        const v = Number(c)
        if (Number.isFinite(v)) return v
    }
    return null
}

function getMovementsShort(row: ShiftZoneDiscrepancy) {
    const movements = row.movements || []
    const salesCount = movements.filter((m) => m.type === "SALE").length
    if (salesCount > 0) return `${salesCount} продажи`
    if (movements.length > 0) return `${movements.length} движ.`
    return null
}

function hasManualResolution(row: ShiftZoneDiscrepancy) {
    return Boolean(row.resolution && row.resolution.id > 0)
}

function getRowDisplayDelta(row: ShiftZoneDiscrepancy, tab: "open" | "close" | "full" | "matched") {
    if (tab === "open" && row.opening_counted_quantity !== null && row.opening_system_quantity !== null) {
        return Number(row.opening_counted_quantity) - Number(row.opening_system_quantity)
    }
    return getDiscrepancyValue(row)
}

export default function InventoryHandoverDetailsPage() {
    const params = useParams<{ clubId: string; shiftId: string }>()
    const clubId = params.clubId
    const shiftId = params.shiftId

    const [details, setDetails] = useState<ShiftHandoverDetailsResponse | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [isResolutionDialogOpen, setIsResolutionDialogOpen] = useState(false)
    const [resolutionTarget, setResolutionTarget] = useState<ShiftZoneDiscrepancy | null>(null)
    const [resolutionType, setResolutionType] = useState<"SALARY_DEDUCTION" | "LOSS" | "NO_DEDUCTION">("SALARY_DEDUCTION")
    const [resolutionMode, setResolutionMode] = useState<"full" | "custom">("full")
    const [resolutionAmount, setResolutionAmount] = useState("")
    const [resolutionNote, setResolutionNote] = useState("")
    const [isResolutionSaving, setIsResolutionSaving] = useState(false)
    const [activeTab, setActiveTab] = useState<"open" | "close" | "full" | "matched">("close")
    const [isDetailsOpen, setIsDetailsOpen] = useState(false)
    const [detailsKey, setDetailsKey] = useState<{ warehouse_id: number; product_id: number } | null>(null)
    const [isUnresolving, setIsUnresolving] = useState(false)

    const detailsTarget = useMemo(() => {
        if (!detailsKey || !details) return null
        return [...details.shift_zone_discrepancies, ...(details.shift_zone_matched_items || [])].find(
            (r) => r.warehouse_id === detailsKey.warehouse_id && r.product_id === detailsKey.product_id
        ) || null
    }, [details, detailsKey])

    const fetchDetails = useCallback(async () => {
        setIsLoading(true)
        setError(null)
        try {
            const res = await fetch(`/api/clubs/${clubId}/shifts/${shiftId}?include_matched=1`, { cache: "no-store" })
            const data = await res.json()
            if (!res.ok) {
                setError(data.error || "Не удалось загрузить детализацию передачи остатков")
                setDetails(null)
                return
            }
            setDetails({
                shift: data.shift,
                handover_source: data.handover_source || null,
                shift_zone_discrepancies: data.shift_zone_discrepancies || [],
                shift_zone_matched_items: data.shift_zone_matched_items || [],
            })
        } catch (requestError) {
            console.error("Error fetching handover details:", requestError)
            setError("Не удалось загрузить детализацию передачи остатков")
            setDetails(null)
        } finally {
            setIsLoading(false)
        }
    }, [clubId, shiftId])

    useEffect(() => {
        fetchDetails()
    }, [fetchDetails])

    const totalDiscrepancyAmount = useMemo(() => (
        (details?.shift_zone_discrepancies || []).reduce((sum, row) => (
            sum + (isShortage(row) ? Math.abs(getDiscrepancyValue(row)) * Number(row.selling_price || 0) : 0)
        ), 0)
    ), [details])

    const unresolvedCount = useMemo(() => (
        (details?.shift_zone_discrepancies || []).filter((row) => isShortage(row) && !hasManualResolution(row)).length
    ), [details])

    const openingDiscrepancyRows = useMemo(
        () => (details?.shift_zone_discrepancies || []).filter((row) => hasOpeningDiscrepancy(row)),
        [details]
    )

    const closingDiscrepancyRows = useMemo(
        () => (details?.shift_zone_discrepancies || []).filter((row) => hasClosingDiscrepancy(row)),
        [details]
    )

    const fullCycleRows = useMemo(
        () => (details?.shift_zone_discrepancies || []).filter((row) => getRowMode(row) === "full"),
        [details]
    )

    const matchedRows = useMemo(
        () => details?.shift_zone_matched_items || [],
        [details]
    )

    useEffect(() => {
        if (!details) return
        const openCount = openingDiscrepancyRows.length
        const closeCount = closingDiscrepancyRows.length
        const fullCount = fullCycleRows.length
        if (closeCount > 0) setActiveTab("close")
        else if (openCount > 0) setActiveTab("open")
        else if (fullCount > 0) setActiveTab("full")
        else if (matchedRows.length > 0) setActiveTab("matched")
    }, [details, openingDiscrepancyRows.length, closingDiscrepancyRows.length, fullCycleRows.length, matchedRows.length])

    const currentRows = useMemo(() => {
        if (activeTab === "open") return openingDiscrepancyRows
        if (activeTab === "close") return closingDiscrepancyRows
        if (activeTab === "matched") return matchedRows
        return fullCycleRows
    }, [activeTab, openingDiscrepancyRows, closingDiscrepancyRows, fullCycleRows, matchedRows])

    const filteredRows = useMemo(() => {
        return currentRows
    }, [currentRows])

    const groupedRows = useMemo(() => {
        const byWarehouse = new Map<number, { warehouse_id: number; warehouse_name: string; shift_zone_label: string; rows: ShiftZoneDiscrepancy[]; risk: number }>()
        for (const row of filteredRows) {
            const warehouseId = Number(row.warehouse_id)
            if (!byWarehouse.has(warehouseId)) {
                byWarehouse.set(warehouseId, {
                    warehouse_id: warehouseId,
                    warehouse_name: row.warehouse_name,
                    shift_zone_label: row.shift_zone_label,
                    rows: [],
                    risk: 0,
                })
            }
            const group = byWarehouse.get(warehouseId)!
            group.rows.push(row)
            if (isShortage(row)) {
                group.risk += Math.abs(getDiscrepancyValue(row)) * Number(row.selling_price || 0)
            }
        }
        return Array.from(byWarehouse.values()).sort((a, b) => a.warehouse_name.localeCompare(b.warehouse_name, "ru-RU"))
    }, [filteredRows])

    const getMaxResolutionAmount = useCallback((row: ShiftZoneDiscrepancy | null) => {
        if (!row) return 0
        if (!isShortage(row)) return 0
        return Number((Math.abs(getDiscrepancyValue(row)) * Number(row.selling_price || 0)).toFixed(2))
    }, [])

    const openResolutionDialog = useCallback((row: ShiftZoneDiscrepancy, type: "SALARY_DEDUCTION" | "LOSS" | "NO_DEDUCTION") => {
        const maxAmount = getMaxResolutionAmount(row)
        setResolutionTarget(row)
        setResolutionType(type)
        setResolutionMode("full")
        setResolutionAmount(String(maxAmount))
        setResolutionNote("")
        setIsResolutionDialogOpen(true)
    }, [getMaxResolutionAmount])

    const closeResolutionDialog = useCallback(() => {
        if (isResolutionSaving) return
        setIsResolutionDialogOpen(false)
        setResolutionTarget(null)
        setResolutionType("SALARY_DEDUCTION")
        setResolutionMode("full")
        setResolutionAmount("")
        setResolutionNote("")
    }, [isResolutionSaving])

    const openDetailsDialog = useCallback((row: ShiftZoneDiscrepancy) => {
        setDetailsKey({ warehouse_id: row.warehouse_id, product_id: row.product_id })
        setIsDetailsOpen(true)
    }, [])

    const closeDetailsDialog = useCallback(() => {
        setIsDetailsOpen(false)
        setDetailsKey(null)
    }, [])

    const renderMovementFeed = useCallback((row: ShiftZoneDiscrepancy) => {
        const movements = row.movements || []
        if (movements.length === 0) return (
            <div className="text-xs text-slate-400 italic py-2">
                Движений товара в этой смене не было.
            </div>
        )

        return (
            <div className="mt-3 space-y-1.5">
                <div className="text-[11px] uppercase font-bold tracking-wider text-slate-400 mb-2">
                    Движения за смену
                </div>
                {movements.map((movement, index) => {
                    const meta = getMovementMeta(movement.type)
                    const amount = Number(movement.change_amount || 0)
                    return (
                        <div key={`${movement.created_at}-${movement.type}-${index}`} className="flex items-center justify-between gap-3 px-3 py-2 bg-white border border-slate-200 rounded-xl">
                            <div className="flex flex-col gap-0.5 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0 border-none font-semibold", meta.className)}>
                                        {meta.label}
                                    </Badge>
                                    <span className="text-[11px] text-slate-400">
                                        {formatDateTime(movement.created_at)}
                                    </span>
                                </div>
                                {movement.reason && (
                                    <span className="text-xs text-slate-600 truncate">
                                        {movement.reason}
                                    </span>
                                )}
                            </div>
                            <span className={cn(
                                "text-sm font-bold tabular-nums shrink-0",
                                amount > 0 ? "text-emerald-600" : amount < 0 ? "text-rose-600" : "text-slate-400"
                            )}>
                                {amount > 0 ? "+" : ""}{amount}
                            </span>
                        </div>
                    )
                })}
            </div>
        )
    }, [])

    const handleResolve = useCallback(async () => {
        if (!resolutionTarget) return

        const maxAmount = getMaxResolutionAmount(resolutionTarget)
        const payload: Record<string, any> = {
            action: "resolve_zone_discrepancy",
            warehouse_id: resolutionTarget.warehouse_id,
            product_id: resolutionTarget.product_id,
            resolution_type: resolutionType,
            note: resolutionNote.trim() || undefined,
        }

        if (resolutionType === "SALARY_DEDUCTION") {
            const amount = resolutionMode === "full" ? maxAmount : Number(resolutionAmount)
            if (!Number.isFinite(amount) || amount <= 0) {
                alert("Укажи корректную сумму удержания")
                return
            }
            if (amount > maxAmount) {
                alert("Сумма удержания не может быть больше полной суммы расхождения")
                return
            }
            payload.amount = Number(amount.toFixed(2))
        }

        setIsResolutionSaving(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/shifts/${shiftId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            })
            const data = await res.json()
            if (!res.ok) {
                alert(data.error || "Не удалось сохранить решение")
                return
            }
            await fetchDetails()
            closeResolutionDialog()
        } catch (requestError) {
            console.error("Error resolving handover discrepancy:", requestError)
            alert("Не удалось сохранить решение")
        } finally {
            setIsResolutionSaving(false)
        }
    }, [clubId, shiftId, resolutionTarget, resolutionType, resolutionNote, resolutionMode, resolutionAmount, getMaxResolutionAmount, fetchDetails, closeResolutionDialog])

    const handleUnresolve = useCallback(async (row: ShiftZoneDiscrepancy) => {
        if (!confirm("Отменить решение по этому товару?")) return
        setIsUnresolving(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/shifts/${shiftId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "unresolve_zone_discrepancy",
                    warehouse_id: row.warehouse_id,
                    product_id: row.product_id,
                }),
            })
            const data = await res.json()
            if (!res.ok) {
                alert(data.error || "Не удалось отменить решение")
                return
            }
            await fetchDetails()
        } catch (requestError) {
            console.error("Error unresolving handover discrepancy:", requestError)
            alert("Не удалось отменить решение")
        } finally {
            setIsUnresolving(false)
        }
    }, [clubId, shiftId, fetchDetails])

    const renderResolution = useCallback((row: ShiftZoneDiscrepancy) => {
        if (!row.resolution) {
            if (isSurplus(row)) {
                return <span className="text-xs text-emerald-700">Излишек, удержание не требуется</span>
            }
            if (getDiscrepancyValue(row) === 0) {
                return <span className="text-xs font-medium text-emerald-700">Сошлось, решение не требуется</span>
            }
            return <span className="text-xs text-muted-foreground">Не обработано</span>
        }
        return (
            <div className="space-y-1">
                <Badge variant="outline" className={cn(
                    row.resolution.resolution_type === "SALARY_DEDUCTION"
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : row.resolution.resolution_type === "NO_DEDUCTION"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-border bg-muted text-foreground"
                )}>
                    {row.resolution.resolution_type === "SALARY_DEDUCTION"
                        ? `В счет ЗП · ${formatMoney(row.resolution.resolution_amount)}`
                        : row.resolution.resolution_type === "NO_DEDUCTION"
                            ? "Без удержания"
                            : `Потери клуба · ${formatMoney(row.resolution.resolution_amount)}`}
                </Badge>
                <div className="text-xs text-muted-foreground">
                    {formatDateTime(row.resolution.resolved_at)}
                    {row.resolution.resolved_by_name ? ` · ${row.resolution.resolved_by_name}` : ""}
                </div>
                {row.resolution.notes && (
                    <div className="text-xs text-muted-foreground whitespace-pre-wrap">{row.resolution.notes}</div>
                )}
            </div>
        )
    }, [])

    return (
        <PageShell maxWidth="6xl">
            <div className="space-y-6">
                <PageHeader
                    title="Передача смены"
                    description={
                        details?.shift
                            ? `${details.shift.employee_name} · ${formatDateTime(details.shift.check_in)}${details.handover_source?.accepted_from_employee_name ? ` · принял от ${details.handover_source.accepted_from_employee_name}` : ""}`
                            : "Детализация передачи остатков и расхождений"
                    }
                    backHref={`/clubs/${clubId}/inventory?tab=zones`}
                    backLabel="Передача смен"
                />

                {isLoading ? (
                    <PageSkeleton embedded variant="detail" />
                ) : error ? (
                    <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-4 text-sm text-rose-700 flex flex-col sm:flex-row justify-between sm:items-center gap-3">
                        <span>{error}</span>
                        <Button variant="outline" size="sm" onClick={fetchDetails}>Повторить</Button>
                    </div>
                ) : details ? (
                    <>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
                            <StatCard
                                label="Риск недостачи"
                                value={formatMoney(totalDiscrepancyAmount)}
                                tone={totalDiscrepancyAmount > 0 ? "danger" : "neutral"}
                            />
                            <StatCard
                                label="Без решения"
                                value={unresolvedCount}
                                tone={unresolvedCount > 0 ? "warning" : "success"}
                            />
                            <StatCard
                                label="Позиций с расхождением"
                                value={details.shift_zone_discrepancies.length}
                                className="col-span-2 sm:col-span-1"
                            />
                        </div>

                        {details.shift_zone_discrepancies.length === 0 && matchedRows.length === 0 ? (
                            <EmptyState
                                title="Нет данных по этой передаче"
                                description="По этой смене ещё не было приёмки или сдачи остатков"
                            />
                        ) : (
                            <div className="space-y-4">
                                <PillTabs
                                    items={[
                                        { value: "open", label: "Приемка", count: openingDiscrepancyRows.length },
                                        { value: "close", label: "Сдача", count: closingDiscrepancyRows.length },
                                        { value: "full", label: "Цикл", count: fullCycleRows.length },
                                        { value: "matched", label: "Сошлись", count: matchedRows.length },
                                    ]}
                                    value={activeTab}
                                    onChange={(val) => setActiveTab(val as "open" | "close" | "full" | "matched")}
                                    fullWidthOnMobile
                                />

                                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                                    {/* Desktop Table */}
                                    <div className="hidden md:block overflow-x-auto">
                                        <table className="w-full text-left text-sm">
                                            <thead>
                                                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] uppercase font-semibold tracking-wider text-slate-500">
                                                    <th className="px-4 py-3 w-[34%]">Товар / Склад</th>
                                                    <th className="px-4 py-3 w-[16%] text-right">{activeTab === "matched" ? "Остаток" : "Отклонение"}</th>
                                                    <th className="px-4 py-3 w-[30%]">Ответственность / Решение</th>
                                                    <th className="px-4 py-3 w-[20%] text-right">Действия</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {filteredRows.length === 0 ? (
                                                    <tr>
                                                        <td colSpan={4} className="px-4 py-12 text-center text-slate-400">
                                                            {activeTab === "matched" ? "Нет позиций, сошедшихся без расхождений" : "В этой вкладке расхождений нет"}
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    groupedRows.map((group) => (
                                                        <Fragment key={`${activeTab}-wh-${group.warehouse_id}`}>
                                                            <tr className="bg-slate-50/80">
                                                                <td colSpan={4} className="px-4 py-2.5">
                                                                    <div className="flex items-center justify-between gap-4">
                                                                        <div className="text-xs font-semibold text-slate-900">
                                                                            {group.warehouse_name} · {group.shift_zone_label}
                                                                        </div>
                                                                        <div className="text-xs font-medium text-slate-500 tabular-nums">
                                                                            {activeTab === "matched" ? `${group.rows.length} поз.` : `Риск: ${formatMoney(group.risk)}`}
                                                                        </div>
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                            {group.rows.map((row, index) => {
                                                                const delta = getRowDisplayDelta(row, activeTab)
                                                                const isMatchedRow = delta === 0
                                                                const deltaColor = delta > 0 ? "text-emerald-600" : delta < 0 ? "text-rose-600" : "text-emerald-600"
                                                                const manualResolved = hasManualResolution(row)
                                                                const canResolve = isShortage(row) && !manualResolved
                                                                const responsibilityText = isMatchedRow
                                                                    ? (row.responsibility_label || "Сошлось")
                                                                    : row.responsibility_type === "SHIFT_RESPONSIBILITY" && details?.shift.employee_name
                                                                        ? `Ответственность: ${details.shift.employee_name}`
                                                                        : row.responsibility_type === "INHERITED_FROM_PREVIOUS_SHIFT" && details?.handover_source?.accepted_from_employee_name
                                                                            ? `Тянется от: ${details.handover_source.accepted_from_employee_name}`
                                                                            : row.responsibility_label
                                                                const acceptedSummary = row.opening_counted_quantity !== null && row.actual_closing_quantity !== null
                                                                    ? `Принято ${row.opening_counted_quantity} → Сдано ${row.actual_closing_quantity}`
                                                                    : row.opening_counted_quantity !== null
                                                                        ? `Принято ${row.opening_counted_quantity}`
                                                                        : row.actual_closing_quantity !== null
                                                                            ? `Сдано ${row.actual_closing_quantity}`
                                                                            : null

                                                                return (
                                                                    <tr key={`${activeTab}-${row.warehouse_id}-${row.product_id}-${index}`} className="hover:bg-slate-50/50 transition-colors">
                                                                        <td className="px-4 py-3 align-middle">
                                                                            <div className="font-semibold text-slate-900 leading-tight">{row.product_name}</div>
                                                                            <div className="text-xs text-slate-400 mt-0.5">
                                                                                {row.warehouse_name} · {row.shift_zone_label}
                                                                            </div>
                                                                        </td>
                                                                        <td className="px-4 py-3 align-middle text-right tabular-nums">
                                                                            <div className={cn("font-bold text-base leading-tight", deltaColor)}>
                                                                                {delta > 0 ? "+" : ""}{delta}
                                                                            </div>
                                                                            {acceptedSummary && isMatchedRow ? (
                                                                                <div className="text-[11px] text-slate-500 mt-0.5">
                                                                                    {acceptedSummary}
                                                                                </div>
                                                                            ) : (
                                                                                <div className="text-[11px] text-slate-400 mt-0.5">
                                                                                    {formatMoney(row.selling_price)} / шт
                                                                                </div>
                                                                            )}
                                                                            {(row.inflow_quantity > 0 || row.outflow_quantity > 0) && (
                                                                                <div className="text-[10px] font-medium mt-1 flex justify-end gap-1.5">
                                                                                    {row.inflow_quantity > 0 && <span className="text-emerald-600">+{row.inflow_quantity} прих</span>}
                                                                                    {row.outflow_quantity > 0 && <span className="text-rose-600">-{row.outflow_quantity} расх</span>}
                                                                                </div>
                                                                            )}
                                                                        </td>
                                                                        <td className="px-4 py-3 align-middle">
                                                                            <div className={cn(
                                                                                "text-xs font-semibold leading-tight line-clamp-2",
                                                                                isMatchedRow ? "text-emerald-700" :
                                                                                row.responsibility_type === "SHIFT_RESPONSIBILITY" ? "text-rose-700" :
                                                                                row.responsibility_type === "INHERITED_FROM_PREVIOUS_SHIFT" ? "text-amber-700" :
                                                                                "text-slate-700"
                                                                            )} title={row.explanation}>
                                                                                {responsibilityText}
                                                                            </div>
                                                                            <div className="text-xs text-slate-500 leading-tight mt-1">
                                                                                {manualResolved && row.resolution ? (
                                                                                    <span className="font-medium text-slate-900">
                                                                                        Решено: {row.resolution.resolution_type === "SALARY_DEDUCTION" ? `В счет ЗП (${formatMoney(row.resolution.resolution_amount)})` : row.resolution.resolution_type === "LOSS" ? `В потери (${formatMoney(row.resolution.resolution_amount)})` : "Без удержания"}
                                                                                    </span>
                                                                                ) : isSurplus(row) ? (
                                                                                    <span className="font-medium text-emerald-600">Излишек (без удержания)</span>
                                                                                ) : isMatchedRow ? (
                                                                                    <span className="text-slate-500">
                                                                                        {row.actual_closing_quantity !== null ? "Принято и сдано без расхождений" : "Принято без расхождения"}
                                                                                    </span>
                                                                                ) : (
                                                                                    <span className="font-medium text-amber-600">Ждет решения</span>
                                                                                )}
                                                                            </div>
                                                                        </td>
                                                                        <td className="px-4 py-3 align-middle text-right">
                                                                            <div className="flex justify-end items-center gap-1.5">
                                                                                {manualResolved ? (
                                                                                    <Button type="button" variant="ghost" size="sm" className="h-8 px-2.5 text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50" onClick={() => handleUnresolve(row)} disabled={isUnresolving}>
                                                                                        <X className="mr-1 h-3.5 w-3.5" /> {isUnresolving ? "..." : "Отменить"}
                                                                                    </Button>
                                                                                ) : canResolve ? (
                                                                                    <>
                                                                                        <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => openResolutionDialog(row, "SALARY_DEDUCTION")}>
                                                                                            <Wallet className="mr-1 h-3.5 w-3.5" /> ЗП
                                                                                        </Button>
                                                                                        <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => openResolutionDialog(row, "NO_DEDUCTION")}>
                                                                                            <PackageCheck className="mr-1 h-3.5 w-3.5" /> Без удержания
                                                                                        </Button>
                                                                                        <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50" onClick={() => openResolutionDialog(row, "LOSS")}>
                                                                                            <PackageX className="mr-1 h-3.5 w-3.5" /> Потери
                                                                                        </Button>
                                                                                    </>
                                                                                ) : null}
                                                                                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-slate-900" onClick={() => openDetailsDialog(row)} title="Детали">
                                                                                    <Info className="h-4 w-4" />
                                                                                </Button>
                                                                            </div>
                                                                        </td>
                                                                    </tr>
                                                                )
                                                            })}
                                                        </Fragment>
                                                    ))
                                                )}
                                            </tbody>
                                        </table>
                                    </div>

                                    {/* Mobile Flat List */}
                                    <div className="md:hidden divide-y divide-slate-100">
                                        {filteredRows.length === 0 ? (
                                            <div className="px-4 py-10 text-center text-sm text-slate-400">
                                                {activeTab === "matched" ? "Нет позиций, сошедшихся без расхождений" : "В этой вкладке расхождений нет"}
                                            </div>
                                        ) : (
                                            groupedRows.map((group) => (
                                                <Fragment key={`m-${activeTab}-wh-${group.warehouse_id}`}>
                                                    <div className="px-4 py-2.5 bg-slate-50/80 flex items-center justify-between gap-3">
                                                        <span className="text-xs font-semibold text-slate-900 truncate">
                                                            {group.warehouse_name} · {group.shift_zone_label}
                                                        </span>
                                                        <span className="text-xs font-medium text-slate-500 shrink-0 tabular-nums">
                                                            {activeTab === "matched" ? `${group.rows.length} поз.` : `Риск: ${formatMoney(group.risk)}`}
                                                        </span>
                                                    </div>
                                                    {group.rows.map((row, index) => {
                                                        const delta = getRowDisplayDelta(row, activeTab)
                                                        const isMatchedRow = delta === 0
                                                        const deltaColor = delta > 0 ? "text-emerald-600" : delta < 0 ? "text-rose-600" : "text-emerald-600"
                                                        const manualResolved = hasManualResolution(row)
                                                        const canResolve = isShortage(row) && !manualResolved
                                                        const responsibilityText = isMatchedRow
                                                            ? (row.responsibility_label || "Сошлось")
                                                            : row.responsibility_type === "SHIFT_RESPONSIBILITY" && details?.shift.employee_name
                                                                ? `Ответственность: ${details.shift.employee_name}`
                                                                : row.responsibility_type === "INHERITED_FROM_PREVIOUS_SHIFT" && details?.handover_source?.accepted_from_employee_name
                                                                    ? `Тянется от: ${details.handover_source.accepted_from_employee_name}`
                                                                    : row.responsibility_label
                                                        const acceptedSummary = row.opening_counted_quantity !== null && row.actual_closing_quantity !== null
                                                            ? `Принято ${row.opening_counted_quantity} → Сдано ${row.actual_closing_quantity}`
                                                            : row.opening_counted_quantity !== null
                                                                ? `Принято ${row.opening_counted_quantity}`
                                                                : row.actual_closing_quantity !== null
                                                                    ? `Сдано ${row.actual_closing_quantity}`
                                                                    : null

                                                        return (
                                                            <div key={`m-${activeTab}-${row.warehouse_id}-${row.product_id}-${index}`} className="px-4 py-3.5 space-y-2.5">
                                                                <div className="flex items-start justify-between gap-3">
                                                                    <div className="min-w-0">
                                                                        <div className="text-sm font-semibold text-slate-900 leading-snug">{row.product_name}</div>
                                                                        <div className="text-xs text-slate-400 mt-0.5">
                                                                            {row.warehouse_name} · {row.shift_zone_label}
                                                                        </div>
                                                                    </div>
                                                                    <div className="text-right shrink-0 tabular-nums">
                                                                        <div className={cn("text-lg font-bold leading-none", deltaColor)}>
                                                                            {delta > 0 ? "+" : ""}{delta}
                                                                        </div>
                                                                        <div className="text-[11px] text-slate-400 mt-0.5">
                                                                            {acceptedSummary && isMatchedRow ? acceptedSummary : `${formatMoney(row.selling_price)} / шт`}
                                                                        </div>
                                                                    </div>
                                                                </div>

                                                                {(row.inflow_quantity > 0 || row.outflow_quantity > 0) && (
                                                                    <div className="flex gap-2.5 text-xs font-medium tabular-nums">
                                                                        {row.inflow_quantity > 0 && <span className="text-emerald-600">+{row.inflow_quantity} приход</span>}
                                                                        {row.outflow_quantity > 0 && <span className="text-rose-600">-{row.outflow_quantity} расход</span>}
                                                                    </div>
                                                                )}

                                                                <div>
                                                                    <div className={cn(
                                                                        "text-xs font-medium leading-tight",
                                                                        isMatchedRow ? "text-emerald-700" :
                                                                        row.responsibility_type === "SHIFT_RESPONSIBILITY" ? "text-rose-700" :
                                                                        row.responsibility_type === "INHERITED_FROM_PREVIOUS_SHIFT" ? "text-amber-700" :
                                                                        "text-slate-700"
                                                                    )}>
                                                                        {responsibilityText}
                                                                    </div>
                                                                    <div className="text-xs text-slate-500 mt-0.5">
                                                                        {manualResolved && row.resolution ? (
                                                                            <span className="font-medium text-slate-900">
                                                                                Решено: {row.resolution.resolution_type === "SALARY_DEDUCTION" ? `В счет ЗП (${formatMoney(row.resolution.resolution_amount)})` : row.resolution.resolution_type === "LOSS" ? `В потери (${formatMoney(row.resolution.resolution_amount)})` : "Без удержания"}
                                                                            </span>
                                                                        ) : isSurplus(row) ? (
                                                                            <span className="font-medium text-emerald-600">Излишек (без удержания)</span>
                                                                        ) : isMatchedRow ? (
                                                                            <span className="text-slate-500">
                                                                                {row.actual_closing_quantity !== null ? "Принято и сдано без расхождений" : "Принято без расхождения"}
                                                                            </span>
                                                                        ) : (
                                                                            <span className="font-medium text-amber-600">Ждет решения</span>
                                                                        )}
                                                                    </div>
                                                                </div>

                                                                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                                                                    {manualResolved ? (
                                                                        <Button type="button" variant="ghost" size="sm" className="h-8 px-2.5 text-xs text-slate-500 hover:text-rose-600 hover:bg-rose-50" onClick={() => handleUnresolve(row)} disabled={isUnresolving}>
                                                                            <X className="mr-1 h-3.5 w-3.5" /> {isUnresolving ? "..." : "Отменить"}
                                                                        </Button>
                                                                    ) : canResolve ? (
                                                                        <>
                                                                            <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => openResolutionDialog(row, "SALARY_DEDUCTION")}>
                                                                                <Wallet className="mr-1 h-3.5 w-3.5" /> ЗП
                                                                            </Button>
                                                                            <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => openResolutionDialog(row, "NO_DEDUCTION")}>
                                                                                <PackageCheck className="mr-1 h-3.5 w-3.5" /> Без удерж.
                                                                            </Button>
                                                                            <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50" onClick={() => openResolutionDialog(row, "LOSS")}>
                                                                                <PackageX className="mr-1 h-3.5 w-3.5" /> Потери
                                                                            </Button>
                                                                        </>
                                                                    ) : null}
                                                                    <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => openDetailsDialog(row)}>
                                                                        <Info className="mr-1 h-3.5 w-3.5" /> Детали
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        )
                                                    })}
                                                </Fragment>
                                            ))
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                    </>
                ) : null}
            </div>

            <Dialog open={isDetailsOpen} onOpenChange={(open) => !open && closeDetailsDialog()}>
                <DialogContent className="sm:max-w-[560px] w-full h-dvh sm:h-auto sm:max-h-[90vh] p-0 overflow-hidden flex flex-col gap-0 border-0 sm:border sm:border-slate-200 sm:rounded-2xl [&>button]:hidden sm:[&>button]:inline-flex sm:[&>button]:top-4 sm:[&>button]:right-4">
                    <div className="sm:hidden flex items-center justify-between px-4 py-3.5 border-b border-slate-100 bg-white">
                        <div className="font-bold text-base text-slate-900 truncate pr-4">
                            {detailsTarget ? `${detailsTarget.product_name}` : "Детали"}
                        </div>
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full shrink-0 bg-slate-100" onClick={closeDetailsDialog}>
                            <X className="h-4 w-4" />
                        </Button>
                    </div>

                    <DialogHeader className="hidden sm:flex px-6 pt-5 pb-4 pr-12 border-b border-slate-100 bg-white">
                        <DialogTitle className="text-lg font-bold tracking-tight text-slate-900 leading-snug">
                            {detailsTarget ? `${detailsTarget.product_name} · ${detailsTarget.warehouse_name}` : "Детали"}
                        </DialogTitle>
                    </DialogHeader>

                    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/70">
                        {detailsTarget && (
                            <div className="space-y-3.5">
                                <div className="sm:hidden text-xs font-medium text-slate-500">
                                    {detailsTarget.warehouse_name} · {detailsTarget.shift_zone_label}
                                </div>

                                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                                        Причина
                                    </div>
                                    <div className="text-sm text-slate-600 leading-relaxed">
                                        <span className="font-semibold text-slate-900 block mb-0.5">
                                            {detailsTarget.responsibility_type === "SHIFT_RESPONSIBILITY" && details?.shift.employee_name
                                                ? `Ответственность: ${details.shift.employee_name}`
                                                : detailsTarget.responsibility_type === "INHERITED_FROM_PREVIOUS_SHIFT" && details?.handover_source?.accepted_from_employee_name
                                                    ? `Тянется от: ${details.handover_source.accepted_from_employee_name}`
                                                    : detailsTarget.responsibility_label}
                                        </span>
                                        {detailsTarget.explanation}
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-center">
                                        <div className="text-[11px] uppercase font-semibold tracking-wider text-slate-400 mb-1.5">
                                            Отклонение
                                        </div>
                                        <div className={cn(
                                            "text-2xl font-bold tabular-nums leading-none",
                                            getDiscrepancyValue(detailsTarget) > 0
                                                ? "text-emerald-600"
                                                : getDiscrepancyValue(detailsTarget) < 0
                                                    ? "text-rose-600"
                                                    : "text-emerald-600"
                                        )}>
                                            {getDiscrepancyValue(detailsTarget) > 0 ? "+" : ""}{getDiscrepancyValue(detailsTarget)} шт
                                        </div>
                                        <div className="text-xs text-slate-400 mt-1.5">
                                            Цена: {formatMoney(detailsTarget.selling_price)}
                                        </div>
                                    </div>
                                    <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-center">
                                        <div className="text-[11px] uppercase font-semibold tracking-wider text-slate-400 mb-1.5">
                                            Решение
                                        </div>
                                        <div className="mt-0.5">{renderResolution(detailsTarget)}</div>
                                    </div>
                                </div>

                                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                                    <div className="p-4 bg-slate-50/70 border-b border-slate-100">
                                        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                                            Остатки
                                        </div>
                                        <div className="text-sm font-semibold text-slate-900 tabular-nums">
                                            {(() => {
                                                const was = getBaseQuantity(detailsTarget)
                                                const shouldBe = getExpectedQuantity(detailsTarget)
                                                const fact = getActualQuantity(detailsTarget)
                                                const short = getMovementsShort(detailsTarget)
                                                const wasText = was === null ? "—" : String(was)
                                                const shouldText = shouldBe === null ? "—" : String(shouldBe)
                                                const factText = fact === null ? "—" : String(fact)
                                                return (
                                                    <span>
                                                        Было {wasText} → Должно {shouldText} → Факт {factText}
                                                        {short ? ` (${short})` : ""}
                                                    </span>
                                                )
                                            })()}
                                        </div>
                                    </div>
                                    <div className="p-4">
                                        {renderMovementFeed(detailsTarget)}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="px-4 py-3.5 sm:px-6 sm:py-4 bg-white border-t border-slate-100 mt-auto">
                        <div className="flex flex-col gap-2">
                            {detailsTarget && isShortage(detailsTarget) && !hasManualResolution(detailsTarget) && (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full">
                                    <Button
                                        variant="outline"
                                        className="h-10 px-3 text-xs font-medium whitespace-nowrap"
                                        onClick={() => openResolutionDialog(detailsTarget, "SALARY_DEDUCTION")}
                                    >
                                        <Wallet className="mr-1.5 h-3.5 w-3.5 shrink-0" />
                                        В счет ЗП
                                    </Button>
                                    <Button
                                        variant="outline"
                                        className="h-10 px-3 text-xs font-medium whitespace-nowrap"
                                        onClick={() => openResolutionDialog(detailsTarget, "NO_DEDUCTION")}
                                    >
                                        <PackageCheck className="mr-1.5 h-3.5 w-3.5 shrink-0" />
                                        Без удержания
                                    </Button>
                                    <Button
                                        variant="outline"
                                        className="h-10 px-3 text-xs font-medium whitespace-nowrap text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                        onClick={() => openResolutionDialog(detailsTarget, "LOSS")}
                                    >
                                        <PackageX className="mr-1.5 h-3.5 w-3.5 shrink-0" />
                                        В потери
                                    </Button>
                                </div>
                            )}
                            <Button variant="outline" className="h-10 w-full font-medium sm:hidden" onClick={closeDetailsDialog}>
                                Закрыть
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={isResolutionDialogOpen} onOpenChange={(open) => !open && closeResolutionDialog()}>
                <DialogContent className="sm:max-w-140">
                    <DialogHeader>
                        <DialogTitle>
                            {resolutionType === "SALARY_DEDUCTION"
                                ? "Решение: в счет ЗП"
                                : resolutionType === "LOSS"
                                    ? "Решение: списать как потери"
                                    : "Решение: без удержания"}
                        </DialogTitle>
                    </DialogHeader>
                    {resolutionTarget && (
                        <div className="space-y-4">
                            <div className="rounded-xl border bg-muted/70 p-4">
                                <div className="font-medium">{resolutionTarget.warehouse_name} · {resolutionTarget.product_name}</div>
                                <div className="mt-1 text-sm text-muted-foreground">
                                    Расхождение: {Number(resolutionTarget.difference_quantity || 0) > 0 ? "+" : ""}{Number(resolutionTarget.difference_quantity || 0)} шт. · Цена: {formatMoney(resolutionTarget.selling_price)}
                                </div>
                                <div className="mt-1 text-sm font-semibold">
                                    Полная сумма: {formatMoney(getMaxResolutionAmount(resolutionTarget))}
                                </div>
                            </div>

                            {resolutionType === "SALARY_DEDUCTION" ? (
                                <div className="space-y-4">
                                    <div className="space-y-2">
                                        <Label>Сколько удержать</Label>
                                        <div className="flex gap-2">
                                            <Button
                                                type="button"
                                                variant={resolutionMode === "full" ? "default" : "outline"}
                                                onClick={() => {
                                                    setResolutionMode("full")
                                                    setResolutionAmount(String(getMaxResolutionAmount(resolutionTarget)))
                                                }}
                                            >
                                                Всю сумму
                                            </Button>
                                            <Button
                                                type="button"
                                                variant={resolutionMode === "custom" ? "default" : "outline"}
                                                onClick={() => {
                                                    setResolutionMode("custom")
                                                    setResolutionAmount("")
                                                }}
                                            >
                                                Произвольную
                                            </Button>
                                        </div>
                                    </div>

                                    {resolutionMode === "custom" && (
                                        <div className="space-y-2">
                                            <Label>Сумма удержания</Label>
                                            <Input
                                                type="number"
                                                min="0"
                                                max={getMaxResolutionAmount(resolutionTarget)}
                                                step="0.01"
                                                value={resolutionAmount}
                                                onChange={(e) => setResolutionAmount(e.target.value)}
                                            />
                                            <div className="text-xs text-muted-foreground">
                                                Максимум: {formatMoney(getMaxResolutionAmount(resolutionTarget))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ) : resolutionType === "LOSS" ? (
                                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                                    Сумма будет списана на потери клуба. Сотруднику удержание по этой строке не создается.
                                </div>
                            ) : (
                                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                                    Строка будет закрыта без удержаний и списаний.
                                </div>
                            )}

                            <div className="space-y-2">
                                <Label>Комментарий</Label>
                                <Textarea
                                    value={resolutionNote}
                                    onChange={(e) => setResolutionNote(e.target.value)}
                                    placeholder={resolutionType === "SALARY_DEDUCTION"
                                        ? "Например: удержать частично, остальное оставить за клубом"
                                        : resolutionType === "LOSS"
                                            ? "Например: списано как бой, усушка или операционная потеря"
                                            : "Например: нашли чек, пересканировали, ошибка учета"}
                                    rows={3}
                                />
                            </div>
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={closeResolutionDialog} disabled={isResolutionSaving}>
                            Отмена
                        </Button>
                        <Button onClick={handleResolve} disabled={isResolutionSaving}>
                            {isResolutionSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Сохранить решение
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </PageShell>
    )
}
