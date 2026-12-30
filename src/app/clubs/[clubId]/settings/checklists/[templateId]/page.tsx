"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Loader2, Plus, GripVertical, Save, Trash2, ArrowLeft, ChevronUp, ChevronDown } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { EmptyState, PageHeader, PageShell, PageSkeleton } from "@/components/layout/PageShell"
import { validateChecklistItemPhotoRange } from "@/lib/checklist-photos"

interface ChecklistItemOption {
    label: string
    score: number | string
}

interface ChecklistItem {
    id?: number
    content: string
    description: string
    weight: number | string
    sort_order: number
    is_photo_required?: boolean
    min_photos?: number | string | null
    max_photos?: number | string | null
    related_entity_type?: 'workstations' | null
    target_zone?: string | null
    options?: ChecklistItemOption[]
}

interface ChecklistTemplate {
    id: number
    name: string
    description: string
    items: ChecklistItem[]
    type?: 'shift_handover' | 'manager_audit'
    settings?: any
    created_at: string
}

// Separate component to handle option score input state locally
function OptionScoreInput({ score, onChange }: { score: number | string, onChange: (val: number | string) => void }) {
    const [localScore, setLocalScore] = useState<string | number>(score)

    useEffect(() => {
        setLocalScore(score)
    }, [score])

    return (
        <Input
            type="number"
            value={localScore}
            onChange={(e) => {
                const val = e.target.value
                setLocalScore(val)
                onChange(val)
            }}
            onBlur={() => {
                if (localScore === '' || localScore === '.') {
                    setLocalScore(0)
                    onChange(0)
                }
            }}
            className="h-8 text-sm text-center"
        />
    )
}

