"use client";

import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { getMonthRangeInTimezone } from "@/lib/utils";
import { SSEProvider } from "@/hooks/use-pos-web-socket";
import {
  ShiftBonusScaleCard,
  PeriodKpiScaleCard,
  ChecklistScaleCard,
  MaintenanceScaleCard,
  PerUnitBonusCard,
  type LiveShiftMetrics,
} from "@/components/employee/GoalsScalesGrid";
import { SalarySummaryWidget } from "@/components/employee/salary/SalarySummaryWidget";
import { normalizeInventorySettings } from "@/lib/inventory-settings";
import { ShiftClosingWizard } from "./_components/ShiftClosingWizard";
import { ShiftOpeningWizard } from "./_components/ShiftOpeningWizard";
import { EmployeeSupplyWizard } from "./_components/EmployeeSupplyWizard";
import { EmployeeWriteOffWizard } from "./_components/EmployeeWriteOffWizard";
import { EmployeeTransferWizard } from "./_components/EmployeeTransferWizard";
import { EmployeeSignageControlCard } from "./_components/EmployeeSignageControlCard";
import { EmployeePromoControlCard } from "./_components/EmployeePromoControlCard";
import { EmployeeExpirationWidget } from "./_components/EmployeeExpirationWidget";
import { PriceCalculatorButton } from "@/components/club/PriceCalculatorButton";
import { useIsMobile } from "@/hooks/use-mobile";
import { EmployeeDashboardGrid } from "@/components/employee/EmployeeDashboardGrid";
import {
  applyRglLayout,
  buildDefaultGridLayout,
  mergeGridLayout,
  setGridItemHidden,
  stepMoveGridItem,
  type DashboardGridItem,
  type DashboardWidgetSpec,
} from "@/lib/employee-dashboard-layout";

type ShiftAccountabilityStatusResponse = {
  mode: "DISABLED" | "WAREHOUSE";
  enabled: boolean;
  ready: boolean;
  warehouses_count: number;
  configured_warehouses: Array<{
    id: number;
    name: string;
    shift_zone_key: "BAR" | "FRIDGE" | "SHOWCASE" | "BACKROOM";
    shift_zone_label: string;
  }>;
  issues: string[];
};

interface ClubInfo {
  id: number;
  name: string;
  role: string;
  public_id?: string;
  timezone?: string;
  promo_settings?: {
    is_promo_active?: boolean;
    ticket_price?: number;
  };
  inventory_settings?: {
    employee_default_metric_key?: string;
    employee_allowed_warehouse_ids?: number[];
    sales_capture_mode?: "SHIFT";
    inventory_timing?: "END_SHIFT";
    shift_accountability_mode?: "DISABLED" | "WAREHOUSE";
  };
}

interface ActiveShift {
  id: string | number;
  check_in: string;
  total_hours: number;
  report_data?: any;
}

interface Stats {
  today_hours: number;
  week_hours: number;
  total_hours: number;
  week_earnings: number;
  month_earnings: number;
  hourly_rate: number;
  kpi_bonus: number;
  last_week_hours?: number;
  breakdown?: {
    base_salary: number;
    shift_bonuses: number;
    checklist_bonuses: number;
    maintenance_bonuses: number;
    maintenance_penalty: number;
    promo_kpi_bonus: number;
    revenue_kpi_bonuses: number;
    bar_deductions: number;
    zone_deductions?: number;
    revenue_kpi_breakdown?: Array<{
      name: string;
      amount: number;
      metPercent?: number;
      is_virtual: boolean;
    }>;
    virtual_bonuses?: {
      checklist: number;
      maintenance: number;
      maintenance_penalty?: number;
      revenue: number;
      total: number;
    };
  };
}

async function fetchShiftAccountabilityStatus(
  clubId: string,
): Promise<ShiftAccountabilityStatusResponse> {
  const res = await fetch(
    `/api/employee/clubs/${clubId}/shift-accountability`,
    { cache: "no-store" },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data.error || "Не удалось загрузить статус сменной ответственности",
    );
  }
  return data as ShiftAccountabilityStatusResponse;
}

async function fetchHasOpenZoneSnapshot(
  clubId: string,
  shiftId: string | number,
) {
  const res = await fetch(
    `/api/employee/clubs/${clubId}/shifts/${shiftId}/open-snapshot`,
    { cache: "no-store" },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || "Не удалось проверить приемку остатков");
  }
  return Boolean(data.has_snapshot);
}

