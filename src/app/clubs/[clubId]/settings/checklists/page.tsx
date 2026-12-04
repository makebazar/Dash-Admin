"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Plus, Trash2, Edit } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { EmptyState, PageHeader, PageShell, PageSkeleton } from "@/components/layout/PageShell"

interface ChecklistTemplate {
    id: number
    name: string
    description: string
    items: any[]
    type?: 'shift_handover' | 'manager_audit'
    created_at: string
}

export default function ChecklistSettingsPage({ params }: { params: Promise<{ clubId: string }> }) {
    const router = useRouter()
    const [clubId, setClubId] = useState('')
    const [templates, setTemplates] = useState<ChecklistTemplate[]>([])
    const [isLoading, setIsLoading] = useState(true)

    useEffect(() => {
        params.then(p => {
            setClubId(p.clubId)
            fetchTemplates(p.clubId)
        })
    }, [params])

    const fetchTemplates = async (id: string) => {
        try {
            const res = await fetch(`/api/clubs/${id}/evaluations/templates`)
            const data = await res.json()
            if (res.ok && Array.isArray(data)) setTemplates(data)
        } catch (error) {
            console.error(error)
        } finally {
            setIsLoading(false)
        }
    }

    const handleDeleteTemplate = async (templateId: number) => {
        if (!confirm('Вы уверены, что хотите удалить этот чеклист?')) return

        try {
            const res = await fetch(`/api/clubs/${clubId}/evaluations/templates/${templateId}`, {
                method: 'DELETE'
            })

            if (res.ok) {
                fetchTemplates(clubId)
            } else {
                alert('Ошибка удаления')
            }
        } catch (error) {
            console.error(error)
            alert('Ошибка сервера')
        }
    }

    if (isLoading) {
        return (
            <PageShell maxWidth="6xl">
                <PageSkeleton />
            </PageShell>
        )
    }

    return (
        <PageShell maxWidth="6xl">
            <PageHeader
                title="Чеклисты"
                description="Шаблоны проверок, приёмки смен и аудита клуба"
            >
                <Button
                    onClick={() => router.push(`/clubs/${clubId}/settings/checklists/new`)}
                    className="w-full sm:w-auto h-10 rounded-xl px-5 bg-slate-900 text-white hover:bg-slate-800 font-medium"
                >
                    <Plus className="mr-2 h-4 w-4" />
                    Новый шаблон
                </Button>
            </PageHeader>

            {templates.length === 0 ? (
                <EmptyState
                    title="У вас ещё нет чеклистов"
                    description="Создайте первый шаблон для приёмки смен или регулярного аудита клуба."
                    action={
                        <Button
                            onClick={() => router.push(`/clubs/${clubId}/settings/checklists/new`)}
                            className="h-10 rounded-xl bg-slate-900 px-5 text-white hover:bg-slate-800 font-medium"
                        >
                            <Plus className="mr-2 h-4 w-4" />
                            Создать шаблон
                        </Button>
                    }
                />
            ) : (
                <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                    {templates.map(template => (
                        <div
                            key={template.id}
                            className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
                        >
                            <div className="space-y-3">
                                <div className="flex items-start justify-between gap-3">
                                    <h3 className="line-clamp-2 text-lg font-bold text-slate-900">
                                        {template.name}
                                    </h3>
                                    <Badge
                                        variant="outline"
                                        className="shrink-0 bg-slate-50 border-slate-200 text-xs font-medium text-slate-600 rounded-lg px-2 py-0.5"
                                    >
                                        {template.type === 'shift_handover' ? 'Приёмка смены' : 'Аудит'}
                                    </Badge>
                                </div>
                                <p className="line-clamp-2 text-sm text-slate-500 leading-relaxed">
                                    {template.description || 'Без описания'}
                                </p>
                            </div>

                            <div className="space-y-4 pt-4 border-t border-slate-100">
                                <div className="flex items-center justify-between text-xs text-slate-500">
                                    <span>
                                        Пунктов: <strong className="font-semibold text-slate-900">{template.items?.length || 0}</strong>
                                    </span>
                                    <span>
                                        {new Date(template.created_at).toLocaleDateString('ru-RU')}
                                    </span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Button
                                        variant="outline"
                                        className="h-10 flex-1 rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50 font-medium"
                                        onClick={() => router.push(`/clubs/${clubId}/settings/checklists/${template.id}`)}
                                    >
                                        <Edit className="mr-2 h-4 w-4" />
                                        Изменить
                                    </Button>
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        className="h-10 w-10 shrink-0 rounded-xl border-slate-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                        onClick={() => handleDeleteTemplate(template.id)}
                                        title="Удалить чеклист"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </PageShell>
    )
}

