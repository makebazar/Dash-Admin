"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { getShiftZoneOverview } from "@/app/clubs/[clubId]/inventory/actions";
import type {
  ShiftZoneOverview,
  ShiftZoneOverviewShift,
} from "@/app/clubs/[clubId]/inventory/actions/types";

export interface HandoverResolution {
  id: number;
  resolution_type: "SALARY_DEDUCTION" | "LOSS" | "NO_DEDUCTION";
  resolution_amount: number;
  discrepancy_quantity: number;
  unit_price: number;
  notes?: string | null;
  resolved_by_name?: string | null;
  resolved_at: string;
}

export interface HandoverDiscrepancyItem {
  warehouse_id: number;
  warehouse_name: string;
  shift_zone_label: string;
  product_id: number;
  product_name: string;
  selling_price: number;
  opening_counted_quantity: number | null;
  opening_system_quantity?: number | null;
  inflow_quantity: number;
  outflow_quantity: number;
  expected_closing_quantity: number | null;
  actual_closing_quantity: number | null;
  difference_quantity: number | null;
  responsibility_type: string;
  responsibility_label: string;
  explanation: string;
  resolution?: HandoverResolution | null;
}

export interface HandoverShiftDetails {
  shift: {
    id: string;
    employee_name: string;
    check_in: string;
    check_out: string | null;
    status: string;
  };
  handover_source?: {
    accepted_from_employee_name: string | null;
  } | null;
  shift_zone_discrepancies: HandoverDiscrepancyItem[];
}

function getCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function useHandovers(clubId: string) {
  const [overview, setOverview] = useState<ShiftZoneOverview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [handoversTab, setHandoversTab] = useState<"active" | "history">(
    "active",
  );
  const [filterMonth, setFilterMonth] = useState<string>(getCurrentMonth);

  // Modal state for reviewing a specific shift handover
  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(null);
  const [shiftDetails, setShiftDetails] =
    useState<HandoverShiftDetails | null>(null);
  const [isDetailsLoading, setIsDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [isSavingResolution, setIsSavingResolution] = useState(false);

  const fetchOverview = useCallback(
    async (targetClubId: string, month: string) => {
      if (!targetClubId) return;
      setIsLoading(true);
      try {
        const data = await getShiftZoneOverview(targetClubId, month);
        setOverview(data);
      } catch (err) {
        console.error("Error fetching warehouse handovers:", err);
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (clubId) {
      fetchOverview(clubId, filterMonth);
    }
  }, [clubId, filterMonth, fetchOverview]);

  const fetchShiftDetails = useCallback(
    async (shiftId: string) => {
      if (!clubId || !shiftId) return;
      setIsDetailsLoading(true);
      setDetailsError(null);
      try {
        const res = await fetch(
          `/api/clubs/${clubId}/shifts/${shiftId}?include_matched=0`,
          { cache: "no-store" },
        );
        const data = await res.json();
        if (!res.ok) {
          setDetailsError(
            data.error || "Не удалось загрузить расхождения по смене",
          );
          setShiftDetails(null);
          return;
        }
        setShiftDetails({
          shift: data.shift,
          handover_source: data.handover_source || null,
          shift_zone_discrepancies: data.shift_zone_discrepancies || [],
        });
      } catch (err) {
        console.error("Error fetching handover details:", err);
        setDetailsError("Не удалось загрузить расхождения по смене");
        setShiftDetails(null);
      } finally {
        setIsDetailsLoading(false);
      }
    },
    [clubId],
  );

  const openShiftReview = useCallback(
    (shiftId: string) => {
      setSelectedShiftId(shiftId);
      fetchShiftDetails(shiftId);
    },
    [fetchShiftDetails],
  );

  const closeShiftReview = useCallback(() => {
    if (isSavingResolution) return;
    setSelectedShiftId(null);
    setShiftDetails(null);
    setDetailsError(null);
  }, [isSavingResolution]);

  const resolveDiscrepancy = useCallback(
    async (params: {
      warehouse_id: number;
      product_id: number;
      resolution_type: "SALARY_DEDUCTION" | "LOSS" | "NO_DEDUCTION";
      amount?: number;
      note?: string;
    }) => {
      if (!clubId || !selectedShiftId) return false;
      setIsSavingResolution(true);
      try {
        const res = await fetch(
          `/api/clubs/${clubId}/shifts/${selectedShiftId}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "resolve_zone_discrepancy",
              ...params,
            }),
          },
        );
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || "Не удалось сохранить решение");
          return false;
        }
        await Promise.all([
          fetchShiftDetails(selectedShiftId),
          fetchOverview(clubId, filterMonth),
        ]);
        return true;
      } catch (err) {
        console.error("Error resolving discrepancy:", err);
        alert("Не удалось сохранить решение");
        return false;
      } finally {
        setIsSavingResolution(false);
      }
    },
    [clubId, selectedShiftId, filterMonth, fetchShiftDetails, fetchOverview],
  );

  const unresolveDiscrepancy = useCallback(
    async (warehouse_id: number, product_id: number) => {
      if (!clubId || !selectedShiftId) return false;
      setIsSavingResolution(true);
      try {
        const res = await fetch(
          `/api/clubs/${clubId}/shifts/${selectedShiftId}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "unresolve_zone_discrepancy",
              warehouse_id,
              product_id,
            }),
          },
        );
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || "Не удалось отменить решение");
          return false;
        }
        await Promise.all([
          fetchShiftDetails(selectedShiftId),
          fetchOverview(clubId, filterMonth),
        ]);
        return true;
      } catch (err) {
        console.error("Error unresolving discrepancy:", err);
        alert("Не удалось отменить решение");
        return false;
      } finally {
        setIsSavingResolution(false);
      }
    },
    [clubId, selectedShiftId, filterMonth, fetchShiftDetails, fetchOverview],
  );

  const navigateMonth = useCallback(
    (direction: "prev" | "next") => {
      const [yearStr, monthStr] = filterMonth.split("-");
      const date = new Date(Number(yearStr), Number(monthStr) - 1);
      date.setMonth(date.getMonth() + (direction === "prev" ? -1 : 1));
      setFilterMonth(
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      );
    },
    [filterMonth],
  );

  const activeShifts = useMemo<ShiftZoneOverviewShift[]>(() => {
    if (!overview) return [];
    return overview.recent_shifts.filter(
      (s) => s.unresolved_discrepancy_count > 0 || s.status === "CLOSE_ONLY",
    );
  }, [overview]);

  const historyShifts = useMemo<ShiftZoneOverviewShift[]>(() => {
    if (!overview) return [];
    const activeIds = new Set(activeShifts.map((s) => s.shift_id));
    return overview.recent_shifts.filter((s) => !activeIds.has(s.shift_id));
  }, [overview, activeShifts]);

  return {
    overview,
    isLoading,
    handoversTab,
    setHandoversTab,
    filterMonth,
    navigateMonth,
    activeShifts,
    historyShifts,
    pendingHandovers: activeShifts.length,
    refreshOverview: () => fetchOverview(clubId, filterMonth),
    selectedShiftId,
    shiftDetails,
    isDetailsLoading,
    detailsError,
    isSavingResolution,
    openShiftReview,
    closeShiftReview,
    resolveDiscrepancy,
    unresolveDiscrepancy,
  };
}

export type UseHandoversReturn = ReturnType<typeof useHandovers>;
