import Link from "next/link"
import { Settings2 } from "lucide-react"
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { getProducts, getCategories, getSupplies, getInventories, getWarehouses, getSuppliersForSelect, getClubSettings, getSalesAnalytics, getActiveShiftsForClub, getInventoryPageAccess, getShiftZoneOverview, getCombos } from "./actions"
import { ProductsTab } from "./_components/ProductsTab"
import { CombosTab } from "./_components/CombosTab"
import { SalesTab } from "./_components/SalesTab"
import { TransfersTab } from "./_components/TransfersTab"
import { SuppliesTab } from "./_components/SuppliesTab"
import { InventoryTab } from "./_components/InventoryTab"
import { SettingsTab } from "./_components/SettingsTab"
import { AbcAnalysisTab } from "./_components/AbcAnalysisTab"
import { PriceTagTemplateTab } from "./_components/PriceTagTemplateTab"
import { InventoryCatalogSubTabs, InventorySubTabs, InventoryTabsWrapper } from "./_components/InventoryTabsWrapper"
import { ShiftZonesOverviewTab } from "./_components/ShiftZonesOverviewTab"
import { InventoryErrorState } from "./_components/InventoryErrorState"
import { cookies } from "next/headers"
import { normalizeInventorySettings } from "@/lib/inventory-settings"
import { PageHeader, PageShell } from "@/components/layout/PageShell"

