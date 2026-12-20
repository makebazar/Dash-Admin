"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import {
    Check,
    ChevronDown,
    ChevronUp,
    GripVertical,
    Loader2,
    Minus,
    Plus,
    Save,
    Search,
    Trash2,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from "@dnd-kit/core"
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { EmptyState, PageHeader, PageShell, PageSkeleton, PillTabs } from "@/components/layout/PageShell"

import {
    LANGAME_REPORT_SOURCES,
    SMARTSHELL_REPORT_SOURCES,
    inferDefaultFieldType,
    normalizeFieldType,
} from "@/lib/shift-metrics"

interface SystemMetric {
    id: number | string
    key: string
    label: string
    type: string
    category: string
    description: string
    is_required: boolean
    is_custom?: boolean
}

interface TemplateField {
    metric_key: string
    custom_label: string // Владелец может переименовать "Cash" в "Касса Бар"
    is_required: boolean
    field_type: 'INCOME' | 'EXPENSE' | 'EXPENSE_LIST' | 'OTHER'
    show_in_stats: boolean
    show_for_employee?: boolean
    account_id?: number // For INCOME fields - which account to credit
    smartshell_source?: string // SmartShell API mapping field
    langame_source?: string // LANGAME MCP mapping field
    id: string // for frontend dnd (required for sortable)
}

interface Account {
    id: number
    name: string
    icon: string
    color: string
    account_type: string
}

const CATEGORY_LABELS: Record<string, string> = {
    FINANCE: 'Финансы',
    OPERATIONS: 'Операционка',
    MARKETING: 'Маркетинг',
}

const FIELD_TYPE_LABELS: Record<string, string> = {
    INCOME: 'Доход',
    EXPENSE: 'Расход',
    EXPENSE_LIST: 'Расход',
    OTHER: 'Другое',
}

const normalizeTemplateFields = (fields: TemplateField[]) =>
    fields.map((field) => ({
        metric_key: field.metric_key,
        custom_label: field.custom_label,
        is_required: field.is_required,
        field_type: normalizeFieldType(field.field_type, field.metric_key),
        show_in_stats: field.show_in_stats,
        show_for_employee: field.show_for_employee ?? true,
        account_id: field.account_id ?? null,
        smartshell_source: field.smartshell_source && field.smartshell_source !== 'none'
            ? field.smartshell_source
            : null,
        langame_source: field.langame_source && field.langame_source !== 'none'
            ? field.langame_source
            : null,
    }))

