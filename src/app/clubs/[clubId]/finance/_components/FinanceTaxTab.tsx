"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AlertTriangle } from "lucide-react"
import {
  REGIME_META,
  TAX_2027,
  DEFAULT_TAX_PARAMS,
  type TaxParams,
  type TaxRegime,
  type TaxResult,
  type VatMode,
} from "@/lib/tax-engine"

interface Props {
  clubId: string
  analytics: any
  onSaved: () => void
}

const money = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(Math.round(n || 0)) + " ₽"
const card = "bg-white rounded-2xl border border-slate-200"
const labelCls = "text-xs font-semibold text-slate-700"

const VAT_OPTIONS: { value: VatMode; label: string }[] = [
  { value: "none", label: "Без НДС (освобождение, доход до 20 млн ₽)" },
  { value: "vat5", label: "НДС 5% (УСН, без вычета входящего)" },
  { value: "vat7", label: "НДС 7% (УСН, доход выше 288 млн ₽)" },
  { value: "vat22", label: "НДС 22% (с вычетом входящего)" },
]

export function FinanceTaxTab({ clubId, analytics, onSaved }: Props) {
  const tax = analytics?.tax
  const summary = analytics?.summary
  const [regime, setRegime] = useState<TaxRegime>("usn6")
  const [params, setParams] = useState<TaxParams>(DEFAULT_TAX_PARAMS)
  const [patentCost, setPatentCost] = useState(12500)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!tax) return
    setRegime(tax.regime)
    setParams(tax.params)
    setPatentCost(Number(analytics?.tax_settings?.patent_cost) || 12500)
  }, [tax, analytics?.tax_settings?.patent_cost])

  if (!tax || !summary) return null

  const current: TaxResult = tax.current
  const comparison: TaxResult[] = tax.comparison
  const cheapest = comparison.reduce((a, b) => (b.total < a.total ? b : a), comparison[0])
  const vatPercent = Math.min(100, (tax.annual_income / TAX_2027.vatExemptLimit) * 100)
  const set = <K extends keyof TaxParams>(k: K, v: TaxParams[K]) => setParams((p) => ({ ...p, [k]: v }))

  const available = (Object.keys(REGIME_META) as TaxRegime[]).filter(
    (r) => REGIME_META[r].entities.includes(params.entity) && (!REGIME_META[r].risky || r === regime),
  )

  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch(`/api/clubs/${clubId}/finance/settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tax_regime: regime,
          custom_tax_rate: params.rate_income,
          patent_cost: patentCost,
          limit_exceeded: params.vat_mode !== "none",
          usn_categories: analytics?.tax_settings?.usn_categories || [],
          tax_params: params,
        }),
      })
      if (res.ok) onSaved()
      else alert("Ошибка сохранения налоговых настроек")
    } finally {
      setSaving(false)
    }
  }

  const usesVat22 = params.vat_mode === "vat22" || regime.startsWith("osno")

  return (
    <div className="space-y-6">
      {/* KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className={`${card} p-5`}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">Налоги за период</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">{money(current.total)}</p>
          <p className="text-xs text-slate-500 mt-3 pt-3 border-t border-slate-100">{REGIME_META[regime]?.label}</p>
        </div>
        <div className={`${card} p-5`}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">Чистая прибыль после налогов</p>
          <p className={`text-2xl font-bold tabular-nums ${current.netProfit >= 0 ? "text-emerald-700" : "text-rose-600"}`}>{money(current.netProfit)}</p>
          <p className="text-xs text-slate-500 mt-3 pt-3 border-t border-slate-100">
            Операционная прибыль {money(summary.profit)}
          </p>
        </div>
        <div className={`${card} p-5`}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">Налоговая нагрузка</p>
          <p className="text-2xl font-bold text-slate-900 tabular-nums">{current.burdenPercent.toFixed(1)}%</p>
          <p className="text-xs text-slate-500 mt-3 pt-3 border-t border-slate-100">от выручки {money(summary.total_income)}</p>
        </div>
      </div>

      {/* Warnings */}
      {current.warnings.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-1.5">
          {current.warnings.map((w, i) => (
            <p key={i} className="flex items-start gap-2 text-xs text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" /> {w}
            </p>
          ))}
        </div>
      )}

      {/* Breakdown */}
      <div className={`${card} p-5`}>
        <h3 className="text-sm font-semibold text-slate-900 pb-3.5 border-b border-slate-100">Как посчитан налог за период ({tax.months} мес.)</h3>
        <div className="divide-y divide-slate-100">
          {current.lines.map((l, i) => (
            <div key={i} className="py-3 flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900">{l.label}</p>
                {l.note && <p className="text-xs text-slate-500 mt-0.5">{l.note}</p>}
              </div>
              <span className={`text-sm font-semibold tabular-nums whitespace-nowrap ${l.amount < 0 ? "text-emerald-700" : "text-slate-900"}`}>
                {l.amount < 0 ? "−" : ""}{money(Math.abs(l.amount))}
              </span>
            </div>
          ))}
          <div className="pt-3 flex justify-between items-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Итого к уплате</span>
            <span className="text-base font-bold text-slate-900 tabular-nums">{money(current.total)}</span>
          </div>
        </div>
      </div>

      {/* Comparison */}
      <div className={`${card} overflow-hidden`}>
        <div className="p-5 pb-3">
          <h3 className="text-sm font-semibold text-slate-900">Сравнение режимов на ваших цифрах</h3>
          <p className="text-xs text-slate-500 mt-1">Те же доходы и расходы за период, пересчитанные по каждому режиму. Выгоднее всего: <b>{cheapest.label}</b>.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/70 border-y border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3">Режим</th>
                <th className="px-5 py-3 text-right">Налоги</th>
                <th className="px-5 py-3 text-right">Нагрузка</th>
                <th className="px-5 py-3 text-right">Чистая прибыль</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {comparison.map((r) => (
                <tr key={r.regime} className={r.regime === regime ? "bg-slate-50/70" : ""}>
                  <td className="px-5 py-3 font-medium text-slate-900">
                    {r.label}
                    {r.regime === regime && <span className="ml-2 rounded-full border border-slate-300 px-2 py-0.5 text-[10px] font-medium text-slate-600">ваш режим</span>}
                    {r.regime === cheapest.regime && <span className="ml-2 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">минимум</span>}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums font-semibold text-slate-900">{money(r.total)}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-slate-600">{r.burdenPercent.toFixed(1)}%</td>
                  <td className="px-5 py-3 text-right tabular-nums text-slate-900">{money(r.netProfit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* VAT threshold */}
      <div className={`${card} p-5`}>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-slate-900">Порог НДС для УСН/АУСН: {money(TAX_2027.vatExemptLimit)}</h3>
          <span className="text-xs text-slate-500 tabular-nums">{money(tax.annual_income)} за 12 мес.</span>
        </div>
        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
          <div className={`h-full rounded-full ${vatPercent >= 100 ? "bg-rose-500" : vatPercent >= 80 ? "bg-amber-500" : "bg-slate-900"}`} style={{ width: `${vatPercent}%` }} />
        </div>
        <p className="text-xs text-slate-500 mt-2">
          {vatPercent >= 100
            ? "Порог превышен: НДС платится с 1-го числа месяца, следующего за превышением."
            : `Использовано ${vatPercent.toFixed(0)}% порога. При превышении придётся платить НДС 5%/7% (без вычета) или 22% (с вычетом).`}
        </p>
      </div>

      {/* Params */}
      <div className={`${card} p-5 space-y-5`}>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Параметры налогообложения</h3>
          <p className="text-xs text-slate-500 mt-1">Сохраняются для клуба и используются во всех расчётах прибыли.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label className={labelCls}>Кто платит налоги</Label>
            <Select
              value={params.entity}
              onValueChange={(v: "ip" | "ooo") => {
                set("entity", v)
                if (!REGIME_META[regime].entities.includes(v)) setRegime("usn6")
              }}
            >
              <SelectTrigger className="rounded-xl h-11 border-slate-200"><SelectValue /></SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="ip">ИП</SelectItem>
                <SelectItem value="ooo">ООО</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className={labelCls}>НДС</Label>
            <Select value={params.vat_mode} onValueChange={(v: VatMode) => set("vat_mode", v)}>
              <SelectTrigger className="rounded-xl h-11 border-slate-200"><SelectValue /></SelectTrigger>
              <SelectContent className="rounded-xl">
                {VAT_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-2">
          <Label className={labelCls}>Система налогообложения</Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {available.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRegime(r)}
                className={`text-left p-4 rounded-2xl border transition-colors ${
                  regime === r ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 hover:border-slate-300 bg-slate-50/50 text-slate-900"
                }`}
              >
                <span className="font-bold text-sm">{REGIME_META[r].label}</span>
                <p className={`text-xs mt-1 ${regime === r ? "text-slate-300" : "text-slate-500"}`}>{REGIME_META[r].desc}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label className={labelCls}>Ставка УСН «Доходы», % (регион 1–6)</Label>
            <Input type="number" min={1} max={6} step="0.5" value={params.rate_income} onChange={(e) => set("rate_income", Number(e.target.value))} className="rounded-xl h-11 border-slate-200" />
          </div>
          <div className="space-y-1.5">
            <Label className={labelCls}>Ставка УСН «Доходы-Расходы», % (регион 5–15)</Label>
            <Input type="number" min={5} max={15} step="0.5" value={params.rate_profit} onChange={(e) => set("rate_profit", Number(e.target.value))} className="rounded-xl h-11 border-slate-200" />
          </div>
          {usesVat22 && (
            <div className="space-y-1.5">
              <Label className={labelCls}>Доля расходов с входящим НДС, % (аренда, железо, товар; без зарплаты)</Label>
              <Input type="number" min={0} max={100} value={params.vat_expense_share} onChange={(e) => set("vat_expense_share", Number(e.target.value))} className="rounded-xl h-11 border-slate-200" />
            </div>
          )}
          {(regime === "patent_usn6" || regime === "patent_usn15") && (
            <div className="space-y-1.5">
              <Label className={labelCls}>Стоимость патента в месяц, ₽</Label>
              <Input type="number" min={0} value={patentCost} onChange={(e) => setPatentCost(Number(e.target.value))} className="rounded-xl h-11 border-slate-200" />
            </div>
          )}
        </div>

        <div className="space-y-3">
          <label className="flex items-center gap-3 text-xs text-slate-700 font-medium cursor-pointer">
            <input type="checkbox" checked={params.has_employees} onChange={(e) => set("has_employees", e.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-slate-900" />
            Есть сотрудники по трудовым договорам (налог УСН «Доходы» уменьшается не более чем на 50%)
          </label>
          {params.has_employees && (
            <div className="space-y-1.5 max-w-sm">
              <Label className={labelCls}>Страховые взносы за сотрудников в месяц, ₽</Label>
              <Input type="number" min={0} value={params.staff_contributions_month} onChange={(e) => set("staff_contributions_month", Number(e.target.value))} className="rounded-xl h-11 border-slate-200" />
            </div>
          )}
          {params.entity === "ip" && (
            <label className="flex items-center gap-3 text-xs text-slate-700 font-medium cursor-pointer">
              <input type="checkbox" checked={params.own_contributions} onChange={(e) => set("own_contributions", e.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-slate-900" />
              Учитывать страховые взносы ИП «за себя» ({money(TAX_2027.fixedContributionIp)} в год + 1% свыше 300 000 ₽). Отключите, если уже внесли их в расходы.
            </label>
          )}
        </div>

        <div className="pt-4 border-t border-slate-100 flex justify-end">
          <Button onClick={save} disabled={saving} className="rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs h-11 px-8 font-bold">
            {saving ? "Сохранение..." : "Сохранить и пересчитать"}
          </Button>
        </div>
      </div>

      {/* Reference */}
      <div className={`${card} p-5 space-y-3`}>
        <h3 className="text-sm font-semibold text-slate-900">Справка: налоги компьютерного клуба в {TAX_2027.year} году</h3>
        <ul className="space-y-2 text-xs text-slate-600 leading-relaxed list-disc pl-4">
          <li><b>Подходят:</b> УСН «Доходы» и «Доходы-Расходы», АУСН (в регионах эксперимента), ОСНО. Основной ОКВЭД клуба — 93.29.4.</li>
          <li><b>Не подходят:</b> НПД (самозанятость) и, как правило, патент: деятельность компьютерных клубов не входит в перечень ПСН, ФНС оспаривает «прокатные» патенты.</li>
          <li><b>УСН «Доходы»:</b> 6% (регион 1–6%). Налог уменьшается на взносы: ИП без сотрудников — до 100%, с сотрудниками — до 50%.</li>
          <li><b>УСН «Доходы-Расходы»:</b> 15% (регион 5–15%) с прибыли; минимум 1% от выручки. Выгодно при больших затратах на железо и аренду.</li>
          <li><b>НДС на УСН:</b> порог освобождения {money(TAX_2027.vatExemptLimit)} в год. Выше — НДС 5% (до {money(TAX_2027.vatRate5Limit)}), 7% (до {money(TAX_2027.usnIncomeLimit)}) без вычета входящего, либо общий 22% с вычетом.</li>
          <li><b>АУСН:</b> 8% с доходов или 20% с прибыли (минимум 3%), лимит {money(TAX_2027.ausnLimit)} и 5 сотрудников, налог считает ФНС по данным банка.</li>
          <li><b>ОСНО:</b> ИП — НДФЛ 13/15/18/20/22% по шкале; ООО — налог на прибыль 25%; плюс НДС 22%.</li>
          <li><b>Взносы ИП за себя:</b> {money(TAX_2027.fixedContributionIp)} + 1% с дохода свыше 300 000 ₽ (потолок допвзноса {money(TAX_2027.onePercentCap)}).</li>
          <li>Расчёт управленческий и приблизительный: не учитывает авансовые платежи, вычеты по кварталам и региональные льготы. Окончательные цифры подтверждайте у бухгалтера.</li>
        </ul>
      </div>
    </div>
  )
}
