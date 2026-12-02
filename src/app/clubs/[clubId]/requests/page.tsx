"use client"

import { useState, useEffect, useTransition, use } from "react"
import { Button } from "@/components/ui/button"
import { Send, Archive } from "lucide-react"
import { getAllClubRequests, updateRequestStatus, addAdminMessage } from "./actions"
import { getRequestMessages, archiveRequest } from "@/app/employee/clubs/[clubId]/requests-actions"
import {
    Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription
} from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { PageShell, PageHeader } from "@/components/layout/PageShell"
import { cn } from "@/lib/utils"
import Image from "next/image"

const CATEGORIES: Record<string, { label: string }> = {
    HOUSEHOLD: { label: "Хозяйственный" },
    HR: { label: "Кадровый" },
    FINANCIAL: { label: "Финансовый" },
    OTHER: { label: "Другое" },
}

const PRIORITIES: Record<string, { label: string; color: string }> = {
    LOW: { label: "Низкий", color: "text-slate-500 bg-slate-100" },
    MEDIUM: { label: "Средний", color: "text-blue-700 bg-blue-50" },
    HIGH: { label: "Высокий", color: "text-amber-700 bg-amber-50" },
    URGENT: { label: "Критичный", color: "text-rose-700 bg-rose-50" },
}

const STATUS_META: Record<string, { label: string; color: string }> = {
    PENDING: { label: "Ожидает", color: "text-slate-600 bg-slate-100" },
    IN_PROGRESS: { label: "В работе", color: "text-blue-700 bg-blue-50" },
    RESOLVED: { label: "Решено", color: "text-emerald-700 bg-emerald-50" },
    REJECTED: { label: "Отклонено", color: "text-rose-700 bg-rose-50" },
}

