"use client"

import { useState, useEffect } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { PageShell, PageHeader, PillTabs } from '@/components/layout/PageShell'
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Settings, Filter } from "lucide-react"

import { FinanceOverview } from './_components/FinanceOverview'
import { FinancePaymentCalendar } from './_components/FinancePaymentCalendar'
import { FinanceTransactionsTable } from './_components/FinanceTransactionsTable'
import { FinanceDDSReport } from './_components/FinanceDDSReport'
import { FinanceTaxTab } from './_components/FinanceTaxTab'

export default function FinancePage() {
  const params = useParams()
  const clubId = params?.clubId as string

  const [activeTab, setActiveTab] = useState('overview')
  const [loading, setLoading] = useState(true)
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1)
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear())
  const [periodMode, setPeriodMode] = useState<"month" | "all">("month")

  // Data states
  const [analytics, setAnalytics] = useState<any>(null)
  const [accounts, setAccounts] = useState<any[]>([])
  const [categories, setCategories] = useState<any[]>([])
  const [transactions, setTransactions] = useState<any[]>([])

  // Modal state

  const monthNames = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
  ]

  const startDateStr = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`
  const lastDay = new Date(selectedYear, selectedMonth, 0).getDate()
  const endDateStr = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${lastDay}`

  useEffect(() => {
    if (clubId) {
      fetchData(true)
    }
  }, [clubId, selectedMonth, selectedYear, periodMode])

  const fetchData = async (isInitial = false) => {
    if (isInitial || !analytics) {
      setLoading(true)
    }
    try {
      const dateParams = periodMode === "all"
        ? `start_date=all`
        : `start_date=${startDateStr}&end_date=${endDateStr}`

      const [analyticsRes, accountsRes, categoriesRes, txRes] = await Promise.all([
        fetch(`/api/clubs/${clubId}/finance/analytics?${dateParams}`),
        fetch(`/api/clubs/${clubId}/finance/accounts`),
        fetch(`/api/clubs/${clubId}/finance/categories`),
        fetch(`/api/clubs/${clubId}/finance/transactions?${dateParams}&limit=1000`)
      ])

      if (analyticsRes.ok) {
        const data = await analyticsRes.json()
        setAnalytics(data)
      }

      if (accountsRes.ok) {
        const data = await accountsRes.json()
        setAccounts(data.accounts || [])
      }

      if (categoriesRes.ok) {
        const data = await categoriesRes.json()
        setCategories(data.categories || [])
      }

      if (txRes.ok) {
        const data = await txRes.json()
        setTransactions(data.transactions || [])
      }
    } catch (error) {
      console.error('Error fetching finance data:', error)
    } finally {
      setLoading(false)
    }
  }

  const navigateMonth = (direction: number) => {
    setPeriodMode("month")
    let newMonth = selectedMonth + direction
    let newYear = selectedYear
    if (newMonth > 12) { newMonth = 1; newYear++ }
    else if (newMonth < 1) { newMonth = 12; newYear-- }
    setSelectedMonth(newMonth)
    setSelectedYear(newYear)
  }

  const financeTabs = [
    { value: "overview", label: "Обзор и P&L" },
    { value: "calendar", label: "Календарь платежей" },
    { value: "transactions", label: "Операции" },
    { value: "dds", label: "Отчет ДДС" },
    { value: "taxes", label: "Налоги" },
  ]

  if (loading && !analytics) {
    return (
      <PageShell maxWidth="6xl">
        <PageHeader
          title="Финансы"
          description="Управленческий учет (P&L), движения денег (ДДС) и налоги"
          hideMobileBar
        />
        <PillTabs items={financeTabs} value={activeTab} onChange={setActiveTab} />
        <div className="space-y-4 animate-pulse">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5 min-h-[140px] flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="h-3 w-24 rounded bg-slate-100" />
                  <div className="h-7 w-32 rounded-lg bg-slate-200/80" />
                </div>
                <div className="h-3 w-full rounded bg-slate-100 mt-4" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5 h-56 space-y-4">
                <div className="h-4 w-40 rounded bg-slate-200/80" />
                <div className="h-3 w-full rounded bg-slate-100" />
                <div className="h-3 w-5/6 rounded bg-slate-100" />
                <div className="h-3 w-2/3 rounded bg-slate-100" />
              </div>
            ))}
          </div>
        </div>
      </PageShell>
    )
  }

  return (
    <PageShell maxWidth="6xl">
      <PageHeader
        title="Финансы"
        description="Управленческий учет (P&L), движения денег (ДДС) и налоги"
        hideMobileBar
      >
        <div className="flex flex-wrap items-center gap-2">
          {/* Period Mode Selector */}
          <Select
            value={periodMode}
            onValueChange={(val: "month" | "all") => setPeriodMode(val)}
          >
            <SelectTrigger className="w-[140px] rounded-xl border-slate-200 bg-white h-10 text-xs font-medium text-slate-700 shadow-none">
              <Filter className="h-3.5 w-3.5 mr-1.5 text-slate-400" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem value="month">По месяцам</SelectItem>
              <SelectItem value="all">За всё время</SelectItem>
            </SelectContent>
          </Select>

          {/* Month Selector */}
          {periodMode === "month" && (
            <div className="flex items-center bg-white rounded-xl border border-slate-200 h-10 px-1">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => navigateMonth(-1)}
                className="hover:bg-slate-100 rounded-lg h-8 w-8 text-slate-500 hover:text-slate-900"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="flex items-center gap-1.5 px-2 font-medium text-slate-800 text-xs whitespace-nowrap">
                <CalendarIcon className="h-3.5 w-3.5 text-slate-400" />
                <span>
                  {monthNames[selectedMonth - 1]} {selectedYear}
                </span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => navigateMonth(1)}
                className="hover:bg-slate-100 rounded-lg h-8 w-8 text-slate-500 hover:text-slate-900"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}

          <Button
            asChild
            variant="outline"
            className="rounded-xl border-slate-200 bg-white hover:bg-slate-50 font-medium text-slate-700 h-10 px-3.5 text-xs"
          >
            <Link href={`/clubs/${clubId}/finance/settings`}>
              <Settings className="h-3.5 w-3.5 mr-1.5 text-slate-500" />
              Настройки
            </Link>
          </Button>
        </div>
      </PageHeader>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-6">
        <PillTabs
          items={financeTabs}
          value={activeTab}
          onChange={setActiveTab}
        />

        <TabsContent value="overview" className="focus-visible:outline-none">
          <FinanceOverview
            analytics={analytics}
            accounts={accounts}
            onOpenTaxSettings={() => setActiveTab('taxes')}
          />
        </TabsContent>

        <TabsContent value="calendar" className="focus-visible:outline-none">
          <FinancePaymentCalendar
            clubId={clubId}
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            selectedMonth={selectedMonth}
            selectedYear={selectedYear}
            onRefresh={fetchData}
          />
        </TabsContent>

        <TabsContent value="transactions" className="focus-visible:outline-none">
          <FinanceTransactionsTable
            clubId={clubId}
            transactions={transactions}
            categories={categories}
            accounts={accounts}
            onRefresh={fetchData}
          />
        </TabsContent>

        <TabsContent value="dds" className="focus-visible:outline-none">
          <FinanceDDSReport ddsData={analytics?.dds_breakdown} />
        </TabsContent>

        <TabsContent value="taxes" className="focus-visible:outline-none">
          <FinanceTaxTab clubId={clubId} analytics={analytics} onSaved={() => fetchData()} />
        </TabsContent>
      </Tabs>
    </PageShell>
  )
}
