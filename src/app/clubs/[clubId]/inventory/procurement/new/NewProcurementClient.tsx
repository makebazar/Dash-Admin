"use client"

import { useState, useTransition } from "react"
import { ArrowLeft, Calculator, Package, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { PageHeader, PageShell } from "@/components/layout/PageShell"
import { useRouter } from "next/navigation"
import { generateProcurementList } from "../../actions"
import { cn } from "@/lib/utils"
import Link from "next/link"
import { useUiDialogs } from "../../_components/useUiDialogs"

interface NewProcurementClientProps {
    clubId: string
    currentUserId: string
}

export function NewProcurementClient({ clubId, currentUserId }: NewProcurementClientProps) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()
    const { showMessage } = useUiDialogs()

    const [procurementMode, setProcurementMode] = useState<"optimized" | "full">("optimized")

    const handleGenerate = async () => {
        startTransition(async () => {
            try {
                const listId = await generateProcurementList(clubId, currentUserId, procurementMode)
                // Optionally redirect to the newly created list details page if we have one. 
                // For now we go back to the procurement tab, and user can click it.
                router.push(`/clubs/${clubId}/inventory?tab=procurement`)
                router.refresh()
            } catch (e) {
                console.error(e)
                showMessage({ title: "Ошибка", description: "Ошибка при создании списка" })
            }
        })
    }

    return (
        <PageShell maxWidth="6xl">
            <div className="space-y-6">
                <PageHeader
                    title="Сформировать заказ"
                    description="Выберите стратегию: экономный список только по ключевым позициям или расширенное пополнение всего ассортимента"
                    backHref={`/clubs/${clubId}/inventory?tab=procurement`}
                    backLabel="Закупки"
                    mobileActions={
                        <Button onClick={handleGenerate} disabled={isPending} className="flex-1 min-w-0">
                            {isPending ? <RefreshCw className="mr-1.5 h-4 w-4 animate-spin shrink-0" /> : <Calculator className="mr-1.5 h-4 w-4 shrink-0" />}
                            <span className="truncate">Создать</span>
                        </Button>
                    }
                >
                    <Button variant="outline" onClick={() => router.push(`/clubs/${clubId}/inventory?tab=procurement`)}>
                        Отмена
                    </Button>
                    <Button onClick={handleGenerate} disabled={isPending}>
                        {isPending ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Calculator className="mr-2 h-4 w-4" />}
                        Создать список
                    </Button>
                </PageHeader>

                <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden p-4 sm:p-6 space-y-4">
                    <button
                        type="button"
                        onClick={() => setProcurementMode("optimized")}
                        className={cn(
                            "w-full rounded-2xl border p-5 sm:p-6 text-left transition-all relative overflow-hidden",
                            procurementMode === "optimized" ? "border-slate-900 bg-slate-50/70" : "border-slate-200 bg-white hover:bg-slate-50"
                        )}
                    >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="pr-4">
                                <p className="font-bold text-slate-900 text-lg">Жёстко оптимизированная</p>
                                <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">
                                    Фокус на категориях A/B. Категория C вообще не попадает в автозакупку.
                                </p>
                            </div>
                            <Badge className="bg-slate-900 text-white border-none font-bold text-xs uppercase px-3 py-1 self-start sm:self-center shrink-0">
                                Экономно
                            </Badge>
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => setProcurementMode("full")}
                        className={cn(
                            "w-full rounded-2xl border p-5 sm:p-6 text-left transition-all relative overflow-hidden",
                            procurementMode === "full" ? "border-slate-900 bg-slate-50/70" : "border-slate-200 bg-white hover:bg-slate-50"
                        )}
                    >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="pr-4">
                                <p className="font-bold text-slate-900 text-lg">Полное пополнение</p>
                                <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">
                                    Шире покрывает категории A/B/C и подходит, когда нужно восстановить ассортимент.
                                </p>
                            </div>
                            <Badge className="bg-slate-100 text-slate-700 border-none font-bold text-xs uppercase px-3 py-1 self-start sm:self-center shrink-0">
                                Шире список
                            </Badge>
                        </div>
                    </button>
                </div>
            </div>
        </PageShell>
    )
}