function SortableField({
    field,
    index,
    metric,
    accounts,
    smartshellEnabled,
    langameEnabled,
    isExpanded,
    onToggleExpand,
    onUpdate,
    onRemove,
}: {
    field: TemplateField
    index: number
    metric: SystemMetric | undefined
    accounts: Account[]
    smartshellEnabled: boolean
    langameEnabled: boolean
    isExpanded: boolean
    onToggleExpand: () => void
    onUpdate: (index: number, key: keyof TemplateField, value: any) => void
    onRemove: (index: number) => void
}) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: field.id })

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 20 : 0,
        opacity: isDragging ? 0.6 : 1,
    }

    if (!metric) return null

    const linkedAccount = accounts.find((acc) => acc.id === field.account_id)
    const isMoneyFlow = field.field_type === 'INCOME' || field.field_type === 'EXPENSE' || field.field_type === 'EXPENSE_LIST'
    const hasSmartShell = Boolean(field.smartshell_source && field.smartshell_source !== 'none')
    const hasLangame = Boolean(field.langame_source && field.langame_source !== 'none')
    const displayTitle = field.custom_label?.trim() || metric.label

    return (
        <div
            ref={setNodeRef}
            style={style}
            className={cn(
                "rounded-2xl border bg-white transition-colors",
                isDragging ? "border-slate-400" : isExpanded ? "border-slate-300" : "border-slate-200 hover:border-slate-300"
            )}
        >
            {/* Compact Header Row */}
            <div className="flex items-center gap-2.5 p-3.5 sm:px-4 sm:py-3.5">
                <button
                    type="button"
                    {...attributes}
                    {...listeners}
                    className="cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-600 p-1.5 -ml-1 rounded-lg hover:bg-slate-50 shrink-0 touch-none"
                    title="Перетащить для изменения порядка"
                >
                    <GripVertical className="h-4 w-4" />
                </button>

                <button
                    type="button"
                    onClick={onToggleExpand}
                    className="flex flex-1 min-w-0 items-center justify-between gap-3 text-left"
                >
                    <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-slate-900 truncate">
                                {displayTitle}
                            </span>
                            {displayTitle !== metric.label && (
                                <span className="text-xs text-slate-400 truncate">
                                    ({metric.label})
                                </span>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span
                                className={cn(
                                    "inline-flex items-center rounded-md px-1.5 py-0.5 font-medium border",
                                    field.field_type === 'INCOME'
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200/70"
                                        : field.field_type === 'EXPENSE' || field.field_type === 'EXPENSE_LIST'
                                            ? "bg-amber-50 text-amber-700 border-amber-200/70"
                                            : "bg-slate-50 text-slate-600 border-slate-200"
                                )}
                            >
                                {FIELD_TYPE_LABELS[field.field_type] || 'Другое'}
                            </span>

                            {isMoneyFlow && (
                                <span
                                    className={cn(
                                        "inline-flex items-center rounded-md px-1.5 py-0.5 border",
                                        linkedAccount
                                            ? "bg-slate-50 text-slate-600 border-slate-200"
                                            : "bg-rose-50 text-rose-600 border-rose-200/70"
                                    )}
                                >
                                    {linkedAccount ? `→ ${linkedAccount.name}` : "Счёт не выбран"}
                                </span>
                            )}

                            {smartshellEnabled && hasSmartShell && (
                                <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-700 font-medium">
                                    SmartShell
                                </span>
                            )}

                            {langameEnabled && hasLangame && (
                                <span className="inline-flex items-center rounded-md bg-slate-900 px-1.5 py-0.5 text-white font-medium">
                                    LANGAME
                                </span>
                            )}

                            {field.is_required && (
                                <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600">
                                    Обязательно
                                </span>
                            )}

                            {field.show_for_employee === false && (
                                <span className="inline-flex items-center rounded-md bg-slate-50 px-1.5 py-0.5 text-slate-400 border border-slate-200">
                                    Скрыто от сотрудника
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 text-slate-400">
                        {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                        ) : (
                            <ChevronDown className="h-4 w-4" />
                        )}
                    </div>
                </button>

                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                    onClick={() => onRemove(index)}
                    title="Убрать поле из отчёта"
                >
                    <Trash2 className="h-4 w-4" />
                </Button>
            </div>

            {/* Expanded Settings Panel */}
            {isExpanded && (
                <div className="border-t border-slate-100 px-4 py-4 sm:px-5 sm:py-5 grid gap-5 md:grid-cols-2">
                    {/* Left: Primary settings */}
                    <div className="space-y-4">
                        <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-slate-600">
                                Название в отчёте <span className="text-slate-400 font-normal">(видит сотрудник)</span>
                            </Label>
                            <Input
                                value={field.custom_label}
                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => onUpdate(index, 'custom_label', e.target.value)}
                                className="h-10 rounded-xl border-slate-200 bg-white text-sm"
                                placeholder="Например: Касса бар"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-slate-600">Тип операции</Label>
                            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 h-10">
                                <button
                                    type="button"
                                    onClick={() => onUpdate(index, 'field_type', 'INCOME')}
                                    className={cn(
                                        "flex items-center justify-center gap-1.5 h-8 text-xs font-medium rounded-lg transition-colors",
                                        field.field_type === 'INCOME'
                                            ? "bg-white text-slate-900"
                                            : "text-slate-500 hover:text-slate-900"
                                    )}
                                >
                                    <Plus className="h-3.5 w-3.5" /> Доход
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onUpdate(index, 'field_type', 'EXPENSE')}
                                    className={cn(
                                        "flex items-center justify-center gap-1.5 h-8 text-xs font-medium rounded-lg transition-colors",
                                        field.field_type === 'EXPENSE' || field.field_type === 'EXPENSE_LIST'
                                            ? "bg-white text-slate-900"
                                            : "text-slate-500 hover:text-slate-900"
                                    )}
                                >
                                    <Minus className="h-3.5 w-3.5" /> Расход
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onUpdate(index, 'field_type', 'OTHER')}
                                    className={cn(
                                        "flex items-center justify-center h-8 text-xs font-medium rounded-lg transition-colors",
                                        field.field_type === 'OTHER' || !field.field_type
                                            ? "bg-white text-slate-900"
                                            : "text-slate-500 hover:text-slate-900"
                                    )}
                                >
                                    Другое
                                </button>
                            </div>
                        </div>

                        {isMoneyFlow && (
                            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                                <Label className="text-xs font-medium text-slate-700">
                                    {field.field_type === 'INCOME' ? "Куда зачислять деньги" : "Откуда списывать деньги"}
                                </Label>
                                <Select
                                    value={field.account_id?.toString()}
                                    onValueChange={(value: string) => onUpdate(index, 'account_id', parseInt(value))}
                                >
                                    <SelectTrigger className="bg-white h-10 rounded-xl border-slate-200 text-sm">
                                        <SelectValue placeholder="Выберите счёт" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-xl border-slate-200">
                                        {accounts.map(acc => (
                                            <SelectItem key={acc.id} value={acc.id.toString()} className="rounded-lg">
                                                {acc.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <p className="text-[11px] text-slate-500 leading-relaxed">
                                    {field.field_type === 'INCOME'
                                        ? "Сумма из поля будет автоматически зачисляться на выбранный счёт."
                                        : "Суммы расходов будут вычитаться с выбранного счёта."}
                                </p>
                            </div>
                        )}

                        {smartshellEnabled && (
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-slate-600">Источник в SmartShell API</Label>
                                <Select
                                    value={field.smartshell_source || 'none'}
                                    onValueChange={(val) => onUpdate(index, 'smartshell_source', val === 'none' ? undefined : val)}
                                >
                                    <SelectTrigger className="h-10 rounded-xl bg-white border-slate-200 text-sm">
                                        <SelectValue placeholder="Ввод вручную" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-xl border-slate-200">
                                        {SMARTSHELL_REPORT_SOURCES.map((src) => (
                                            <SelectItem key={src.value} value={src.value} className="rounded-lg">
                                                {src.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <p className="text-[11px] text-slate-500">
                                    {hasSmartShell
                                        ? "Значение подтягивается автоматически из SmartShell API."
                                        : "Сотрудники заполняют поле вручную при закрытии смены."}
                                </p>
                            </div>
                        )}

                        {langameEnabled && (
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-slate-600">Источник в LANGAME MCP</Label>
                                <Select
                                    value={field.langame_source || 'none'}
                                    onValueChange={(val) => onUpdate(index, 'langame_source', val === 'none' ? undefined : val)}
                                >
                                    <SelectTrigger className="h-10 rounded-xl bg-white border-slate-200 text-sm">
                                        <SelectValue placeholder="Ввод вручную" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-xl border-slate-200">
                                        {LANGAME_REPORT_SOURCES.map((src) => (
                                            <SelectItem key={src.value} value={src.value} className="rounded-lg">
                                                {src.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <p className="text-[11px] text-slate-500">
                                    {hasLangame
                                        ? "Обновляется в активную смену каждые 30 мин и предзагружается при закрытии."
                                        : "Сотрудники заполняют поле вручную при закрытии смены."}
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Right: Visibility & Rules */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 divide-y divide-slate-200/80 h-fit">
                        <div className="flex items-center justify-between gap-3 pb-3.5">
                            <div className="space-y-0.5">
                                <Label className="text-sm font-medium cursor-pointer text-slate-800" htmlFor={`req-${field.id}`}>
                                    Обязательное поле
                                </Label>
                                <p className="text-xs text-slate-500">Нельзя закрыть смену без заполнения</p>
                            </div>
                            <Switch
                                id={`req-${field.id}`}
                                checked={field.is_required}
                                onCheckedChange={(checked) => onUpdate(index, 'is_required', checked)}
                                className="data-[state=checked]:bg-slate-900"
                            />
                        </div>

                        <div className="flex items-center justify-between gap-3 py-3.5">
                            <div className="space-y-0.5">
                                <Label className="text-sm font-medium cursor-pointer text-slate-800" htmlFor={`emp-${field.id}`}>
                                    Видно сотруднику
                                </Label>
                                <p className="text-xs text-slate-500">Показывать в истории его смен</p>
                            </div>
                            <Switch
                                id={`emp-${field.id}`}
                                checked={field.show_for_employee !== false}
                                onCheckedChange={(checked) => onUpdate(index, 'show_for_employee', checked)}
                                className="data-[state=checked]:bg-slate-900"
                            />
                        </div>

                        <div className="flex items-center justify-between gap-3 pt-3.5">
                            <div className="space-y-0.5">
                                <Label className="text-sm font-medium cursor-pointer text-slate-800" htmlFor={`stats-${field.id}`}>
                                    В общую статистику
                                </Label>
                                <p className="text-xs text-slate-500">Учитывать на дашборде и в сводках</p>
                            </div>
                            <Switch
                                id={`stats-${field.id}`}
                                checked={field.show_in_stats}
                                onCheckedChange={(checked) => onUpdate(index, 'show_in_stats', checked)}
                                className="data-[state=checked]:bg-slate-900"
                            />
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

export default function ReportBuilderPage({ params }: { params: Promise<{ clubId: string }> }) {
    const [clubId, setClubId] = useState('')
    const [systemMetrics, setSystemMetrics] = useState<SystemMetric[]>([])
    const [selectedFields, setSelectedFields] = useState<TemplateField[]>([])
    const [savedFieldsSnapshot, setSavedFieldsSnapshot] = useState("[]")
    const [accounts, setAccounts] = useState<Account[]>([])
    const [smartshellEnabled, setSmartshellEnabled] = useState(false)
    const [langameEnabled, setLangameEnabled] = useState(false)
    const [isLoading, setIsLoading] = useState(true)
    const [isSaving, setIsSaving] = useState(false)
    const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
    const [libraryCategory, setLibraryCategory] = useState<'ALL' | 'FINANCE' | 'OPERATIONS' | 'MARKETING'>('ALL')
    const [librarySearch, setLibrarySearch] = useState('')

    const [isCreatingMetric, setIsCreatingMetric] = useState(false)
    const [isCustomMetricFormOpen, setIsCustomMetricFormOpen] = useState(false)
    const [customMetricLabel, setCustomMetricLabel] = useState('')
    const [customMetricType, setCustomMetricType] = useState('MONEY')
    const [customMetricCategory, setCustomMetricCategory] = useState('OPERATIONS')
    const [customMetricDescription, setCustomMetricDescription] = useState('')

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 8,
            },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    )

    useEffect(() => {
        params.then(p => {
            setClubId(p.clubId)
            fetchData(p.clubId)
        })
    }, [params])

    const fetchData = async (id: string) => {
        try {
            const res = await fetch(`/api/clubs/${id}/settings/reports`)
            const data = await res.json()

            if (res.ok && Array.isArray(data.systemMetrics)) {
                setSystemMetrics(data.systemMetrics)
                setAccounts(data.accounts || [])
                setSmartshellEnabled(Boolean(data.smartshellEnabled))
                setLangameEnabled(Boolean(data.langameEnabled))

                if (data.currentTemplate && Array.isArray(data.currentTemplate.schema)) {
                    // Ensure all fields have an id for dnd-kit
                    const schema = data.currentTemplate.schema.map((f: any) => ({
                        ...f,
                        id: f.id || `${f.metric_key}-${Math.random().toString(36).slice(2, 11)}`,
                        field_type: f.field_type === 'EXPENSE_LIST' ? 'EXPENSE' : f.field_type,
                    }))
                    setSelectedFields(schema)
                    setSavedFieldsSnapshot(JSON.stringify(normalizeTemplateFields(schema)))
                } else {
                    // Default fields if no template exists
                    const defaults = data.systemMetrics
                        .filter((m: SystemMetric) => m.is_required)
                        .map((m: SystemMetric) => ({
                            metric_key: m.key,
                            custom_label: m.label,
                            is_required: true,
                            field_type: inferDefaultFieldType(m.key),
                            show_in_stats: true,
                            id: `${m.key}-${Math.random().toString(36).slice(2, 11)}`,
                        }))
                    setSelectedFields(defaults)
                    setSavedFieldsSnapshot(JSON.stringify(normalizeTemplateFields(defaults)))
                }
            }
        } catch (error) {
            console.error(error)
        } finally {
            setIsLoading(false)
        }
    }

    const handleAddField = (metric: SystemMetric) => {
        if (selectedFields.find(f => f.metric_key === metric.key)) return

        const newId = `${metric.key}-${Math.random().toString(36).slice(2, 11)}`
        setSelectedFields([
            ...selectedFields,
            {
                metric_key: metric.key,
                custom_label: metric.label,
                is_required: metric.is_required,
                field_type: inferDefaultFieldType(metric.key),
                show_in_stats: true,
                id: newId,
            },
        ])
        setExpandedIds((prev) => ({ ...prev, [newId]: true }))
        setSaveMessage(null)
    }

    const handleCreateCustomMetric = async () => {
        if (!customMetricLabel.trim()) {
            alert('Введите название метрики')
            return
        }

        setIsCreatingMetric(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/settings/reports/metrics`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    label: customMetricLabel,
                    type: customMetricType,
                    category: customMetricCategory,
                    description: customMetricDescription,
                }),
            })

            const data = await res.json()
            if (!res.ok) {
                alert(data.error || 'Ошибка создания метрики')
                return
            }

            const createdMetric: SystemMetric = data.metric
            setSystemMetrics((prev) =>
                [...prev, createdMetric].sort((a, b) =>
                    a.category.localeCompare(b.category, 'ru') || a.label.localeCompare(b.label, 'ru')
                )
            )
            handleAddField(createdMetric)
            setCustomMetricLabel('')
            setCustomMetricType('MONEY')
            setCustomMetricCategory('OPERATIONS')
            setCustomMetricDescription('')
            setIsCustomMetricFormOpen(false)
        } catch (error) {
            console.error(error)
            alert('Ошибка создания метрики')
        } finally {
            setIsCreatingMetric(false)
        }
    }

    const handleDeleteCustomMetric = async (metric: SystemMetric) => {
        if (!metric.is_custom) return

        if (!confirm(`Удалить метрику "${metric.label}"?`)) {
            return
        }

        try {
            const res = await fetch(`/api/clubs/${clubId}/settings/reports/metrics`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ metricId: metric.id }),
            })

            const data = await res.json()
            if (!res.ok) {
                alert(data.error || 'Ошибка удаления метрики')
                return
            }

            setSystemMetrics((prev) => prev.filter((item) => String(item.id) !== String(metric.id)))
            setSelectedFields((prev) => prev.filter((f) => f.metric_key !== metric.key))
        } catch (error) {
            console.error(error)
            alert('Ошибка удаления метрики')
        }
    }

    const handleRemoveField = (index: number) => {
        const newFields = [...selectedFields]
        const [removed] = newFields.splice(index, 1)
        setSelectedFields(newFields)
        if (removed) {
            setExpandedIds((prev) => {
                const next = { ...prev }
                delete next[removed.id]
                return next
            })
        }
        setSaveMessage(null)
    }

    const handleUpdateField = (index: number, key: keyof TemplateField, value: any) => {
        const newFields = [...selectedFields]
        newFields[index] = { ...newFields[index], [key]: value }
        setSelectedFields(newFields)
        setSaveMessage(null)
    }

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event

        if (over && active.id !== over.id) {
            setSelectedFields((items) => {
                const oldIndex = items.findIndex((item) => item.id === active.id)
                const newIndex = items.findIndex((item) => item.id === over.id)

                return arrayMove(items, oldIndex, newIndex)
            })
            setSaveMessage(null)
        }
    }

    const handleSave = async () => {
        setIsSaving(true)
        setSaveMessage(null)
        try {
            const normalized = normalizeTemplateFields(selectedFields)
            const res = await fetch(`/api/clubs/${clubId}/settings/reports`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ schema: normalized }),
            })

            if (res.ok) {
                setSavedFieldsSnapshot(JSON.stringify(normalized))
                setSaveMessage({ type: 'success', text: 'Шаблон отчёта сохранён — изменения вступили в силу.' })
            } else {
                setSaveMessage({ type: 'error', text: 'Не удалось сохранить шаблон. Попробуйте ещё раз.' })
            }
        } catch (error) {
            console.error(error)
            setSaveMessage({ type: 'error', text: 'Ошибка сети при сохранении.' })
        } finally {
            setIsSaving(false)
        }
    }

    const getMetricInfo = (key: string) => systemMetrics.find(m => m.key === key)

    const hasUnsavedChanges = useMemo(
        () => JSON.stringify(normalizeTemplateFields(selectedFields)) !== savedFieldsSnapshot,
        [selectedFields, savedFieldsSnapshot]
    )

    const allExpanded = selectedFields.length > 0 && selectedFields.every((f) => expandedIds[f.id])

    const toggleExpandAll = () => {
        if (allExpanded) {
            setExpandedIds({})
        } else {
            const next: Record<string, boolean> = {}
            selectedFields.forEach((f) => {
                next[f.id] = true
            })
            setExpandedIds(next)
        }
    }

    const filteredLibraryMetrics = useMemo(() => {
        const q = librarySearch.trim().toLowerCase()
        return systemMetrics.filter((m) => {
            if (libraryCategory !== 'ALL' && m.category !== libraryCategory) return false
            if (!q) return true
            return (
                m.label.toLowerCase().includes(q) ||
                (m.description || '').toLowerCase().includes(q) ||
                m.key.toLowerCase().includes(q)
            )
        })
    }, [systemMetrics, libraryCategory, librarySearch])

    const groupedCategories = useMemo(() => {
        const order = ['FINANCE', 'OPERATIONS', 'MARKETING']
        const extra = Array.from(new Set(filteredLibraryMetrics.map((m) => m.category))).filter(
            (c) => !order.includes(c)
        )
        return [...order, ...extra]
            .map((category) => ({
                category,
                label: CATEGORY_LABELS[category] || category,
                metrics: filteredLibraryMetrics.filter((m) => m.category === category),
            }))
            .filter((g) => g.metrics.length > 0)
    }, [filteredLibraryMetrics])

    if (isLoading) {
        return <PageSkeleton statsCount={0} showFilters={false} />
    }

    return (
        <PageShell maxWidth="6xl" className={hasUnsavedChanges ? "pb-24 md:pb-12" : undefined}>
            <PageHeader
                title="Настройка отчёта"
                description={
                    smartshellEnabled || langameEnabled
                        ? "Конструктор полей для открытия и закрытия смены: порядок, счета и синхронизация"
                        : "Конструктор полей для открытия и закрытия смены: порядок и счета"
                }
            >
                {hasUnsavedChanges && (
                    <Badge variant="outline" className="hidden sm:inline-flex bg-amber-50 text-amber-700 border-amber-200 rounded-lg px-2.5 py-1 text-xs font-medium">
                        Есть изменения
                    </Badge>
                )}
                <Button
                    onClick={handleSave}
                    disabled={isSaving || !hasUnsavedChanges}
                    className="h-10 rounded-xl px-5 bg-slate-900 text-white hover:bg-slate-800 font-medium"
                >
                    {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Сохранить
                </Button>
            </PageHeader>

            {saveMessage && (
                <div
                    className={cn(
                        "mb-6 rounded-xl border px-4 py-3 text-sm font-medium",
                        saveMessage.type === 'success'
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-rose-200 bg-rose-50 text-rose-800"
                    )}
                >
                    {saveMessage.text}
                </div>
            )}

            <div className="grid gap-6 lg:grid-cols-12 items-start">
                {/* Left: Report Structure */}
                <div className="space-y-4 lg:col-span-7">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-bold text-slate-900">
                                Структура отчёта
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Перетаскивайте строки за левый край, нажмите на поле для настройки
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <Badge variant="outline" className="bg-white border-slate-200 text-xs text-slate-600 rounded-lg px-2.5 py-0.5">
                                {selectedFields.length} полей
                            </Badge>
                            {selectedFields.length > 0 && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={toggleExpandAll}
                                    className="h-8 rounded-lg px-2.5 text-xs text-slate-600 hover:bg-slate-100"
                                >
                                    {allExpanded ? "Свернуть все" : "Развернуть все"}
                                </Button>
                            )}
                        </div>
                    </div>

                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleDragEnd}
                    >
                        <SortableContext
                            items={selectedFields.map(f => f.id)}
                            strategy={verticalListSortingStrategy}
                        >
                            <div className="space-y-2.5">
                                {selectedFields.length === 0 ? (
                                    <EmptyState
                                        title="Отчёт пока пуст"
                                        description="Выберите нужные показатели из библиотеки справа, чтобы собрать форму закрытия смены."
                                    />
                                ) : (
                                    selectedFields.map((field, index) => (
                                        <SortableField
                                            key={field.id}
                                            field={field}
                                            index={index}
                                            metric={getMetricInfo(field.metric_key)}
                                            accounts={accounts}
                                            smartshellEnabled={smartshellEnabled}
                                            langameEnabled={langameEnabled}
                                            isExpanded={!!expandedIds[field.id]}
                                            onToggleExpand={() =>
                                                setExpandedIds((prev) => ({
                                                    ...prev,
                                                    [field.id]: !prev[field.id],
                                                }))
                                            }
                                            onUpdate={handleUpdateField}
                                            onRemove={handleRemoveField}
                                        />
                                    ))
                                )}
                            </div>
                        </SortableContext>
                    </DndContext>
                </div>

                {/* Right: Metric Library */}
                <div className="space-y-4 lg:col-span-5 lg:sticky lg:top-6">
                    <div className="flex items-center justify-between gap-2">
                        <div>
                            <h2 className="text-base font-bold text-slate-900">
                                Библиотека метрик
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Нажмите на показатель, чтобы добавить в отчёт
                            </p>
                        </div>
                        <Button
                            type="button"
                            variant={isCustomMetricFormOpen ? "outline" : "default"}
                            size="sm"
                            onClick={() => setIsCustomMetricFormOpen((prev) => !prev)}
                            className={cn(
                                "h-9 rounded-xl px-3.5 text-xs font-medium shrink-0",
                                !isCustomMetricFormOpen && "bg-slate-900 text-white hover:bg-slate-800"
                            )}
                        >
                            <Plus className="mr-1.5 h-3.5 w-3.5" />
                            {isCustomMetricFormOpen ? "Скрыть" : "Своя метрика"}
                        </Button>
                    </div>

                    {isCustomMetricFormOpen && (
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">Новая метрика клуба</h3>
                                <p className="text-xs text-slate-500 mt-0.5">Создастся и сразу добавится в текущий отчёт</p>
                            </div>
                            <div className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="custom-metric-label" className="text-xs font-medium text-slate-600">Название</Label>
                                    <Input
                                        id="custom-metric-label"
                                        value={customMetricLabel}
                                        onChange={(e) => setCustomMetricLabel(e.target.value)}
                                        placeholder="Например: Выручка кальяны"
                                        className="h-10 rounded-xl border-slate-200 text-sm"
                                    />
                                </div>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-medium text-slate-600">Категория</Label>
                                        <Select value={customMetricCategory} onValueChange={setCustomMetricCategory}>
                                            <SelectTrigger className="h-10 rounded-xl border-slate-200 text-sm">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-xl">
                                                <SelectItem value="FINANCE">Финансы</SelectItem>
                                                <SelectItem value="OPERATIONS">Операционка</SelectItem>
                                                <SelectItem value="MARKETING">Маркетинг</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-medium text-slate-600">Тип данных</Label>
                                        <Select value={customMetricType} onValueChange={setCustomMetricType}>
                                            <SelectTrigger className="h-10 rounded-xl border-slate-200 text-sm">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-xl">
                                                <SelectItem value="MONEY">Деньги</SelectItem>
                                                <SelectItem value="NUMBER">Число</SelectItem>
                                                <SelectItem value="TEXT">Текст</SelectItem>
                                                <SelectItem value="BOOLEAN">Да / Нет</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="custom-metric-description" className="text-xs font-medium text-slate-600">Описание</Label>
                                    <Input
                                        id="custom-metric-description"
                                        value={customMetricDescription}
                                        onChange={(e) => setCustomMetricDescription(e.target.value)}
                                        placeholder="Необязательно"
                                        className="h-10 rounded-xl border-slate-200 text-sm"
                                    />
                                </div>
                                <div className="flex gap-2 pt-1">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="flex-1 h-10 rounded-xl border-slate-200 text-sm"
                                        onClick={() => setIsCustomMetricFormOpen(false)}
                                    >
                                        Отмена
                                    </Button>
                                    <Button
                                        type="button"
                                        onClick={handleCreateCustomMetric}
                                        disabled={isCreatingMetric || !customMetricLabel.trim()}
                                        className="flex-1 h-10 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-sm"
                                    >
                                        {isCreatingMetric ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                                        Создать
                                    </Button>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                        <div className="p-4 border-b border-slate-100 space-y-3">
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                <Input
                                    value={librarySearch}
                                    onChange={(e) => setLibrarySearch(e.target.value)}
                                    placeholder="Поиск метрики..."
                                    className="h-9 pl-9 rounded-xl border-slate-200 bg-slate-50/70 text-sm"
                                />
                            </div>
                            <PillTabs
                                items={[
                                    { value: 'ALL', label: 'Все' },
                                    { value: 'FINANCE', label: 'Финансы' },
                                    { value: 'OPERATIONS', label: 'Операционка' },
                                    { value: 'MARKETING', label: 'Маркетинг' },
                                ]}
                                value={libraryCategory}
                                onChange={(v) => setLibraryCategory(v as 'ALL' | 'FINANCE' | 'OPERATIONS' | 'MARKETING')}
                                className="w-full"
                            />
                        </div>

                        <div className="p-4 space-y-5 lg:max-h-[calc(100vh-280px)] lg:overflow-y-auto">
                            {groupedCategories.length === 0 ? (
                                <div className="py-8 text-center text-xs text-slate-400">
                                    Метрики не найдены
                                </div>
                            ) : (
                                groupedCategories.map(({ category, label, metrics }) => (
                                    <div key={category} className="space-y-2">
                                        <h4 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                                            {label}
                                        </h4>
                                        <div className="space-y-1.5">
                                            {metrics.map(metric => {
                                                const isAdded = selectedFields.some(f => f.metric_key === metric.key)
                                                return (
                                                    <div
                                                        key={metric.id}
                                                        className={cn(
                                                            "flex items-center gap-2 rounded-xl border p-3 transition-colors",
                                                            isAdded
                                                                ? "bg-slate-50/70 border-slate-100"
                                                                : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/50"
                                                        )}
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={() => handleAddField(metric)}
                                                            disabled={isAdded}
                                                            className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                                                        >
                                                            <div className="min-w-0 space-y-0.5">
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className={cn("font-medium text-sm truncate", isAdded ? "text-slate-500" : "text-slate-900")}>
                                                                        {metric.label}
                                                                    </span>
                                                                    {metric.is_custom && (
                                                                        <Badge variant="outline" className="h-4 px-1.5 text-[10px] bg-slate-50 border-slate-200 text-slate-500 rounded-md">
                                                                            Своя
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                                {metric.description && (
                                                                    <p className="text-xs text-slate-500 line-clamp-1">{metric.description}</p>
                                                                )}
                                                            </div>
                                                            <div
                                                                className={cn(
                                                                    "h-7 w-7 shrink-0 rounded-lg flex items-center justify-center",
                                                                    isAdded
                                                                        ? "bg-slate-100 text-slate-400"
                                                                        : "bg-slate-100 text-slate-700"
                                                                )}
                                                            >
                                                                {isAdded ? (
                                                                    <Check className="h-3.5 w-3.5" />
                                                                ) : (
                                                                    <Plus className="h-3.5 w-3.5" />
                                                                )}
                                                            </div>
                                                        </button>
                                                        {metric.is_custom && (
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-8 w-8 shrink-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                                                                onClick={() => handleDeleteCustomMetric(metric)}
                                                                title="Удалить метрику"
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                            </Button>
                                                        )}
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {hasUnsavedChanges && (
                <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur md:hidden">
                    <Button
                        onClick={handleSave}
                        disabled={isSaving}
                        className="h-11 w-full rounded-xl bg-slate-900 text-white hover:bg-slate-800 font-medium"
                    >
                        {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Сохранить изменения
                    </Button>
                </div>
            )}
        </PageShell>
    )
}