export default function EmployeeClubPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const router = useRouter();
  const [clubId, setClubId] = useState<string>("");
  const [club, setClub] = useState<ClubInfo | null>(null);
  const [employeeClubs, setEmployeeClubs] = useState<ClubInfo[]>([]);
  const [activeShift, setActiveShift] = useState<ActiveShift | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [kpiData, setKpiData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [pendingTasksCount, setPendingTasksCount] = useState(0);
  const [reworkTasksCount, setReworkTasksCount] = useState(0);
  const [assignmentsCount, setAssignmentsCount] = useState(0);
  const [clubTasks, setClubTasks] = useState<any[]>([]);
  const [isUpdatingTask, setIsUpdatingTask] = useState<string | null>(null);

  const [isSupplyWizardOpen, setIsSupplyWizardOpen] = useState(false);
  const [isWriteOffWizardOpen, setIsWriteOffWizardOpen] = useState(false);
  const [isTransferWizardOpen, setIsTransferWizardOpen] = useState(false);
  // Report Modal State
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  // SmartShell: диалог ввода наличных при открытии смены
  const [isSsCashDialogOpen, setIsSsCashDialogOpen] = useState(false);
  const [ssCashInput, setSsCashInput] = useState("0");
  const pendingEvalCallbackRef = useRef<((newShiftId: string) => Promise<void>) | null>(null);
  // SmartShell: данные SS смены для wizard'а закрытия
  // Используем ref для синхронного доступа + state для ре-рендера
  const ssShiftDataRef = useRef<{ reportData: Record<string, any>; fieldMapping: Record<string, string> } | null>(null);
  const [ssShiftData, setSsShiftData] = useState<{ reportData: Record<string, any>; fieldMapping: Record<string, string> } | null>(null);
  const [hasShiftAccountability, setHasShiftAccountability] = useState<
    boolean | null
  >(null);
  const [hasOpenZoneSnapshotDraft, setHasOpenZoneSnapshotDraft] =
    useState(false);
  const [hasPendingZoneStartAcceptance, setHasPendingZoneStartAcceptance] =
    useState(false);
  const [reportTemplate, setReportTemplate] = useState<any>(null);

  const isMobile = useIsMobile();

  // Checklist State
  const [checklistTemplates, setChecklistTemplates] = useState<any[]>([]);
  const [isHandoverOpen, setIsHandoverOpen] = useState(false);
  const [handoverTemplate, setHandoverTemplate] = useState<any>(null);

  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [employeeAccess, setEmployeeAccess] = useState<any>(null);
  const [availableShiftRoles, setAvailableShiftRoles] = useState<
    { id: number; name: string }[]
  >([]);
  const [selectedShiftRoleId, setSelectedShiftRoleId] = useState<number | null>(
    null,
  );
  const normalizedInventorySettings = useMemo(
    () => normalizeInventorySettings(club?.inventory_settings),
    [club?.inventory_settings],
  );
  const isEmployeeAccessLoaded = employeeAccess !== null;
  const employeeSettings = employeeAccess?.settings || {};
  const shiftEndMode = employeeSettings.shift_end_mode;
  const canUseShiftReport =
    isEmployeeAccessLoaded && shiftEndMode !== "NO_REPORT";
  const canUseInventoryActions =
    isEmployeeAccessLoaded &&
    employeeSettings.inventory_actions_enabled !== false;
  const canUseShiftZoneHandover =
    isEmployeeAccessLoaded &&
    employeeSettings.shift_zone_handover_enabled !== false;
  const canUseEmployeeChecklists =
    isEmployeeAccessLoaded &&
    (employeeSettings.handover_checklist_on_start !== "DISABLED" ||
      employeeSettings.closing_checklist_enabled === true);
  const canStartShift =
    isEmployeeAccessLoaded && employeeSettings.shift_start_enabled !== false;

  const isSuppliesEnabled =
    normalizedInventorySettings.supplies_enabled && canUseInventoryActions;
  const isStockEnabled =
    normalizedInventorySettings.stock_enabled && canUseInventoryActions;
  const isCashboxEnabled =
    !normalizedInventorySettings.dashlock_integration_enabled &&
    normalizedInventorySettings.cashbox_enabled &&
    (normalizedInventorySettings.cashbox_warehouse_ids || []).length > 0 &&
    canUseInventoryActions;
  const canUseEmployeeWriteOff =
    isStockEnabled && normalizedInventorySettings.employee_writeoff_enabled;
  const canUseEmployeeTransfer =
    isStockEnabled && normalizedInventorySettings.employee_transfer_enabled;

  const formatCurrency = (amount: number) => {
    return (
      new Intl.NumberFormat("ru-RU", {
        style: "decimal",
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }).format(amount) + " ₽"
    );
  };

  const [liveShiftData, setLiveShiftData] = useState<LiveShiftMetrics | null>(
    null,
  );
  const [isRefreshingLive, setIsRefreshingLive] = useState(false);
  const [hideSalary, setHideSalary] = useState(true);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("employee_hide_salary");
      if (saved === "0") setHideSalary(false);
      else if (saved === "1") setHideSalary(true);
    } catch {
      // ignore
    }
  }, []);

  const toggleHideSalary = useCallback(() => {
    setHideSalary((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("employee_hide_salary", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const fetchLiveShiftMetrics = useCallback(
    async (cId: string, shiftId?: string | number | null) => {
      if (!cId) return;
      setIsRefreshingLive(true);
      try {
        const qs = shiftId ? `?shiftId=${encodeURIComponent(String(shiftId))}` : "";
        const res = await fetch(
          `/api/employee/clubs/${cId}/smartshell-shift-data${qs}`,
          { cache: "no-store" },
        );
        if (!res.ok) return;
        const data = await res.json();
        setLiveShiftData({
          enabled: Boolean(data?.enabled),
          provider: data?.provider,
          reportData: data?.reportData || null,
          fieldMapping: data?.fieldMapping || {},
          updatedAt: new Date().toLocaleTimeString("ru-RU", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        });
      } catch {
        // Ignore transient sync failures
      } finally {
        setIsRefreshingLive(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!clubId || !activeShift?.id) {
      setLiveShiftData(null);
      return;
    }
    fetchLiveShiftMetrics(clubId, activeShift.id);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchLiveShiftMetrics(clubId, activeShift.id);
      }
    }, 120_000);
    return () => clearInterval(timer);
  }, [clubId, activeShift?.id, fetchLiveShiftMetrics]);

  useEffect(() => {
    if (!canUseShiftZoneHandover || !clubId || !activeShift?.id) {
      setHasOpenZoneSnapshotDraft(false);
      return;
    }
    try {
      const raw = window.localStorage.getItem(
        `shift-zone-snapshot:${clubId}:${activeShift.id}:OPEN`,
      );
      if (!raw) {
        setHasOpenZoneSnapshotDraft(false);
        return;
      }
      const parsed = JSON.parse(raw) as {
        items?: Array<{ counted_quantity?: number | null }>;
        selected_handover_source_shift_id?: string | null;
      };
      const hasItems = Array.isArray(parsed.items) && parsed.items.length > 0;
      const hasAnyCount =
        Array.isArray(parsed.items) &&
        parsed.items.some(
          (item) =>
            item.counted_quantity !== null &&
            item.counted_quantity !== undefined,
        );
      setHasOpenZoneSnapshotDraft(
        Boolean(parsed.selected_handover_source_shift_id) ||
          hasItems ||
          hasAnyCount,
      );
    } catch (error) {
      console.error("Failed to inspect open snapshot draft", error);
      setHasOpenZoneSnapshotDraft(false);
    }
  }, [activeShift?.id, canUseShiftZoneHandover, clubId]);

  useEffect(() => {
    if (
      !canUseShiftZoneHandover ||
      !clubId ||
      !activeShift?.id ||
      !hasShiftAccountability
    ) {
      setHasPendingZoneStartAcceptance(false);
      return;
    }

    let cancelled = false;

    fetchHasOpenZoneSnapshot(clubId, activeShift.id)
      .then((hasOpenSnapshot) => {
        if (cancelled) return;
        const pendingAcceptance = !hasOpenSnapshot;
        setHasPendingZoneStartAcceptance(pendingAcceptance);
      })
      .catch((error) => {
        if (!cancelled) {
          console.error("Failed to inspect zone start acceptance:", error);
          setHasPendingZoneStartAcceptance(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeShift?.id,
    canUseShiftZoneHandover,
    clubId,
    hasShiftAccountability,
  ]);

  const [liveSeconds, setLiveSeconds] = useState(0);
  const [liveDisplay, setLiveDisplay] = useState("00:00:00");
  const [lastShiftEarnings, setLastShiftEarnings] = useState<number | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      try {
        // 1. Auth & Clubs
        const authRes = await fetch("/api/auth/me");
        const authData = await authRes.json();
        if (cancelled) return;

        if (authData.user) setCurrentUserId(authData.user.id);

        const clubs = Array.isArray(authData.employeeClubs)
          ? authData.employeeClubs
          : [];
        setEmployeeClubs(clubs);

        // 2. Club ID from params
        const p = await params;
        if (cancelled) return;
        setClubId(p.clubId);

        // 3. Set current club info
        const clubInfo = clubs.find(
          (c: ClubInfo) => c.id === parseInt(p.clubId),
        );
        setClub(clubInfo || null);

        // 4. Fetch main data
        await fetchData(p.clubId, clubs);
      } catch (e) {
        console.error("Initialization error:", e);
      }
    };

    init();

    return () => {
      cancelled = true;
    };
  }, [params]);

  useEffect(() => {
    if (!clubId) return;
    fetchShiftRoles(clubId);
  }, [clubId]);

  const updateSelectedShiftRole = useCallback(
    async (nextRoleId: number) => {
      setSelectedShiftRoleId(nextRoleId);
      try {
        await fetch(`/api/employee/clubs/${clubId}/roles`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active_role_id: nextRoleId }),
        });
        const accessRes = await fetch(`/api/employee/clubs/${clubId}/me`, {
          cache: "no-store",
        });
        const accessJson = await accessRes.json().catch(() => ({}));
        if (accessRes.ok) {
          setEmployeeAccess(accessJson);
          const settings = accessJson?.settings || {};
          const localCanUseEmployeeChecklists =
            settings.handover_checklist_on_start !== "DISABLED" ||
            settings.closing_checklist_enabled === true;
          if (localCanUseEmployeeChecklists) {
            await fetchChecklistTemplates(clubId);
          } else {
            setChecklistTemplates([]);
          }
        }
        const kpiRes = await fetch(`/api/employee/clubs/${clubId}/kpi`, {
          cache: "no-store",
        });
        if (kpiRes.ok) setKpiData(await kpiRes.json());
        await fetchData(clubId, employeeClubs);
      } catch (e) {
        console.error(e);
      }
    },
    [clubId],
  );

  useEffect(() => {
    if (!canUseShiftZoneHandover || !clubId || !currentUserId) {
      setHasShiftAccountability(false);
      return;
    }
    let cancelled = false;

    fetchShiftAccountabilityStatus(clubId)
      .then((status) => {
        if (!cancelled)
          setHasShiftAccountability(status.enabled && status.ready);
      })
      .catch((error) => {
        if (!cancelled) {
          console.error("Failed to load shift accountability status", error);
          setHasShiftAccountability(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [canUseShiftZoneHandover, clubId, currentUserId]);

  const fetchChecklistTemplates = async (clubId: string) => {
    try {
      const res = await fetch(`/api/clubs/${clubId}/evaluations/templates`);
      const data = await res.json();
      if (res.ok) setChecklistTemplates(data);
    } catch (e) {
      console.error("Failed to fetch checklists", e);
    }
  };

  useEffect(() => {
    if (!activeShift) {
      setLiveSeconds(0);
      setLiveDisplay("00:00:00");
      return;
    }

    const updateTimer = () => {
      const start = new Date(activeShift.check_in).getTime();
      const now = Date.now();
      const diffSeconds = Math.floor((now - start) / 1000);
      setLiveSeconds(diffSeconds);

      // Форматируем только для отображения
      const hours = Math.floor(diffSeconds / 3600)
        .toString()
        .padStart(2, "0");
      const minutes = Math.floor((diffSeconds % 3600) / 60)
        .toString()
        .padStart(2, "0");
      const seconds = (diffSeconds % 60).toString().padStart(2, "0");
      setLiveDisplay(`${hours}:${minutes}:${seconds}`);
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);

    return () => clearInterval(interval);
  }, [activeShift]);

  const fetchData = async (id: string, clubsOverride?: ClubInfo[]) => {
    try {
      const targetClubs = clubsOverride || employeeClubs;
      const clubTimezone =
        targetClubs.find((item: ClubInfo) => String(item.id) === id)
          ?.timezone || "Europe/Moscow";
      const { firstDay: monthStart, lastDay: monthEnd } =
        getMonthRangeInTimezone(new Date(), clubTimezone);

      const accessRes = await fetch(`/api/employee/clubs/${id}/me`, {
        cache: "no-store",
      });
      const accessJson = await accessRes.json().catch(() => ({}));
      if (accessRes.ok) setEmployeeAccess(accessJson);
      const localSettings = accessRes.ok ? accessJson?.settings || {} : {};
      const localCanUseShiftReport =
        localSettings.shift_end_mode !== "NO_REPORT";
      const localCanUseInventoryActions =
        localSettings.inventory_actions_enabled !== false;
      const localCanUseEmployeeChecklists =
        localSettings.handover_checklist_on_start !== "DISABLED" ||
        localSettings.closing_checklist_enabled === true;

      await fetch(`/api/clubs/${id}/equipment/maintenance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date_from: monthStart,
          date_to: monthEnd,
          task_type: "CLEANING",
        }),
      });

      if (localCanUseEmployeeChecklists) {
        await fetchChecklistTemplates(id);
      } else {
        setChecklistTemplates([]);
      }

      // Оптимизация: выполняем все запросы параллельно
      const results = await Promise.all([
        fetch(`/api/employee/clubs/${id}/active-shift`).then((r) => r.json()),
        fetch(`/api/employee/clubs/${id}/stats`).then(async (r) => {
          if (!r.ok) {
            const err = await r.text();
            throw new Error(err);
          }
          return r.json();
        }),
        fetch(`/api/employee/clubs/${id}/kpi`).then((r) => r.json()),
        localCanUseShiftReport
          ? fetch(`/api/clubs/${id}/settings/reports`, {
              cache: "no-store",
            }).then((r) => r.json())
          : Promise.resolve({ currentTemplate: null }),
        fetch(
          `/api/clubs/${id}/equipment/maintenance?assigned=me&status=PENDING,IN_PROGRESS`,
        ).then((r) => r.json()),
        fetch(
          `/api/clubs/${id}/equipment/maintenance?assigned=me&verification_status=REJECTED`,
        ).then((r) => r.json()),
        localCanUseInventoryActions
          ? fetch(`/api/clubs/${id}/tasks`).then((r) => r.json())
          : fetch(`/api/clubs/${id}/tasks?skip_replenishment=true`).then((r) =>
              r.json(),
            ),
        localSettings.assignments_enabled
          ? fetch(`/api/clubs/${id}/employee-tasks`).then((r) => r.json())
          : Promise.resolve({ tasks: [] }),
      ]);

      const [
        shiftData,
        statsData,
        kpiData,
        reportJson,
        tasksData,
        reworkData,
        tasksJson,
        assignmentsData,
      ] = results;

      // Assignments
      if (assignmentsData?.tasks) {
        const activeAssignments = assignmentsData.tasks.filter(
          (t: any) =>
            t.status === "OPEN" ||
            t.status === "IN_PROGRESS" ||
            t.status === "REVIEW",
        );
        setAssignmentsCount(activeAssignments.length);
      }

      // Shift
      if (shiftData.shift) {
        setActiveShift(shiftData.shift);
      } else {
        setActiveShift(null);
      }

      // Stats
      if (statsData) {
        setStats(statsData);
      }

      // KPI
      if (kpiData) {
        setKpiData(kpiData);
      }

      // Report template
      if (localCanUseShiftReport && reportJson?.currentTemplate) {
        setReportTemplate(reportJson.currentTemplate);
      } else if (!localCanUseShiftReport) {
        setReportTemplate(null);
      }

      // Tasks
      if (tasksData) {
        setPendingTasksCount(tasksData.total || 0);
      }

      // Rework tasks
      if (reworkData) {
        setReworkTasksCount(reworkData.total || 0);
      }

      if (tasksJson?.tasks) {
        const tasks = Array.isArray(tasksJson.tasks) ? tasksJson.tasks : [];
        if (localCanUseInventoryActions) {
          setClubTasks(tasks);
        } else {
          setClubTasks(
            tasks.filter((t: any) => t?.type === "EQUIPMENT_TRANSFER"),
          );
        }
      } else {
        setClubTasks([]);
      }
    } catch (error) {
      console.error("Error fetching data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  async function fetchShiftRoles(id: string) {
    try {
      const res = await fetch(`/api/employee/clubs/${id}/roles`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) return;
      const roles = Array.isArray(data.roles) ? data.roles : [];
      const normalized = roles
        .map((r: any) => ({ id: Number(r.id), name: String(r.name) }))
        .filter((r: any) => Number.isFinite(r.id));
      setAvailableShiftRoles(normalized);
      const activeId =
        data.active_role_id === null || data.active_role_id === undefined
          ? null
          : Number(data.active_role_id);
      const defaultId =
        data.default_role_id === null || data.default_role_id === undefined
          ? null
          : Number(data.default_role_id);
      const next =
        (Number.isFinite(activeId) ? activeId : null) ??
        (Number.isFinite(defaultId) ? defaultId : null) ??
        normalized[0]?.id ??
        null;
      setSelectedShiftRoleId(next);
    } catch (e) {
      console.error(e);
    }
  }

  const executeStartShift = useCallback(async (cashOnStart?: number) => {
    setIsActionLoading(true);
    try {
      const res = await fetch("/api/employee/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          club_id: parseInt(clubId),
          role_id: selectedShiftRoleId,
          cash_on_start: cashOnStart ?? 0,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        let hasShiftZones = false;
        if (canUseShiftZoneHandover) {
          const accountabilityStatus =
            await fetchShiftAccountabilityStatus(clubId);
          hasShiftZones =
            accountabilityStatus.enabled && accountabilityStatus.ready;
        }
        setHasShiftAccountability(hasShiftZones);

        await fetchData(clubId);
        return data.shift_id ? String(data.shift_id) : null;
      } else {
        alert(data.error || "Не удалось начать смену");
        return null;
      }
    } catch (error) {
      console.error("Error starting shift:", error);
      alert("Ошибка начала смены");
      return null;
    } finally {
      setIsActionLoading(false);
    }
  }, [canUseShiftZoneHandover, clubId, selectedShiftRoleId]);

  // Оптимизация: мемоизация обработчиков
  const handleStartShift = useCallback(async () => {
    console.log("[handleStartShift] clubId:", clubId, "club:", club);
    if (!canStartShift) {
      alert("Запуск смены недоступен для вашей роли");
      return;
    }

    const mode = employeeSettings?.handover_checklist_on_start;
    const shouldBlock = mode === "REQUIRED" || mode === undefined;
    const requiredHandover = shouldBlock
      ? checklistTemplates.find(
          (t: any) =>
            t.type === "shift_handover" && t.settings?.block_shift_open,
        )
      : null;

    if (requiredHandover) {
      setHandoverTemplate(requiredHandover);
      setIsHandoverOpen(true);
      return;
    }

    // Показываем диалог ввода наличных на начало смены
    pendingEvalCallbackRef.current = null;
    setSsCashInput("0");
    setIsSsCashDialogOpen(true);
  }, [
    canStartShift,
    checklistTemplates,
    clubId,
    club,
    employeeSettings?.handover_checklist_on_start,
  ]);

  const handleEndShiftClick = async () => {
    if (!canUseShiftReport) {
      if (confirm("Завершить смену?")) {
        submitEndShift({});
      }
      return;
    }

    // Если SmartShell включён — предзагружаем данные смены перед открытием wizard
    if (normalizedInventorySettings.smartshell_integration_enabled && activeShift?.id) {
      try {
        const ssRes = await fetch(
          `/api/employee/clubs/${clubId}/smartshell-shift-data?shiftId=${encodeURIComponent(activeShift.id)}&_t=${Date.now()}`,
          { cache: "no-store" },
        );
        const ssData = await ssRes.json();
        if (ssData.enabled && ssData.reportData) {
          const data = { reportData: ssData.reportData, fieldMapping: ssData.fieldMapping || {} };
          ssShiftDataRef.current = data;  // синхронно — для wizard'а
          setSsShiftData(data);           // для ре-рендера
        } else {
          ssShiftDataRef.current = null;
          setSsShiftData(null);
        }
      } catch {
        ssShiftDataRef.current = null;
        setSsShiftData(null);
      }
    } else {
      ssShiftDataRef.current = null;
      setSsShiftData(null);
    }

    try {
      const res = await fetch(`/api/clubs/${clubId}/settings/reports`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (data.currentTemplate) {
        setReportTemplate(data.currentTemplate);
        setIsReportModalOpen(true);
      } else {
        if (confirm("Завершить смену?")) {
          if (canUseShiftZoneHandover) {
            const accountabilityStatus =
              await fetchShiftAccountabilityStatus(clubId);
            const hasShiftZones =
              accountabilityStatus.enabled && accountabilityStatus.ready;
            setHasShiftAccountability(hasShiftZones);
            if (activeShift?.id && hasShiftZones) {
              localStorage.setItem(
                `pending_shift_close_data:${clubId}`,
                JSON.stringify({}),
              );

              // Save to database draft for multi-device flow (QR code)
              try {
                await fetch(`/api/employee/shifts/${activeShift.id}/draft`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({}),
                });
              } catch (e) {
                console.error("Failed to save shift draft to database", e);
              }

              const url = `/employee/terminal/handover/CLOSE/${activeShift.id}?clubId=${clubId}${Boolean(normalizedInventorySettings.blind_inventory_enabled) ? "&blind=true" : ""}`;
              window.open(url, isMobile ? "_self" : "_blank");
              return;
            }
          }
          submitEndShift({});
        }
      }
    } catch (e) {
      console.error(e);
      if (confirm("Завершить смену?")) {
        if (canUseShiftZoneHandover) {
          const accountabilityStatus =
            await fetchShiftAccountabilityStatus(clubId);
          const hasShiftZones =
            accountabilityStatus.enabled && accountabilityStatus.ready;
          setHasShiftAccountability(hasShiftZones);
          if (activeShift?.id && hasShiftZones) {
            localStorage.setItem(
              `pending_shift_close_data:${clubId}`,
              JSON.stringify({}),
            );

            // Save to database draft for multi-device flow (QR code)
            try {
              await fetch(`/api/employee/shifts/${activeShift.id}/draft`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({}),
              });
            } catch (e) {
              console.error("Failed to save shift draft to database", e);
            }

            const url = `/employee/terminal/handover/CLOSE/${activeShift.id}?clubId=${clubId}${Boolean(normalizedInventorySettings.blind_inventory_enabled) ? "&blind=true" : ""}`;
            window.open(url, isMobile ? "_self" : "_blank");
            return;
          }
        }
        submitEndShift({});
      }
    }
  };

  const finalizeShiftClose = useCallback(
    async (data: any) => {
      await submitEndShift(data);
    },
    [activeShift?.id, reportTemplate?.id, currentUserId, clubId],
  );

  const executeCompleteClubTask = useCallback(
    async (taskId: string) => {
      setIsUpdatingTask(taskId);
      try {
        const res = await fetch(`/api/clubs/${clubId}/tasks`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ taskId }),
        });

        if (res.ok) {
          setClubTasks((prev) =>
            prev.filter((t: any) => String(t.id) !== taskId),
          );
        } else {
          const data = await res.json();
          alert(data.error || "Ошибка при выполнении задачи");
        }
      } catch (error) {
        console.error("Error completing club task:", error);
        alert("Ошибка сети");
      } finally {
        setIsUpdatingTask(null);
      }
    },
    [clubId],
  );

  const handleCompleteClubTask = async (task: any) => {
    const taskId = String(task?.id || "");
    if (!taskId) return;
    if (task?.type === "EQUIPMENT_TRANSFER") {
      if (!activeShift?.id) {
        alert("Для выполнения нужна активная смена");
        return;
      }
      const itemsCount = Number(task.transfer_item_count || 0) || 0;
      const sourceClubName = task.transfer_source_club_name || "клуб-источник";
      if (
        confirm(
          `Принять оборудование (${itemsCount} шт.) из клуба «${sourceClubName}» и разместить по местам?`,
        )
      ) {
        await executeCompleteClubTask(taskId);
      }
      return;
    }
    await executeCompleteClubTask(taskId);
  };

  const submitEndShift = async (data: any) => {
    if (!activeShift?.id) {
      alert("Ошибка: активная смена не найдена");
      return;
    }

    setIsActionLoading(true);
    try {
      const {
        checklistResponses,
        checklistId,
        templateId: dataTemplateId,
        ...cleanReportData
      } = data || {};

      if (checklistId && checklistResponses && currentUserId) {
        const evalRes = await fetch(`/api/clubs/${clubId}/evaluations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            template_id: checklistId,
            employee_id: currentUserId,
            target_user_id: currentUserId,
            shift_id: activeShift.id,
            responses: Object.entries(checklistResponses).map(
              ([k, v]: any) => ({
                item_id: parseInt(k),
                score: v.score,
                comment: v.comment,
                selected_workstations: v.selected_workstations,
              }),
            ),
          }),
        });

        if (!evalRes.ok) {
          const err = await evalRes.json().catch(() => ({}));
          alert(err.error || "Не удалось сохранить чеклист закрытия смены");
          return;
        }
      }

      const res = await fetch(`/api/employee/shifts/${activeShift.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportData: cleanReportData,
          templateId: dataTemplateId || reportTemplate?.id,
        }),
      });

      if (res.ok) {
        setLastShiftEarnings(currentEarnings);
        setIsReportModalOpen(false);
        await fetchData(clubId);
      } else {
        const err = await res.json();
        alert(err.error || `Не удалось завершить смену: ${res.status}`);
      }
    } catch (error) {
      console.error("Error ending shift:", error);
      alert(
        `Ошибка завершения смены: ${error instanceof Error ? error.message : "Неизвестная ошибка"}`,
      );
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleShiftClosingWizardComplete = useCallback(
    async (data: any) => {
      const accountabilityStatus = await fetchShiftAccountabilityStatus(clubId);
      const hasShiftZones =
        accountabilityStatus.enabled && accountabilityStatus.ready;
      setHasShiftAccountability(hasShiftZones);

      // 1. Always perform an immediate 'Hot Save' to the database shifts table
      setIsActionLoading(true);
      try {
        const {
          checklistResponses,
          checklistId,
          templateId: dataTemplateId,
          ...cleanReportData
        } = data || {};

        // Save checklist if exists
        if (checklistId && checklistResponses && currentUserId) {
          await fetch(`/api/clubs/${clubId}/evaluations`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              template_id: checklistId,
              employee_id: currentUserId,
              target_user_id: currentUserId,
              shift_id: activeShift?.id,
              responses: Object.entries(checklistResponses).map(
                ([k, v]: any) => ({
                  item_id: parseInt(k),
                  score: v.score,
                  comment: v.comment,
                  selected_workstations: v.selected_workstations,
                }),
              ),
            }),
          });
        }

        // Save report data to shift (Partial Update)
        await fetch(`/api/employee/shifts/${activeShift?.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reportData: cleanReportData,
            templateId: dataTemplateId || reportTemplate?.id,
            partial: true, // Tell backend not to set status=CLOSED yet
          }),
        });

        // Also save as draft for terminal redundancy
        await fetch(`/api/employee/shifts/${activeShift?.id}/draft`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
      } catch (e) {
        console.error("Immediate shift update failed", e);
      } finally {
        setIsActionLoading(false);
      }

      if (activeShift?.id && hasShiftZones) {
        // Save to localStorage for single-device flow
        localStorage.setItem(
          `pending_shift_close_data:${clubId}`,
          JSON.stringify(data),
        );

        setIsReportModalOpen(false);
        const url = `/employee/terminal/handover/CLOSE/${activeShift.id}?clubId=${clubId}${Boolean(normalizedInventorySettings.blind_inventory_enabled) ? "&blind=true" : ""}`;
        window.open(url, isMobile ? "_self" : "_blank");
        return;
      }

      // If no handover required, finalize normally
      await finalizeShiftClose(data);
    },
    [
      activeShift?.id,
      clubId,
      currentUserId,
      reportTemplate?.id,
      finalizeShiftClose,
      normalizedInventorySettings.blind_inventory_enabled,
    ],
  );

  const currentEarnings =
    activeShift && stats
      ? (liveSeconds / 3600) * stats.hourly_rate
      : lastShiftEarnings || 0;

  const [savedLayoutRaw, setSavedLayoutRaw] = useState<DashboardGridItem[]>([]);
  const [isEditingLayout, setIsEditingLayout] = useState(false);
  const [hasExpirationItems, setHasExpirationItems] = useState(false);
  const layoutSaveSeqRef = useRef(0);

  const layoutStorageKey =
    clubId && currentUserId
      ? `employee_dashboard_grid_v2:${clubId}:${currentUserId}`
      : null;

  const hasEquipmentTransferTasks = useMemo(
    () =>
      Boolean(activeShift) &&
      clubTasks.some((t: any) => t?.type === "EQUIPMENT_TRANSFER"),
    [activeShift, clubTasks],
  );
  const hasRestockTasks = useMemo(
    () => clubTasks.some((t: any) => t?.type === "RESTOCK"),
    [clubTasks],
  );

  // Decompose KPI data into individual standalone widgets
  const kpiWidgets = useMemo<{
    shiftBonuses: Array<{ id: string; item: any }>;
    periodKpis: Array<{ id: string; item: any }>;
    checklists: Array<{ id: string; item: any }>;
    perUnitBonuses: Array<{ id: string; item: any }>;
    maintenance: any;
  }>(() => {
    if (!kpiData || kpiData.hidden) {
      return {
        shiftBonuses: [],
        periodKpis: [],
        checklists: [],
        perUnitBonuses: [],
        maintenance: null,
      };
    }

    const allPromo: any[] = Array.isArray(kpiData.promo) ? kpiData.promo : [];
    const shiftBonuses = allPromo
      .filter((p) => p?.mode === "SHIFT")
      .map((item, idx) => ({
        id: `kpi_shift:${String(item?.id ?? item?.name ?? idx)}`,
        item,
      }));
    const perUnitBonuses = allPromo
      .filter((p) => p?.mode !== "SHIFT")
      .map((item, idx) => ({
        id: `kpi_unit:${String(item?.id ?? item?.name ?? idx)}`,
        item,
      }));
    const periodKpis = (Array.isArray(kpiData.kpi) ? kpiData.kpi : []).map(
      (item: any, idx: number) => ({
        id: `kpi_period:${String(item?.id ?? item?.name ?? idx)}`,
        item,
      }),
    );
    const checklists = (
      Array.isArray(kpiData.checklist) ? kpiData.checklist : []
    ).map((item: any, idx: number) => ({
      id: `kpi_checklist:${String(item?.id ?? item?.name ?? idx)}`,
      item,
    }));

    return {
      shiftBonuses,
      periodKpis,
      checklists,
      perUnitBonuses,
      maintenance: kpiData.maintenance || null,
    };
  }, [kpiData]);

  // All widgets currently available for this employee & club
  const widgetSpecs = useMemo<DashboardWidgetSpec[]>(() => {
    const specs: DashboardWidgetSpec[] = [
      {
        id: "rework",
        label: "Доработка",
        removable: false,
        defaultW: 12,
        defaultH: 2,
        minW: 3,
        minH: 2,
      },
      {
        id: "expiration",
        label: "Контроль свежести",
        removable: false,
        defaultW: 12,
        defaultH: 3,
        minW: 3,
        minH: 2,
      },
      {
        id: "shift",
        label: "Смена",
        removable: true,
        defaultW: 7,
        defaultH: 6,
        minW: 3,
        minH: 3,
      },
    ];

    if (stats?.breakdown) {
      specs.push({
        id: "salary",
        label: "Зарплата",
        removable: true,
        defaultW: 5,
        defaultH: 6,
        minW: 3,
        minH: 2,
      });
    }

    for (const entry of kpiWidgets.shiftBonuses) {
      specs.push({
        id: entry.id,
        label: entry.item?.name || "Бонус за смену",
        removable: true,
        defaultW: 6,
        defaultH: 5,
        minW: 3,
        minH: 2,
      });
    }

    for (const entry of kpiWidgets.periodKpis) {
      specs.push({
        id: entry.id,
        label: entry.item?.name || "План на месяц",
        removable: true,
        defaultW: 6,
        defaultH: 5,
        minW: 3,
        minH: 2,
      });
    }

    for (const entry of kpiWidgets.checklists) {
      specs.push({
        id: entry.id,
        label: entry.item?.name || "Чек-листы",
        removable: true,
        defaultW: 6,
        defaultH: 4,
        minW: 3,
        minH: 2,
      });
    }

    for (const entry of kpiWidgets.perUnitBonuses) {
      specs.push({
        id: entry.id,
        label: entry.item?.name || "Бонус по показателю",
        removable: true,
        defaultW: 4,
        defaultH: 4,
        minW: 3,
        minH: 2,
      });
    }

    if (kpiWidgets.maintenance) {
      specs.push({
        id: "kpi_maintenance",
        label: kpiWidgets.maintenance?.name || "Обслуживание",
        removable: true,
        defaultW: 12,
        defaultH: 5,
        minW: 3,
        minH: 2,
      });
    }

    if (employeeAccess?.settings?.assignments_enabled) {
      specs.push({
        id: "assignments",
        label: "Поручения",
        removable: true,
        defaultW: 6,
        defaultH: 2,
        minW: 2,
        minH: 2,
      });
    }

    if (!kpiData?.maintenance) {
      specs.push({
        id: "tasks_fallback",
        label: "Обслуживание на смену",
        removable: true,
        defaultW: 6,
        defaultH: 2,
        minW: 2,
        minH: 2,
      });
    }

    if (activeShift) {
      specs.push({
        id: "signage",
        label: "Экраны и слайды",
        removable: true,
        defaultW: 6,
        defaultH: 3,
        minW: 3,
        minH: 2,
      });
    }

    if (activeShift && club?.promo_settings?.is_promo_active !== false) {
      specs.push({
        id: "promo",
        label: "Лояльность и промо",
        removable: true,
        defaultW: 6,
        defaultH: 4,
        minW: 3,
        minH: 2,
      });
    }

    if (hasEquipmentTransferTasks) {
      specs.push({
        id: "equipment_transfer",
        label: "Оборудование к приёмке",
        removable: true,
        defaultW: 12,
        defaultH: 4,
        minW: 4,
        minH: 3,
      });
    }

    if (hasRestockTasks) {
      specs.push({
        id: "restock",
        label: "Пополнение склада",
        removable: true,
        defaultW: 12,
        defaultH: 4,
        minW: 4,
        minH: 3,
      });
    }

    return specs;
  }, [
    stats?.breakdown,
    kpiWidgets,
    employeeAccess?.settings?.assignments_enabled,
    kpiData?.maintenance,
    activeShift,
    club?.promo_settings?.is_promo_active,
    hasEquipmentTransferTasks,
    hasRestockTasks,
  ]);

  const specMap = useMemo(
    () => new Map(widgetSpecs.map((s) => [s.id, s])),
    [widgetSpecs],
  );

  const mergedLayout = useMemo(
    () => mergeGridLayout(savedLayoutRaw, widgetSpecs),
    [savedLayoutRaw, widgetSpecs],
  );

  const persistLayoutToDb = useCallback(
    async (cId: string, nextLayout: DashboardGridItem[], seq: number) => {
      try {
        const res = await fetch(`/api/employee/clubs/${cId}/dashboard-layout`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ layout: nextLayout }),
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (Array.isArray(data?.layout) && seq === layoutSaveSeqRef.current) {
          setSavedLayoutRaw(data.layout);
          if (layoutStorageKey) {
            try {
              window.localStorage.setItem(
                layoutStorageKey,
                JSON.stringify(data.layout),
              );
            } catch {
              // ignore
            }
          }
        }
      } catch {
        // optimistic local state already set
      }
    },
    [layoutStorageKey],
  );

  useEffect(() => {
    if (!clubId || !currentUserId) return;
    let cancelled = false;

    if (layoutStorageKey) {
      try {
        const raw = window.localStorage.getItem(layoutStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setSavedLayoutRaw(parsed);
        }
      } catch {
        // ignore corrupted cache
      }
    }

    fetch(`/api/employee/clubs/${clubId}/dashboard-layout`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (data.hasSaved && Array.isArray(data.layout)) {
          setSavedLayoutRaw(data.layout);
          if (layoutStorageKey) {
            try {
              window.localStorage.setItem(
                layoutStorageKey,
                JSON.stringify(data.layout),
              );
            } catch {
              // ignore
            }
          }
        }
      })
      .catch(() => {
        // keep optimistic local/default layout
      });

    return () => {
      cancelled = true;
    };
  }, [clubId, currentUserId, layoutStorageKey]);

  const commitLayout = useCallback(
    (nextLayout: DashboardGridItem[]) => {
      setSavedLayoutRaw(nextLayout);
      if (layoutStorageKey) {
        try {
          window.localStorage.setItem(
            layoutStorageKey,
            JSON.stringify(nextLayout),
          );
        } catch {
          // ignore
        }
      }
      if (clubId) {
        const seq = ++layoutSaveSeqRef.current;
        void persistLayoutToDb(clubId, nextLayout, seq);
      }
    },
    [clubId, layoutStorageKey, persistLayoutToDb],
  );

  // Active grid items: outside edit mode, empty critical alerts are excluded from the grid so they take 0 rows
  const activeGridItems = useMemo(
    () =>
      mergedLayout.filter((item) => {
        if (item.hidden || !specMap.has(item.id)) return false;
        if (!isEditingLayout) {
          if (item.id === "rework" && reworkTasksCount <= 0) return false;
          if (item.id === "expiration" && !hasExpirationItems) return false;
        }
        return true;
      }),
    [
      mergedLayout,
      specMap,
      isEditingLayout,
      reworkTasksCount,
      hasExpirationItems,
    ],
  );

  const hiddenAvailableItems = useMemo(
    () => mergedLayout.filter((item) => item.hidden && specMap.has(item.id)),
    [mergedLayout, specMap],
  );

  const handleRglLayoutCommit = useCallback(
    (
      nextRglItems: ReadonlyArray<{
        i: string;
        x: number;
        y: number;
        w: number;
        h: number;
      }>,
    ) => {
      commitLayout(applyRglLayout(mergedLayout, nextRglItems));
    },
    [mergedLayout, commitLayout],
  );

  const handleWidgetRemove = useCallback(
    (id: string) => {
      commitLayout(setGridItemHidden(mergedLayout, id, true));
    },
    [mergedLayout, commitLayout],
  );

  const handleWidgetAdd = useCallback(
    (id: string) => {
      commitLayout(setGridItemHidden(mergedLayout, id, false));
    },
    [mergedLayout, commitLayout],
  );

  const handleWidgetMoveMobile = useCallback(
    (id: string, direction: "up" | "down") => {
      const visibleIds = new Set(activeGridItems.map((i) => i.id));
      commitLayout(stepMoveGridItem(mergedLayout, id, direction, visibleIds));
    },
    [mergedLayout, activeGridItems, commitLayout],
  );

  const handleResetLayout = useCallback(() => {
    commitLayout(buildDefaultGridLayout(widgetSpecs));
  }, [widgetSpecs, commitLayout]);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center">
          <Loader2 className="h-12 w-12 animate-spin text-muted-foreground mx-auto" />
          <p className="mt-4 text-sm text-muted-foreground">Загрузка...</p>
        </div>
      </div>
    );
  }

  if (!club) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="text-center">
          <h3 className="text-xl font-semibold">Клуб не найден</h3>
          <Link
            href="/employee/dashboard"
            className="mt-4 inline-block text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            ← Вернуться к списку клубов
          </Link>
        </div>
      </div>
    );
  }

  if (!currentUserId) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center">
          <Loader2 className="h-12 w-12 animate-spin text-muted-foreground mx-auto" />
          <p className="mt-4 text-sm text-muted-foreground">Загрузка...</p>
        </div>
      </div>
    );
  }

  const remainingShifts = Number(kpiData?.remaining_shifts || 0);

  const renderWidget = (id: string, size: { w: number; h: number }) => {
    // Dynamic individual KPI widgets
    if (id.startsWith("kpi_shift:")) {
      const entry = kpiWidgets.shiftBonuses.find((e) => e.id === id);
      if (!entry) return null;
      return (
        <ShiftBonusScaleCard
          item={entry.item}
          activeShift={activeShift}
          liveShiftData={liveShiftData}
          formatCurrency={formatCurrency}
          gridSize={size}
        />
      );
    }

    if (id.startsWith("kpi_period:")) {
      const entry = kpiWidgets.periodKpis.find((e) => e.id === id);
      if (!entry) return null;
      return (
        <PeriodKpiScaleCard
          item={entry.item}
          activeShift={activeShift}
          liveShiftData={liveShiftData}
          remainingShifts={remainingShifts}
          formatCurrency={formatCurrency}
          gridSize={size}
        />
      );
    }

    if (id.startsWith("kpi_checklist:")) {
      const entry = kpiWidgets.checklists.find((e) => e.id === id);
      if (!entry) return null;
      return (
        <ChecklistScaleCard
          clubId={clubId}
          item={entry.item}
          formatCurrency={formatCurrency}
          gridSize={size}
        />
      );
    }

    if (id.startsWith("kpi_unit:")) {
      const entry = kpiWidgets.perUnitBonuses.find((e) => e.id === id);
      if (!entry) return null;
      return (
        <PerUnitBonusCard
          item={entry.item}
          formatCurrency={formatCurrency}
          gridSize={size}
        />
      );
    }

    if (id === "kpi_maintenance") {
      if (!kpiWidgets.maintenance) return null;
      return (
        <MaintenanceScaleCard
          clubId={clubId}
          item={kpiWidgets.maintenance}
          pendingTasksCount={pendingTasksCount}
          reworkTasksCount={reworkTasksCount}
          formatCurrency={formatCurrency}
          gridSize={size}
        />
      );
    }

    switch (id) {
      case "rework":
        if (reworkTasksCount > 0) {
          const isMiniRework = size.w <= 4 || size.h <= 2;
          return (
            <Link
              href={`/employee/clubs/${clubId}/tasks?verification_status=REJECTED`}
              className="h-full flex items-center justify-between gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/[0.08] px-4 py-3.5 sm:px-5 transition-colors hover:bg-rose-500/[0.14] overflow-hidden"
            >
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-bold uppercase tracking-widest text-rose-400 truncate">
                  Доработка · {reworkTasksCount}
                </p>
                {!isMiniRework && (
                  <p className="text-sm text-zinc-200 leading-snug line-clamp-2">
                    Есть задачи, возвращённые на исправление. Исправьте недочёты, чтобы сохранить бонус.
                  </p>
                )}
              </div>
              <span className="text-sm font-semibold text-rose-400 shrink-0">→</span>
            </Link>
          );
        }
        return isEditingLayout ? (
          <div className="h-full flex flex-col justify-center rounded-2xl border border-dashed border-white/[0.1] bg-[#111113] px-4 py-3 overflow-hidden">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
              Доработка
            </div>
            <p className="mt-1 text-xs text-zinc-400 truncate">
              Появится здесь автоматически, когда задачи вернут на доработку
            </p>
          </div>
        ) : null;

      case "expiration":
        return (
          <div className="h-full overflow-hidden">
            <EmployeeExpirationWidget
              clubId={clubId}
              userId={currentUserId}
              activeShiftId={activeShift?.id ? String(activeShift.id) : undefined}
              onHasItemsChange={setHasExpirationItems}
              showEmptyPlaceholder={isEditingLayout}
            />
          </div>
        );

      case "shift": {
        const isMiniShift = size.w <= 4 || size.h <= 3;
        const isCompactShift = !isMiniShift && size.h <= 5;
        const [hh, mm, ss] = liveDisplay.split(":");

        if (isMiniShift) {
          return (
            <div className="h-full rounded-2xl border border-white/[0.07] bg-[#111113] p-3.5 sm:p-4 flex flex-col justify-between gap-2 overflow-hidden">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
                  Смена
                </span>
                <span
                  className={
                    activeShift
                      ? "h-1.5 w-1.5 rounded-full bg-emerald-400"
                      : "h-1.5 w-1.5 rounded-full bg-zinc-600"
                  }
                />
              </div>

              {activeShift ? (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-2xl sm:text-3xl font-black font-mono tracking-tight tabular-nums text-white leading-none">
                      {hh}:{mm}
                    </span>
                    <button
                      type="button"
                      onClick={toggleHideSalary}
                      className={`text-xs font-bold text-emerald-400 tabular-nums transition-[filter] duration-200 ${
                        hideSalary ? "blur-sm select-none" : "blur-0"
                      }`}
                    >
                      +{formatCurrency(currentEarnings)}
                    </button>
                  </div>
                  <Button
                    size="sm"
                    className="w-full h-8 rounded-lg text-xs font-semibold shadow-none bg-white text-black hover:bg-zinc-200"
                    onClick={handleEndShiftClick}
                    disabled={isActionLoading || !isEmployeeAccessLoaded}
                  >
                    Завершить
                  </Button>
                </>
              ) : (
                <>
                  <div className="text-sm font-bold text-zinc-300">
                    Смена закрыта
                  </div>
                  <Button
                    size="sm"
                    className="w-full h-8 rounded-lg text-xs font-semibold shadow-none bg-white text-black hover:bg-zinc-200"
                    onClick={handleStartShift}
                    disabled={isActionLoading || !canStartShift}
                  >
                    Начать
                  </Button>
                </>
              )}
            </div>
          );
        }

        return (
          <div className="h-full rounded-2xl border border-white/[0.07] bg-[#111113] p-5 sm:p-6 flex flex-col justify-between gap-4 overflow-hidden">
            <div className="flex items-center justify-between gap-3 shrink-0">
              <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
                Смена
              </span>
              {activeShift ? (
                <div className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  <span className="text-xs font-semibold text-emerald-400">
                    Активна
                  </span>
                </div>
              ) : (
                <span className="text-xs font-medium text-zinc-500">
                  Закрыта
                </span>
              )}
            </div>

            {activeShift ? (
              <>
                <div className="space-y-1.5">
                  <div className="flex items-baseline gap-1 font-mono tracking-tight tabular-nums">
                    <span className="text-4xl sm:text-5xl font-black text-white">
                      {hh}
                    </span>
                    <span className="text-2xl sm:text-3xl text-zinc-700">:</span>
                    <span className="text-4xl sm:text-5xl font-black text-white">
                      {mm}
                    </span>
                    <span className="text-2xl sm:text-3xl text-zinc-700">:</span>
                    <span className="text-2xl sm:text-3xl font-semibold text-zinc-500">
                      {ss}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-zinc-400">
                    <span>
                      Начало в{" "}
                      <span className="text-zinc-200 tabular-nums">
                        {new Date(activeShift.check_in).toLocaleTimeString(
                          "ru-RU",
                          { hour: "2-digit", minute: "2-digit" },
                        )}
                      </span>
                    </span>
                    <span className="text-zinc-700">·</span>
                    <button
                      type="button"
                      onClick={toggleHideSalary}
                      title={hideSalary ? "Показать сумму" : "Скрыть сумму"}
                      className={`font-bold text-emerald-400 tabular-nums transition-[filter] duration-200 ${
                        hideSalary ? "blur-sm select-none" : "blur-0"
                      }`}
                    >
                      +{formatCurrency(currentEarnings)}
                    </button>
                  </div>
                </div>

                <div className="grid gap-2">
                  {(hasOpenZoneSnapshotDraft ||
                    hasPendingZoneStartAcceptance) &&
                    activeShift?.id && (
                      <Button
                        variant="outline"
                        className="w-full h-10 rounded-xl text-amber-300 border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 hover:text-amber-200 shadow-none"
                        onClick={() => {
                          const url = `/employee/terminal/handover/OPEN/${activeShift.id}?clubId=${clubId}`;
                          window.open(url, isMobile ? "_self" : "_blank");
                        }}
                      >
                        {hasPendingZoneStartAcceptance &&
                        !hasOpenZoneSnapshotDraft
                          ? "Начать приёмку остатков"
                          : "Вернуться к приёмке"}
                      </Button>
                    )}

                  <Button
                    variant="default"
                    className="w-full h-10 rounded-xl text-sm font-semibold shadow-none bg-white text-black hover:bg-zinc-200"
                    onClick={handleEndShiftClick}
                    disabled={isActionLoading || !isEmployeeAccessLoaded}
                  >
                    {isActionLoading && !isReportModalOpen ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : null}
                    Завершить смену
                  </Button>
                </div>

                {!isCompactShift && (
                  <div className="pt-3.5 border-t border-white/[0.06]">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {isSuppliesEnabled && (
                        <button
                          type="button"
                          onClick={() => setIsSupplyWizardOpen(true)}
                          className="h-9 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] hover:text-white transition-colors"
                        >
                          Поставка
                        </button>
                      )}
                      {isCashboxEnabled && (
                        <button
                          type="button"
                          onClick={() =>
                            window.open(
                              `/employee/clubs/${clubId}/pos`,
                              "_blank",
                              "noopener,noreferrer",
                            )
                          }
                          className="h-9 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] hover:text-white transition-colors"
                        >
                          Касса
                        </button>
                      )}
                      {canUseEmployeeWriteOff && (
                        <button
                          type="button"
                          onClick={() => setIsWriteOffWizardOpen(true)}
                          className="h-9 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] hover:text-white transition-colors"
                        >
                          Списание
                        </button>
                      )}
                      {canUseEmployeeTransfer && (
                        <button
                          type="button"
                          onClick={() => setIsTransferWizardOpen(true)}
                          className="h-9 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 text-xs font-medium text-zinc-200 hover:bg-white/[0.06] hover:text-white transition-colors"
                        >
                          Перемещение
                        </button>
                      )}
                      <PriceCalculatorButton
                        clubId={clubId}
                        timezone={club?.timezone}
                        variant="utility"
                      />
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="my-auto space-y-4">
                <div className="space-y-1">
                  <h3 className="text-xl font-bold tracking-tight text-white">
                    Смена не открыта
                  </h3>
                  <p className="text-sm text-zinc-400">
                    Начните смену для учёта рабочего времени и отслеживания целей
                  </p>
                </div>

                {availableShiftRoles.length > 1 ? (
                  <div className="max-w-[320px]">
                    <Select
                      value={
                        selectedShiftRoleId ? String(selectedShiftRoleId) : ""
                      }
                      onValueChange={(v) =>
                        updateSelectedShiftRole(parseInt(v))
                      }
                    >
                      <SelectTrigger className="h-10 rounded-xl border-white/[0.1] bg-white/[0.03] text-white">
                        <SelectValue placeholder="Выберите роль" />
                      </SelectTrigger>
                      <SelectContent>
                        {availableShiftRoles.map((r) => (
                          <SelectItem key={r.id} value={String(r.id)}>
                            {r.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}

                <div>
                  <Button
                    className="h-10 px-6 rounded-xl font-semibold shadow-none bg-white text-black hover:bg-zinc-200"
                    onClick={handleStartShift}
                    disabled={isActionLoading || !canStartShift}
                  >
                    {isActionLoading ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : null}
                    Начать смену
                  </Button>
                </div>
              </div>
            )}
          </div>
        );
      }

      case "salary":
        return stats?.breakdown ? (
          <SalarySummaryWidget
            stats={stats as any}
            formatCurrency={formatCurrency}
            clubId={clubId}
            isBlurred={hideSalary}
            onToggleBlur={toggleHideSalary}
            gridSize={size}
          />
        ) : null;

      case "assignments": {
        const isMiniTile = size.w <= 3;
        return (
          <Link
            href={`/employee/clubs/${clubId}/assignments`}
            className="h-full rounded-2xl border border-white/[0.07] bg-[#111113] p-4 sm:p-5 flex flex-col justify-between gap-2 transition-colors hover:border-white/[0.15] overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500 truncate">
                Поручения
              </span>
              <span className="text-xs text-zinc-500 shrink-0">→</span>
            </div>
            <div className="space-y-0.5">
              <div className="text-2xl font-black tracking-tight tabular-nums text-white leading-none">
                {assignmentsCount > 0 ? assignmentsCount : "0"}
              </div>
              {!isMiniTile && (
                <div className="text-xs text-zinc-400 truncate">
                  {assignmentsCount > 0
                    ? "Личные задачи требуют внимания"
                    : "Активных поручений нет"}
                </div>
              )}
            </div>
          </Link>
        );
      }

      case "tasks_fallback": {
        const isMiniTile = size.w <= 3;
        return (
          <Link
            href={`/employee/clubs/${clubId}/tasks`}
            className="h-full rounded-2xl border border-white/[0.07] bg-[#111113] p-4 sm:p-5 flex flex-col justify-between gap-2 transition-colors hover:border-white/[0.15] overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500 truncate">
                Обслуживание
              </span>
              <span className="text-xs text-zinc-500 shrink-0">→</span>
            </div>
            <div className="space-y-0.5">
              <div
                className={`text-2xl font-black tracking-tight tabular-nums leading-none ${
                  pendingTasksCount > 0 ? "text-amber-300" : "text-emerald-400"
                }`}
              >
                {pendingTasksCount > 0 ? pendingTasksCount : "Чисто"}
              </div>
              {!isMiniTile && (
                <div className="text-xs text-zinc-400 truncate">
                  {pendingTasksCount > 0
                    ? "Задач требуют внимания"
                    : "Всё оборудование чистое"}
                </div>
              )}
            </div>
          </Link>
        );
      }

      case "signage":
        return (
          <div className="h-full overflow-hidden">
            <EmployeeSignageControlCard
              clubId={clubId}
              enabled={Boolean(activeShift)}
              gridSize={size}
            />
          </div>
        );

      case "promo":
        return (
          <div className="h-full overflow-hidden">
            <EmployeePromoControlCard
              clubId={clubId}
              userId={currentUserId}
              clubCode={club?.public_id}
              enabled={Boolean(activeShift)}
              timezone={club?.timezone}
              gridSize={size}
            />
          </div>
        );

      case "equipment_transfer":
        return (
          <div className="h-full rounded-2xl border border-white/[0.07] bg-[#111113] p-5 flex flex-col gap-3 overflow-hidden">
            <h2 className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500 shrink-0">
              Оборудование к приёмке
            </h2>
            <div className="grid gap-3">
              {clubTasks
                .filter((t: any) => t?.type === "EQUIPMENT_TRANSFER")
                .map((task: any) => (
                  <div
                    key={task.id}
                    className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <h3 className="truncate text-sm font-bold text-white">
                        {String(task.title || "").replace(
                          "Оборудование из клуба: ",
                          "",
                        )}
                      </h3>
                      <div className="space-y-1 text-xs text-zinc-400">
                        <div>
                          Приедет из:{" "}
                          <span className="font-semibold text-zinc-200">
                            {task.transfer_source_club_name || "—"}
                          </span>
                        </div>
                        <div>
                          Позиции:{" "}
                          <span className="font-semibold text-zinc-200 tabular-nums">
                            {Number(task.transfer_item_count || 0)} шт
                          </span>
                        </div>
                        {task.transfer_created_by_name ? (
                          <div>
                            Создал:{" "}
                            <span className="font-semibold text-zinc-200">
                              {task.transfer_created_by_name}
                            </span>
                          </div>
                        ) : null}
                        {task.transfer_comment || task.description ? (
                          <div className="whitespace-pre-wrap">
                            <span className="font-semibold text-zinc-200">
                              Комментарий:
                            </span>{" "}
                            {task.transfer_comment || task.description}
                          </div>
                        ) : null}
                        {Array.isArray(task.transfer_items) &&
                        task.transfer_items.length > 0 ? (
                          <div className="space-y-0.5 pt-1 text-zinc-400">
                            {task.transfer_items
                              .slice(0, 6)
                              .map((item: any) => (
                                <div
                                  key={item.equipment_id}
                                  className="truncate"
                                >
                                  {item.equipment_name} →{" "}
                                  {item.target_workstation_name
                                    ? item.target_workstation_name
                                    : "Склад"}
                                </div>
                              ))}
                            {task.transfer_items.length > 6 ? (
                              <div className="text-zinc-500">
                                и ещё {task.transfer_items.length - 6}...
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      className="h-9 shrink-0 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-semibold shadow-none"
                      onClick={() => handleCompleteClubTask(task)}
                      disabled={isUpdatingTask === String(task.id)}
                    >
                      {isUpdatingTask === String(task.id) ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        "Выполнено"
                      )}
                    </Button>
                  </div>
                ))}
            </div>
          </div>
        );

      case "restock":
        return (
          <div className="h-full rounded-2xl border border-white/[0.07] bg-[#111113] p-5 flex flex-col gap-3 overflow-hidden">
            <h2 className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500 shrink-0">
              Пополнение склада
            </h2>
            <div className="grid gap-3">
              {clubTasks
                .filter((t: any) => t?.type === "RESTOCK")
                .map((task: any) => (
                  <div
                    key={task.id}
                    className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <h3 className="truncate text-sm font-bold text-white">
                        {String(task.title || "").replace("Пополнить: ", "")}
                      </h3>
                      <div className="space-y-1 text-xs text-zinc-400">
                        {task.target_warehouse_name ? (
                          <div>
                            Остаток в {task.target_warehouse_name}:{" "}
                            <span className="font-semibold text-zinc-200 tabular-nums">
                              {Number(task.current_target_stock || 0)} шт
                            </span>
                          </div>
                        ) : null}
                        {task.suggested_restock_quantity !== undefined &&
                        task.suggested_restock_quantity !== null ? (
                          <div>
                            Доставить до{" "}
                            <span className="font-semibold text-zinc-200 tabular-nums">
                              {Number(task.current_target_stock || 0) +
                                Number(task.suggested_restock_quantity || 0)}{" "}
                              шт
                            </span>
                          </div>
                        ) : null}
                        {task.source_warehouse_name ? (
                          <div>
                            Взять из:{" "}
                            <span className="font-semibold text-zinc-200">
                              {task.source_warehouse_name}
                            </span>
                            {task.current_source_stock !== undefined &&
                            task.current_source_stock !== null ? (
                              <span className="text-zinc-500 tabular-nums">
                                , доступно {Number(task.current_source_stock || 0)} шт
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                        {!task.source_warehouse_name &&
                        !task.target_warehouse_name ? (
                          <div>{task.description}</div>
                        ) : null}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      className="h-9 shrink-0 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-semibold shadow-none"
                      onClick={() => handleCompleteClubTask(task)}
                      disabled={isUpdatingTask === String(task.id)}
                    >
                      {isUpdatingTask === String(task.id) ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        "Выполнено"
                      )}
                    </Button>
                  </div>
                ))}
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <SSEProvider clubId={clubId} userId={currentUserId}>
      <div className="w-full max-w-6xl mx-auto px-4 py-6 md:px-8 md:py-10 space-y-5 relative z-0">
        {/* Background poller for expiration alert when currently empty and outside edit mode */}
        {!isEditingLayout && !hasExpirationItems && (
          <div className="hidden" aria-hidden="true">
            <EmployeeExpirationWidget
              clubId={clubId}
              userId={currentUserId}
              activeShiftId={activeShift?.id ? String(activeShift.id) : undefined}
              onHasItemsChange={setHasExpirationItems}
            />
          </div>
        )}

        {/* Grid Customization Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {isEditingLayout ? (
            <div className="space-y-0.5">
              <div className="text-[11px] font-bold uppercase tracking-widest text-white">
                Редактирование сетки
              </div>
              <div className="text-xs text-zinc-500">
                Тяните за заголовок для переноса и за правый, нижний край или угол для изменения размера
              </div>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2 ml-auto">
            {isEditingLayout ? (
              <>
                <button
                  type="button"
                  onClick={handleResetLayout}
                  className="h-8 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 text-xs font-medium text-zinc-300 hover:bg-white/[0.07] hover:text-white transition-colors"
                >
                  Сбросить
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingLayout(false)}
                  className="h-8 rounded-xl bg-white px-3.5 text-xs font-semibold text-black hover:bg-zinc-200 transition-colors"
                >
                  Готово
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setIsEditingLayout(true)}
                className="h-8 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 text-xs font-medium text-zinc-400 hover:border-white/[0.15] hover:text-white transition-colors"
              >
                Настроить сетку
              </button>
            )}
          </div>
        </div>

        {/* Add Hidden Widgets Tray */}
        {isEditingLayout && hiddenAvailableItems.length > 0 && (
          <div className="rounded-2xl border border-dashed border-white/[0.14] bg-[#111113] p-4 space-y-3">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
              Добавить виджет
            </div>
            <div className="flex flex-wrap gap-2">
              {hiddenAvailableItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleWidgetAdd(item.id)}
                  className="rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-white/25 hover:bg-white/[0.08] hover:text-white transition-colors"
                >
                  + {specMap.get(item.id)?.label || item.id}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Customizable 12-Column Magnetic 2D Grid */}
        {activeGridItems.length > 0 ? (
          <EmployeeDashboardGrid
            items={activeGridItems}
            specMap={specMap}
            isEditing={isEditingLayout}
            onLayoutCommit={handleRglLayoutCommit}
            onRemove={handleWidgetRemove}
            onMoveMobile={handleWidgetMoveMobile}
            renderWidget={renderWidget}
          />
        ) : (
          <div className="rounded-2xl border border-white/[0.07] bg-[#111113] p-8 text-center space-y-3">
            <div className="text-sm font-semibold text-white">
              Все виджеты скрыты
            </div>
            <div className="text-xs text-zinc-400">
              Добавьте нужные блоки обратно или сбросьте сетку по умолчанию
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              {!isEditingLayout && (
                <button
                  type="button"
                  onClick={() => setIsEditingLayout(true)}
                  className="h-9 rounded-xl bg-white px-4 text-xs font-semibold text-black hover:bg-zinc-200 transition-colors"
                >
                  Настроить сетку
                </button>
              )}
              <button
                type="button"
                onClick={handleResetLayout}
                className="h-9 rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 text-xs font-medium text-zinc-200 hover:bg-white/[0.08] transition-colors"
              >
                Сбросить
              </button>
            </div>
          </div>
        )}

        {/* Modals and Wizards */}
        {canUseEmployeeChecklists && isHandoverOpen && handoverTemplate && (
          <ShiftOpeningWizard
            isOpen={isHandoverOpen}
            onClose={() => setIsHandoverOpen(false)}
            onComplete={async (
              checklistResponses: Record<
                number,
                { score: number; comment: string; photo_urls?: string[] }
              >,
              targetShiftId?: string,
              selectedUserId?: string | null,
            ) => {
              try {
                const targetMode =
                  handoverTemplate?.settings?.target_mode === "SELF"
                    ? "SELF"
                    : "SHIFT";
                if (targetMode === "SELF") {
                  setIsHandoverOpen(false);
                  pendingEvalCallbackRef.current = async (newShiftId: string) => {
                    const evalRes = await fetch(
                      `/api/clubs/${clubId}/evaluations`,
                      {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          template_id: handoverTemplate.id,
                          employee_id: currentUserId,
                          target_user_id: currentUserId,
                          shift_id: newShiftId,
                          responses: Object.entries(checklistResponses).map(
                            ([k, v]: any) => ({
                              item_id: parseInt(k),
                              score: v.score,
                              comment: v.comment,
                              photo_urls: v.photo_urls,
                              selected_workstations: v.selected_workstations,
                            }),
                          ),
                        }),
                      },
                    );
                    if (!evalRes.ok) {
                      const err = await evalRes.json().catch(() => ({}));
                      alert(
                        err.error || "Не удалось сохранить результат чеклиста",
                      );
                    }
                  };
                  setSsCashInput("0");
                  setIsSsCashDialogOpen(true);
                  return;
                }

                let targetUserId = selectedUserId || null;
                const effectiveShiftId = targetShiftId || null;

                if (!targetUserId && targetShiftId) {
                  const shiftRes = await fetch(
                    `/api/clubs/${clubId}/shifts/${targetShiftId}`,
                  );
                  if (shiftRes.ok) {
                    const shiftData = await shiftRes.json();
                    targetUserId =
                      shiftData?.shift?.user_id || shiftData?.user_id || null;
                  }
                } else if (!targetUserId) {
                  const recentRes = await fetch(
                    `/api/clubs/${clubId}/shifts/recent`,
                  );
                  const recentData = await recentRes.json();
                  const lastShift = (recentData?.shifts || []).find(
                    (s: any) => s.status === "CLOSED",
                  );
                  if (lastShift) targetUserId = lastShift.user_id;
                }

                if (!targetUserId) {
                  alert(
                    "Не удалось определить сотрудника предыдущей смены. Попробуйте выбрать смену вручную.",
                  );
                  return;
                }

                setIsHandoverOpen(false);
                pendingEvalCallbackRef.current = async (newShiftId: string) => {
                  const evalRes = await fetch(
                    `/api/clubs/${clubId}/evaluations`,
                    {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        template_id: handoverTemplate.id,
                        employee_id: targetUserId,
                        target_user_id: targetUserId,
                        shift_id: effectiveShiftId || newShiftId,
                        responses: Object.entries(checklistResponses).map(
                          ([k, v]: any) => ({
                            item_id: parseInt(k),
                            score: v.score,
                            comment: v.comment,
                            photo_urls: v.photo_urls,
                            selected_workstations: v.selected_workstations,
                          }),
                        ),
                      }),
                    },
                  );

                  if (!evalRes.ok) {
                    const err = await evalRes.json().catch(() => ({}));
                    alert(err.error || "Не удалось сохранить результат чеклиста");
                  }
                };
                setSsCashInput("0");
                setIsSsCashDialogOpen(true);
              } catch (e) {
                console.error(e);
                setIsHandoverOpen(false);
                setSsCashInput("0");
                setIsSsCashDialogOpen(true);
              }
            }}
            checklistTemplate={handoverTemplate}
          />
        )}

        {/* Диалог ввода наличных при открытии смены */}
        {isSsCashDialogOpen && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <div className="bg-zinc-950 border border-zinc-800 rounded-3xl p-8 w-full max-w-sm shadow-2xl space-y-6">
              <div className="space-y-1">
                <div className="text-[10px] font-black text-emerald-500 uppercase tracking-[0.2em]">
                  {normalizedInventorySettings.smartshell_integration_enabled ? "SmartShell + DashAdmin" : "Касса"}
                </div>
                <h2 className="text-xl font-black text-white uppercase italic tracking-tight">Касса на начало смены</h2>
                <p className="text-sm text-zinc-400">Пересчитайте наличные в кассе и введите сумму</p>
              </div>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-2xl h-16 px-4 text-2xl font-black text-white focus:outline-none focus:border-emerald-500 transition-colors"
                  value={ssCashInput}
                  onChange={(e) => setSsCashInput(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  autoFocus
                  placeholder="0"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-500 font-black italic text-sm">₽</span>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setIsSsCashDialogOpen(false);
                    pendingEvalCallbackRef.current = null;
                  }}
                  className="flex-1 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 text-zinc-400 font-bold uppercase text-sm hover:bg-zinc-800 transition-colors"
                >
                  Отмена
                </button>
                <button
                  onClick={async () => {
                    const startCash = Number(ssCashInput) || 0;
                    setIsSsCashDialogOpen(false);
                    const newShiftId = await executeStartShift(startCash);
                    if (newShiftId && pendingEvalCallbackRef.current) {
                      try {
                        await pendingEvalCallbackRef.current(newShiftId);
                      } catch (err) {
                        console.error("Failed to run pending eval:", err);
                      } finally {
                        pendingEvalCallbackRef.current = null;
                      }
                    }
                  }}
                  disabled={isActionLoading}
                  className="flex-1 h-14 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black uppercase italic text-sm shadow-[0_0_30px_rgba(16,185,129,0.25)] disabled:opacity-50 transition-all active:scale-95 flex items-center justify-center gap-2"
                >
                  {isActionLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Открываем...</span>
                    </>
                  ) : (
                    <span>Начать смену</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {canUseShiftReport && activeShift && club && (
          <ShiftClosingWizard
            isOpen={isReportModalOpen}
            onClose={() => setIsReportModalOpen(false)}
            onComplete={handleShiftClosingWizardComplete}
            clubId={clubId}
            userId={currentUserId}
            reportTemplate={reportTemplate}
            activeShiftId={activeShift.id}
            checklistTemplates={checklistTemplates}
            ssShiftData={ssShiftData ?? ssShiftDataRef.current}
          />
        )}
        <EmployeeSupplyWizard
          isOpen={isSupplyWizardOpen}
          onClose={() => setIsSupplyWizardOpen(false)}
          clubId={clubId}
          userId={currentUserId}
          activeShiftId={activeShift?.id?.toString()}
        />

        <EmployeeWriteOffWizard
          isOpen={isWriteOffWizardOpen}
          onClose={() => setIsWriteOffWizardOpen(false)}
          clubId={clubId}
          userId={currentUserId}
          activeShiftId={activeShift?.id?.toString()}
        />

        <EmployeeTransferWizard
          isOpen={isTransferWizardOpen}
          onClose={() => setIsTransferWizardOpen(false)}
          clubId={clubId}
          userId={currentUserId}
          activeShiftId={activeShift?.id?.toString()}
          inventorySettings={normalizedInventorySettings}
        />
      </div>
    </SSEProvider>
  );
}
