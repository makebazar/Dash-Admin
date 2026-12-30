"use client"

import { useState, useEffect } from "react"
import { CheckCircle2, ArrowRight, Camera, Upload, Trash2, ExternalLink, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { useParams } from "next/navigation"
import { optimizeFileBeforeUpload } from "@/lib/utils"
import { formatPhotoRequirementLabel, isPhotoCountSatisfied } from "@/lib/checklist-photos"

interface ShiftOpeningWizardProps {
    isOpen: boolean
    onClose: () => void
    onComplete: (
        responses: Record<number, { score: number, comment: string, photo_urls?: string[], selected_workstations?: string[] }>,
        targetShiftId?: string,
        targetUserId?: string | null
    ) => void
    checklistTemplate: any
    targetMode?: "SHIFT" | "SELF"
    fullscreen?: boolean
}

interface ChecklistOption {
    label: string
    score: number
}

export function ShiftOpeningWizard({
    isOpen,
    onClose,
    onComplete,
    checklistTemplate,
    targetMode: targetModeProp,
    fullscreen = false,
}: ShiftOpeningWizardProps) {
    const params = useParams()
    const clubId = params.clubId as string
    const targetMode = targetModeProp || (checklistTemplate?.settings?.target_mode === "SELF" ? "SELF" : "SHIFT")
    
    const [checklistResponses, setChecklistResponses] = useState<Record<number, { score: number, comment: string, photo_urls: string[], selected_workstations?: string[], is_issue_reported?: boolean }>>({})
    const [uploadingState, setUploadingState] = useState<Record<number, boolean>>({})
    
    // Workstations state
    const [workstations, setWorkstations] = useState<any[]>([])
    const [isLoadingWorkstations, setIsLoadingWorkstations] = useState(false)

    // Wizard step state
    const [currentStep, setCurrentStep] = useState(-1) // Start at -1 for Shift Selection Step
    const totalSteps = checklistTemplate?.items?.length || 0

    // iOS Scroll Lock
    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden'
            document.body.style.position = 'fixed'
            document.body.style.width = '100%'
            document.body.style.height = '100%'
        } else {
            document.body.style.overflow = ''
            document.body.style.position = ''
            document.body.style.width = ''
            document.body.style.height = ''
        }
        return () => {
            document.body.style.overflow = ''
            document.body.style.position = ''
            document.body.style.width = ''
            document.body.style.height = ''
        }
    }, [isOpen])

    // Shift Selection State
    const [shifts, setShifts] = useState<any[]>([])
    const [selectedShiftId, setSelectedShiftId] = useState<string | null>(null)
    const [isLoadingShifts, setIsLoadingShifts] = useState(true)

    useEffect(() => {
        if (!isOpen) return

        setCurrentStep(targetMode === "SELF" ? 0 : -1)

        if (targetMode === "SHIFT") {
            const fetchShifts = async () => {
                try {
                    const res = await fetch(`/api/clubs/${clubId}/shifts/recent`)
                    if (res.ok) {
                        const data = await res.json()
                        setShifts(data.shifts || [])
                        
                        const activeShift = data.shifts.find((s: any) => s.status === 'ACTIVE')
                        const lastClosedShift = data.shifts.find((s: any) => s.status === 'CLOSED')
                        
                        if (activeShift) {
                            setSelectedShiftId(activeShift.id)
                        } else if (lastClosedShift) {
                            setSelectedShiftId(lastClosedShift.id)
                        }
                    }
                } catch (e) {
                    console.error("Failed to fetch shifts", e)
                } finally {
                    setIsLoadingShifts(false)
                }
            }

            setIsLoadingShifts(true)
            fetchShifts()
        } else {
            setIsLoadingShifts(false)
            setSelectedShiftId(null)
            setShifts([])
        }

        // Fetch workstations if any item needs them
        const needsWorkstations = checklistTemplate?.items?.some((item: any) => item.related_entity_type === 'workstations')
        if (needsWorkstations) {
            const fetchWorkstations = async () => {
                setIsLoadingWorkstations(true)
                try {
                    const res = await fetch(`/api/clubs/${clubId}/workstations`)
                    if (res.ok) {
                        const data = await res.json()
                        setWorkstations(data)
                    }
                } catch (error) {
                    console.error('Failed to fetch workstations:', error)
                } finally {
                    setIsLoadingWorkstations(false)
                }
            }
            fetchWorkstations()
        }

        if (checklistTemplate?.items) {
            const initial: Record<number, { score: number, comment: string, photo_urls: string[], selected_workstations?: string[] }> = {}
            checklistTemplate.items.forEach((item: any) => {
                initial[item.id] = { score: -1, comment: '', photo_urls: [], selected_workstations: [] }
            })
            setChecklistResponses(initial)
        }
    }, [checklistTemplate, clubId, isOpen, targetMode])

    const fetchWorkstations = async () => {
        setIsLoadingWorkstations(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/workstations`)
            if (res.ok) {
                const data = await res.json()
                setWorkstations(data)
            }
        } catch (error) {
            console.error('Failed to fetch workstations', error)
        } finally {
            setIsLoadingWorkstations(false)
        }
    }

    const handleChecklistChange = (itemId: number, score: number) => {
        setChecklistResponses(prev => ({
            ...prev,
            [itemId]: { ...prev[itemId], score }
        }))
    }

    const toggleWorkstationSelection = (itemId: number, workstationName: string) => {
        setChecklistResponses(prev => {
            const currentSelected = prev[itemId]?.selected_workstations || []
            const isSelected = currentSelected.includes(workstationName)
            
            let newSelected
            if (isSelected) {
                newSelected = currentSelected.filter(name => name !== workstationName)
            } else {
                newSelected = [...currentSelected, workstationName]
            }
            
            // Auto-set score to 0 (No/Issues) if workstations are selected, or reset if cleared
            // If user manually set score, we might want to respect it, but generally:
            // Workstations selected -> There are issues -> Score 0
            // No workstations selected -> Maybe clean? -> Let user decide or keep current
            
            // Logic: Calculate score based on number of issues
            // Assume max score is 10 (or weight if provided, but typically 10 for workstations)
            const maxScore = 10
            
            // Calculate penalty per issue
            // We need to know total workstations in this zone
            const targetZone = checklistTemplate?.items?.find((i: any) => i.id === itemId)?.target_zone
            const totalWorkstations = workstations.filter(w => !targetZone || targetZone === 'all' || w.zone === targetZone).length
            
            const penaltyPerIssue = totalWorkstations > 0 ? (maxScore / totalWorkstations) : 0
            
            let newScore
            if (newSelected.length > 0) {
                const rawScore = maxScore - (newSelected.length * penaltyPerIssue)
                // Round to 1 decimal place
                newScore = Math.max(0, Math.round(rawScore * 10) / 10)
            } else {
                // If no issues selected, but "is_issue_reported" is true, user might be in process of selecting.
                // If they cleared all selections, maybe they want to go back to perfect?
                // But we stay in "issue reported" mode until they explicitly click "Perfect".
                // So if no workstations selected, score is 10 (technically perfect), but state is still "issue reported".
                newScore = maxScore
            }
            
            // If the user explicitly clicked "Perfect", score would be set to weight/10 elsewhere.
            // Here we are inside toggleWorkstationSelection, so we are definitely in "issue" mode.

            // Auto-generate comment
            const newComment = newSelected.length > 0 
                ? `Проблемы: ${newSelected.join(', ')}` 
                : '' // Clear auto-comment if no workstations selected

            return {
                ...prev,
                [itemId]: { 
                    ...prev[itemId], 
                    selected_workstations: newSelected,
                    score: newScore,
                    comment: newComment
                }
            }
        })
    }

    const handlePhotoUpload = async (itemId: number, e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files
        if (!files || files.length === 0) return

        const targetItem = checklistTemplate?.items?.find((it: any) => it.id === itemId)
        const existingCount = checklistResponses[itemId]?.photo_urls?.length || 0
        const { maxAllowed } = targetItem ? isPhotoCountSatisfied(existingCount, targetItem) : { maxAllowed: null }

        let filesToUpload = Array.from(files)
        if (maxAllowed !== null) {
            const remaining = maxAllowed - existingCount
            if (remaining <= 0) {
                alert(`Для этого пункта можно загрузить не более ${maxAllowed} фото`)
                e.target.value = ''
                return
            }
            if (filesToUpload.length > remaining) {
                alert(`Можно загрузить ещё не более ${remaining} фото (максимум ${maxAllowed})`)
                filesToUpload = filesToUpload.slice(0, remaining)
            }
        }

        setUploadingState(prev => ({ ...prev, [itemId]: true }))
        
        try {
            const uploadPromises = filesToUpload.map(async (file) => {
                const optimizedFile = await optimizeFileBeforeUpload(file)
                const formData = new FormData()
                formData.append('file', optimizedFile)

                const res = await fetch('/api/upload', {
                    method: 'POST',
                    body: formData
                })
                
                if (!res.ok) throw new Error('Upload failed')
                const data = await res.json()
                return data.url
            })

            const urls = await Promise.all(uploadPromises)

            setChecklistResponses(prev => ({
                ...prev,
                [itemId]: { 
                    ...prev[itemId], 
                    photo_urls: [...(prev[itemId]?.photo_urls || []), ...urls]
                }
            }))

        } catch (error) {
            console.error('Failed to upload file:', error)
            alert('Не удалось загрузить фото')
        } finally {
            setUploadingState(prev => ({ ...prev, [itemId]: false }))
            e.target.value = ''
        }
    }

    const removePhoto = (itemId: number, urlToRemove: string) => {
        setChecklistResponses(prev => ({
            ...prev,
            [itemId]: { 
                ...prev[itemId], 
                photo_urls: prev[itemId].photo_urls.filter(url => url !== urlToRemove)
            }
        }))
    }

    const handleNext = () => {
        // Shift Selection Step Validation
        if (currentStep === -1) {
            if (!selectedShiftId) {
                alert('Пожалуйста, выберите смену для приемки')
                return
            }
            setCurrentStep(0)
            return
        }

        // Validate current step
        const currentItem = checklistTemplate.items[currentStep]
        const response = checklistResponses[currentItem.id]

        if (!response || (response.score === -1 && !response.is_issue_reported)) {
            alert('Пожалуйста, выберите "Все отлично" или "Есть замечания"')
            return
        }

        if (response.is_issue_reported) {
            if (response.score === -1) {
                if (currentItem.related_entity_type === 'workstations') {
                    alert('Пожалуйста, выберите проблемные рабочие места')
                    return
                }
                if (currentItem.options && currentItem.options.length > 0) {
                    alert('Пожалуйста, уточните проблему, выбрав один из вариантов')
                    return
                }
            }

            if (!response.comment && (!response.selected_workstations || response.selected_workstations.length === 0)) {
                alert('При наличии замечаний обязательно укажите комментарий или выберите вариант проблемы!')
                return
            }
        }

        if (currentItem.is_photo_required) {
            const uploadedCount = response.photo_urls?.length || 0
            const photoCheck = isPhotoCountSatisfied(uploadedCount, currentItem)
            if (!photoCheck.ok) {
                if (photoCheck.reason === 'too_many' && photoCheck.maxAllowed !== null) {
                    alert(`Для этого пункта можно загрузить не более ${photoCheck.maxAllowed} фото (загружено: ${uploadedCount})`)
                } else if (photoCheck.maxAllowed !== null && photoCheck.maxAllowed > photoCheck.minRequired) {
                    alert(`Для этого пункта необходимо загрузить от ${photoCheck.minRequired} до ${photoCheck.maxAllowed} фото (загружено: ${uploadedCount})`)
                } else {
                    alert(`Для этого пункта необходимо загрузить минимум ${photoCheck.minRequired} фото (загружено: ${uploadedCount})`)
                }
                return
            }
        }

        if (currentStep < totalSteps - 1) {
            setCurrentStep(prev => prev + 1)
        } else {
            handleComplete()
        }
    }

    const handleBack = () => {
        if (currentStep > -1) {
            setCurrentStep(prev => prev - 1)
        }
    }

    const handleComplete = () => {
        if (targetMode === "SELF") {
            onComplete(checklistResponses)
            return
        }

        const selectedShift = shifts.find(s => s.id === selectedShiftId)
        const selectedUserId = selectedShift?.user_id || null
        onComplete(checklistResponses, selectedShiftId || undefined, selectedUserId)
    }

    const currentItem = checklistTemplate?.items?.[currentStep]
    const progress = ((currentStep + 1) / totalSteps) * 100

    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className={fullscreen
                ? "w-full h-full max-w-none m-0 rounded-none bg-slate-950 border-slate-800 text-primary-foreground overflow-hidden flex flex-col p-0 z-[10001]"
                : "w-full h-full max-w-none m-0 rounded-none sm:rounded-lg sm:max-w-2xl sm:h-auto sm:max-h-[90vh] bg-slate-950 border-slate-800 text-primary-foreground overflow-hidden flex flex-col p-0 z-[10001]"
            }>
                
                {/* Header with Progress */}
                <div className="p-4 border-b border-slate-800 bg-primary/50 pr-12">
                    <div className="flex items-center justify-between mb-2">
                        <DialogTitle className="text-lg">
                            {currentStep === -1 ? 'Выбор смены' : 'Чеклист'}
                        </DialogTitle>
                        {currentStep >= 0 && (
                            <span className="text-xs text-muted-foreground/70 font-mono">
                                {currentStep + 1} / {totalSteps}
                            </span>
                        )}
                    </div>
                    {currentStep >= 0 && (
                        <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                            <div 
                                className="h-full bg-purple-600"
                                style={{ width: `${progress}%` }}
                            />
                        </div>
                    )}
                </div>

                {/* Content Area */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col min-h-[300px]">
                    {currentStep === -1 ? (
                        <div className="space-y-6">
                            <div className="space-y-2">
                                <h2 className="text-xl sm:text-2xl font-bold leading-tight">Какую смену вы принимаете?</h2>
                                <p className="text-sm text-muted-foreground/70">Выберите смену, чтобы привязать к ней результаты проверки.</p>
                            </div>

                            {isLoadingShifts ? (
                                <div className="flex justify-center py-8">
                                    <Loader2 className="h-8 w-8 animate-spin text-purple-500" />
                                </div>
                            ) : (
                                <div className="grid gap-3">
                                    {shifts.map((shift) => (
                                        <button
                                            key={shift.id}
                                            onClick={() => setSelectedShiftId(shift.id)}
                                            className={`
                                                flex items-center justify-between p-4 rounded-xl border-2 transition-all text-left
                                                ${selectedShiftId === shift.id
                                                    ? 'bg-purple-500/10 border-purple-500 shadow-lg shadow-purple-500/10'
                                                    : 'bg-primary border-slate-800 hover:border-slate-700'}
                                            `}
                                        >
                                            <div>
                                                <div className="font-bold text-primary-foreground flex items-center gap-2">
                                                    {shift.employee_name}
                                                    {shift.status === 'ACTIVE' && (
                                                        <span className="px-2 py-0.5 rounded-full bg-green-500/20 text-green-400 text-[10px] uppercase tracking-wider font-bold border border-green-500/20">
                                                            Активна
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-xs text-muted-foreground/70 mt-1">
                                                    {new Date(shift.check_in).toLocaleString('ru-RU', { 
                                                        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' 
                                                    })}
                                                    {shift.check_out && ` — ${new Date(shift.check_out).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`}
                                                </div>
                                            </div>
                                            {selectedShiftId === shift.id && (
                                                <CheckCircle2 className="h-6 w-6 text-purple-500" />
                                            )}
                                        </button>
                                    ))}
                                    
                                    {shifts.length === 0 && (
                                        <div className="text-center py-8 text-muted-foreground bg-primary/50 rounded-xl border border-slate-800 border-dashed">
                                            Смен за последнее время не найдено
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    ) : currentItem && (
                        <div className="space-y-6">
                            <div className="space-y-2">
                                <h2 className="text-xl sm:text-2xl font-bold leading-tight">{currentItem.content}</h2>
                                {currentItem.description && (
                                    <p className="text-sm text-muted-foreground/70">{currentItem.description}</p>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <button
                                    onClick={() => {
                                        setChecklistResponses(prev => ({
                                            ...prev,
                                            [currentItem.id]: { 
                                                ...prev[currentItem.id], 
                                                score: currentItem.weight || 1,
                                                is_issue_reported: false,
                                                comment: '',
                                                selected_workstations: []
                                            }
                                        }))
                                    }}
                                    className={`
                                        flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 transition-all
                                        ${!checklistResponses[currentItem.id]?.is_issue_reported && checklistResponses[currentItem.id]?.score === (currentItem.weight || 1)
                                            ? 'bg-green-500/10 border-green-500 text-green-400'
                                            : 'bg-primary border-slate-800 text-muted-foreground/70 hover:bg-primary/90'}
                                    `}
                                >
                                    <CheckCircle2 className="h-8 w-8" />
                                    <span className="font-bold">Все отлично</span>
                                    <span className="text-xs opacity-60">({currentItem.weight || 1} баллов)</span>
                                </button>

                                <button
                                    onClick={() => {
                                        const hasOptions = currentItem.options && currentItem.options.length > 0
                                        const hasWorkstations = currentItem.related_entity_type === 'workstations'
                                        
                                        // If there are specific things to select (options or workstations), 
                                        // we reset score to -1 to force user to select them.
                                        // If it's a simple Yes/No, we set score to 0.
                                        const newScore = (hasOptions || hasWorkstations) ? -1 : 0
                                        
                                        setChecklistResponses(prev => ({
                                            ...prev,
                                            [currentItem.id]: { 
                                                ...prev[currentItem.id], 
                                                score: newScore,
                                                is_issue_reported: true
                                            }
                                        }))
                                    }}
                                    className={`
                                        flex flex-col items-center justify-center gap-2 p-4 rounded-xl border-2 transition-all
                                        ${checklistResponses[currentItem.id]?.is_issue_reported
                                            ? 'bg-red-500/10 border-red-500 text-red-400'
                                            : 'bg-primary border-slate-800 text-muted-foreground/70 hover:bg-primary/90'}
                                    `}
                                >
                                    <Trash2 className="h-8 w-8" />
                                    <span className="font-bold">Есть замечания</span>
                                </button>
                            </div>

                            {/* Options Selection (If "Issues" selected and options exist) */}
                            {checklistResponses[currentItem.id]?.is_issue_reported && currentItem.options && currentItem.options.length > 0 && (
                                <div className="p-4 bg-primary/50 rounded-xl border border-slate-800">
                                    <p className="text-xs text-muted-foreground/70 mb-3 font-medium uppercase tracking-wider">Уточните состояние:</p>
                                    <div className="grid gap-2">
                                        {currentItem.options
                                            .filter((option: ChecklistOption) => option.score < (currentItem.weight || 1)) // Filter out max score options
                                            .map((option: ChecklistOption, idx: number) => (
                                            <button
                                                key={idx}
                                                onClick={() => {
                                                    handleChecklistChange(currentItem.id, option.score)
                                                    setChecklistResponses(prev => ({
                                                        ...prev,
                                                        [currentItem.id]: { 
                                                            ...prev[currentItem.id], 
                                                            comment: option.label // Auto-fill comment with option label
                                                        }
                                                    }))
                                                }}
                                                className={`
                                                    flex items-center justify-between p-3 rounded-lg border text-left transition-all
                                                    ${checklistResponses[currentItem.id]?.score === option.score
                                                        ? 'bg-red-500/20 border-red-500 text-primary-foreground'
                                                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'}
                                                `}
                                            >
                                                <span>{option.label}</span>
                                                <span className="text-xs font-mono bg-primary/30 px-2 py-1 rounded">{option.score} баллов</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Workstation Selection Grid */}
                            {checklistResponses[currentItem.id]?.is_issue_reported && currentItem.related_entity_type === 'workstations' && (
                                <div className="p-4 bg-primary/50 rounded-xl border border-slate-800">
                                    <p className="text-xs text-muted-foreground/70 mb-3 font-medium uppercase tracking-wider">Отметьте проблемные места:</p>
                                    
                                    {isLoadingWorkstations ? (
                                        <div className="flex justify-center py-4">
                                            <Loader2 className="h-6 w-6 animate-spin text-purple-500"/>
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                                            {workstations
                                                .filter(w => !currentItem.target_zone || currentItem.target_zone === 'all' || w.zone === currentItem.target_zone)
                                                .map(ws => (
                                                <button
                                                    key={ws.id}
                                                    onClick={() => toggleWorkstationSelection(currentItem.id, ws.name)}
                                                    className={`
                                                        py-2 px-1 text-[10px] sm:text-xs font-medium rounded-lg border transition-all truncate
                                                        ${checklistResponses[currentItem.id]?.selected_workstations?.includes(ws.name)
                                                            ? 'bg-red-500 border-red-500 text-primary-foreground shadow-lg shadow-red-500/20'
                                                            : 'bg-slate-800 border-slate-700 text-muted-foreground/70 hover:bg-slate-700'}
                                                    `}
                                                >
                                                    {ws.name}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Photo Upload Section */}
                            {(currentItem.is_photo_required || checklistResponses[currentItem.id]?.is_issue_reported || (checklistResponses[currentItem.id]?.photo_urls && checklistResponses[currentItem.id]?.photo_urls.length > 0)) && (
                                <div className="space-y-3">
                                    {/* Gallery */}
                                    {checklistResponses[currentItem.id]?.photo_urls && checklistResponses[currentItem.id].photo_urls.length > 0 && (
                                        <div className="grid grid-cols-2 gap-2">
                                            {checklistResponses[currentItem.id].photo_urls.map((url, idx) => (
                                                <div key={idx} className="relative rounded-xl overflow-hidden border border-slate-700 aspect-video bg-primary group">
                                                    <img 
                                                        src={url} 
                                                        alt={`Attached ${idx + 1}`} 
                                                        className="h-full w-full object-cover"
                                                    />
                                                    <button 
                                                        onClick={() => removePhoto(currentItem.id, url)}
                                                        className="absolute top-2 right-2 p-2 bg-primary/50 hover:bg-red-600 text-primary-foreground rounded-full backdrop-blur-sm transition-colors opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {/* Upload Button */}
                                    {(() => {
                                        const uploadedCount = checklistResponses[currentItem.id]?.photo_urls?.length || 0
                                        const photoCheck = isPhotoCountSatisfied(uploadedCount, currentItem)
                                        const isMaxReached = photoCheck.maxAllowed !== null && uploadedCount >= photoCheck.maxAllowed

                                        if (isMaxReached) {
                                            return (
                                                <div className="flex items-center justify-center gap-2 p-4 rounded-xl border border-slate-700 bg-slate-900/40 text-xs text-slate-300">
                                                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                                                    <span>Загружено максимум фото ({uploadedCount} из {photoCheck.maxAllowed})</span>
                                                </div>
                                            )
                                        }

                                        return (
                                            <label className={`
                                                flex flex-col items-center justify-center gap-3 p-6 rounded-xl border-2 border-dashed cursor-pointer transition-all
                                                ${currentItem.is_photo_required && !photoCheck.ok
                                                    ? 'border-purple-500/50 bg-purple-500/5 hover:bg-purple-500/10' 
                                                    : 'border-slate-700 hover:bg-primary/90'}
                                            `}>
                                                {uploadingState[currentItem.id] ? (
                                                    <Loader2 className="h-8 w-8 animate-spin text-purple-400" />
                                                ) : (
                                                    <Camera className={`h-8 w-8 ${currentItem.is_photo_required ? 'text-purple-400' : 'text-muted-foreground/70'}`} />
                                                )}
                                                <div className="text-center">
                                                    <p className={`font-medium ${currentItem.is_photo_required ? 'text-purple-300' : 'text-slate-300'}`}>
                                                        {uploadingState[currentItem.id] ? 'Загрузка...' : formatPhotoRequirementLabel(currentItem, uploadedCount)}
                                                    </p>
                                                    <p className="text-xs text-muted-foreground mt-1">Нажмите, чтобы открыть камеру</p>
                                                </div>
                                                <input 
                                                    type="file" 
                                                    accept="image/*" 
                                                    multiple
                                                    capture="environment"
                                                    className="hidden" 
                                                    onChange={(e) => handlePhotoUpload(currentItem.id, e)}
                                                    disabled={uploadingState[currentItem.id]}
                                                />
                                            </label>
                                        )
                                    })()}
                                </div>
                            )}

                            {/* Comment Input */}
                            {(checklistResponses[currentItem.id]?.is_issue_reported || checklistResponses[currentItem.id]?.comment) && (
                                <div className="animate-in fade-in">
                                    <Label className="text-xs text-muted-foreground/70 mb-2 block">Комментарий</Label>
                                    <Input 
                                        placeholder={checklistResponses[currentItem.id]?.is_issue_reported ? "Опишите проблему..." : "Комментарий (опционально)..."}
                                        className="bg-primary border-slate-700 focus-visible:ring-purple-500 text-base"
                                        value={checklistResponses[currentItem.id]?.comment || ''}
                                        onChange={(e) => setChecklistResponses(prev => ({
                                            ...prev,
                                            [currentItem.id]: { ...prev[currentItem.id], comment: e.target.value }
                                        }))}
                                    />
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Footer Navigation */}
                <DialogFooter className="p-4 border-t border-slate-800 bg-primary/50 mt-auto">
                    <div className="flex gap-3 w-full">
                        <Button 
                            variant="outline" 
                            onClick={handleBack}
                            disabled={currentStep === 0}
                            className="flex-1 border-slate-700 text-slate-300 hover:bg-primary/90 hover:text-primary-foreground"
                        >
                            Назад
                        </Button>
                        <Button 
                            onClick={handleNext} 
                            className="flex-2 bg-purple-600 hover:bg-purple-700 text-primary-foreground font-bold"
                        >
                            {currentStep === totalSteps - 1 ? 'Завершить' : 'Далее'}
                            {currentStep < totalSteps - 1 && <ArrowRight className="ml-2 h-4 w-4" />}
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
