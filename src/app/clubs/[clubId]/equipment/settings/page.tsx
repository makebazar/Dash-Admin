"use client"

import { FileText, MapPin, Settings2, Wrench } from "lucide-react"
import { useParams, useSearchParams } from "next/navigation"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PageShell, PageHeader } from "@/components/layout/PageShell"
import { InstructionsTab } from "./InstructionsTab"
import { EquipmentTypesTab } from "./EquipmentTypesTab"
import { ZonesSettingsTab } from "./ZonesSettingsTab"
import { MaintenanceCompletionSettingsTab } from "./MaintenanceCompletionSettingsTab"

export default function EquipmentSettingsPage() {
    const { clubId } = useParams()
    const searchParams = useSearchParams()
    const initialTab = searchParams.get("tab") === "zones"
        ? "zones"
        : searchParams.get("tab") === "types"
            ? "types"
            : searchParams.get("tab") === "maintenance"
                ? "maintenance"
            : "standards"

    return (
        <PageShell maxWidth="6xl">
            <div className="space-y-6">
                <PageHeader
                    title="Настройки оборудования"
                    description="Стандарты обслуживания, зоны, типы устройств и регламенты"
                    backHref={`/clubs/${clubId}/equipment`}
                    backLabel="Оборудование"
                />

                <Tabs defaultValue={initialTab} className="w-full space-y-6">
                    <TabsList className="flex w-full overflow-x-auto no-scrollbar border border-slate-200 bg-white sm:w-auto">
                        <TabsTrigger value="standards"><FileText className="mr-2 h-4 w-4" />Стандарты</TabsTrigger>
                        <TabsTrigger value="zones"><MapPin className="mr-2 h-4 w-4" />Зоны</TabsTrigger>
                        <TabsTrigger value="types"><Settings2 className="mr-2 h-4 w-4" />Типы оборудования</TabsTrigger>
                        <TabsTrigger value="maintenance"><Wrench className="mr-2 h-4 w-4" />Обслуживание</TabsTrigger>
                    </TabsList>

                    <TabsContent value="standards" className="mt-0 space-y-6">
                        <InstructionsTab />
                    </TabsContent>

                    <TabsContent value="zones" className="mt-0 space-y-6">
                        <ZonesSettingsTab clubId={clubId as string} />
                    </TabsContent>

                    <TabsContent value="types" className="mt-0 space-y-6">
                        <EquipmentTypesTab />
                    </TabsContent>

                    <TabsContent value="maintenance" className="mt-0 space-y-6">
                        <MaintenanceCompletionSettingsTab clubId={clubId as string} />
                    </TabsContent>
                </Tabs>
            </div>
        </PageShell>
    )
}
