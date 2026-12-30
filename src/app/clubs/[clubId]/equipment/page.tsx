"use client"

import { useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { cn } from "@/lib/utils"
import Link from "next/link"
import { PageShell, PageHeader, StatCard } from "@/components/layout/PageShell"

interface EquipmentStats {
    total: number
    active_issues: number
    overdue_tasks: number
    due_today_tasks: number
    expiring_warranty: number
}

export default function EquipmentDashboard() {
    const { clubId } = useParams()
    const [stats, setStats] = useState<EquipmentStats>({
        total: 0,
        active_issues: 0,
        overdue_tasks: 0,
        due_today_tasks: 0,
        expiring_warranty: 0
    })

    useEffect(() => {
        fetchStats()
    }, [clubId])

    const fetchStats = async () => {
        try {
            const res = await fetch(`/api/clubs/${clubId}/equipment/stats`, { cache: 'no-store' })
            const data = await res.json()

            if (res.ok) {
                setStats({
                    total: data.total || 0,
                    active_issues: data.active_issues || 0,
                    overdue_tasks: data.overdue_tasks || 0,
                    due_today_tasks: data.due_today_tasks || 0,
                    expiring_warranty: data.expiring_warranty || 0
                })
            }
        } catch (error) {
            console.error("Error fetching equipment stats:", error)
        }
    }

    const quickActions = [
        {
            title: "Рабочие места",
            description: "Зоны, посадочные места и подключённая периферия",
            href: `/clubs/${clubId}/equipment/workplaces`,
            tag: "Схема",
        },
        {
            title: "Карта и тепловая карта",
            description: "План зала, мебель, стены и загрузка каждого ПК из LANGAME",
            href: `/clubs/${clubId}/equipment/map`,
            tag: "Аналитика",
        },
        {
            title: "Инвентаризация",
            description: "Полный реестр техники, серийников и статусов",
            href: `/clubs/${clubId}/equipment/inventory`,
            tag: "Реестр",
        },
        {
            title: "Инциденты",
            description: "Поломки, ремонты и история обращений",
            href: `/clubs/${clubId}/equipment/issues`,
            tag: stats.active_issues > 0 ? `${stats.active_issues} акт.` : "Поломки",
            alert: stats.active_issues > 0,
        },
        {
            title: "График чистки",
            description: "Регламентное обслуживание и контроль просрочек",
            href: `/clubs/${clubId}/equipment/maintenance`,
            tag: stats.overdue_tasks > 0 ? `${stats.overdue_tasks} проср.` : "Регламент",
            alert: stats.overdue_tasks > 0,
        },
        {
            title: "Стирка",
            description: "Очередь ковриков на стирку и возврат в зал",
            href: `/clubs/${clubId}/laundry`,
            tag: "Коврики",
        },
        {
            title: "Настройки",
            description: "Инструкции, типы устройств и параметры модуля",
            href: `/clubs/${clubId}/equipment/settings`,
            tag: "Модуль",
        },
    ]

    return (
        <PageShell maxWidth="6xl">
            <PageHeader
                title="Оборудование"
                description="Контроль техники, рабочих мест и регламентного обслуживания"
            />

            {/* Key Signals */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                <StatCard
                    label="Открытые инциденты"
                    value={stats.active_issues}
                    tone={stats.active_issues > 0 ? "warning" : "neutral"}
                    hint={stats.active_issues > 0 ? "требуют внимания" : undefined}
                    description="Поломки, ремонты и назначения по залу"
                    href={`/clubs/${clubId}/equipment/issues`}
                />
                <StatCard
                    label="Просроченное ТО"
                    value={stats.overdue_tasks}
                    tone={stats.overdue_tasks > 0 ? "danger" : "neutral"}
                    hint={stats.overdue_tasks > 0 ? "просрочено" : undefined}
                    description="Задачи чистки и планового обслуживания"
                    href={`/clubs/${clubId}/equipment/maintenance`}
                />
            </div>

            {/* Sections */}
            <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
                    Разделы
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:gap-4">
                    {quickActions.map((action) => (
                        <Link
                            key={action.href}
                            href={action.href}
                            className="group flex min-h-28 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 transition-all hover:border-slate-300 active:scale-[0.99]"
                        >
                            <span
                                className={cn(
                                    "text-[10px] font-bold uppercase tracking-widest",
                                    action.alert ? "text-rose-600" : "text-slate-400"
                                )}
                            >
                                {action.tag}
                            </span>
                            <div className="mt-3">
                                <h3 className="text-base font-semibold tracking-tight text-slate-900">
                                    {action.title}
                                </h3>
                                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                                    {action.description}
                                </p>
                            </div>
                        </Link>
                    ))}
                </div>
            </div>
        </PageShell>
    )
}
