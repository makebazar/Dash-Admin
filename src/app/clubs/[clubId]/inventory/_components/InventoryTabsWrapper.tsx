"use client"

import { useEffect, useState, useTransition } from "react"
import { Tabs } from "@/components/ui/tabs"
import { PillTabs } from "@/components/layout/PageShell"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"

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
    const [isPending, startTransition] = useTransition()
    const serverGroup = getInventoryGroup(activeTab)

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
        startTransition(() => {
            router.push(url.pathname + url.search, { scroll: false })
        })
    }

    return (
        <Tabs
            value={serverGroup}
            onValueChange={handleTabChange}
            className={cn("w-full space-y-6 transition-opacity", isPending && "opacity-60 cursor-wait")}
            aria-busy={isPending}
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
    const [isPending, startTransition] = useTransition()
    const [pendingValue, setPendingValue] = useState<string | null>(null)

    useEffect(() => {
        setPendingValue(null)
    }, [value])

    if (items.length <= 1) return null

    return (
        <PillTabs
            items={items}
            value={isPending && pendingValue ? pendingValue : value}
            onChange={(val) => {
                const url = new URL(window.location.href)
                url.searchParams.set("tab", val)
                setPendingValue(val)
                startTransition(() => {
                    router.push(url.pathname + url.search, { scroll: false })
                })
            }}
        />
    )
}

export function InventoryCatalogSubTabs({
    items,
    initialTab,
    stockContent,
    combosContent,
    pricetagsContent,
}: {
    items: { value: string; label: string; count?: number }[]
    initialTab: string
    stockContent: React.ReactNode
    combosContent: React.ReactNode
    pricetagsContent: React.ReactNode
}) {
    const [tab, setTab] = useState(
        initialTab === "combos" || initialTab === "pricetags" ? initialTab : "stock",
    )

    useEffect(() => {
        if (initialTab === "stock" || initialTab === "combos" || initialTab === "pricetags") {
            setTab(initialTab)
        }
    }, [initialTab])

    const handleChange = (val: string) => {
        setTab(val)
        const url = new URL(window.location.href)
        url.searchParams.set("tab", val)
        window.history.replaceState({}, "", url.pathname + url.search)
    }

    return (
        <>
            <PillTabs items={items} value={tab} onChange={handleChange} />
            {tab === "combos"
                ? combosContent
                : tab === "pricetags"
                  ? pricetagsContent
                  : stockContent}
        </>
    )
}
