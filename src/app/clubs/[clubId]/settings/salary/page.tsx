"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Plus, Wallet, Edit, Trash2, Users, Coins, Calculator, TrendingUp, ShieldAlert, ClipboardCheck, Wrench, ArchiveRestore } from "lucide-react"
import { SalaryScheme, Formula } from "@/components/salary/SalarySchemeForm"
import { EmptyState, PageHeader, PageShell, PageSkeleton, PillTabs } from "@/components/layout/PageShell"

export default function SalarySettingsPage({ params }: { params: Promise<{ clubId: string }> }) {
    const [clubId, setClubId] = useState('')
    const [schemes, setSchemes] = useState<SalaryScheme[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [view, setView] = useState<'active' | 'archived'>('active')

    useEffect(() => {
        params.then(p => {
            setClubId(p.clubId)
            fetchSchemes(p.clubId, 'active')
        })
    }, [params])

    const fetchSchemes = async (id: string, nextView: 'active' | 'archived' = view) => {
        setIsLoading(true)
        try {
            const url = nextView === 'archived'
                ? `/api/clubs/${id}/salary-schemes?archived=1`
                : `/api/clubs/${id}/salary-schemes`
            const res = await fetch(url)
            const data = await res.json()
            if (res.ok) {
                setSchemes(Array.isArray(data.schemes) ? data.schemes : [])
            }
        } catch (error) {
            console.error('Error:', error)
        } finally {
            setIsLoading(false)
        }
    }

    const handleArchive = async (scheme: SalaryScheme) => {
        if (!confirm(`Отправить схему "${scheme.name}" в архив? Назначения сотрудникам будут сняты.`)) return

        try {
            const res = await fetch(`/api/clubs/${clubId}/salary-schemes/${scheme.id}`, {
                method: 'DELETE'
            })
            if (res.ok) {
                fetchSchemes(clubId, view)
            }
        } catch (error) {
            console.error('Error:', error)
        }
    }

    const handleRestore = async (scheme: SalaryScheme) => {
        try {
            const res = await fetch(`/api/clubs/${clubId}/salary-schemes/${scheme.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ is_active: true })
            })
            if (res.ok) {
                fetchSchemes(clubId, view)
            }
        } catch (error) {
            console.error('Error:', error)
        }
    }

    const formatFormulaSummary = (f: Formula) => {
        const parts: { label: string, value: string, icon?: any }[] = []

        ;(f?.bonuses || []).forEach(b => {
            const sourceMap: Record<string, string> = { cash: 'нала', card: 'безнала', total: 'выручки' }
            const name = b.name || (b.type === 'percent_revenue' ? `% от ${sourceMap[b.source || 'total'] || 'выручки'}` : 'Бонус')

            if (b.type === 'percent_revenue') {
                const anyB = b as any
                let val = `${b.percent ?? 0}%`
                if (anyB.use_thresholds) {
                    if (anyB.split_by_shift_type) {
                        const d = anyB.day_thresholds?.length || 0
                        const n = anyB.night_thresholds?.length || 0
                        val = `День ${d} / Ночь ${n} ст.`
                    } else {
                        val = `${b.thresholds?.length || 0} ст.`
                    }
                } else if (anyB.split_by_shift_type) {
                    val = `День ${anyB.day_percent ?? b.percent ?? 0}% / Ночь ${anyB.night_percent ?? b.percent ?? 0}%`
                }
                parts.push({ label: name, value: val, icon: TrendingUp })
            } else if (b.type === 'fixed') {
                parts.push({ label: name, value: `${b.amount ?? 0} ₽`, icon: Coins })
            } else if (b.type === 'progressive_percent') {
                const anyB = b as any
                const val = anyB.split_by_shift_type
                    ? `День ${anyB.day_thresholds?.length || 0} / Ночь ${anyB.night_thresholds?.length || 0} пор.`
                    : `${b.thresholds?.length || 0} пор.`
                parts.push({ label: name, value: val, icon: TrendingUp })
            } else if (b.type === 'checklist') {
                parts.push({ label: b.name || 'Чек-лист', value: `+${b.amount ?? 0} ₽ (> ${b.min_score ?? 0}%)`, icon: ClipboardCheck })
            } else if (b.type === 'maintenance_kpi') {
                parts.push({ label: b.name || 'Обслуживание', value: b.calculation_mode === 'PER_TASK' ? `${b.amount ?? 0} ₽/зад.` : 'Месячный', icon: Wrench })
            } else if (b.type === 'personal_overplan') {
                parts.push({ label: b.name || 'Личный бонус', value: 'план/смена', icon: ShieldAlert })
            } else if (b.type === 'per_unit') {
                parts.push({ label: b.name || 'Бонус за акции', value: b.rules?.length ? `${b.rules.length} прав.` : `${b.amount_per_unit ?? 0} ₽`, icon: Calculator })
            }
        })

        return parts
    }

    const formatBaseRate = (f: Formula) => {
        const base = f?.base || {}
        const unit = base.type === 'hourly' ? '₽/ч' : '₽/смена'
        if (base.day_rate !== undefined || base.night_rate !== undefined) {
            const day = Number(base.day_rate ?? 0)
            const night = Number(base.night_rate ?? 0)
            if (day === night) {
                return `${day.toLocaleString('ru-RU')} ${unit}`
            }
            return `День ${day.toLocaleString('ru-RU')} / Ночь ${night.toLocaleString('ru-RU')} ${unit}`
        }
        const tiers = base.rate_tiers?.tiers
        if (Array.isArray(tiers) && tiers.length > 0) {
            const sorted = [...tiers].sort((a, b) => (Number(a?.from) || 0) - (Number(b?.from) || 0))
            const firstRate = Number(sorted[0]?.rate)
            return `от ${(Number.isFinite(firstRate) ? firstRate : 0).toLocaleString('ru-RU')} ${unit} (пороги)`
        }
        return `${Number(base.amount ?? 0).toLocaleString('ru-RU')} ${unit}`
    }

    if (isLoading) {
        return <PageSkeleton statsCount={0} showFilters={false} />
    }

    return (
        <PageShell maxWidth="6xl">
            <PageHeader
                title="Схемы оплаты"
                description="Правила расчёта зарплаты, ставок и бонусов для должностей"
            >
                <Button asChild className="w-full sm:w-auto bg-slate-900 text-white hover:bg-slate-800 rounded-xl h-10 px-5 font-medium">
                    <Link href={`/clubs/${clubId}/settings/salary/scheme/new`}>
                        <Plus className="mr-2 h-4 w-4" />
                        Создать схему
                    </Link>
                </Button>
            </PageHeader>

            <div className="mb-6">
                <PillTabs
                    items={[
                        { value: 'active', label: 'Активные' },
                        { value: 'archived', label: 'Архив' },
                    ]}
                    value={view}
                    onChange={(next) => {
                        const v = next as 'active' | 'archived'
                        setView(v)
                        fetchSchemes(clubId, v)
                    }}
                />
            </div>

            {schemes.length === 0 ? (
                <EmptyState
                    title={view === 'archived' ? 'Архив пуст' : 'Схемы пока не созданы'}
                    description={
                        view === 'archived'
                            ? 'Архивированные схемы оплаты появятся здесь.'
                            : 'Создайте первую схему оплаты: задайте базовую ставку, выплаты за смену или месяц и бонусы за выручку.'
                    }
                    action={
                        view !== 'archived' ? (
                            <Button asChild className="rounded-xl h-10 px-5 font-medium bg-slate-900 text-white hover:bg-slate-800">
                                <Link href={`/clubs/${clubId}/settings/salary/scheme/new`}>
                                    <Plus className="mr-2 h-4 w-4" />
                                    Добавить схему
                                </Link>
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                    {schemes.map(scheme => {
                        const formulaParts = formatFormulaSummary(scheme.formula)
                        const payoutTiming = scheme.formula?.base?.payout_timing === 'SHIFT' ? 'В конце смены' : 'В конце месяца'

                        return (
                            <div
                                key={scheme.id}
                                className={`bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex flex-col justify-between gap-5 ${view === 'archived' ? 'opacity-75' : ''}`}
                            >
                                <div className="space-y-4">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <h3 className="text-lg font-bold text-slate-900 truncate">{scheme.name}</h3>
                                            {scheme.description && (
                                                <p className="text-sm text-slate-500 line-clamp-2 mt-0.5">{scheme.description}</p>
                                            )}
                                        </div>
                                        <Badge variant="outline" className="bg-slate-50 text-slate-600 border-slate-200 shrink-0 font-medium px-2 py-0.5 rounded-lg">
                                            v{scheme.version || 1}
                                        </Badge>
                                    </div>

                                    <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">
                                        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                                            <span className="text-slate-500 flex items-center gap-2">
                                                <Coins className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                                Ставка
                                            </span>
                                            <span className="font-semibold text-slate-900 text-right">{formatBaseRate(scheme.formula)}</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                                            <span className="text-slate-500">Выплата базы</span>
                                            <span className="font-medium text-slate-700 text-right">{payoutTiming}</span>
                                        </div>
                                        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                                            <span className="text-slate-500 flex items-center gap-2">
                                                <Users className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                                Сотрудники
                                            </span>
                                            <span className="font-semibold text-slate-900">{scheme.employee_count || 0} чел.</span>
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Бонусы и KPI</p>
                                        <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                                            {formulaParts.map((part, idx) => (
                                                <div key={idx} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs">
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        {part.icon && <part.icon className="h-3.5 w-3.5 text-slate-500 shrink-0" />}
                                                        <span className="font-medium text-slate-700 truncate">{part.label}</span>
                                                    </div>
                                                    <span className="font-semibold text-slate-900 shrink-0">{part.value}</span>
                                                </div>
                                            ))}
                                            {scheme.period_bonuses && scheme.period_bonuses.length > 0 && scheme.period_bonuses.map((pb, idx) => (
                                                <div key={`pb-${idx}`} className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs">
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <TrendingUp className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                                                        <span className="font-medium text-slate-700 truncate">{pb.name}</span>
                                                    </div>
                                                    <span className="font-semibold text-slate-900 shrink-0">
                                                        {pb.reward_type === 'PERCENT' ? `${pb.reward_value}%` : `${pb.reward_value} ₽`}
                                                    </span>
                                                </div>
                                            ))}
                                            {formulaParts.length === 0 && (!scheme.period_bonuses || scheme.period_bonuses.length === 0) && (
                                                <div className="px-3 py-3 text-center text-xs text-slate-400">
                                                    Только базовая ставка (без бонусов)
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 pt-4 border-t border-slate-100">
                                    {view !== 'archived' ? (
                                        <>
                                            <Button asChild variant="outline" className="flex-1 rounded-xl h-10 font-medium border-slate-200 text-slate-700 hover:bg-slate-50">
                                                <Link href={`/clubs/${clubId}/settings/salary/scheme/${scheme.id}`}>
                                                    <Edit className="mr-2 h-4 w-4" />
                                                    Настроить
                                                </Link>
                                            </Button>
                                            <Button
                                                variant="outline"
                                                size="icon"
                                                className="h-10 w-10 shrink-0 rounded-xl border-slate-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                                onClick={() => handleArchive(scheme)}
                                                title="В архив"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </>
                                    ) : (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            className="flex-1 rounded-xl h-10 font-medium border-slate-200 text-slate-700 hover:bg-slate-50"
                                            onClick={() => handleRestore(scheme)}
                                        >
                                            <ArchiveRestore className="mr-2 h-4 w-4" />
                                            Восстановить
                                        </Button>
                                    )}
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}
        </PageShell>
    )
}

