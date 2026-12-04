"use client"

interface FinanceOverviewProps {
  analytics: any
  accounts: any[]
  onOpenTaxSettings: () => void
}

const formatMoney = (amount: number) => {
  return new Intl.NumberFormat('ru-RU', {
    maximumFractionDigits: 0
  }).format(amount) + ' ₽'
}

export function FinanceOverview({
  analytics,
  accounts,
  onOpenTaxSettings
}: FinanceOverviewProps) {
  const summary = analytics?.summary || {
    total_income: 0,
    total_expense: 0,
    profit: 0,
    calculated_tax: 0,
    net_profit: 0,
    tax_base_text: '',
    profitability: 0
  }

  const topExpenses = analytics?.top_expenses || []

  // Bar COGS & Sales calculations
  const barIncome = parseFloat(summary.bar_sales || 0)
  const barCogs = parseFloat(summary.bar_cogs || 0)
  const barGrossMargin = parseFloat(summary.bar_gross_margin || 0)
  const barMarginPercent = summary.bar_margin_percent || 0

  return (
    <div className="space-y-6">
      {/* Summary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Revenue Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between h-full min-h-[140px]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Выручка
            </p>
            <p className="text-2xl font-bold text-slate-900 tracking-tight whitespace-nowrap tabular-nums">
              {formatMoney(summary.total_income)}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 pt-3 border-t border-slate-100 mt-4">
            <span>Операционная выручка</span>
            <span className="font-semibold text-slate-900 tabular-nums">{summary.income_count || 0} приходов</span>
          </div>
        </div>

        {/* 2. Expenses Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between h-full min-h-[140px]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Расходы
            </p>
            <p className="text-2xl font-bold text-slate-900 tracking-tight whitespace-nowrap tabular-nums">
              {formatMoney(summary.total_expense)}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 pt-3 border-t border-slate-100 mt-4">
            <span>Операционные издержки</span>
            <span className="font-semibold text-slate-900 tabular-nums">{summary.expense_count || 0} расходов</span>
          </div>
        </div>

        {/* 3. Operating Profit Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between h-full min-h-[140px]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Операционная прибыль
            </p>
            <p className="text-2xl font-bold text-slate-900 tracking-tight whitespace-nowrap tabular-nums">
              {formatMoney(summary.profit)}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 pt-3 border-t border-slate-100 mt-4">
            <span>Рентабельность</span>
            <span className="font-semibold text-slate-900 tabular-nums">{summary.profitability}%</span>
          </div>
        </div>

        {/* 4. Net Profit Card */}
        <div className="bg-white rounded-2xl border border-slate-900 p-5 flex flex-col justify-between h-full min-h-[140px]">
          <div>
            <div className="flex justify-between items-center mb-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Чистая прибыль
              </p>
              <span className="text-[11px] font-medium text-slate-500">
                P&L итог
              </span>
            </div>
            <p className={`text-2xl font-bold tracking-tight whitespace-nowrap tabular-nums ${summary.net_profit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
              {formatMoney(summary.net_profit)}
            </p>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 pt-3 border-t border-slate-100 mt-4">
            <span>Расчетный налог</span>
            <span className="font-semibold text-rose-600 tabular-nums">-{formatMoney(summary.calculated_tax)}</span>
          </div>
          {summary.tax_base_text && (
            <p className="text-[11px] text-slate-400 mt-2 leading-snug">{summary.tax_base_text}</p>
          )}
        </div>
      </div>

      {/* Bar Margin & Account Balances Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Bar Margin Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-2">
              <span className="font-semibold text-sm text-slate-900">Маржинальность бара</span>
              <span className="text-xs font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded-full tabular-nums">
                Маржа {barMarginPercent}%
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              <div className="py-3 flex justify-between items-center">
                <span className="text-xs text-slate-500">Выручка бара</span>
                <span className="text-sm font-semibold text-slate-900 tabular-nums">{formatMoney(barIncome)}</span>
              </div>

              <div className="py-3 flex justify-between items-center">
                <span className="text-xs text-slate-500">Себестоимость товара (COGS)</span>
                <span className="text-sm font-semibold text-rose-600 tabular-nums">-{formatMoney(barCogs)}</span>
              </div>

              <div className="py-3 flex justify-between items-center">
                <span className="text-xs text-slate-500">Валовая прибыль бара</span>
                <span className="text-sm font-semibold text-emerald-700 tabular-nums">{formatMoney(barGrossMargin)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Account Balances Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-2">
              <span className="font-semibold text-sm text-slate-900">Остатки на счетах</span>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {accounts.length} счета
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {accounts.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">Счета не добавлены</p>
              ) : (
                accounts.map((acc) => (
                  <div key={acc.id} className="py-3 flex items-center justify-between">
                    <div>
                      <p className="font-medium text-xs text-slate-900">{acc.name}</p>
                      <p className="text-[11px] text-slate-400">{({ cash: 'Касса', bank: 'Банковский счет', card: 'Терминал' } as Record<string, string>)[acc.account_type] || 'Другое'}</p>
                    </div>
                    <span className="font-semibold text-sm text-slate-900 tabular-nums">
                      {formatMoney(parseFloat(acc.current_balance || 0))}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Top Expense Categories */}
      {topExpenses.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="pb-3.5 border-b border-slate-100 mb-4">
            <span className="font-semibold text-sm text-slate-900">Топ статей расходов</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {topExpenses.map((exp: any, idx: number) => (
              <div key={idx} className="p-3.5 border border-slate-200/70 rounded-xl bg-slate-50/50">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">{exp.category_name}</p>
                <p className="text-base font-bold text-slate-900 mt-1 tabular-nums">{formatMoney(exp.total_amount)}</p>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{exp.transaction_count} операций</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
