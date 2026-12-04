"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle
} from "@/components/ui/dialog"
import { AlertTriangle, CheckCircle2, Plus, Clock } from "lucide-react"
import { formatLocalDate } from "@/lib/utils"

interface RecurringPayment {
  id: number
  name: string
  amount: number
  day_of_month: number
  category_id: number
  category_name?: string
  is_consumption_based?: boolean
  consumption_unit?: string
  default_unit_price?: number
}

interface FinancePaymentCalendarProps {
  clubId: string
  accounts: any[]
  categories: any[]
  transactions: any[]
  selectedMonth: number
  selectedYear: number
  onRefresh: () => void
}

const formatMoney = (amount: number) => {
  return new Intl.NumberFormat('ru-RU', {
    maximumFractionDigits: 0
  }).format(amount) + ' ₽'
}

export function FinancePaymentCalendar({
  clubId,
  accounts,
  categories,
  transactions,
  selectedMonth,
  selectedYear,
  onRefresh
}: FinancePaymentCalendarProps) {
  const [recurringPayments, setRecurringPayments] = useState<RecurringPayment[]>([])
  const [loading, setLoading] = useState(true)

  // Payment modal state
  const [selectedBill, setSelectedBill] = useState<RecurringPayment | null>(null)
  const [isPayModalOpen, setIsPayModalOpen] = useState(false)
  const [payAmount, setPayAmount] = useState("")
  const [payQty, setPayQty] = useState("")
  const [payPrice, setPayPrice] = useState("")
  const [payAccountId, setPayAccountId] = useState("")
  const [submitting, setSubmitting] = useState(false)

  // New recurring modal state
  const [isNewRecurringOpen, setIsNewRecurringOpen] = useState(false)
  const [newBill, setNewBill] = useState({
    name: "",
    amount: "",
    day_of_month: "1",
    category_id: ""
  })

  useEffect(() => {
    if (clubId) {
      fetchRecurring()
    }
  }, [clubId])

  useEffect(() => {
    if (accounts.length > 0 && !payAccountId) {
      setPayAccountId(accounts[0].id.toString())
    }
  }, [accounts])

  const fetchRecurring = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/clubs/[clubId]/finance/recurring`.replace('[clubId]', clubId))
      if (res.ok) {
        const data = await res.json()
        setRecurringPayments(data.recurring_payments || [])
      }
    } catch (e) {
      console.error("Failed to fetch recurring payments:", e)
    } finally {
      setLoading(false)
    }
  }

  // Calculate Payment status
  const getPaymentStatus = (rpId: number, targetAmount: number) => {
    const relevantTx = transactions.filter(t => {
      if (!t.notes || !t.notes.includes(`[Recurring:${rpId}]`)) return false
      const d = new Date(t.transaction_date)
      return d.getFullYear() === selectedYear && d.getMonth() + 1 === selectedMonth
    })
    const paidAmount = relevantTx.reduce((sum, t) => sum + parseFloat(t.amount || 0), 0)

    if (paidAmount >= targetAmount && targetAmount > 0) return { status: 'paid', paidAmount, remaining: 0 }
    if (paidAmount > 0) return { status: 'partial', paidAmount, remaining: Math.max(0, targetAmount - paidAmount) }
    return { status: 'unpaid', paidAmount: 0, remaining: targetAmount }
  }

  // Calculate Cash Gap Alert
  const totalCurrentBalance = accounts.reduce((sum, a) => sum + parseFloat(a.current_balance || 0), 0)
  const totalPlannedExpenses = recurringPayments.reduce((sum, rp) => {
    const stat = getPaymentStatus(rp.id, rp.amount)
    return sum + stat.remaining
  }, 0)

  const projectedBalance = totalCurrentBalance - totalPlannedExpenses
  const isCashGap = projectedBalance < 0

  const handleOpenPayModal = (rp: RecurringPayment, remaining: number) => {
    setSelectedBill(rp)
    setPayQty("")
    setPayPrice(rp.default_unit_price?.toString() || "")
    setPayAmount(rp.is_consumption_based ? "" : remaining.toString())
    setIsPayModalOpen(true)
  }

  const updateConsumption = (qty: string, price: string) => {
    setPayQty(qty)
    setPayPrice(price)
    const total = parseFloat(qty) * parseFloat(price)
    setPayAmount(isNaN(total) ? "" : total.toFixed(2))
  }

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedBill || !payAccountId || !payAmount) return

    setSubmitting(true)
    try {
      const res = await fetch(`/api/clubs/${clubId}/finance/transactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category_id: selectedBill.category_id,
          amount: parseFloat(payAmount),
          type: "expense",
          payment_method: "cash",
          status: "completed",
          transaction_date: (() => {
            const now = new Date()
            if (now.getFullYear() === selectedYear && now.getMonth() + 1 === selectedMonth) {
              return formatLocalDate(now)
            }
            const lastDay = new Date(selectedYear, selectedMonth, 0).getDate()
            const day = Math.min(selectedBill.day_of_month || 1, lastDay)
            return `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`
          })(),
          description: `Оплата счета: ${selectedBill.name}`,
          notes: selectedBill.is_consumption_based
            ? `[Recurring:${selectedBill.id}] ${selectedBill.name}: ${payQty} ${selectedBill.consumption_unit || 'ед.'} x ${payPrice}₽`
            : `[Recurring:${selectedBill.id}] Оплата регулярного счета`,
          account_id: parseInt(payAccountId)
        })
      })

      if (res.ok) {
        setIsPayModalOpen(false)
        onRefresh()
      } else {
        alert("Ошибка при проведении оплаты")
      }
    } catch (e) {
      console.error(e)
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreateRecurring = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newBill.name || !newBill.category_id || !newBill.amount) return

    setSubmitting(true)
    try {
      const res = await fetch(`/api/clubs/${clubId}/finance/recurring`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newBill.name,
          category_id: parseInt(newBill.category_id),
          amount: parseFloat(newBill.amount),
          day_of_month: parseInt(newBill.day_of_month)
        })
      })

      if (res.ok) {
        setIsNewRecurringOpen(false)
        setNewBill({ name: "", amount: "", day_of_month: "1", category_id: "" })
        fetchRecurring()
      } else {
        alert("Ошибка добавления платежа")
      }
    } catch (e) {
      console.error(e)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Header & Add Button */}
      <div className="flex justify-between items-center">
        <h3 className="text-base font-semibold text-slate-900">График регулярных платежей</h3>
        <Button onClick={() => setIsNewRecurringOpen(true)} className="rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs font-medium h-9 px-3.5">
          <Plus className="h-4 w-4 mr-1.5" /> Добавить счет
        </Button>
      </div>

      {isCashGap && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>
            Кассовый разрыв: остатков на счетах ({formatMoney(totalCurrentBalance)}) не хватает на неоплаченные платежи
            ({formatMoney(totalPlannedExpenses)}). Дефицит — {formatMoney(Math.abs(projectedBalance))}.
          </span>
        </div>
      )}

      {/* Table of Monthly Payments */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/70 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3">Срок (День)</th>
                <th className="px-5 py-3">Название платежа</th>
                <th className="px-5 py-3">Категория</th>
                <th className="px-5 py-3 text-right">Сумма к оплате</th>
                <th className="px-5 py-3 text-center">Статус</th>
                <th className="px-5 py-3 text-center">Действие</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recurringPayments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-400">
                    Регулярные платежи не добавлены
                  </td>
                </tr>
              ) : (
                recurringPayments.map((rp) => {
                  const { status, paidAmount, remaining } = getPaymentStatus(rp.id, rp.amount)

                  return (
                    <tr key={rp.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3.5 font-semibold text-slate-900 tabular-nums">
                        {rp.day_of_month}-е число
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-900">
                        {rp.name}
                      </td>
                      <td className="px-5 py-3.5 text-slate-500">
                        {rp.category_name || 'Коммунальные и прочие'}
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold text-slate-900 tabular-nums">
                        {formatMoney(rp.amount)}
                      </td>
                      <td className="px-5 py-3.5 text-center whitespace-nowrap">
                        {status === 'paid' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border border-emerald-200 bg-emerald-50 text-emerald-700">
                            <CheckCircle2 className="h-3 w-3 mr-1" /> Оплачено
                          </span>
                        ) : status === 'partial' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border border-amber-200 bg-amber-50 text-amber-700">
                            <Clock className="h-3 w-3 mr-1" /> Частично ({formatMoney(paidAmount)})
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border border-rose-200 bg-rose-50 text-rose-700">
                            <Clock className="h-3 w-3 mr-1" /> К оплате
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        {status !== 'paid' && (
                          <Button
                            onClick={() => handleOpenPayModal(rp, remaining)}
                            className="rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-[11px] px-3 py-1 h-7 font-medium"
                          >
                            Оплатить счет
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pay Modal */}
      <Dialog open={isPayModalOpen} onOpenChange={setIsPayModalOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Оплата счета: {selectedBill?.name}</DialogTitle>
            <DialogDescription className="text-xs">Проведение оплаты регулярного платежа</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmPay} className="space-y-4 py-2 text-xs">
            {selectedBill?.is_consumption_based && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">Расход ({selectedBill.consumption_unit || 'ед.'})</label>
                  <Input type="number" step="any" value={payQty} onChange={e => updateConsumption(e.target.value, payPrice)} className="rounded-xl h-10" required />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600">Цена за ед. (₽)</label>
                  <Input type="number" step="any" value={payPrice} onChange={e => updateConsumption(payQty, e.target.value)} className="rounded-xl h-10" required />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">Сумма (₽)</label>
              <Input
                type="number"
                value={payAmount}
                onChange={e => setPayAmount(e.target.value)}
                readOnly={selectedBill?.is_consumption_based}
                className="rounded-xl font-bold text-base h-10"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">Счет списания</label>
              <Select value={payAccountId} onValueChange={setPayAccountId}>
                <SelectTrigger className="rounded-xl h-10">
                  <SelectValue placeholder="Выберите счет" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map(a => (
                    <SelectItem key={a.id} value={a.id.toString()}>{a.name} ({formatMoney(a.current_balance)})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setIsPayModalOpen(false)} className="rounded-xl">
                Отмена
              </Button>
              <Button type="submit" className="rounded-xl bg-slate-900 text-white hover:bg-slate-800" disabled={submitting}>
                Подтвердить оплату
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* New Recurring Modal */}
      <Dialog open={isNewRecurringOpen} onOpenChange={setIsNewRecurringOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Новый регулярный платеж</DialogTitle>
            <DialogDescription className="text-xs">Ежемесячное списание (аренда, коммунальные, софт)</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateRecurring} className="space-y-4 py-2 text-xs">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">Название счета</label>
              <Input
                placeholder="Аренда помещения"
                value={newBill.name}
                onChange={e => setNewBill(prev => ({ ...prev, name: e.target.value }))}
                className="rounded-xl h-10"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">Плановая сумма (₽)</label>
              <Input
                type="number"
                placeholder="150000"
                value={newBill.amount}
                onChange={e => setNewBill(prev => ({ ...prev, amount: e.target.value }))}
                className="rounded-xl font-bold h-10"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">День месяца к оплате (1..31)</label>
              <Input
                type="number"
                min={1}
                max={31}
                value={newBill.day_of_month}
                onChange={e => setNewBill(prev => ({ ...prev, day_of_month: e.target.value }))}
                className="rounded-xl h-10"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">Категория затрат</label>
              <Select value={newBill.category_id} onValueChange={val => setNewBill(prev => ({ ...prev, category_id: val }))}>
                <SelectTrigger className="rounded-xl h-10">
                  <SelectValue placeholder="Выберите категорию" />
                </SelectTrigger>
                <SelectContent>
                  {categories.filter(c => c.type === 'expense').map(c => (
                    <SelectItem key={c.id} value={c.id.toString()}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setIsNewRecurringOpen(false)} className="rounded-xl">
                Отмена
              </Button>
              <Button type="submit" className="rounded-xl bg-slate-900 text-white hover:bg-slate-800" disabled={submitting}>
                Сохранить шаблон
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
