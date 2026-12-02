"use client"

import { useEffect, useMemo, useState } from "react"
import { useParams } from "next/navigation"
import Link from "next/link"
import { format } from "date-fns"
import { ru } from "date-fns/locale"
import { Loader2, RotateCcw } from "lucide-react"
import { PageShell, PageHeader, StatCard, PillTabs, EmptyState, ListRowsSkeleton } from "@/components/layout/PageShell"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

interface LaundryRequest {
    id: string
    equipment_id: string
    equipment_name: string
    equipment_type: string
    equipment_type_name: string | null
    workstation_name: string | null
    zone_name: string | null
    requested_by_name: string | null
    processed_by_name: string | null
    source: 'EMPLOYEE_SERVICE' | 'INSPECTION_CENTER'
    status: 'NEW' | 'SENT_TO_LAUNDRY' | 'READY_FOR_RETURN' | 'RETURNED' | 'CANCELLED'
    title: string
    description: string | null
    photos: string[] | null
    created_at: string
    completed_at: string | null
}

const statusMeta: Record<LaundryRequest["status"], { label: string; className: string }> = {
    NEW: { label: "Новая", className: "bg-amber-50 text-amber-700" },
    SENT_TO_LAUNDRY: { label: "В стирке", className: "bg-blue-50 text-blue-700" },
    READY_FOR_RETURN: { label: "Готов к возврату", className: "bg-emerald-50 text-emerald-700" },
    RETURNED: { label: "Возвращён", className: "bg-emerald-50 text-emerald-700" },
    CANCELLED: { label: "Отменён", className: "bg-slate-100 text-slate-600" },
}

const sourceLabels: Record<LaundryRequest["source"], string> = {
    EMPLOYEE_SERVICE: "Обслуживание",
    INSPECTION_CENTER: "Центр проверок",
}