function SortableItem({ item, index, totalItems, onUpdate, onRemove, onBulkUpdate, onMove, zones, showValidationErrors }: { item: ChecklistItem, index: number, totalItems: number, onUpdate: (index: number, field: keyof ChecklistItem, value: any) => void, onRemove: (index: number) => void, onBulkUpdate: (index: number, updates: Partial<ChecklistItem>) => void, onMove: (index: number, direction: 'up' | 'down') => void, zones: string[], showValidationErrors: boolean }) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
    } = useSortable({ id: item.id || `temp-${index}` })

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
    }

    // Helper to handle multiple updates
    const handleWorkstationToggle = (checked: boolean) => {
        if (checked) {
            onBulkUpdate(index, {
                related_entity_type: 'workstations',
                weight: 10
            })
        } else {
            onBulkUpdate(index, {
                related_entity_type: null,
                weight: 1,
                target_zone: null
            })
        }
    }

    const [localWeight, setLocalWeight] = useState<string | number>(item.weight)
    
    // Sync local weight when item weight changes from outside (e.g. bulk update)
    useEffect(() => {
        setLocalWeight(item.weight)
    }, [item.weight])

    const photoValidation = showValidationErrors ? validateChecklistItemPhotoRange(item) : null

    return (
        <div ref={setNodeRef} style={style} className="mb-3 overflow-hidden rounded-2xl border border-slate-200 bg-white transition-colors hover:border-slate-300">
            <div className="flex items-start p-5 sm:p-6">
                <div {...attributes} {...listeners} className="mt-1 mr-3.5 text-slate-300 hover:text-slate-600 transition-colors cursor-grab active:cursor-grabbing touch-none hidden md:block">
                    <GripVertical className="h-5 w-5" />
                </div>
                <div className="flex-1 space-y-5 min-w-0">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <Badge variant="outline" className="text-xs font-semibold bg-slate-50 border-slate-200 text-slate-600 rounded-lg px-2.5 py-0.5">
                                Пункт {index + 1}
                            </Badge>
                            
                            {/* Mobile Move Buttons */}
                            <div className="flex items-center gap-1.5 md:hidden">
                                <Button
                                    variant="outline"
                                    size="icon"
                                    className="h-8 w-8 rounded-lg border-slate-200 text-slate-600"
                                    disabled={index === 0}
                                    onClick={() => onMove(index, 'up')}
                                >
                                    <ChevronUp className="h-4 w-4" />
                                </Button>
                                <Button
                                    variant="outline"
                                    size="icon"
                                    className="h-8 w-8 rounded-lg border-slate-200 text-slate-600"
                                    disabled={index === totalItems - 1}
                                    onClick={() => onMove(index, 'down')}
                                >
                                    <ChevronDown className="h-4 w-4" />
                                </Button>
                            </div>
                        </div>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-10 w-10 shrink-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                            onClick={() => onRemove(index)}
                        >
                            <Trash2 className="h-5 w-5" />
                        </Button>
                    </div>
                    <div className="grid gap-3">
                        <Label className="text-sm font-medium ml-1">Что проверить?</Label>
                        <Input
                            placeholder="Напр: Чистота рабочих поверхностей"
                            value={item.content}
                            onChange={e => onUpdate(index, 'content', e.target.value)}
                            className="text-sm h-11 rounded-xl bg-slate-50/50 border-slate-200"
                        />
                    </div>
                    <div className="flex flex-col sm:flex-row gap-6">
                        <div className="flex-1 grid gap-3">
                            <Label className="text-sm font-medium ml-1">Доп. описание (опционально)</Label>
                            <Textarea
                                placeholder="Пояснение для проверяющего"
                                value={item.description}
                                onChange={e => onUpdate(index, 'description', e.target.value)}
                                ref={el => {
                                    if (!el) return
                                    el.style.height = "auto"
                                    el.style.height = `${el.scrollHeight}px`
                                }}
                                onInput={e => {
                                    e.currentTarget.style.height = "auto"
                                    e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`
                                }}
                                className="text-sm resize-none overflow-hidden min-h-[44px] rounded-xl bg-slate-50/50 border-slate-200 p-3 leading-relaxed"
                                rows={1}
                            />
                        </div>
                        <div className="w-full sm:w-32 grid gap-3">
                            <Label className="text-sm font-medium ml-1">Вес (Баллы)</Label>
                            <Input
                                type="number"
                                step="0.1"
                                value={localWeight}
                                onChange={e => {
                                    const val = e.target.value
                                    setLocalWeight(val)
                                    onUpdate(index, 'weight', val)
                                }}
                                onBlur={() => {
                                    // Ensure valid number on blur
                                    if (localWeight === '' || localWeight === '.') {
                                        setLocalWeight(0)
                                        onUpdate(index, 'weight', 0)
                                    }
                                }}
                                className="text-sm text-center h-11 rounded-xl bg-slate-50/50 border-slate-200 font-semibold"
                                disabled={item.related_entity_type === 'workstations' || (item.options && item.options.length > 0)}
                            />
                        </div>
                    </div>
                    <div className="flex flex-col gap-4 pt-4 sm:flex-row sm:flex-wrap sm:items-center">
                        <div className="flex items-center gap-3">
                            <Switch 
                                id={`photo-required-${index}`}
                                checked={item.is_photo_required}
                                onCheckedChange={checked => onBulkUpdate(index, checked
                                    ? {
                                        is_photo_required: true,
                                        min_photos: item.min_photos === '' || item.min_photos === null || item.min_photos === undefined || item.min_photos === 0
                                            ? 1
                                            : item.min_photos
                                    }
                                    : { is_photo_required: false }
                                )}
                                className="data-[state=checked]:bg-slate-900"
                            />
                            <Label htmlFor={`photo-required-${index}`} className="flex items-center gap-1 text-sm font-medium cursor-pointer select-none text-slate-700">
                                Требовать фото
                            </Label>
                        </div>

                        {item.is_photo_required && (
                            <div className="flex flex-wrap items-center gap-2 animate-in fade-in slide-in-from-left-2 ml-2">
                                <Label htmlFor={`min-photos-${index}`} className="text-sm font-medium text-slate-500 whitespace-nowrap">Фото: от</Label>
                                <Input
                                    id={`min-photos-${index}`}
                                    type="number"
                                    inputMode="numeric"
                                    min="1"
                                    placeholder="1"
                                    value={item.min_photos ?? ''}
                                    onChange={e => onUpdate(index, 'min_photos', e.target.value)}
                                    aria-invalid={Boolean(photoValidation?.minError)}
                                    className={`w-16 h-9 rounded-lg text-sm text-center font-medium ${
                                        photoValidation?.minError
                                            ? 'border-rose-500 ring-1 ring-rose-500/30 bg-rose-50/40 text-rose-900 focus-visible:ring-rose-500'
                                            : 'bg-slate-50/50 border-slate-200'
                                    }`}
                                />
                                <Label htmlFor={`max-photos-${index}`} className="text-sm font-medium text-slate-500 whitespace-nowrap">до</Label>
                                <Input
                                    id={`max-photos-${index}`}
                                    type="number"
                                    inputMode="numeric"
                                    min="1"
                                    placeholder="∞"
                                    value={item.max_photos ?? ''}
                                    onChange={e => onUpdate(index, 'max_photos', e.target.value)}
                                    aria-invalid={Boolean(photoValidation?.maxError)}
                                    className={`w-16 h-9 rounded-lg text-sm text-center font-medium ${
                                        photoValidation?.maxError
                                            ? 'border-rose-500 ring-1 ring-rose-500/30 bg-rose-50/40 text-rose-900 focus-visible:ring-rose-500'
                                            : 'bg-slate-50/50 border-slate-200'
                                    }`}
                                />
                                {(photoValidation?.minError || photoValidation?.maxError) && (
                                    <span className="text-xs font-medium text-rose-600">
                                        {photoValidation.minError || photoValidation.maxError}
                                    </span>
                                )}
                            </div>
                        )}
                        
                        <div className="hidden h-6 w-px bg-slate-200 sm:block mx-4" />

                        <div className="flex items-center gap-3">
                            <Switch 
                                id={`workstation-check-${index}`}
                                checked={item.related_entity_type === 'workstations'}
                                onCheckedChange={(checked) => handleWorkstationToggle(checked)}
                                className="data-[state=checked]:bg-slate-900"
                            />
                            <Label htmlFor={`workstation-check-${index}`} className="flex items-center gap-1 text-sm font-medium cursor-pointer select-none text-slate-700">
                                Проверять рабочие места
                            </Label>
                        </div>

                        {item.related_entity_type === 'workstations' && (
                            <div className="flex items-center gap-3 animate-in fade-in slide-in-from-left-2 w-full sm:w-auto ml-2">
                                <Label className="text-sm font-medium text-slate-500 whitespace-nowrap">Зона:</Label>
                                <Select 
                                    value={item.target_zone || 'all'} 
                                    onValueChange={(val) => onUpdate(index, 'target_zone', val === 'all' ? null : val)}
                                >
                                    <SelectTrigger className="h-9 flex-1 sm:w-[160px] rounded-lg bg-slate-50/50 border-slate-200 text-sm font-medium">
                                        <SelectValue placeholder="Все зоны" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-xl border-slate-200">
                                        <SelectItem value="all">Все зоны</SelectItem>
                                        {zones.map(zone => (
                                            <SelectItem key={zone} value={zone}>{zone}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}
                    </div>

                    {/* Options Section - Hide if workstation check is enabled */}
                    {!item.related_entity_type && (
                            <div className="mt-6 border-t border-slate-100 pt-6">
                            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <Label className="text-sm font-medium text-slate-700">Варианты замечаний <span className="text-slate-400 font-normal">(Опционально)</span></Label>
                                <Button 
                                    variant="secondary" 
                                    size="sm" 
                                    className="h-9 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium px-4 w-fit"
                                    onClick={() => {
                                        const currentOptions = item.options || []
                                        onUpdate(index, 'options', [...currentOptions, { label: '', score: 0 }])
                                    }}
                                >
                                    <Plus className="h-4 w-4 mr-1.5" /> Добавить вариант
                                </Button>
                            </div>
                            
                            {item.options && item.options.length > 0 && (
                                <div className="space-y-3">
                                    {item.options.map((option, optIndex) => (
                                        <div key={optIndex} className="flex gap-3">
                                            <Input
                                                placeholder="Текст замечания (напр. Грязно)"
                                                value={option.label}
                                                onChange={(e) => {
                                                    const newOptions = [...(item.options || [])]
                                                    newOptions[optIndex] = { ...newOptions[optIndex], label: e.target.value }
                                                    onUpdate(index, 'options', newOptions)
                                                }}
                                                className="h-11 flex-1 rounded-xl text-sm bg-slate-50/50 border-slate-200"
                                            />
                                            <div className="flex items-center gap-2">
                                                <div className="w-20 sm:w-24">
                                                    <OptionScoreInput
                                                        score={option.score}
                                                        onChange={(val) => {
                                                            const newOptions = [...(item.options || [])]
                                                            newOptions[optIndex] = { ...newOptions[optIndex], score: val }
                                                            
                                                            // Calculate max score from ALL options (including the one just updated)
                                                            // Parse everything to numbers for calculation
                                                            const currentParsedScore = (typeof val === 'string' ? parseFloat(val) : val) || 0
                                                            let maxWeight = currentParsedScore
                                                            
                                                            newOptions.forEach((opt, idx) => {
                                                                if (idx === optIndex) return // Already handled
                                                                const s = typeof opt.score === 'string' ? (parseFloat(opt.score) || 0) : opt.score
                                                                if (s > maxWeight) maxWeight = s
                                                            })
                                                            
                                                            // Only update weight if it's less than the max option score
                                                            const currentWeight = typeof item.weight === 'string' ? (parseFloat(item.weight) || 0) : item.weight
                                                            
                                                            if (currentWeight < maxWeight) {
                                                                onBulkUpdate(index, {
                                                                    options: newOptions,
                                                                    weight: maxWeight
                                                                })
                                                            } else {
                                                                onUpdate(index, 'options', newOptions)
                                                            }
                                                        }}
                                                    />
                                                </div>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-11 w-11 shrink-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                                                    onClick={() => {
                                                        const newOptions = [...(item.options || [])]
                                                        newOptions.splice(optIndex, 1)
                                                        onUpdate(index, 'options', newOptions)
                                                    }}
                                                >
                                                    <Trash2 className="h-5 w-5" />
                                                </Button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                            {(!item.options || item.options.length === 0) && (
                                <div className="text-sm text-slate-500 italic bg-slate-50/50 rounded-xl border border-slate-100 p-4 text-center">
                                    Нет вариантов. Будет использована стандартная оценка.
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}

export default function ChecklistTemplatePage({ params }: { params: Promise<{ clubId: string; templateId: string }> }) {
    const router = useRouter()
    const [clubId, setClubId] = useState('')
    const [templateId, setTemplateId] = useState('')
    const [currentTemplate, setCurrentTemplate] = useState<Partial<ChecklistTemplate>>({
        name: '',
        description: '',
        items: [],
        type: 'manager_audit',
        settings: {}
    })
    const [isLoading, setIsLoading] = useState(true)
    const [isSaving, setIsSaving] = useState(false)
    const [showValidationErrors, setShowValidationErrors] = useState(false)
    const [zones, setZones] = useState<string[]>([])

    const sensors = useSensors(
        useSensor(PointerSensor),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    )

    useEffect(() => {
        params.then(p => {
            setClubId(p.clubId)
            setTemplateId(p.templateId)
            fetchZones(p.clubId)
            if (p.templateId === 'new') {
                setIsLoading(false)
            } else {
                fetchTemplate(p.clubId, p.templateId)
            }
        })
    }, [params])

    const fetchZones = async (id: string) => {
        try {
            const res = await fetch(`/api/clubs/${id}/workstations`)
            if (res.ok) {
                const data = await res.json()
                const uniqueZones = Array.from(new Set(data.map((w: any) => w.zone))).filter(Boolean) as string[]
                setZones(uniqueZones)
            }
        } catch (e) {
            console.error('Failed to fetch zones', e)
        }
    }

    const fetchTemplate = async (cId: string, tId: string) => {
        try {
            const res = await fetch(`/api/clubs/${cId}/evaluations/templates/${tId}`)
            const data = await res.json()
            if (res.ok) {
                // Ensure items are sorted by sort_order
                data.items = (data.items || [])
                    .sort((a: ChecklistItem, b: ChecklistItem) => a.sort_order - b.sort_order)
                    .map((item: ChecklistItem) => ({
                        ...item,
                        min_photos: item.is_photo_required
                            ? (item.min_photos && Number(item.min_photos) > 0 ? item.min_photos : 1)
                            : (item.min_photos ?? 0),
                        max_photos: item.max_photos ?? '',
                    }))
                setCurrentTemplate(data)
            }
        } catch (error) {
            console.error(error)
        } finally {
            setIsLoading(false)
        }
    }

    const handleAddItem = () => {
        const newItem: ChecklistItem = {
            id: undefined, // New items have no ID yet
            content: '',
            description: '',
            weight: 5.0,
            sort_order: (currentTemplate.items?.length || 0),
            is_photo_required: false,
            min_photos: 0,
            max_photos: '',
            related_entity_type: null,
            target_zone: null
        }
        setCurrentTemplate({
            ...currentTemplate,
            items: [...(currentTemplate.items || []), newItem]
        })
    }

    const handleUpdateItem = (index: number, field: keyof ChecklistItem, value: any) => {
        const newItems = [...(currentTemplate.items || [])]
        newItems[index] = { ...newItems[index], [field]: value }
        
        // Safety check: if updating weight, ensure it's not less than any option score
        if (field === 'weight') {
            const maxOptionScore = newItems[index].options?.reduce((max, opt) => {
                const s = typeof opt.score === 'string' ? (parseFloat(opt.score) || 0) : opt.score
                return Math.max(max, s)
            }, 0) || 0
            
            const numericValue = typeof value === 'string' ? (parseFloat(value) || 0) : value
            if (numericValue < maxOptionScore) {
                // Don't allow lowering weight below max option
                // Or we could auto-lower options? Better to just clamp weight.
                // For simplicity in this UI, we'll allow it but maybe show warning?
                // Actually, let's enforce it.
                if (numericValue < maxOptionScore) {
                    // Force value to be at least maxOptionScore
                    // But this might be annoying if user wants to lower everything.
                    // Let's just trust the user or the auto-update logic in the input.
                }
            }
        }

        setCurrentTemplate(prev => ({ ...prev, items: newItems }))
    }

    // New handler for bulk updates
    const handleBulkUpdateItem = (index: number, updates: Partial<ChecklistItem>) => {
        setCurrentTemplate(prev => {
            const newItems = [...(prev.items || [])]
            newItems[index] = { ...newItems[index], ...updates }
            return { ...prev, items: newItems }
        })
    }

    // Handler for moving items up or down
    const handleMoveItem = (index: number, direction: 'up' | 'down') => {
        const items = [...(currentTemplate.items || [])]
        if (direction === 'up' && index > 0) {
            // Swap with previous item
            [items[index], items[index - 1]] = [items[index - 1], items[index]]
        } else if (direction === 'down' && index < items.length - 1) {
            // Swap with next item
            [items[index], items[index + 1]] = [items[index + 1], items[index]]
        } else {
            return // No move possible
        }
        
        // Update sort_order for all items
        const reorderedItems = items.map((item, idx) => ({
            ...item,
            sort_order: idx
        }))

        setCurrentTemplate({
            ...currentTemplate,
            items: reorderedItems
        })
    }

    const handleRemoveItem = (index: number) => {
        const newItems = [...(currentTemplate.items || [])]
        newItems.splice(index, 1)
        setCurrentTemplate({ ...currentTemplate, items: newItems })
    }

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event

        if (active.id !== over?.id) {
            const oldIndex = currentTemplate.items!.findIndex((item, idx) => (item.id || `temp-${idx}`) === active.id)
            const newIndex = currentTemplate.items!.findIndex((item, idx) => (item.id || `temp-${idx}`) === over!.id)
            
            const newItems = arrayMove(currentTemplate.items!, oldIndex, newIndex)
            
            // Update sort_order for all items
            const reorderedItems = newItems.map((item, idx) => ({
                ...item,
                sort_order: idx
            }))

            setCurrentTemplate({
                ...currentTemplate,
                items: reorderedItems
            })
        }
    }

    const handleSave = async () => {
        if (!currentTemplate.name) return alert('Введите название чеклиста')

        const items = currentTemplate.items || []
        const validations = items.map(item => validateChecklistItemPhotoRange(item))
        const firstInvalidIdx = validations.findIndex(v => v.minError || v.maxError)
        if (firstInvalidIdx !== -1) {
            setShowValidationErrors(true)
            const invalidFieldId = validations[firstInvalidIdx].minError
                ? `min-photos-${firstInvalidIdx}`
                : `max-photos-${firstInvalidIdx}`
            requestAnimationFrame(() => {
                const el = document.getElementById(invalidFieldId)
                el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                el?.focus()
            })
            return
        }

        // Ensure all weights, scores, and photo limits are normalized numbers before saving
        const templateToSave = {
            ...currentTemplate,
            items: items.map((item, idx) => ({
                ...item,
                weight: typeof item.weight === 'string' ? (parseFloat(item.weight) || 0) : item.weight,
                min_photos: validations[idx].minPhotos,
                max_photos: validations[idx].maxPhotos,
                options: item.options?.map(opt => ({
                    ...opt,
                    score: typeof opt.score === 'string' ? (parseFloat(opt.score) || 0) : opt.score
                }))
            }))
        }

        setIsSaving(true)
        try {
            let res
            if (templateId !== 'new') {
                // Update existing
                res = await fetch(`/api/clubs/${clubId}/evaluations/templates/${templateId}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(templateToSave),
                })
            } else {
                // Create new
                res = await fetch(`/api/clubs/${clubId}/evaluations/templates`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(templateToSave),
                })
            }

            if (res.ok) {
                router.push(`/clubs/${clubId}/settings/checklists`)
                router.refresh()
            } else {
                const err = await res.json().catch(() => null)
                alert(err?.error || 'Ошибка сохранения')
            }
        } catch (error) {
            console.error(error)
            alert('Ошибка сервера')
        } finally {
            setIsSaving(false)
        }
    }

    if (isLoading) {
        return <PageSkeleton variant="detail" />
    }

    return (
        <PageShell maxWidth="6xl" className="pb-24 md:pb-12">
            <PageHeader
                title={templateId === 'new' ? 'Создание чеклиста' : 'Редактирование чеклиста'}
                description="Настройка структуры, пунктов и правил проверки"
            >
                <Button
                    type="button"
                    variant="outline"
                    onClick={() => router.push(`/clubs/${clubId}/settings/checklists`)}
                    className="h-10 rounded-xl px-4 border-slate-200 bg-white font-medium"
                >
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Назад
                </Button>
                <Button
                    type="button"
                    onClick={handleSave}
                    disabled={isSaving}
                    className="h-10 rounded-xl px-5 bg-slate-900 text-white hover:bg-slate-800 font-medium"
                >
                    {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Сохранить
                </Button>
            </PageHeader>

            <div className="space-y-6">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
                    <div>
                        <h2 className="text-base font-bold text-slate-900">Основная информация</h2>
                        <p className="text-xs text-slate-500 mt-0.5">Название, тип проверки и правила прохождения</p>
                    </div>

                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-slate-600">Название чеклиста</Label>
                                <Input
                                    placeholder="Напр: Утренняя проверка"
                                    value={currentTemplate.name}
                                    onChange={e => setCurrentTemplate({ ...currentTemplate, name: e.target.value })}
                                    className="h-10 rounded-xl border-slate-200 bg-white text-sm"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-xs font-medium text-slate-600">Тип чеклиста</Label>
                                <Select
                                    value={currentTemplate.type || 'manager_audit'}
                                    onValueChange={(val: any) => setCurrentTemplate({ ...currentTemplate, type: val })}
                                >
                                    <SelectTrigger className="h-10 rounded-xl border-slate-200 bg-white text-sm">
                                        <SelectValue placeholder="Выберите тип" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-xl border-slate-200">
                                        <SelectItem value="manager_audit">Аудит (Управляющий)</SelectItem>
                                        <SelectItem value="shift_handover">Приёмка смены (Сотрудник)</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label className="text-xs font-medium text-slate-600">Описание</Label>
                            <Input
                                placeholder="Для чего этот чеклист"
                                value={currentTemplate.description}
                                onChange={e => setCurrentTemplate({ ...currentTemplate, description: e.target.value })}
                                className="h-10 rounded-xl border-slate-200 bg-white text-sm"
                            />
                        </div>

                        {currentTemplate.type === 'shift_handover' && (
                            <div className="space-y-3 pt-4 border-t border-slate-100">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Настройки приёмки</h3>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    <div className="flex flex-col justify-between gap-3 rounded-xl bg-slate-50/70 border border-slate-200 p-4">
                                        <div className="space-y-0.5">
                                            <Label className="text-sm font-medium text-slate-800">Кого проверяем</Label>
                                            <p className="text-xs text-slate-500 leading-relaxed">
                                                Смену/сотрудника при открытии или себя при закрытии
                                            </p>
                                        </div>
                                        <Select
                                            value={currentTemplate.settings?.target_mode === 'SELF' ? 'SELF' : 'SHIFT'}
                                            onValueChange={(val) => setCurrentTemplate({
                                                ...currentTemplate,
                                                settings: { ...currentTemplate.settings, target_mode: val }
                                            })}
                                        >
                                            <SelectTrigger className="h-10 rounded-xl bg-white border-slate-200 text-sm">
                                                <SelectValue placeholder="Выберите режим" />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-xl border-slate-200">
                                                <SelectItem value="SHIFT">Выбирать смену / сотрудника</SelectItem>
                                                <SelectItem value="SELF">Проверка себя</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50/70 border border-slate-200 p-4">
                                        <div className="space-y-0.5">
                                            <Label className="text-sm font-medium text-slate-800 cursor-pointer" htmlFor="block-open">Блокировать открытие смены</Label>
                                            <p className="text-xs text-slate-500 leading-relaxed">
                                                Нельзя начать смену без прохождения
                                            </p>
                                        </div>
                                        <Switch
                                            id="block-open"
                                            className="data-[state=checked]:bg-slate-900 shrink-0"
                                            checked={currentTemplate.settings?.block_shift_open}
                                            onCheckedChange={checked => setCurrentTemplate({
                                                ...currentTemplate,
                                                settings: { ...currentTemplate.settings, block_shift_open: checked }
                                            })}
                                        />
                                    </div>
                                    <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50/70 border border-slate-200 p-4">
                                        <div className="space-y-0.5">
                                            <Label className="text-sm font-medium text-slate-800 cursor-pointer" htmlFor="block-close">Блокировать закрытие смены</Label>
                                            <p className="text-xs text-slate-500 leading-relaxed">
                                                Нельзя завершить смену без прохождения
                                            </p>
                                        </div>
                                        <Switch
                                            id="block-close"
                                            className="data-[state=checked]:bg-slate-900 shrink-0"
                                            checked={currentTemplate.settings?.block_shift_close}
                                            onCheckedChange={checked => setCurrentTemplate({
                                                ...currentTemplate,
                                                settings: { ...currentTemplate.settings, block_shift_close: checked }
                                            })}
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

                        {(!currentTemplate.type || currentTemplate.type === 'manager_audit') && (
                            <div className="space-y-3 pt-4 border-t border-slate-100">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Настройки аудита</h3>
                                <div className="flex items-center justify-between gap-4 rounded-xl bg-slate-50/70 border border-slate-200 p-4">
                                    <div className="space-y-0.5">
                                        <Label className="text-sm font-medium text-slate-800 cursor-pointer" htmlFor="affects-kpi">Влияет на KPI</Label>
                                        <p className="text-xs text-slate-500 leading-relaxed">
                                            Учитывать результаты проверки в расчёте премии
                                        </p>
                                    </div>
                                    <Switch
                                        id="affects-kpi"
                                        className="data-[state=checked]:bg-slate-900 shrink-0"
                                        checked={currentTemplate.settings?.affects_kpi}
                                        onCheckedChange={checked => setCurrentTemplate({
                                            ...currentTemplate,
                                            settings: { ...currentTemplate.settings, affects_kpi: checked }
                                        })}
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                <div className="space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h2 className="text-base font-bold text-slate-900">
                                Пункты проверки ({currentTemplate.items?.length || 0})
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5">Перетаскивайте карточки, чтобы менять порядок пунктов</p>
                        </div>
                        <Button
                            type="button"
                            className="h-10 rounded-xl px-5 bg-slate-900 text-white hover:bg-slate-800 font-medium w-full sm:w-auto"
                            onClick={handleAddItem}
                        >
                            <Plus className="mr-2 h-4 w-4" /> Добавить пункт
                        </Button>
                    </div>

                    {currentTemplate.items?.length === 0 && (
                        <EmptyState
                            title="В чеклисте пока нет пунктов"
                            description="Добавьте первый пункт проверки, чтобы собрать шаблон."
                            action={
                                <Button
                                    type="button"
                                    onClick={handleAddItem}
                                    className="h-10 rounded-xl px-5 bg-slate-900 text-white hover:bg-slate-800 font-medium"
                                >
                                    <Plus className="mr-2 h-4 w-4" /> Добавить пункт
                                </Button>
                            }
                        />
                    )}

                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleDragEnd}
                    >
                        <SortableContext
                            items={currentTemplate.items?.map((item, idx) => item.id || `temp-${idx}`) || []}
                            strategy={verticalListSortingStrategy}
                        >
                            {currentTemplate.items?.map((item, index) => (
                                <SortableItem
                                    key={item.id || `temp-${index}`}
                                    item={item}
                                    index={index}
                                    onUpdate={handleUpdateItem}
                                    onRemove={handleRemoveItem}
                                    onBulkUpdate={handleBulkUpdateItem}
                                    onMove={handleMoveItem}
                                    totalItems={currentTemplate.items?.length || 0}
                                    zones={zones}
                                    showValidationErrors={showValidationErrors}
                                />
                            ))}
                        </SortableContext>
                    </DndContext>
                </div>
            </div>

            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur md:hidden">
                <div className="flex gap-2">
                    <Button variant="outline" className="h-11 flex-1 rounded-xl border-slate-200 font-medium" onClick={handleAddItem}>
                        <Plus className="mr-2 h-4 w-4" />
                        Добавить пункт
                    </Button>
                    <Button onClick={handleSave} disabled={isSaving} className="h-11 px-5 bg-slate-900 text-white hover:bg-slate-800 rounded-xl font-medium">
                        {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Сохранить
                    </Button>
                </div>
            </div>
        </PageShell>
    )
}
