"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { Loader2, Save, Plus, Trash2, Scale, Info } from "lucide-react"
import Link from "next/link"
import { PageShell, PageHeader, PageSkeleton, PillTabs } from "@/components/layout/PageShell"
import { useRouter } from "next/navigation"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip"

interface Account {
    id: number
    name: string
    icon: string
    color: string
    account_type: string
    balance?: number
}

interface MappingField {
    metric_key: string
    custom_label: string
    field_type: 'INCOME' | 'EXPENSE' | 'EXPENSE_LIST' | 'OTHER'
    account_id?: number
}

interface Category {
    id: number
    name: string
    type: 'income' | 'expense'
    icon: string
    color: string
    is_system: boolean
    activity_type: 'operating' | 'investing' | 'financing'
}

interface RecurringPayment {
    id: number
    name: string
    amount: number
    day_of_month: number
    category_id: number
    category_name?: string
    category_color?: string
    category_icon?: string
    is_consumption_based: boolean
    consumption_unit?: string
    default_unit_price?: number
}

const ACCOUNT_TYPES = [
    { value: 'cash', label: 'Наличные' },
    { value: 'bank', label: 'Банк' },
    { value: 'card', label: 'Терминал' },
    { value: 'other', label: 'Другое' }
]

const ACCOUNT_COLORS = ['#10b981', '#3b82f6', '#8b5cf6', '#f97316', '#ec4899', '#06b6d4', '#ef4444', '#eab308']

