"use client"

import { useState, useTransition } from "react"
import { ArrowLeft, Clock, Copy, FileDown, Plus, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PageHeader, PageShell, StatCard } from "@/components/layout/PageShell"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import Link from "next/link"
import { format } from "date-fns"
import { ru } from "date-fns/locale"
import { useUiDialogs } from "../../_components/useUiDialogs"
import { 
    updateProcurementItem, 
    deleteProcurementItem, 
    addProductToProcurementList, 
    bulkUpdateProcurementItems,
    deleteProcurementList,
    getProcurementListItems
} from "../../actions"

const procurementPriorityStyles: Record<string, string> = {
    CRITICAL: "bg-rose-50 text-rose-700 border-rose-200",
    HIGH: "bg-amber-50 text-amber-700 border-amber-200",
    MEDIUM: "bg-blue-50 text-blue-700 border-blue-200",
    MANUAL: "bg-accent text-muted-foreground border-border",
}

interface ProcurementDetailsClientProps {
    clubId: string
    list: any
    initialItems: any[]
    availableProducts: any[]
}

export function ProcurementDetailsClient({ clubId, list, initialItems, availableProducts }: ProcurementDetailsClientProps) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()
    const { confirmAction, showMessage } = useUiDialogs()

    const [listItems, setListItems] = useState<any[]>(initialItems)
    const [selectedNewProductId, setSelectedNewProductId] = useState<string>("")
    
    // Default budget = initial total sum
    const initialTotal = initialItems.reduce((acc, i) => acc + (i.actual_quantity * i.cost_price), 0)
    const [budgetInput, setBudgetInput] = useState<string>(Math.round(initialTotal).toString())

    const totalSum = listItems.reduce((acc, i) => acc + (i.actual_quantity * i.cost_price), 0)
    const itemsCount = listItems.length
    const criticalItems = listItems.filter(i => i.procurement_priority === "CRITICAL").length

    const refreshItems = async () => {
        const items = await getProcurementListItems(clubId, list.id)
        setListItems(items)
    }

    const handleDeleteList = async () => {
        const confirmed = await confirmAction({
            title: "Удаление списка",
            description: "Удалить этот список?",
            confirmText: "Удалить"
        })
        if (!confirmed) return
        startTransition(async () => {
            await deleteProcurementList(list.id, clubId)
            router.push(`/clubs/${clubId}/inventory?tab=procurement`)
            router.refresh()
        })
    }

    const handleUpdateQuantity = async (itemId: number, newQty: number) => {
        setListItems(prev => prev.map(i => i.id === itemId ? { ...i, actual_quantity: newQty } : i))
        startTransition(async () => {
            await updateProcurementItem(itemId, { quantity: newQty }, clubId)
        })
    }

    const handleUpdateBoxSize = async (itemId: number, newBoxSize: number) => {
        if (newBoxSize < 1) return
        setListItems(prev => prev.map(i => {
            if (i.id === itemId) {
                const currentQty = i.actual_quantity
                const boxes = Math.ceil(currentQty / newBoxSize)
                const adjustedQty = Math.max(newBoxSize, boxes * newBoxSize)
                return { ...i, units_per_box: newBoxSize, actual_quantity: adjustedQty }
            }
            return i
        }))
        startTransition(async () => {
            const item = listItems.find(i => i.id === itemId)
            if (item) {
                const boxes = Math.ceil(item.actual_quantity / newBoxSize)
                const adjustedQty = Math.max(newBoxSize, boxes * newBoxSize)
                await updateProcurementItem(itemId, { units_per_box: newBoxSize, quantity: adjustedQty }, clubId)
            }
        })
    }

    const handleDeleteItem = async (itemId: number) => {
        const confirmed = await confirmAction({
            title: "Удаление товара",
            description: "Удалить товар из списка?",
            confirmText: "Удалить"
        })
        if (!confirmed) return
        setListItems(prev => prev.filter(i => i.id !== itemId))
        await deleteProcurementItem(itemId, clubId)
    }

    const handleAddItem = async () => {
        if (!selectedNewProductId) return
        try {
            await addProductToProcurementList(list.id, Number(selectedNewProductId), clubId)
            setSelectedNewProductId("")
            await refreshItems()
        } catch (e: any) {
            showMessage({ title: "Ошибка", description: e.message || "Ошибка при добавлении товара" })
        }
    }

    const handleDistributeBudget = () => {
        const budget = parseFloat(budgetInput)
        if (isNaN(budget) || budget <= 0) {
            showMessage({ title: "Проверьте данные", description: "Введите корректную сумму бюджета" })
            return
        }

        const newItems = [...listItems].map(item => ({ ...item, actual_quantity: 0 }))
        let remainingBudget = budget

        const priorityGroups = [
            newItems.filter(i => i.procurement_priority === 'CRITICAL'),
            newItems.filter(i => i.procurement_priority === 'HIGH'),
            newItems.filter(i => i.procurement_priority === 'MEDIUM'),
            newItems.filter(i => i.procurement_priority === 'MANUAL'),
        ]

        for (const group of priorityGroups) {
            group.sort((a, b) => {
                const aAbc = a.abc_category || 'C'
                const bAbc = b.abc_category || 'C'
                if (aAbc !== bAbc) return aAbc.localeCompare(bAbc)
                const aDays = a.days_left ?? Number.POSITIVE_INFINITY
                const bDays = b.days_left ?? Number.POSITIVE_INFINITY
                return aDays - bDays
            })

            let groupSatisfied = false
            while (!groupSatisfied && remainingBudget > 0) {
                groupSatisfied = true
                for (const item of group) {
                    if (item.actual_quantity < item.suggested_quantity) {
                        const costPerUnit = item.cost_price || 0
                        const qtyToAdd = item.units_per_box > 0 ? item.units_per_box : 1
                        const costToAdd = costPerUnit * qtyToAdd

                        if (remainingBudget >= costToAdd) {
                            item.actual_quantity += qtyToAdd
                            remainingBudget -= costToAdd
                            groupSatisfied = false
                        }
                    }
                }
            }
        }

        setListItems(newItems)
        
        startTransition(async () => {
            const updates = newItems.map(i => ({ id: i.id, quantity: i.actual_quantity }))
            await bulkUpdateProcurementItems(updates, clubId)
            showMessage({ title: "Успешно", description: `Бюджет распределен. Остаток: ${Math.round(remainingBudget)} ₽` })
        })
    }

    const copyToClipboard = () => {
        const text = listItems
            .filter(i => i.actual_quantity > 0)
            .map(i => {
                const qtyText = i.units_per_box > 1 
                    ? `${i.actual_quantity} шт (${Math.round(i.actual_quantity / i.units_per_box)} кор)`
                    : `${i.actual_quantity} шт`
                return `${i.product_name} - ${qtyText}`
            })
            .join("\n")
        navigator.clipboard.writeText(`Заказ:\n${text}`)
        showMessage({ title: "Скопировано", description: "Список скопирован в буфер обмена" })
    }

    return (
        <PageShell maxWidth="6xl">
            <div className="space-y-6">
                <PageHeader
                    title={list.name}
                    description="Черновик заказа · Автоматический расчёт на основе ABC-приоритетов и темпов продаж"
                    backHref={`/clubs/${clubId}/inventory?tab=procurement`}
                    backLabel="Закупки"
                    mobileActions={
                        <>
                            <Button
                                variant="outline"
                                size="icon"
                                title="Копировать"
                                aria-label="Копировать"
                                className="shrink-0"
                                onClick={copyToClipboard}
                            >
                                <Copy className="h-4 w-4" />
                            </Button>
                            <Button
                                variant="outline"
                                size="icon"
                                title="Печать"
                                aria-label="Печать"
                                className="shrink-0"
                                onClick={() => window.print()}
                            >
                                <FileDown className="h-4 w-4" />
                            </Button>
                            <Button
                                variant="outline"
                                size="icon"
                                title="Удалить список"
                                aria-label="Удалить список"
                                className="shrink-0 text-rose-600 hover:bg-rose-50 border-rose-200"
                                onClick={handleDeleteList}
                            >
                                <Trash2 className="h-4 w-4" />
                            </Button>
                            <Button onClick={() => router.push(`/clubs/${clubId}/inventory?tab=procurement`)} className="flex-1 min-w-0">
                                <span className="truncate">Готово</span>
                            </Button>
                        </>
                    }
                >
                    <Button variant="outline" onClick={copyToClipboard}>
                        <Copy className="mr-2 h-4 w-4" />
                        Копировать
                    </Button>
                    <Button variant="outline" onClick={() => window.print()}>
                        <FileDown className="mr-2 h-4 w-4" />
                        PDF / Печать
                    </Button>
                    <Button variant="outline" className="text-rose-600 hover:bg-rose-50 border-rose-200" onClick={handleDeleteList}>
                        <Trash2 className="mr-2 h-4 w-4" />
                        Удалить
                    </Button>
                    <Button onClick={() => router.push(`/clubs/${clubId}/inventory?tab=procurement`)}>
                        Готово
                    </Button>
                </PageHeader>

                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 sm:gap-4">
                    <StatCard label="Сумма заказа" value={`${totalSum.toLocaleString('ru-RU')} ₽`} />
                    <StatCard label="Всего позиций" value={itemsCount} />
                    <StatCard
                        label="Критический запас"
                        value={criticalItems}
                        tone={criticalItems > 0 ? "danger" : "neutral"}
                    />
                    <StatCard label="Дата плана" value={format(new Date(list.created_at), 'dd.MM.yyyy')} />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Budget Distribution */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200">
                        <div className="flex-1 space-y-2">
                            <label className="text-xs font-semibold uppercase text-slate-500 tracking-wider">Распределить бюджет (₽)</label>
                            <Input 
                                type="number" 
                                placeholder="Введите сумму..." 
                                className="bg-slate-50 border-slate-200 font-semibold h-10"
                                value={budgetInput}
                                onChange={(e) => setBudgetInput(e.target.value)}
                            />
                        </div>
                        <Button 
                            onClick={handleDistributeBudget} 
                            className="h-10 px-5 shrink-0"
                        >
                            Распределить
                        </Button>
                    </div>

                    {/* Add Item Bar */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200">
                        <div className="flex-1 space-y-2">
                            <label className="text-xs font-semibold uppercase text-slate-500 tracking-wider">Добавить товар вручную</label>
                            <Select value={selectedNewProductId} onValueChange={setSelectedNewProductId}>
                                <SelectTrigger className="bg-slate-50 border-slate-200 text-sm h-10">
                                    <SelectValue placeholder="Выберите товар..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {availableProducts.map(p => (
                                        <SelectItem key={p.id} value={p.id.toString()}>
                                            {p.name} (Остаток: {p.current_stock})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <Button 
                            onClick={handleAddItem} 
                            disabled={!selectedNewProductId}
                            className="h-10 px-5 shrink-0"
                        >
                            <Plus className="h-4 w-4 mr-1.5" />
                            Добавить
                        </Button>
                    </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                {/* Desktop Table */}
                <div className="hidden md:block">
                    <Table>
                        <TableHeader className="bg-slate-50 border-b border-slate-100">
                            <TableRow className="hover:bg-transparent">
                                <TableHead className="text-[10px] uppercase font-bold text-slate-500 pl-6">Товар</TableHead>
                                <TableHead className="text-center text-[10px] uppercase font-bold text-slate-500">Группа</TableHead>
                                <TableHead className="text-right text-[10px] uppercase font-bold text-slate-500">Остаток</TableHead>
                                <TableHead className="text-right text-[10px] uppercase font-bold text-slate-500">Запас (дн)</TableHead>
                                <TableHead className="text-right text-[10px] uppercase font-bold text-slate-500">План (шт)</TableHead>
                                <TableHead className="w-[120px] text-right text-[10px] uppercase font-bold text-slate-500">К заказу</TableHead>
                                <TableHead className="text-right text-[10px] uppercase font-bold text-slate-500 pr-6">Сумма</TableHead>
                                <TableHead className="w-[50px]"></TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {listItems.map(item => (
                                <TableRow key={item.id} className="hover:bg-slate-50/50 group/row transition-colors">
                                    <TableCell className="pl-6 py-4">
                                        <p className="font-bold text-slate-900 text-sm">{item.product_name}</p>
                                        <div className="flex flex-wrap items-center gap-2 mt-1.5">
                                            <p className="text-[10px] text-slate-500 font-medium whitespace-nowrap">Закуп: {item.cost_price} ₽</p>
                                            <Badge variant="outline" className={cn("h-5 border text-[10px] font-bold px-1.5", procurementPriorityStyles[item.procurement_priority] || procurementPriorityStyles.MANUAL)}>
                                                {item.procurement_priority === "CRITICAL" ? "Критично" :
                                                    item.procurement_priority === "HIGH" ? "Высокий" :
                                                    item.procurement_priority === "MEDIUM" ? "Средний" : "Вручную"}
                                            </Badge>
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">В кор:</span>
                                                <Input 
                                                    type="number" 
                                                    className="h-6 w-14 text-[11px] px-1 text-center font-bold border-slate-200 focus:ring-0 focus:border-blue-400 bg-white" 
                                                    value={item.units_per_box}
                                                    onChange={(e) => handleUpdateBoxSize(item.id, Number(e.target.value))}
                                                    min={1}
                                                />
                                            </div>
                                        </div>
                                        <p className="mt-1.5 text-[11px] text-slate-400 leading-tight">{item.procurement_reason}</p>
                                    </TableCell>
                                    <TableCell className="text-center py-4">
                                        <Badge 
                                            className={cn(
                                                "h-6 px-2.5 text-[11px] font-black uppercase border-none",
                                                item.abc_category === 'A' ? "bg-emerald-500 text-white" :
                                                item.abc_category === 'B' ? "bg-amber-500 text-white" :
                                                "bg-slate-400 text-white"
                                            )}
                                        >
                                            {item.abc_category || 'C'}
                                        </Badge>
                                    </TableCell>
                                    <TableCell className="text-right font-medium text-slate-500 py-4">{item.current_stock}</TableCell>
                                    <TableCell className="text-right py-4">
                                        {item.days_left !== null ? (
                                            <Badge variant="outline" className={cn(
                                                "font-bold border-none h-6 px-2",
                                                Number(item.days_left) < 3 ? "bg-rose-50 text-rose-600" : 
                                                Number(item.days_left) < 7 ? "bg-amber-50 text-amber-600" : 
                                                "bg-slate-100 text-slate-600"
                                            )}>
                                                <Clock className="h-3 w-3 mr-1.5" />
                                                {Math.round(Number(item.days_left))} дн.
                                            </Badge>
                                        ) : (
                                            <span className="text-slate-300">∞</span>
                                        )}
                                    </TableCell>
                                    <TableCell className="text-right py-4">
                                        <div className="flex flex-col items-end">
                                            <Badge variant="secondary" className="bg-blue-50 text-blue-700 border-none font-bold text-xs h-6 px-2">
                                                {item.suggested_quantity}
                                            </Badge>
                                            {item.units_per_box > 1 && (
                                                <span className="text-[10px] text-slate-400 mt-1">
                                                    {Math.round(item.suggested_quantity / item.units_per_box)} кор.
                                                </span>
                                            )}
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-right py-4">
                                        <div className="flex flex-col items-end gap-1">
                                            <Input 
                                                type="number" 
                                                className="text-right h-9 w-[90px] font-black border-slate-200 focus:border-blue-500 focus:ring-blue-500 transition-all text-sm" 
                                                value={item.actual_quantity}
                                                onChange={(e) => handleUpdateQuantity(item.id, Number(e.target.value))}
                                            />
                                            {item.units_per_box > 1 && (
                                                <span className="text-[10px] text-blue-600 font-bold px-1.5 py-0.5 bg-blue-50 rounded">
                                                    {Math.round(item.actual_quantity / item.units_per_box)} кор.
                                                </span>
                                            )}
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-right font-black text-slate-900 pr-6 py-4 text-base">
                                        {(item.actual_quantity * item.cost_price).toLocaleString('ru-RU')} ₽
                                    </TableCell>
                                    <TableCell className="py-4">
                                        <Button 
                                            variant="ghost" 
                                            size="icon" 
                                            className="h-8 w-8 text-slate-300 hover:text-rose-600 hover:bg-rose-50 opacity-0 group-hover/row:opacity-100 transition-all"
                                            onClick={() => handleDeleteItem(item.id)}
                                        >
                                            <X className="h-4 w-4" />
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>

                {/* Mobile View */}
                <div className="md:hidden divide-y divide-slate-100">
                    {listItems.map(item => (
                        <div key={item.id} className="p-4 sm:p-5 flex flex-col gap-4">
                            <div className="flex justify-between items-start gap-4">
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 mb-2">
                                        <h4 className="font-bold text-slate-900 text-sm sm:text-base leading-tight">{item.product_name}</h4>
                                        <Badge 
                                            className={cn(
                                                "h-5 px-1.5 text-[9px] font-black uppercase border-none",
                                                item.abc_category === 'A' ? "bg-emerald-500 text-white" :
                                                item.abc_category === 'B' ? "bg-amber-500 text-white" :
                                                "bg-slate-400 text-white"
                                            )}
                                        >
                                            {item.abc_category || 'C'}
                                        </Badge>
                                    </div>
                                    <div className="flex flex-wrap gap-x-3 gap-y-2">
                                        <span className="text-[11px] text-slate-500 font-medium">Закуп: {item.cost_price} ₽</span>
                                        <span className="text-[11px] text-slate-500 font-medium">Остаток: {item.current_stock} шт</span>
                                        <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-bold", procurementPriorityStyles[item.procurement_priority] || procurementPriorityStyles.MANUAL)}>
                                            {item.procurement_priority === "CRITICAL" ? "Критично" :
                                                item.procurement_priority === "HIGH" ? "Высокий" :
                                                item.procurement_priority === "MEDIUM" ? "Средний" : "Вручную"}
                                        </span>
                                        {item.days_left !== null && (
                                            <span className={cn(
                                                "text-[10px] font-bold",
                                                Number(item.days_left) < 3 ? "text-rose-500" : "text-slate-500"
                                            )}>
                                                Запас: {Math.round(Number(item.days_left))} дн.
                                            </span>
                                        )}
                                    </div>
                                    <p className="mt-2 text-[11px] text-slate-400 leading-tight">{item.procurement_reason}</p>
                                </div>
                                <Button 
                                    variant="ghost" 
                                    size="icon" 
                                    className="h-8 w-8 text-slate-300 hover:text-rose-600 hover:bg-rose-50 shrink-0 -mt-1 -mr-2" 
                                    onClick={() => handleDeleteItem(item.id)}
                                >
                                    <X className="h-4 w-4" />
                                </Button>
                            </div>

                            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-50">
                                <div className="flex flex-col gap-1.5">
                                    <span className="text-[10px] text-slate-400 uppercase font-black tracking-widest">К заказу</span>
                                    <div className="flex items-center gap-2">
                                        <Input 
                                            type="number" 
                                            className="text-center h-10 w-20 font-black text-base border-blue-200 bg-blue-50/50 text-blue-700" 
                                            value={item.actual_quantity}
                                            onChange={(e) => handleUpdateQuantity(item.id, Number(e.target.value))}
                                        />
                                        {item.units_per_box > 1 && (
                                            <div className="flex flex-col">
                                                <span className="text-[10px] text-blue-600 font-bold leading-none">
                                                    {Math.round(item.actual_quantity / item.units_per_box)} кор.
                                                </span>
                                                <span className="text-[9px] text-slate-400 font-medium leading-none mt-1">по {item.units_per_box} шт</span>
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="text-right flex flex-col justify-end">
                                    <p className="text-[10px] text-slate-400 uppercase font-black tracking-widest mb-1.5">Сумма</p>
                                    <p className="text-xl font-black text-slate-900">{(item.actual_quantity * item.cost_price).toLocaleString('ru-RU')} ₽</p>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
            </div>
        </PageShell>
    )
}