export default async function InventoryPage({ params, searchParams }: { params: Promise<{ clubId: string }>, searchParams: Promise<{ tab?: string, month?: string }> }) {
    const { clubId } = await params
    const { tab, month } = await searchParams
    const displayMonth = month || (() => {
        const now = new Date()
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    })()
    const userId = (await cookies()).get("session_user_id")?.value

    if (!userId) return <div className="p-8 text-red-500">Доступ запрещен. Пожалуйста, авторизуйтесь.</div>

    const access = await getInventoryPageAccess(clubId)

    if (!access.canManageInventory) {
        return <div className="p-8 text-red-500">Доступ к управлению складом закрыт для вашей роли.</div>
    }

    let clubSettings: any = null
    try {
        clubSettings = await getClubSettings(clubId)
    } catch (error: any) {
        const message = error?.message || "Не удалось загрузить настройки склада"
        return <InventoryErrorState clubId={clubId} message={message} />
    }

    const hasAdminPrivileges = access.isFullAccess
    const inventorySettings = normalizeInventorySettings(clubSettings?.inventory_settings)
    const isSuppliesEnabled = inventorySettings.supplies_enabled
    const isStockEnabled = inventorySettings.stock_enabled
    const isCashboxEnabled = (inventorySettings.cashbox_enabled && (inventorySettings.cashbox_warehouse_ids || []).length > 0) || Boolean(inventorySettings.smartshell_integration_enabled)
    const isShiftAccountabilityEnabled = inventorySettings.shift_accountability_mode === "WAREHOUSE"
    const settingsSubTabs = ["general", "categories", "warehouses", "suppliers"]
    const availableTabs = [
        "stock",
        "combos",
        "pricetags",
        ...(isCashboxEnabled ? ["sales"] : []),
        ...(isStockEnabled ? ["transfers"] : []),
        ...(isSuppliesEnabled ? ["supplies"] : []),
        ...(isShiftAccountabilityEnabled ? ["zones"] : []),
        ...(isStockEnabled ? ["inventory"] : []),
        ...(isStockEnabled ? ["abc-analysis"] : []),
        "settings",
    ]
    const requestedTab = tab || "stock"
    const isSettingsSubTab = settingsSubTabs.includes(requestedTab)
    const activeTab = availableTabs.includes(requestedTab) || isSettingsSubTab
        ? (isSettingsSubTab ? "settings" : requestedTab)
        : "stock"

    let products: any[] = []
    let combos: any[] = []
    let categories: any[] = []
    let supplies: any[] = []
    let inventories: any[] = []
    let warehouses: any[] = []
    let suppliers: any[] = []
    let sales: any[] = []
    let shifts: any[] = []
    let shiftZoneOverview: any = null

    const loadStartedAt = Date.now()
    try {
        if (inventorySettings.smartshell_integration_enabled && activeTab === "sales") {
            try {
                const { syncSmartShellShifts } = await import("@/lib/smartshell/shift-sync");
                await syncSmartShellShifts(clubId);
            } catch (syncErr) {
                console.error("SmartShell shift & payments sync error:", syncErr);
            }
        }

        const isCatalogGroup = ["stock", "combos", "pricetags"].includes(activeTab)
        const fetchProducts = isCatalogGroup || ["sales", "transfers", "supplies", "abc-analysis", "settings"].includes(activeTab)
        const fetchCombos = isCatalogGroup
        const fetchCategories = isCatalogGroup || ["inventory", "settings"].includes(activeTab)
        const fetchWarehouses = isCatalogGroup || ["sales", "transfers", "supplies", "inventory", "settings"].includes(activeTab)
        const fetchSales = activeTab === "sales"
        const fetchSupplies = activeTab === "supplies"
        const fetchZones = activeTab === "zones"
        const fetchInventory = activeTab === "inventory"

        const results = await Promise.all([
            fetchProducts ? getProducts(clubId, { includeArchived: true }) : Promise.resolve([]),
            fetchCategories ? getCategories(clubId) : Promise.resolve([]),
            fetchWarehouses ? getWarehouses(clubId) : Promise.resolve([]),
            fetchSupplies ? getSupplies(clubId) : Promise.resolve([]),
            fetchSupplies ? getSuppliersForSelect(clubId) : Promise.resolve([]),
            fetchInventory ? getInventories(clubId) : Promise.resolve([]),
            fetchSales ? getSalesAnalytics(clubId, 500, displayMonth) : Promise.resolve(null),
            fetchSales ? getActiveShiftsForClub(clubId) : Promise.resolve([]),
            fetchZones ? getShiftZoneOverview(clubId, displayMonth) : Promise.resolve(null),
            fetchCombos ? getCombos(clubId) : Promise.resolve([])
        ])

        products = Array.isArray(results[0]) ? results[0] : []
        categories = Array.isArray(results[1]) ? results[1] : []
        warehouses = Array.isArray(results[2]) ? results[2] : []
        supplies = Array.isArray(results[3]) ? results[3] : []
        suppliers = Array.isArray(results[4]) ? results[4] : []
        inventories = Array.isArray(results[5]) ? results[5] : []
        sales = Array.isArray(results[6]) ? results[6] : []
        shifts = Array.isArray(results[7]) ? results[7] : []
        shiftZoneOverview = results[8]
        combos = Array.isArray(results[9]) ? results[9] : []
        const loadMs = Date.now() - loadStartedAt
        if (loadMs >= 1000) {
            console.warn(`[InventoryPage Slow] club=${clubId} tab=${activeTab} ${loadMs}ms`)
        }
    } catch (error: any) {
        const message = error?.message || "Не удалось загрузить данные склада"
        return <InventoryErrorState clubId={clubId} message={message} />
    }

    const catalogSubTabs = [
        { value: "stock", label: "Товары" },
        { value: "combos", label: "Комбо" },
        { value: "pricetags", label: "Ценники" },
    ]
    const operationsSubTabs = [
        ...(isSuppliesEnabled ? [{ value: "supplies", label: "Поставки" }] : []),
        ...(isStockEnabled ? [{ value: "transfers", label: "Перемещения" }] : []),
    ]
    const auditSubTabs = [
        ...(isShiftAccountabilityEnabled ? [{ value: "zones", label: "Передача смен" }] : []),
        ...(isStockEnabled ? [{ value: "inventory", label: "Инвентаризации" }] : []),
    ]

    const activeGroup =
        ["stock", "combos", "pricetags"].includes(activeTab) ? "catalog"
        : ["supplies", "transfers"].includes(activeTab) ? "operations"
        : ["inventory", "zones"].includes(activeTab) ? "audit"
        : activeTab === "sales" ? "sales"
        : activeTab === "abc-analysis" ? "abc-analysis"
        : "settings"

    return (
        <PageShell maxWidth="6xl">
            <div className="space-y-6">
                <PageHeader
                    title="Склад"
                    description="Товары, поставки, перемещения, инвентаризации и аналитика"
                    hideMobileBar
                >
                    <Button asChild variant={activeTab === "settings" ? "default" : "outline"} className="w-full sm:w-auto">
                        <Link href={`/clubs/${clubId}/inventory?tab=settings`}>
                            <Settings2 className="mr-2 h-4 w-4" />
                            Настройки
                        </Link>
                    </Button>
                </PageHeader>

                <InventoryTabsWrapper
                    activeTab={activeTab}
                    defaultOperationsTab={operationsSubTabs[0]?.value || "supplies"}
                    defaultAuditTab={auditSubTabs[0]?.value || "inventory"}
                >
                    <TabsList className="flex w-full overflow-x-auto no-scrollbar border border-slate-200 bg-white sm:w-auto">
                        <TabsTrigger value="catalog">Товары</TabsTrigger>
                        {operationsSubTabs.length > 0 && (
                            <TabsTrigger value="operations">Операции</TabsTrigger>
                        )}
                        {auditSubTabs.length > 0 && (
                            <TabsTrigger value="audit">Учёт</TabsTrigger>
                        )}
                        {isCashboxEnabled && (
                            <TabsTrigger value="sales">Касса</TabsTrigger>
                        )}
                        {isStockEnabled && (
                            <TabsTrigger value="abc-analysis">Аналитика</TabsTrigger>
                        )}
                    </TabsList>

                    {activeGroup === "catalog" && (
                        <TabsContent value="catalog" className="mt-0 space-y-5">
                            <InventoryCatalogSubTabs
                                items={catalogSubTabs}
                                initialTab={activeTab}
                                stockContent={
                                    <ProductsTab
                                        products={products}
                                        categories={categories}
                                        warehouses={warehouses}
                                        currentUserId={userId}
                                        priceTagSettings={clubSettings.inventory_settings?.price_tag_settings}
                                        smartshellEnabled={Boolean(inventorySettings.smartshell_integration_enabled)}
                                    />
                                }
                                combosContent={
                                    <CombosTab
                                        clubId={clubId}
                                        combos={combos}
                                        products={products}
                                        smartshellEnabled={Boolean(inventorySettings.smartshell_integration_enabled)}
                                    />
                                }
                                pricetagsContent={
                                    <PriceTagTemplateTab
                                        products={products}
                                        currentUserId={userId}
                                        initialSettings={clubSettings.inventory_settings?.price_tag_settings}
                                        inventorySettings={clubSettings.inventory_settings}
                                    />
                                }
                            />
                        </TabsContent>
                    )}

                    {activeGroup === "operations" && operationsSubTabs.length > 0 && (
                        <TabsContent value="operations" className="mt-0 space-y-5">
                            <InventorySubTabs items={operationsSubTabs} value={activeTab} />
                            {activeTab === "transfers" && isStockEnabled ? (
                                <TransfersTab
                                    warehouses={warehouses}
                                    products={products}
                                    currentUserId={userId}
                                    isFullAccess={hasAdminPrivileges}
                                    inventorySettings={clubSettings.inventory_settings}
                                />
                            ) : isSuppliesEnabled ? (
                                <SuppliesTab
                                    supplies={supplies}
                                    products={products}
                                    warehouses={warehouses}
                                    suppliers={suppliers}
                                    currentUserId={userId}
                                />
                            ) : null}
                        </TabsContent>
                    )}

                    {activeGroup === "audit" && auditSubTabs.length > 0 && (
                        <TabsContent value="audit" className="mt-0 space-y-5">
                            <InventorySubTabs items={auditSubTabs} value={activeTab} />
                            {activeTab === "zones" && isShiftAccountabilityEnabled ? (
                                <ShiftZonesOverviewTab
                                    clubId={clubId}
                                    overview={shiftZoneOverview}
                                    currentMonth={month}
                                />
                            ) : isStockEnabled ? (
                                <InventoryTab
                                    inventories={inventories}
                                    categories={categories}
                                    warehouses={warehouses}
                                    currentUserId={userId}
                                    isOwner={hasAdminPrivileges}
                                    inventorySettings={clubSettings.inventory_settings}
                                />
                            ) : null}
                        </TabsContent>
                    )}

                    {activeGroup === "sales" && isCashboxEnabled && (
                        <TabsContent value="sales" className="mt-0">
                            <SalesTab
                                sales={sales}
                                shifts={shifts}
                                clubId={clubId}
                                warehouses={warehouses}
                                products={products}
                                currentUserId={userId}
                                inventorySettings={inventorySettings}
                                currentMonth={displayMonth}
                            />
                        </TabsContent>
                    )}

                    {activeGroup === "abc-analysis" && isStockEnabled && (
                        <TabsContent value="abc-analysis" className="mt-0">
                            <AbcAnalysisTab clubId={clubId} products={products} />
                        </TabsContent>
                    )}

                    {activeGroup === "settings" && (
                        <TabsContent value="settings" className="mt-0">
                            <SettingsTab
                                products={products}
                                categories={categories}
                                warehouses={warehouses}
                                currentUserId={userId}
                                inventorySettings={clubSettings.inventory_settings}
                            />
                        </TabsContent>
                    )}
                </InventoryTabsWrapper>
            </div>
        </PageShell>
    )
}