export default function FinanceSettingsPage({ params }: { params: Promise<{ clubId: string }> }) {
    const router = useRouter()
    const [clubId, setClubId] = useState('')
    const [accounts, setAccounts] = useState<Account[]>([])
    const [categories, setCategories] = useState<Category[]>([])
    const [recurringPayments, setRecurringPayments] = useState<RecurringPayment[]>([])
    const [mappingFields, setMappingFields] = useState<MappingField[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [isSaving, setIsSaving] = useState(false)
    const [activeTab, setActiveTab] = useState("categories")

    // New account form
    const [showNewAccountForm, setShowNewAccountForm] = useState(false)
    const [newAccount, setNewAccount] = useState({
        name: '',
        icon: '💰',
        color: ACCOUNT_COLORS[0],
        account_type: 'cash'
    })

    // New category form
    const [showNewCategoryForm, setShowNewCategoryForm] = useState(false)
    const [newCategory, setNewCategory] = useState({
        name: '',
        type: 'expense' as 'income' | 'expense',
        icon: '💰',
        color: ACCOUNT_COLORS[1],
        activity_type: 'operating' as 'operating' | 'investing' | 'financing'
    })

    // New recurring form
    const [showNewRecurringForm, setShowNewRecurringForm] = useState(false)
    const [newRecurring, setNewRecurring] = useState({
        name: '',
        category_id: '',
        amount: 0,
        day_of_month: 1,
        is_consumption_based: false,
        consumption_unit: 'кВт',
        unit_price: 0
    })

    // Adjustment state
    const [showAdjustModal, setShowAdjustModal] = useState(false)
    const [adjustingAccount, setAdjustingAccount] = useState<Account | null>(null)
    const [adjustData, setAdjustData] = useState({
        new_balance: '',
        reason: 'Ввод начальных остатков'
    })

    useEffect(() => {
        params.then(p => {
            setClubId(p.clubId)
            fetchData(p.clubId)
        })
    }, [params])

    const fetchData = async (id: string) => {
        try {
            // 1. Get Accounts with Balances
            const accRes = await fetch(`/api/clubs/${id}/finance/accounts`)
            const accData = await accRes.json()
            if (accRes.ok) {
                // Map current_balance to balance for the UI
                const mappedAccounts = (accData.accounts || []).map((a: any) => ({
                    ...a,
                    balance: parseFloat(a.current_balance || 0)
                }))
                setAccounts(mappedAccounts)
            }

            // 2. Get current template for mapping
            const res = await fetch(`/api/clubs/${id}/settings/reports`)
            const data = await res.json()

            if (res.ok) {
                // Extract MAPPING fields from template
                if (data.currentTemplate?.schema) {
                    const fields = data.currentTemplate.schema
                        .filter((f: any) => ['INCOME', 'EXPENSE', 'EXPENSE_LIST'].includes(f.field_type))
                        .map((f: any) => ({
                            metric_key: f.metric_key,
                            custom_label: f.custom_label || f.metric_key,
                            field_type: f.field_type,
                            account_id: f.account_id
                        }))
                    setMappingFields(fields)
                }
            }

            // 3. Get categories
            const catRes = await fetch(`/api/clubs/${id}/finance/categories`)
            const catData = await catRes.json()
            if (catRes.ok) {
                setCategories(catData.categories || [])
            }

            // 4. Get recurring payments
            const recRes = await fetch(`/api/clubs/${id}/finance/recurring`)
            const recData = await recRes.json()
            if (recRes.ok) {
                setRecurringPayments(recData.recurring_payments || [])
            }

        } catch (error) {
            console.error('Error fetching data:', error)
        } finally {
            setIsLoading(false)
        }
    }

    const handleAccountChange = (fieldKey: string, accountId: string) => {
        setMappingFields(fields =>
            fields.map(f =>
                f.metric_key === fieldKey
                    ? { ...f, account_id: parseInt(accountId) }
                    : f
            )
        )
    }

    const handleCreateAccount = async () => {
        if (!newAccount.name.trim()) {
            alert('Введите название счёта')
            return
        }

        setIsSaving(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/finance/accounts`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newAccount)
            })

            if (res.ok) {
                await fetchData(clubId)
                setShowNewAccountForm(false)
                setNewAccount({ name: '', icon: '💰', color: 'bg-green-500', account_type: 'cash' })
            } else {
                alert('❌ Ошибка создания счёта')
            }
        } catch (error) {
            console.error('Error creating account:', error)
            alert('❌ Ошибка создания счёта')
        } finally {
            setIsSaving(false)
        }
    }

    const handleDeleteAccount = async (accountId: number) => {
        if (!confirm('Удалить этот счёт?')) return

        setIsSaving(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/finance/accounts?id=${accountId}`, {
                method: 'DELETE'
            })

            if (res.ok) {
                await fetchData(clubId)
            } else {
                const data = await res.json()
                alert(data.error || '❌ Ошибка удаления')
            }
        } catch (error) {
            console.error('Error deleting account:', error)
            alert('❌ Ошибка удаления счёта')
        } finally {
            setIsSaving(false)
        }
    }

    const handleCreateCategory = async () => {
        if (!newCategory.name.trim()) {
            alert('Введите название категории')
            return
        }

        setIsSaving(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/finance/categories`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newCategory)
            })

            if (res.ok) {
                await fetchData(clubId)
                setShowNewCategoryForm(false)
                setNewCategory({ ...newCategory, name: '', icon: '💰', activity_type: 'operating' })
            } else {
                alert('❌ Ошибка создания категории')
            }
        } catch (error) {
            console.error('Error creating category:', error)
            alert('❌ Ошибка создания категории')
        } finally {
            setIsSaving(false)
        }
    }

    const handleDeleteCategory = async (categoryId: number) => {
        if (!confirm('Удалить эту категорию? История операций сохранится, но категорию нельзя будет выбрать для новых операций.')) return

        setIsSaving(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/finance/categories?id=${categoryId}`, {
                method: 'DELETE'
            })

            if (res.ok) {
                await fetchData(clubId)
            } else {
                const data = await res.json()
                alert(data.error || '❌ Ошибка удаления')
            }
        } catch (error) {
            console.error('Error deleting category:', error)
            alert('❌ Ошибка удаления категории')
        } finally {
            setIsSaving(false)
        }
    }

    const handleCreateRecurring = async () => {
        if (!newRecurring.name.trim()) {
            alert('Введите название (например, Аренда)')
            return
        }
        if (!newRecurring.category_id) {
            alert('Выберите категорию')
            return
        }

        setIsSaving(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/finance/recurring`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newRecurring)
            })

            if (res.ok) {
                await fetchData(clubId)
                setShowNewRecurringForm(false)
                setNewRecurring({
                    name: '',
                    category_id: '',
                    amount: 0,
                    day_of_month: 1,
                    is_consumption_based: false,
                    consumption_unit: 'кВт',
                    unit_price: 0
                })
            } else {
                alert('❌ Ошибка создания шаблона')
            }
        } catch (error) {
            console.error('Error creating recurring:', error)
            alert('❌ Ошибка создания шаблона')
        } finally {
            setIsSaving(false)
        }
    }

    const handleDeleteRecurring = async (id: number) => {
        if (!confirm('Удалить этот шаблон платежа?')) return

        setIsSaving(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/finance/recurring?id=${id}`, {
                method: 'DELETE'
            })

            if (res.ok) {
                await fetchData(clubId)
            } else {
                const data = await res.json()
                alert(data.error || '❌ Ошибка удаления')
            }
        } catch (error) {
            console.error('Error deleting recurring:', error)
            alert('❌ Ошибка удаления')
        } finally {
            setIsSaving(false)
        }
    }

    const handleSaveMapping = async () => {
        setIsSaving(true)
        try {
            // Get full current template
            const res = await fetch(`/api/clubs/${clubId}/settings/reports`)
            const data = await res.json()

            if (!data.currentTemplate) {
                alert('Сначала настройте шаблон отчёта')
                return
            }

            // Update account_id in schema for all mapping fields
            const updatedSchema = data.currentTemplate.schema.map((field: any) => {
                const mappedField = mappingFields.find(f => f.metric_key === field.metric_key)
                if (mappedField) {
                    return { ...field, account_id: mappedField.account_id }
                }
                return field
            })

            // Save back
            const saveRes = await fetch(`/api/clubs/${clubId}/settings/reports`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ schema: updatedSchema })
            })

            if (saveRes.ok) {
                alert('✅ Маппинг сохранён!')
                router.refresh()
            } else {
                alert('❌ Ошибка сохранения')
            }
        } catch (error) {
            console.error('Error saving:', error)
            alert('❌ Ошибка сохранения')
        } finally {
            setIsSaving(false)
        }
    }

    const handleAdjustBalance = async () => {
        if (!adjustingAccount || adjustData.new_balance === '') return

        setIsSaving(true)
        try {
            const res = await fetch(`/api/clubs/${clubId}/finance/accounts/adjust`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    account_id: adjustingAccount.id,
                    new_balance: parseFloat(adjustData.new_balance),
                    reason: adjustData.reason
                })
            })

            if (res.ok) {
                await fetchData(clubId)
                setShowAdjustModal(false)
                setAdjustingAccount(null)
                setAdjustData({ new_balance: '', reason: 'Ввод начальных остатков' })
            } else {
                alert('❌ Ошибка корректировки')
            }
        } catch (error) {
            console.error('Error adjusting balance:', error)
            alert('❌ Ошибка корректировки')
        } finally {
            setIsSaving(false)
        }
    }

    const settingsTabs = [
        { value: "categories", label: "Категории" },
        { value: "recurring", label: "Постоянные" },
        { value: "accounts", label: "Счета" },
        { value: "mapping", label: "Маппинг" },
    ]

    if (isLoading) {
        return (
            <PageShell maxWidth="6xl">
                <PageHeader
                    title="Настройки финансов"
                    description="Управление счетами, категориями и автоматизацией"
                    backHref={`/clubs/${clubId}/finance`}
                    backLabel="Назад к финансам"
                />
                <PillTabs items={settingsTabs} value={activeTab} onChange={setActiveTab} />
                <PageSkeleton embedded statsCount={0} showFilters={false} rowsCount={4} />
            </PageShell>
        )
    }

    return (
        <PageShell maxWidth="6xl">
            <PageHeader
                title="Настройки финансов"
                description="Управление счетами, категориями и автоматизацией"
                backHref={`/clubs/${clubId}/finance`}
                backLabel="Назад к финансам"
            />

            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-6">
                <PillTabs
                    items={settingsTabs}
                    value={activeTab}
                    onChange={setActiveTab}
                />

                {/* Categories Tab Redesign */}
                <TabsContent value="categories" className="space-y-8 focus-visible:outline-none">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200">
                        <div className="space-y-1">
                            <h3 className="text-lg font-black text-slate-900">Справочник категорий</h3>
                            <p className="text-xs font-medium text-slate-500">Настройте классификацию доходов и расходов для отчетов ДДС</p>
                        </div>
                        <Button 
                            onClick={() => setShowNewCategoryForm(!showNewCategoryForm)}
                            className="rounded-xl font-bold text-xs px-6 shadow-sm shadow-primary/10"
                        >
                            <Plus className="h-4 w-4 mr-2" />
                            Новая категория
                        </Button>
                    </div>

                    {showNewCategoryForm && (
                        <div className="border border-slate-200 bg-white rounded-2xl animate-in fade-in zoom-in-95 duration-300 p-6 sm:p-8">
                            <div className="mb-6">
                                <h2 className="text-2xl font-bold tracking-tight text-slate-900">Создание категории</h2>
                                <p className="text-sm font-medium text-slate-500 mt-2">Новая категория будет доступна при вводе операций</p>
                            </div>
                            <div className="space-y-6">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Название</Label>
                                        <Input
                                            value={newCategory.name}
                                            onChange={(e) => setNewCategory({ ...newCategory, name: e.target.value })}
                                            placeholder="Например: Аренда склада"
                                            className="rounded-xl border-slate-200 bg-slate-50 focus:bg-white transition-colors h-11"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Тип операции</Label>
                                        <Select
                                            value={newCategory.type}
                                            onValueChange={(value: 'income' | 'expense') => setNewCategory({ ...newCategory, type: value })}
                                        >
                                            <SelectTrigger className="rounded-xl border-slate-200 bg-slate-50 h-11">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-xl">
                                                <SelectItem value="income">Доход</SelectItem>
                                                <SelectItem value="expense">Расход</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1 flex items-center gap-1.5">
                                            Тип деятельности (для ДДС)
                                            <TooltipProvider>
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <Info className="h-3 w-3 text-slate-300 cursor-help" />
                                                    </TooltipTrigger>
                                                    <TooltipContent side="top" className="max-w-75 p-3 leading-relaxed">
                                                        <p><strong>Операционная</strong>: Всё, что нужно для ежедневной работы (выручка, зп, аренда).</p>
                                                        <p className="mt-2"><strong>Инвестиционная</strong>: Траты на развитие, которые будут работать долго (новые ПК, ремонт).</p>
                                                        <p className="mt-2"><strong>Финансовая</strong>: Кредиты, вложения владельцев и выплата прибыли.</p>
                                                    </TooltipContent>
                                                </Tooltip>
                                            </TooltipProvider>
                                        </Label>
                                        <Select
                                            value={newCategory.activity_type}
                                            onValueChange={(value: 'operating' | 'investing' | 'financing') => setNewCategory({ ...newCategory, activity_type: value })}
                                        >
                                            <SelectTrigger className="rounded-xl border-slate-200 bg-slate-50 h-11">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-xl">
                                                <SelectItem value="operating">Операционная (текучка, зп, аренда)</SelectItem>
                                                <SelectItem value="investing">Инвестиционная (оборудование, ремонт)</SelectItem>
                                                <SelectItem value="financing">Финансовая (кредиты, дивиденды)</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                <div className="flex gap-3 pt-4 border-t border-slate-100">
                                    <Button onClick={handleCreateCategory} disabled={isSaving} className="rounded-xl px-6 bg-slate-900 text-white hover:bg-slate-800 font-medium">
                                        {isSaving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
                                        Создать категорию
                                    </Button>
                                    <Button variant="ghost" onClick={() => setShowNewCategoryForm(false)} className="rounded-xl font-medium text-slate-500">
                                        Отмена
                                    </Button>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="grid md:grid-cols-2 gap-6">
                        {/* Income Categories */}
                        <div className="space-y-3">
                            <div className="flex items-center justify-between px-1">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                    Доходы ({categories.filter(c => c.type === 'income').length})
                                </h3>
                            </div>
                            <div className="grid gap-2.5">
                                {categories.filter(c => c.type === 'income').map((cat) => (
                                    <div
                                        key={cat.id}
                                        className="group flex items-center justify-between p-4 bg-white border border-slate-200 rounded-2xl transition-colors hover:border-slate-300"
                                    >
                                        <div className="min-w-0">
                                            <div className="font-semibold text-slate-900 text-sm truncate">{cat.name}</div>
                                            <div className="text-[11px] font-medium text-slate-400 mt-0.5">
                                                {[
                                                    cat.is_system ? 'Системная' : null,
                                                    cat.activity_type === 'operating' ? 'Операционная' : cat.activity_type === 'investing' ? 'Инвестиционная' : 'Финансовая'
                                                ].filter(Boolean).join(' · ')}
                                            </div>
                                        </div>
                                        {!cat.is_system && (
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                onClick={() => handleDeleteCategory(cat.id)}
                                                className="opacity-0 group-hover:opacity-100 transition-opacity h-8 w-8 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 shrink-0"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Expense Categories */}
                        <div className="space-y-3">
                            <div className="flex items-center justify-between px-1">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                    Расходы ({categories.filter(c => c.type === 'expense').length})
                                </h3>
                            </div>
                            <div className="grid gap-2.5">
                                {categories.filter(c => c.type === 'expense').map((cat) => (
                                    <div
                                        key={cat.id}
                                        className="group flex items-center justify-between p-4 bg-white border border-slate-200 rounded-2xl transition-colors hover:border-slate-300"
                                    >
                                        <div className="min-w-0">
                                            <div className="font-semibold text-slate-900 text-sm truncate">{cat.name}</div>
                                            <div className="text-[11px] font-medium text-slate-400 mt-0.5">
                                                {[
                                                    cat.is_system ? 'Системная' : null,
                                                    cat.activity_type === 'operating' ? 'Операционная' : cat.activity_type === 'investing' ? 'Инвестиционная' : 'Финансовая'
                                                ].filter(Boolean).join(' · ')}
                                            </div>
                                        </div>
                                        {!cat.is_system && (
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                onClick={() => handleDeleteCategory(cat.id)}
                                                className="opacity-0 group-hover:opacity-100 transition-opacity h-8 w-8 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 shrink-0"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </TabsContent>

                {/* Recurring Payments Tab Redesign */}
                <TabsContent value="recurring" className="space-y-8 focus-visible:outline-none">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200">
                        <div className="space-y-1">
                            <h3 className="text-lg font-black text-slate-900">Регулярные обязательства</h3>
                            <p className="text-xs font-medium text-slate-500">Автоматическое планирование ежемесячных платежей (аренда, интернет, коммуналка)</p>
                        </div>
                        <Button 
                            onClick={() => setShowNewRecurringForm(!showNewRecurringForm)}
                            className="rounded-xl font-bold text-xs px-6 shadow-sm shadow-primary/10"
                        >
                            <Plus className="h-4 w-4 mr-2" />
                            Создать правило
                        </Button>
                    </div>

                    {showNewRecurringForm && (
                        <div className="border border-slate-200 bg-white rounded-2xl animate-in fade-in zoom-in-95 duration-300 p-6 sm:p-8">
                            <div className="mb-6">
                                <h2 className="text-2xl font-bold tracking-tight text-slate-900">Настройка автоплатежа</h2>
                                <p className="text-sm font-medium text-slate-500 mt-2">Платеж будет автоматически появляться в списке к оплате каждого месяца</p>
                            </div>
                            <div className="space-y-6">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Название платежа</Label>
                                        <Input
                                            value={newRecurring.name}
                                            onChange={(e) => setNewRecurring({ ...newRecurring, name: e.target.value })}
                                            placeholder="Например: Аренда помещения"
                                            className="rounded-xl border-slate-200 bg-slate-50 focus:bg-white transition-colors h-11"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Категория расхода</Label>
                                        <Select
                                            value={newRecurring.category_id}
                                            onValueChange={(value) => setNewRecurring({ ...newRecurring, category_id: value })}
                                        >
                                            <SelectTrigger className="rounded-xl border-slate-200 bg-slate-50 h-11">
                                                <SelectValue placeholder="Выберите категорию" />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-xl">
                                                {categories
                                                    .filter(c => c.type === 'expense')
                                                    .map(c => (
                                                        <SelectItem key={c.id} value={c.id.toString()}>
                                                            {c.name}
                                                        </SelectItem>
                                                    ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">День месяца (дедлайн)</Label>
                                        <Input
                                            type="number"
                                            min="1"
                                            max="31"
                                            value={newRecurring.day_of_month}
                                            onChange={(e) => setNewRecurring({ ...newRecurring, day_of_month: parseInt(e.target.value) || 1 })}
                                            className="rounded-xl border-slate-200 bg-slate-50 focus:bg-white transition-colors h-11"
                                        />
                                    </div>
                                    <div className="flex items-end pb-1">
                                        <div className="flex items-center space-x-3 bg-slate-50 p-3 rounded-xl border border-slate-100 w-full h-11 relative">
                                            <input
                                                type="checkbox"
                                                id="is_consumption"
                                                className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
                                                checked={newRecurring.is_consumption_based}
                                                onChange={(e) => setNewRecurring({ ...newRecurring, is_consumption_based: e.target.checked })}
                                            />
                                            <Label htmlFor="is_consumption" className="cursor-pointer font-bold text-xs text-slate-700 flex items-center gap-1.5">
                                                Расчет по счетчикам (коммуналка)
                                                <TooltipProvider>
                                                    <Tooltip>
                                                        <TooltipTrigger asChild>
                                                            <Info className="h-3 w-3 text-slate-300 cursor-help" />
                                                        </TooltipTrigger>
                                                        <TooltipContent side="top" className="max-w-50">
                                                            Используйте для платежей, сумма которых меняется каждый месяц (электричество, вода). При оплате система попросит ввести текущие показания.
                                                        </TooltipContent>
                                                    </Tooltip>
                                                </TooltipProvider>
                                            </Label>
                                        </div>
                                    </div>
                                </div>

                                <div className="p-6 bg-slate-50/50 rounded-2xl border border-slate-100 space-y-4">
                                    {newRecurring.is_consumption_based ? (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="space-y-2">
                                                <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Ед. измерения</Label>
                                                <Input
                                                    value={newRecurring.consumption_unit}
                                                    onChange={(e) => setNewRecurring({ ...newRecurring, consumption_unit: e.target.value })}
                                                    placeholder="кВт, м3, Гкал..."
                                                    className="rounded-xl border-slate-200 bg-white h-11"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Тариф (за ед.)</Label>
                                                <div className="relative">
                                                    <Input
                                                        type="number"
                                                        value={newRecurring.unit_price}
                                                        onChange={(e) => setNewRecurring({ ...newRecurring, unit_price: parseFloat(e.target.value) || 0 })}
                                                        placeholder="0.00"
                                                        className="rounded-xl border-slate-200 bg-white h-11 pr-8"
                                                    />
                                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">₽</span>
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-2">
                                            <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Сумма платежа</Label>
                                            <div className="relative max-w-md">
                                                <Input
                                                    type="number"
                                                    value={newRecurring.amount}
                                                    onChange={(e) => setNewRecurring({ ...newRecurring, amount: parseFloat(e.target.value) || 0 })}
                                                    placeholder="0.00"
                                                    className="rounded-xl border-slate-200 bg-white h-11 pr-8 text-lg font-black"
                                                />
                                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">₽</span>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                <div className="flex gap-3 pt-4 border-t border-slate-100">
                                    <Button onClick={handleCreateRecurring} disabled={isSaving} className="rounded-xl px-8 font-bold">
                                        {isSaving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
                                        Сохранить правило
                                    </Button>
                                    <Button variant="ghost" onClick={() => setShowNewRecurringForm(false)} className="rounded-xl font-bold text-slate-500">
                                        Отмена
                                    </Button>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="grid gap-3 md:grid-cols-2">
                        {recurringPayments.length === 0 ? (
                            <div className="md:col-span-2 bg-white border border-dashed border-slate-200 rounded-2xl py-16 flex flex-col items-center justify-center text-slate-400">
                                <p className="font-semibold text-sm text-slate-700">Список пуст</p>
                                <p className="text-xs text-slate-500 mt-1">Добавьте первый регулярный платеж</p>
                            </div>
                        ) : (
                            recurringPayments.map((rp) => (
                                <div key={rp.id} className="group p-5 bg-white border border-slate-200 rounded-2xl transition-colors hover:border-slate-300 flex items-start justify-between gap-4">
                                    <div className="min-w-0">
                                        <div className="font-semibold text-slate-900 text-base leading-tight truncate">{rp.name}</div>
                                        <div className="text-xs text-slate-500 mt-1">
                                            {rp.category_name} · До {rp.day_of_month}-го числа
                                        </div>

                                        <div className="mt-3 flex items-center gap-2">
                                            {rp.is_consumption_based ? (
                                                <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium border border-slate-200 tabular-nums">
                                                    {rp.consumption_unit} · {rp.default_unit_price} ₽/ед.
                                                </span>
                                            ) : (
                                                <span className="text-lg font-bold text-slate-900 tabular-nums">
                                                    {rp.amount?.toLocaleString('ru-RU')} ₽
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        onClick={() => handleDeleteRecurring(rp.id)}
                                        className="opacity-0 group-hover:opacity-100 transition-opacity h-8 w-8 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 shrink-0"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </div>
                            ))
                        )}
                    </div>
                </TabsContent>

                {/* Accounts Tab Redesign */}
                <TabsContent value="accounts" className="space-y-8 focus-visible:outline-none">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200">
                        <div className="space-y-1">
                            <h3 className="text-lg font-black text-slate-900">Счета и кошельки</h3>
                            <p className="text-xs font-medium text-slate-500">Места хранения денег клуба (касса, банк, терминалы)</p>
                        </div>
                        <Button 
                            onClick={() => setShowNewAccountForm(!showNewAccountForm)}
                            className="rounded-xl font-bold text-xs px-6 shadow-sm shadow-primary/10"
                        >
                            <Plus className="h-4 w-4 mr-2" />
                            Новый счёт
                        </Button>
                    </div>

                    {showNewAccountForm && (
                        <div className="border border-slate-200 bg-white rounded-2xl animate-in fade-in zoom-in-95 duration-300 p-6 sm:p-8">
                            <div className="mb-6">
                                <h2 className="text-2xl font-bold tracking-tight text-slate-900">Создание счета</h2>
                                <p className="text-sm font-medium text-slate-500 mt-2">Счет будет использоваться для ведения баланса и привязки доходов</p>
                            </div>
                            <div className="space-y-6">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Название счета</Label>
                                        <Input
                                            value={newAccount.name}
                                            onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })}
                                            placeholder="Например: Сбербанк Бизнес"
                                            className="rounded-xl border-slate-200 bg-slate-50 focus:bg-white transition-colors h-11"
                                        />
                                    </div>

                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-slate-400 tracking-widest ml-1">Тип счета</Label>
                                        <Select
                                            value={newAccount.account_type}
                                            onValueChange={(value) => setNewAccount({ ...newAccount, account_type: value })}
                                        >
                                            <SelectTrigger className="rounded-xl border-slate-200 bg-slate-50 h-11">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-xl">
                                                {ACCOUNT_TYPES.map(type => (
                                                    <SelectItem key={type.value} value={type.value}>
                                                        {type.label}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="flex gap-3 pt-4 border-t border-slate-100">
                                    <Button onClick={handleCreateAccount} disabled={isSaving} className="rounded-xl px-6 bg-slate-900 text-white hover:bg-slate-800 font-medium">
                                        {isSaving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
                                        Создать счет
                                    </Button>
                                    <Button variant="ghost" onClick={() => setShowNewAccountForm(false)} className="rounded-xl font-medium text-slate-500">
                                        Отмена
                                    </Button>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="grid gap-4 md:grid-cols-3">
                        {accounts.map((account) => (
                            <div
                                key={account.id}
                                className="group p-5 bg-white border border-slate-200 rounded-2xl transition-colors hover:border-slate-300 flex flex-col justify-between gap-4"
                            >
                                <div>
                                    <div className="font-semibold text-slate-900 text-base leading-tight truncate">{account.name}</div>
                                    <div className="text-xs text-slate-500 mt-1">
                                        {ACCOUNT_TYPES.find(t => t.value === account.account_type)?.label}
                                    </div>
                                </div>

                                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                                    <div className="text-xs font-medium text-slate-400">Действия</div>
                                    <div className="flex items-center gap-1">
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => {
                                                setAdjustingAccount(account)
                                                setAdjustData({ ...adjustData, new_balance: (account.balance || 0).toString() })
                                                setShowAdjustModal(true)
                                            }}
                                            className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                                            title="Корректировка остатка"
                                        >
                                            <Scale className="h-4 w-4" />
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => handleDeleteAccount(account.id)}
                                            className="h-8 w-8 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </TabsContent>

                {/* Mapping Tab Redesign */}
                <TabsContent value="mapping" className="space-y-8 focus-visible:outline-none">
                    <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-1">
                        <h3 className="text-lg font-bold text-slate-900">Маппинг операций</h3>
                        <p className="text-xs font-medium text-slate-500">Привяжите поля из отчетов смен к конкретным финансовым счетам для автоматического учета</p>
                    </div>

                    <div className="border border-slate-200 bg-white rounded-2xl overflow-hidden">
                        <div className="p-0">
                            {mappingFields.length === 0 ? (
                                <div className="text-center py-20 text-slate-400">
                                    <p className="font-bold text-sm text-slate-600">Нет полей для маппинга в шаблоне</p>
                                    <Link
                                        href={`/clubs/${clubId}/settings/reports`}
                                        className="text-slate-900 font-bold text-xs uppercase tracking-widest mt-4 inline-block hover:underline"
                                    >
                                        Настроить шаблон →
                                    </Link>
                                </div>
                            ) : (
                                <div className="divide-y divide-slate-100">
                                    {mappingFields.map((field) => (
                                        <div
                                            key={field.metric_key}
                                            className="flex flex-col md:flex-row md:items-center justify-between p-6 hover:bg-slate-50/50 transition-colors gap-4"
                                        >
                                            <div className="space-y-1">
                                                <div className="flex items-center gap-2">
                                                    <div className="font-bold text-slate-900">{field.custom_label}</div>
                                                    <span className={`text-[10px] font-medium uppercase px-1.5 py-0.5 rounded border ${
                                                        field.field_type === 'INCOME' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'
                                                    }`}>
                                                        {field.field_type === 'INCOME' ? 'Доход' : 'Расход'}
                                                    </span>
                                                </div>
                                                <div className="text-[10px] font-medium uppercase text-slate-400 tracking-wider">
                                                    Ключ метрики: {field.metric_key}
                                                </div>
                                            </div>

                                            <div className="w-full md:w-72">
                                                <Label className="text-[10px] font-bold uppercase text-slate-400 tracking-wider ml-1 mb-1.5 block">
                                                    {field.field_type === 'INCOME' ? 'Зачислять на счет:' : 'Списывать со счета:'}
                                                </Label>
                                                <Select
                                                    value={field.account_id?.toString() || ''}
                                                    onValueChange={(value) =>
                                                        handleAccountChange(field.metric_key, value)
                                                    }
                                                >
                                                    <SelectTrigger className="rounded-xl border-slate-200 bg-white h-11">
                                                        <SelectValue placeholder="Выберите счёт" />
                                                    </SelectTrigger>
                                                    <SelectContent className="rounded-xl">
                                                        {accounts.map((account) => (
                                                            <SelectItem
                                                                key={account.id}
                                                                value={account.id.toString()}
                                                            >
                                                                {account.name}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                        </div>
                                    ))}

                                    <div className="p-6 bg-slate-50/50 flex justify-end">
                                        <Button onClick={handleSaveMapping} disabled={isSaving} className="rounded-xl bg-slate-900 text-white hover:bg-slate-800 px-8 h-11 font-bold">
                                            {isSaving ? (
                                                <>
                                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                    Сохранение...
                                                </>
                                            ) : (
                                                <>
                                                    <Save className="mr-2 h-4 w-4" />
                                                    Сохранить маппинг
                                                </>
                                            )}
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </TabsContent>
            </Tabs>

            {/* Balance Adjustment Modal */}
            <Dialog open={showAdjustModal} onOpenChange={setShowAdjustModal}>
                <DialogContent className="max-w-md rounded-2xl">
                    <DialogHeader>
                        <DialogTitle className="text-xl font-bold">Корректировка остатка</DialogTitle>
                        <DialogDescription className="text-xs font-medium">
                            Выравнивание баланса счета {adjustingAccount?.name} через техническую транзакцию
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-6 py-4">
                        <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
                            <p className="text-[10px] font-bold uppercase text-slate-400">Текущий баланс в системе</p>
                            <p className="text-xl font-bold text-slate-900 tabular-nums">
                                {new Intl.NumberFormat('ru-RU').format(adjustingAccount?.balance || 0)} ₽
                            </p>
                        </div>

                        <div className="space-y-2">
                            <Label className="text-[10px] font-bold uppercase text-slate-400 tracking-wider ml-1">Реальная сумма на счету</Label>
                            <div className="relative">
                                <Input
                                    type="number"
                                    value={adjustData.new_balance}
                                    onChange={(e) => setAdjustData({ ...adjustData, new_balance: e.target.value })}
                                    placeholder="0.00"
                                    className="rounded-xl border-slate-200 bg-white h-12 pr-8 text-lg font-bold tabular-nums"
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">₽</span>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label className="text-[10px] font-bold uppercase text-slate-400 tracking-wider ml-1">Причина корректировки</Label>
                            <Input
                                value={adjustData.reason}
                                onChange={(e) => setAdjustData({ ...adjustData, reason: e.target.value })}
                                placeholder="Например: Ввод начальных остатков"
                                className="rounded-xl border-slate-200 bg-white h-11"
                            />
                        </div>

                        {adjustData.new_balance !== '' && (
                            <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 flex items-center gap-3">
                                <Scale className="h-4 w-4 text-amber-700 shrink-0" />
                                <p className="text-xs font-medium text-amber-800 leading-snug">
                                    Система автоматически создаст {(parseFloat(adjustData.new_balance) || 0) - (adjustingAccount?.balance || 0) >= 0 ? 'доходную' : 'расходную'} транзакцию на разницу 
                                    <strong> {new Intl.NumberFormat('ru-RU').format(Math.abs((parseFloat(adjustData.new_balance) || 0) - (adjustingAccount?.balance || 0)))} ₽</strong>.
                                </p>
                            </div>
                        )}
                    </div>

                    <DialogFooter className="gap-2">
                        <Button variant="ghost" onClick={() => setShowAdjustModal(false)} className="rounded-xl font-bold text-slate-500">
                            Отмена
                        </Button>
                        <Button 
                            onClick={handleAdjustBalance} 
                            disabled={isSaving || adjustData.new_balance === ''}
                            className="rounded-xl px-8 font-black shadow-lg shadow-primary/20"
                        >
                            {isSaving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
                            Выровнять баланс
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </PageShell>
    )
}
