"use client"

import { Tabs } from "@/components/ui/tabs"
import { PillTabs } from "@/components/layout/PageShell"
import { useRouter } from "next/navigation"

export type InventoryGroupTab = "catalog" | "operations" | "audit" | "sales" | "abc-analysis" | "settings"

const SETTINGS_SUB_TABS = ["settings", "general", "categories", "warehouses", "suppliers"]

export function getInventoryGroup(tab: string): InventoryGroupTab {
    if (tab === "stock" || tab === "combos" || tab === "pricetags") return "catalog"
    if (tab === "supplies" || tab === "transfers") return "operations"
    if (tab === "inventory" || tab === "zones") return "audit"
    if (tab === "sales") return "sales"
    if (tab === "abc-analysis") return "abc-analysis"
    if (SETTINGS_SUB_TABS.includes(tab)) return "settings"
    return "catalog"
}

export function InventoryTabsWrapper({
    children,
    activeTab,
    defaultOperationsTab = "supplies",
    defaultAuditTab = "inventory",
}: {
    children: React.ReactNode
    activeTab: string
    defaultOperationsTab?: string
    defaultAuditTab?: string
}) {
    const router = useRouter()

    const handleTabChange = (group: string) => {
        const targetTab =
            group === "catalog"
                ? "stock"
                : group === "operations"
                  ? defaultOperationsTab
                  : group === "audit"
                    ? defaultAuditTab
                    : group
        const url = new URL(window.location.href)
        url.searchParams.set("tab", targetTab)
        router.push(url.pathname + url.search, { scroll: false })
    }

    return (
        <Tabs
            value={getInventoryGroup(activeTab)}
            onValueChange={handleTabChange}
            className="w-full space-y-6"
        >
            {children}
        </Tabs>
    )
}

export function InventorySubTabs({
    items,
    value,
}: {
    items: { value: string; label: string; count?: number }[]
    value: string
}) {
    const router = useRouter()

    if (items.length <= 1) return null

    return (
        <PillTabs
            items={items}
            value={value}
            onChange={(val) => {
                const url = new URL(window.location.href)
                url.searchParams.set("tab", val)
                router.push(url.pathname + url.search, { scroll: false })
            }}
        />
    )
}