export default function LaundryPage() {
    const { clubId } = useParams<{ clubId: string }>()
    const [tab, setTab] = useState<'active' | 'history'>('active')
    const [requests, setRequests] = useState<LaundryRequest[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [updatingId, setUpdatingId] = useState<string | null>(null)
    const [viewingPhotos, setViewingPhotos] = useState<string[] | null>(null)

    const fetchRequests = async (nextTab = tab) => {
        setIsLoading(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/laundry?status=${nextTab}`, { cache: 'no-store' })
            if (res.ok) {
                const data = await res.json()
                setRequests(Array.isArray(data) ? data : [])
            }
        } catch (error) {
            console.error("Error fetching laundry requests:", error)
        } finally {
            setIsLoading(false)
        }
    }

    useEffect(() => {
        if (clubId) {
            fetchRequests(tab)
        }
    }, [clubId, tab])

    const handleStatusUpdate = async (requestId: string, status: LaundryRequest["status"]) => {
        setUpdatingId(requestId)
        try {
            const res = await fetch(`/api/clubs/${clubId}/laundry/${requestId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status })
            })

            if (res.ok) {
                if (tab === 'active' && (status === 'RETURNED' || status === 'CANCELLED')) {
                    setRequests(prev => prev.filter(item => item.id !== requestId))
                } else {
                    const updated = await res.json()
                    setRequests(prev => prev.map(item => item.id === requestId ? { ...item, ...updated } : item))
                }
            } else {
                alert("Не удалось обновить статус")
            }
        } catch (error) {
            console.error("Error updating laundry request:", error)
            alert("Произошла ошибка")
        } finally {
            setUpdatingId(null)
        }
    }

    const stats = useMemo(() => ({
        total: requests.length,
        newCount: requests.filter(item => item.status === 'NEW').length,
        inLaundryCount: requests.filter(item => item.status === 'SENT_TO_LAUNDRY').length,
        readyCount: requests.filter(item => item.status === 'READY_FOR_RETURN').length,
    }), [requests])

    return (
        <PageShell maxWidth="6xl">
            <div className="space-y-6">
                <PageHeader
                    title="Стирка"
                    description="Очередь ковриков из обслуживания и центра проверок"
                    backHref={`/clubs/${clubId}/equipment`}
                    backLabel="Оборудование"
                />

                {/* Stats */}
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
                    <StatCard label="Всего" value={stats.total} />
                    <StatCard label="Новые" value={stats.newCount} tone={stats.newCount > 0 ? "warning" : "neutral"} />
                    <StatCard label="В стирке" value={stats.inLaundryCount} tone={stats.inLaundryCount > 0 ? "info" : "neutral"} />
                    <StatCard label="Готово" value={stats.readyCount} tone={stats.readyCount > 0 ? "success" : "neutral"} />
                </div>

                {/* Tabs + refresh */}
                <div className="flex items-center justify-between gap-3">
                    <PillTabs
                        items={[
                            { value: "active", label: "Активные" },
                            { value: "history", label: "История" },
                        ]}
                        value={tab}
                        onChange={(v) => setTab(v as 'active' | 'history')}
                    />

                    <div className="flex items-center gap-2">
                        <span className="hidden text-xs font-medium text-slate-500 sm:inline">
                            Показано: <span className="font-semibold text-slate-900 tabular-nums">{requests.length}</span>
                        </span>
                        <Button
                            variant="outline"
                            size="icon"
                            onClick={() => fetchRequests(tab)}
                            disabled={isLoading}
                            aria-label="Обновить"
                        >
                            <RotateCcw className={cn("h-4 w-4", isLoading && "animate-spin")} />
                        </Button>
                    </div>
                </div>

                {isLoading ? (
                    <ListRowsSkeleton count={3} />
                ) : requests.length === 0 ? (
                    <EmptyState
                        title="Пусто"
                        description={tab === 'active' ? 'Нет ковриков в активной очереди стирки.' : 'История стирки пока пустая.'}
                    />
                ) : (
                    <div className="space-y-3 sm:space-y-4">
                        {requests.map((item) => (
                            <div key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                                    <div className="min-w-0 space-y-2.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h3 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900">
                                                {item.equipment_name}
                                            </h3>
                                            <span className={cn("inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-semibold", statusMeta[item.status].className)}>
                                                {statusMeta[item.status].label}
                                            </span>
                                            <span className="inline-flex items-center rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                                {item.equipment_type_name || item.equipment_type}
                                            </span>
                                            <span className="text-[11px] font-medium text-slate-400">
                                                {sourceLabels[item.source]}
                                            </span>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                                            {item.workstation_name && (
                                                <span className="font-medium text-slate-700">
                                                    {item.workstation_name}{item.zone_name ? ` · ${item.zone_name}` : ""}
                                                </span>
                                            )}
                                            {item.requested_by_name && (
                                                <span>{item.requested_by_name}</span>
                                            )}
                                            <span className="tabular-nums text-slate-400">
                                                {format(new Date(item.created_at), 'dd.MM.yyyy HH:mm', { locale: ru })}
                                            </span>
                                        </div>

                                        <div className="space-y-1">
                                            <div className="text-sm font-medium text-slate-900">{item.title}</div>
                                            {item.description && (
                                                <p className="text-xs sm:text-sm text-slate-500">{item.description}</p>
                                            )}
                                        </div>

                                        {item.photos && item.photos.length > 0 && (
                                            <div className="flex flex-wrap gap-2 pt-1">
                                                {item.photos.map((photo, i) => (
                                                    <button
                                                        key={i}
                                                        type="button"
                                                        onClick={() => setViewingPhotos(item.photos)}
                                                        className="relative h-16 w-16 overflow-hidden rounded-xl border border-slate-200 transition-all hover:border-slate-400 cursor-pointer"
                                                    >
                                                        <img
                                                            src={photo}
                                                            alt={`Фото ${i + 1}`}
                                                            className="h-full w-full object-cover"
                                                        />
                                                    </button>
                                                ))}
                                            </div>
                                        )}

                                        {item.processed_by_name && (
                                            <div className="text-xs text-slate-400">
                                                Последнее изменение: {item.processed_by_name}
                                            </div>
                                        )}
                                    </div>

                                    {tab === 'active' && (
                                        <div className="flex flex-col gap-2 sm:flex-row lg:w-56 lg:flex-col shrink-0">
                                            {item.status === 'NEW' && (
                                                <Button
                                                    className="h-11 flex-1 rounded-xl bg-slate-900 px-5 text-xs sm:text-sm font-medium text-white hover:bg-slate-800"
                                                    onClick={() => handleStatusUpdate(item.id, 'SENT_TO_LAUNDRY')}
                                                    disabled={updatingId === item.id}
                                                >
                                                    Отправили в стирку
                                                </Button>
                                            )}
                                            {item.status === 'SENT_TO_LAUNDRY' && (
                                                <Button
                                                    className="h-11 flex-1 rounded-xl bg-slate-900 px-5 text-xs sm:text-sm font-medium text-white hover:bg-slate-800"
                                                    onClick={() => handleStatusUpdate(item.id, 'READY_FOR_RETURN')}
                                                    disabled={updatingId === item.id}
                                                >
                                                    Готов к возврату
                                                </Button>
                                            )}
                                            {item.status === 'READY_FOR_RETURN' && (
                                                <Button
                                                    onClick={() => handleStatusUpdate(item.id, 'RETURNED')}
                                                    disabled={updatingId === item.id}
                                                    className="h-11 flex-1 rounded-xl bg-emerald-600 px-5 text-xs sm:text-sm font-medium text-white hover:bg-emerald-700"
                                                >
                                                    Вернули сотруднику
                                                </Button>
                                            )}
                                            <Button
                                                variant="outline"
                                                className="h-11 rounded-xl border-slate-200 bg-white px-5 text-xs sm:text-sm font-medium text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                                onClick={() => handleStatusUpdate(item.id, 'CANCELLED')}
                                                disabled={updatingId === item.id}
                                            >
                                                Отменить
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                <Dialog open={!!viewingPhotos} onOpenChange={(open) => !open && setViewingPhotos(null)}>
                    <DialogContent className="sm:max-w-3xl p-0 overflow-hidden bg-black/95 border-none rounded-2xl">
                        <DialogHeader className="absolute top-0 left-0 right-0 z-10 p-4 bg-linear-to-b from-black/60 to-transparent">
                            <DialogTitle className="text-white">Фотографии</DialogTitle>
                        </DialogHeader>
                        <div className="relative h-[80vh] w-full flex items-center justify-center p-4">
                            {viewingPhotos && (
                                <div className="flex gap-4 overflow-x-auto snap-x snap-mandatory w-full h-full pb-4">
                                    {viewingPhotos.map((photo, i) => (
                                        <div key={i} className="relative flex-none w-full h-full snap-center flex items-center justify-center">
                                            <img
                                                src={photo}
                                                alt={`Фото ${i + 1}`}
                                                className="max-w-full max-h-full object-contain rounded-xl"
                                            />
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </DialogContent>
                </Dialog>
            </div>
        </PageShell>
    )
}