export default function RequestsPage({ params }: { params: Promise<{ clubId: string }> }) {
    const { clubId } = use(params)
    const [requests, setRequests] = useState<any[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [isPending, startTransition] = useTransition()
    
    // Detail View State
    const [selectedRequest, setSelectedRequest] = useState<any>(null)
    const [messages, setMessages] = useState<any[]>([])
    const [newMessage, setNewMessage] = useState("")
    const [adminNotes, setAdminNotes] = useState("")
    const [filterStatus, setFilterStatus] = useState<string>("ALL")
    const [activeTab, setActiveTab] = useState<'ACTIVE' | 'ARCHIVE'>('ACTIVE')

    useEffect(() => {
        loadRequests()
    }, [clubId])

    useEffect(() => {
        if (selectedRequest) {
            loadMessages(selectedRequest.id)
        }
    }, [selectedRequest])

    useEffect(() => {
        const eventSource = new EventSource(`/api/clubs/${clubId}/requests/stream`)
        const onUpdate = () => {
            loadRequests(true)
            if (selectedRequest) {
                loadMessages(selectedRequest.id)
            }
        }
        eventSource.addEventListener("update", onUpdate)
        return () => {
            eventSource.removeEventListener("update", onUpdate)
            eventSource.close()
        }
    }, [clubId, selectedRequest?.id])

    const loadRequests = async (silent = false) => {
        if (!silent) setIsLoading(true)
        const data = await getAllClubRequests(clubId)
        setRequests(prev => {
            const prevKey = prev.map((r: any) => `${r.id}:${r.status}:${r.is_read_by_employee}:${r.is_archived}:${r.updated_at}`).join("|")
            const nextKey = data.map((r: any) => `${r.id}:${r.status}:${r.is_read_by_employee}:${r.is_archived}:${r.updated_at}`).join("|")
            return prevKey === nextKey ? prev : data
        })
        if (!silent) setIsLoading(false)
    }

    const loadMessages = async (requestId: number) => {
        const data = await getRequestMessages(requestId)
        setMessages(prev => {
            const prevKey = prev.map((m: any) => `${m.id}:${m.created_at}:${m.message}`).join("|")
            const nextKey = data.map((m: any) => `${m.id}:${m.created_at}:${m.message}`).join("|")
            return prevKey === nextKey ? prev : data
        })
    }

    const handleUpdateStatus = (status: string) => {
        if (!selectedRequest) return

        startTransition(async () => {
            try {
                await updateRequestStatus(clubId, selectedRequest.id, {
                    status: status as any,
                    admin_notes: adminNotes
                })
                setAdminNotes("")
                setSelectedRequest((prev: any) => (prev ? { ...prev, status } : prev))
                loadRequests()
                loadMessages(selectedRequest.id)
            } catch (e) {
                console.error(e)
                alert("Ошибка при обновлении статуса")
            }
        })
    }

    const handleSendMessage = () => {
        if (!newMessage.trim() || !selectedRequest) return

        startTransition(async () => {
            try {
                const res = await fetch('/api/auth/me')
                const me = await res.json()
                const adminId = me?.user?.id || me?.id || ""
                
                await addAdminMessage(clubId, selectedRequest.id, adminId, {
                    message: newMessage
                })
                setNewMessage("")
                loadMessages(selectedRequest.id)
            } catch (e) {
                console.error(e)
            }
        })
    }

    const handleArchive = async (requestId: number) => {
        if (!confirm("Перенести запрос в архив?")) return
        await archiveRequest(clubId, requestId)
        setSelectedRequest(null)
        loadRequests()
    }

    const activeCount = requests.filter(r => !r.is_archived).length
    const archiveCount = requests.filter(r => r.is_archived).length

    const filteredRequests = requests.filter(req => {
        const matchesTab = activeTab === 'ACTIVE' ? !req.is_archived : req.is_archived
        if (!matchesTab) return false
        
        if (filterStatus === "ALL") return true
        if (filterStatus === "OPEN") return req.status === 'PENDING' || req.status === 'IN_PROGRESS'
        return req.status === filterStatus
    })

    const renderStatusPill = (status: string) => {
        const meta = STATUS_META[status]
        if (!meta) return null
        return (
            <span className={cn("inline-flex shrink-0 items-center rounded-lg px-2 py-0.5 text-[11px] font-semibold", meta.color)}>
                {meta.label}
            </span>
        )
    }

    return (
        <PageShell maxWidth="6xl">
            <PageHeader
                title="Обратная связь"
                description="Обращения и сообщения от сотрудников клуба"
            >
                <div className="flex w-full items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-xs sm:w-auto">
                    {([
                        { id: "ACTIVE", label: "Активные", count: activeCount },
                        { id: "ARCHIVE", label: "Архив", count: archiveCount },
                    ] as const).map((tab) => {
                        const isActive = activeTab === tab.id
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                className={cn(
                                    "flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-all sm:flex-none cursor-pointer",
                                    isActive
                                        ? "bg-slate-900 text-white font-semibold shadow-xs"
                                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                                )}
                            >
                                <span>{tab.label}</span>
                                {tab.count > 0 && (
                                    <span
                                        className={cn(
                                            "rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold",
                                            isActive ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                                        )}
                                    >
                                        {tab.count}
                                    </span>
                                )}
                            </button>
                        )
                    })}
                </div>
            </PageHeader>

            {/* Status Filter Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {[
                    { id: "ALL", label: "Все" },
                    { id: "OPEN", label: "Открытые" },
                    { id: "PENDING", label: "Новые" },
                    { id: "RESOLVED", label: "Решённые" },
                ].map((f) => {
                    const isActive = filterStatus === f.id
                    return (
                        <button
                            key={f.id}
                            type="button"
                            onClick={() => setFilterStatus(f.id)}
                            className={cn(
                                "min-h-9 shrink-0 rounded-xl border px-3.5 text-xs font-medium transition-all active:scale-95 cursor-pointer",
                                isActive
                                    ? "border-slate-900 bg-slate-900 text-white font-semibold"
                                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
                            )}
                        >
                            {f.label}
                        </button>
                    )
                })}
            </div>

            {isLoading ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:gap-4">
                    {[1, 2, 3].map(i => (
                        <div key={i} className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
                    ))}
                </div>
            ) : filteredRequests.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
                    <p className="text-base font-semibold text-slate-900">Сообщений не найдено</p>
                    <p className="mt-1 text-xs sm:text-sm text-slate-500">
                        Здесь появятся обращения сотрудников по выбранному фильтру
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:gap-4">
                    {filteredRequests.map((req) => {
                        const cat = CATEGORIES[req.category] || CATEGORIES.OTHER
                        const hasUnread = !req.is_read_by_employee
                        return (
                            <button
                                key={req.id}
                                type="button"
                                onClick={() => {
                                    setSelectedRequest(req)
                                    setAdminNotes(req.admin_notes || "")
                                }}
                                className={cn(
                                    "group flex flex-col justify-between rounded-2xl border bg-white p-5 text-left transition-all hover:border-slate-300 active:scale-[0.99] cursor-pointer",
                                    hasUnread ? "border-slate-900" : "border-slate-200"
                                )}
                            >
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                            {cat.label}
                                        </span>
                                        {renderStatusPill(req.status)}
                                    </div>

                                    <div>
                                        <div className="flex items-center gap-2">
                                            {hasUnread && (
                                                <span className="h-2 w-2 shrink-0 rounded-full bg-slate-900" title="Ответ сотрудника" />
                                            )}
                                            <h3 className="truncate text-base font-semibold tracking-tight text-slate-900">
                                                {req.title}
                                            </h3>
                                        </div>
                                        <p className="mt-1.5 line-clamp-2 min-h-[2.5rem] text-xs sm:text-sm leading-relaxed text-slate-500">
                                            {req.description}
                                        </p>
                                    </div>
                                </div>

                                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                                    <span className="truncate font-medium text-slate-700 mr-2">
                                        {req.user_name}
                                    </span>
                                    <span className="shrink-0 tabular-nums text-slate-400">
                                        {new Date(req.created_at).toLocaleDateString('ru-RU')}
                                    </span>
                                </div>
                            </button>
                        )
                    })}
                </div>
            )}

            {/* Detail Dialog — full-height native sheet on mobile, clean modal on tablet/desktop */}
            <Dialog open={!!selectedRequest} onOpenChange={(open) => !open && setSelectedRequest(null)}>
                <DialogContent className="flex h-[100dvh] w-full max-w-2xl flex-col gap-0 overflow-hidden rounded-none border-0 bg-white p-0 sm:h-[85dvh] sm:rounded-2xl sm:border sm:border-slate-200">
                    {selectedRequest && (
                        <>
                            <DialogHeader className="shrink-0 border-b border-slate-200 px-5 pb-4 pt-[calc(1.25rem+env(safe-area-inset-top))] text-left sm:p-6">
                                <div className="mb-2 flex items-center justify-between gap-2 pr-8">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {renderStatusPill(selectedRequest.status)}
                                        {PRIORITIES[selectedRequest.priority] && (
                                            <span
                                                className={cn(
                                                    "inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-semibold",
                                                    PRIORITIES[selectedRequest.priority].color
                                                )}
                                            >
                                                {PRIORITIES[selectedRequest.priority].label}
                                            </span>
                                        )}
                                    </div>
                                    {!selectedRequest.is_archived && (
                                        <button
                                            type="button"
                                            onClick={() => handleArchive(selectedRequest.id)}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                                        >
                                            <Archive className="h-3.5 w-3.5" />
                                            <span>В архив</span>
                                        </button>
                                    )}
                                </div>
                                <DialogTitle className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                                    {selectedRequest.title}
                                </DialogTitle>
                                <DialogDescription className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                                    <span className="font-semibold text-slate-700">{selectedRequest.user_name}</span>
                                    <span className="tabular-nums">
                                        {new Date(selectedRequest.created_at).toLocaleString('ru-RU')}
                                    </span>
                                </DialogDescription>
                            </DialogHeader>

                            <div className="flex-1 overflow-y-auto bg-[#FAFAFA] px-4 py-5 sm:p-6">
                                <div className="space-y-4">
                                    {messages.map((msg) => {
                                        const isEmployee = msg.sender_id === selectedRequest.user_id
                                        return (
                                            <div
                                                key={msg.id}
                                                className={cn(
                                                    "flex max-w-[85%] flex-col",
                                                    !isEmployee ? "ml-auto items-end" : "mr-auto items-start"
                                                )}
                                            >
                                                <div
                                                    className={cn(
                                                        "rounded-2xl border px-4 py-3 text-sm leading-relaxed",
                                                        !isEmployee
                                                            ? "rounded-tr-sm border-slate-900 bg-slate-900 text-white"
                                                            : "rounded-tl-sm border-slate-200 bg-white text-slate-900"
                                                    )}
                                                >
                                                    <p className="whitespace-pre-wrap">{msg.message}</p>
                                                    {msg.photo_urls && msg.photo_urls.length > 0 && (
                                                        <div className="mt-3 grid grid-cols-2 gap-2">
                                                            {msg.photo_urls.map((url: string, i: number) => (
                                                                <a
                                                                    key={i}
                                                                    href={url}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                    className="relative h-32 w-full overflow-hidden rounded-xl border border-black/10"
                                                                >
                                                                    <Image src={url} alt="Attached" fill className="object-cover" />
                                                                </a>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                                <span className="mt-1 px-1 text-[10px] tabular-nums text-slate-400">
                                                    {new Date(msg.created_at).toLocaleString('ru-RU', {
                                                        hour: '2-digit',
                                                        minute: '2-digit',
                                                        day: 'numeric',
                                                        month: 'short',
                                                    })}
                                                </span>
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>

                            {/* Thumb-zone bottom controls */}
                            <div className="shrink-0 space-y-3 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">
                                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                                    <span className="mr-1 shrink-0 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                        Статус
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => handleUpdateStatus('IN_PROGRESS')}
                                        className="min-h-8 shrink-0 rounded-lg border border-blue-200 bg-blue-50/60 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 cursor-pointer"
                                    >
                                        В работу
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleUpdateStatus('RESOLVED')}
                                        className="min-h-8 shrink-0 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 cursor-pointer"
                                    >
                                        Решено
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleUpdateStatus('REJECTED')}
                                        className="min-h-8 shrink-0 rounded-lg border border-rose-200 bg-rose-50/60 px-3 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 cursor-pointer"
                                    >
                                        Отклонить
                                    </button>
                                </div>

                                <div className="flex items-end gap-2">
                                    <Textarea
                                        placeholder="Напишите сообщение сотруднику..."
                                        value={newMessage}
                                        onChange={(e) => setNewMessage(e.target.value)}
                                        className="min-h-12 max-h-32 resize-none rounded-xl border-slate-200 bg-[#FAFAFA] text-sm focus-visible:bg-white"
                                    />
                                    <Button
                                        className="h-12 w-12 shrink-0 rounded-xl bg-slate-900 p-0 text-white hover:bg-slate-800"
                                        onClick={handleSendMessage}
                                        disabled={isPending || !newMessage.trim()}
                                        aria-label="Отправить"
                                    >
                                        <Send className="h-4 w-4" />
                                    </Button>
                                </div>
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </PageShell>
    )
}
