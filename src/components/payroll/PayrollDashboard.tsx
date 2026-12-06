"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  ChevronLeft,
  ChevronRight,
  Trash2,
  Package,
  RotateCcw,
  ShieldAlert,
  Wrench,
  Sun,
  Moon,
  X,
} from "lucide-react";
import { EmptyState, PageHeader, PageSkeleton, PillTabs, StatCard } from "@/components/layout/PageShell";
import { PayrollManagerKpiCard } from "@/components/employee/kpi/PayrollManagerKpiCard";

interface PayrollStats {
  total_employees: number;
  total_accrued: number;
  total_paid: number;
  pending_payment: number;
}

interface Employee {
  id: number;
  full_name: string;
  role: string;
  shifts_count: number;
  planned_shifts: number;
  standard_monthly_shifts: number;
  total_accrued: number;
  kpi_bonus_amount?: number;
  virtual_balance_accrued?: number;
  total_paid: number;
  total_paid_bonus?: number;
  total_bar_purchases?: number;
  salary_deduction?: number;
  bar_details?: Array<{
    id: number | string;
    date: string;
    amount: number;
    product_name?: string;
    quantity?: number;
    shift_id?: string;
  }>;
  balance: number;
  virtual_balance?: number;
  payment_status: "PAID" | "PARTIAL" | "PENDING";
  has_active_kpi: boolean;
  has_kpi_feature?: boolean;
  has_virtual_balance_feature?: boolean;
  period_bonuses?: any[];
  checklist_bonuses?: any[];
  shift_bonuses_breakdown?: any[];
  maintenance_status?: any;
  kpi_summary?: Array<{
    metric: string;
    progress: number;
    target: number;
  }>;
  breakdown?: {
    base_salary: number;
    virtual_balance: number;
    kpi_bonuses: number;
    other_bonuses: number;
    salary_deduction?: number;
    instant_payout?: number;
    accrued_payout?: number;
  };
  metrics?: {
    total_hours?: number;
    total_revenue?: number;
    avg_revenue_per_shift?: number;
    revenue_by_metric: Record<
      string,
      {
        total: number;
        avg_per_shift: number;
      }
    >;
    maintenance_tasks_completed?: number;
    maintenance_tasks_assigned?: number;
    maintenance_bonus?: number;
  };
  bonuses?: Array<{ type: string; amount?: number; calculation_mode?: string }>;
  payment_history?: Array<{
    id?: number;
    date: string;
    amount: number;
    method: string;
    payment_type?: string;
  }>;
  shifts?: Array<{
    id: number;
    date: string;
    total_hours: number;
    total_revenue: number;
    calculated_salary: number; // Только REAL_MONEY
    virtual_balance_earned: number; // VIRTUAL_BALANCE
    base_salary?: number;
    kpi_bonus: number;
    bar_deduction?: number;
    deductions?: any[];
    status: string;
    is_paid: boolean;
    type: string;
    metrics?: Record<string, number>;
    bonuses?: any[];
    real_money_bonuses?: any[];
    virtual_bonuses?: any[];
  }>;
  metric_categories?: Record<string, "INCOME" | "EXPENSE" | "OTHER">;
  metric_metadata?: Record<
    string,
    { label: string; category: string; is_numeric?: boolean }
  >;
  manual_bonuses?: any[];
}

interface PayrollData {
  period: { month: number; year: number };
  stats: PayrollStats;
  employees: Employee[];
  timezone?: string;
}

export default function PayrollDashboard({ clubId }: { clubId: string }) {
  const [data, setData] = useState<PayrollData | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm] = useState("");
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [activeTabs, setActiveTabs] = useState<Record<number, string>>({});
  const [expandedCards, setExpandedCards] = useState<Set<number>>(new Set());
  const [expandedShiftDetails, setExpandedShiftDetails] = useState<
    Record<number, string[]>
  >({});
  const [paymentModal, setPaymentModal] = useState<{
    open: boolean;
    employee: Employee | null;
  }>({ open: false, employee: null });
  const [paymentForm, setPaymentForm] = useState({
    amount: "",
    method: "CASH",
    notes: "",
    paymentType: "salary" as "salary" | "advance" | "bonus",
  });
  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [periodCalcOpen, setPeriodCalcOpen] = useState(false);
  const [periodCalcStart, setPeriodCalcStart] = useState("");
  const [periodCalcEnd, setPeriodCalcEnd] = useState("");
  const [periodCalcSummary, setPeriodCalcSummary] = useState<null | {
    shiftsCount: number;
    base: number;
    monthKpi: number;
    shiftBonuses: number;
    bonuses: number;
    bar: number;
    total: number;
  }>(null);
  const [useActualKpi, setUseActualKpi] = useState(true);

  // Bonus modal state
  const [bonusModal, setBonusModal] = useState<{
    open: boolean;
    employee: any | null;
  }>({ open: false, employee: null });
  const [bonusForm, setBonusForm] = useState({
    amount: "",
    name: "Ручная премия",
    comment: "",
    date: new Date().toLocaleDateString("en-CA"),
    type: "PREMIUM" as "PREMIUM" | "FINE",
  });
  const [processingBonus, setProcessingBonus] = useState(false);
  // Lateness modal state
  const [latenessModal, setLatenessModal] = useState<{
    open: boolean;
    employeeId: number;
    employeeName: string;
    shift: any | null;
  }>({ open: false, employeeId: 0, employeeName: "", shift: null });
  const [customPenalty, setCustomPenalty] = useState("");
  const [processingLateness, setProcessingLateness] = useState(false);
  const [deleteBarModal, setDeleteBarModal] = useState<{
    open: boolean;
    item: any | null;
  }>({ open: false, item: null });
  const [processingDeleteBar, setProcessingDeleteBar] = useState(false);
  const [maintenancePenaltyModal, setMaintenancePenaltyModal] = useState<{
    open: boolean;
    employeeName: string;
    tasks: any[];
  }>({ open: false, employeeName: "", tasks: [] });
  const [editingCustomPenaltyTaskId, setEditingCustomPenaltyTaskId] = useState<string | null>(null);
  const [customPenaltyValue, setCustomPenaltyValue] = useState("");
  const [processingPenaltyOverride, setProcessingPenaltyOverride] = useState(false);

  const handleMaintenancePenaltyOverride = async (
    taskId: string,
    status: "DEFAULT" | "WAIVED" | "CUSTOM",
    amount?: number,
  ) => {
    setProcessingPenaltyOverride(true);
    try {
      const response = await fetch(
        `/api/clubs/${clubId}/equipment/maintenance/${taskId}/penalty`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, amount }),
        },
      );

      if (response.ok) {
        setMaintenancePenaltyModal((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) => {
            if (String(t.id) === String(taskId)) {
              return {
                ...t,
                penalty_override_status: status,
                penalty_override_amount: status === "CUSTOM" ? amount : null,
                effective_penalty:
                  status === "WAIVED"
                    ? 0
                    : status === "CUSTOM"
                    ? (amount || 0)
                    : t.original_penalty,
              };
            }
            return t;
          }),
        }));
        setEditingCustomPenaltyTaskId(null);
        setCustomPenaltyValue("");
        fetchData(false);
      } else {
        const error = await response.json();
        alert(`Ошибка: ${error.error || "Не удалось изменить штраф"}`);
      }
    } catch (error) {
      console.error("Penalty override error:", error);
      alert("Ошибка при сохранении решения по штрафу");
    } finally {
      setProcessingPenaltyOverride(false);
    }
  };

  const handleLatenessResolve = async (status: "CONFIRMED" | "CANCELLED", penaltyAmount?: number) => {
    if (!latenessModal.shift) return;
    setProcessingLateness(true);
    try {
      const response = await fetch(`/api/clubs/${clubId}/shifts/${latenessModal.shift.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lateness_status: status,
          lateness_penalty: penaltyAmount !== undefined ? penaltyAmount : latenessModal.shift.lateness_penalty,
        }),
      });

      if (response.ok) {
        alert(status === "CONFIRMED" ? "Штраф подтвержден!" : "Опоздание прощено!");
        setLatenessModal({ open: false, employeeId: 0, employeeName: "", shift: null });
        setCustomPenalty("");
        fetchData();
      } else {
        const error = await response.json();
        alert(`Ошибка: ${error.error}`);
      }
    } catch (error) {
      console.error("Lateness resolve error:", error);
      alert("Ошибка при сохранении решения");
    } finally {
      setProcessingLateness(false);
    }
  };
  const handleAccrueBonusSubmit = async () => {
    if (!bonusModal.employee) return;
    if (!bonusForm.amount || isNaN(parseFloat(bonusForm.amount))) {
      alert("Введите корректную сумму");
      return;
    }
    setProcessingBonus(true);
    const amountValue = parseFloat(bonusForm.amount);
    const finalAmount = bonusForm.type === "FINE" ? -amountValue : amountValue;

    try {
      const response = await fetch(`/api/clubs/${clubId}/salaries/bonus`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_id: bonusModal.employee.id,
          amount: finalAmount,
          date: bonusForm.date,
          bonus_name: bonusForm.name,
          comment: bonusForm.comment,
        }),
      });

      if (response.ok) {
        alert(bonusForm.type === "FINE" ? "Штраф успешно выписан!" : "Начисление успешно добавлено!");
        setBonusModal({ open: false, employee: null });
        setBonusForm({
          amount: "",
          name: "Ручная премия",
          comment: "",
          date: new Date().toLocaleDateString("en-CA"),
          type: "PREMIUM",
        });
        fetchData();
      } else {
        const error = await response.json();
        alert(`Ошибка: ${error.error}`);
      }
    } catch (error) {
      console.error("Accrual error:", error);
      alert("Ошибка при добавлении начисления");
    } finally {
      setProcessingBonus(false);
    }
  };

  const toggleCard = (employeeId: number) => {
    setExpandedCards((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(employeeId)) {
        newSet.delete(employeeId);
      } else {
        newSet.add(employeeId);
        if (!activeTabs[employeeId]) {
          setActiveTabs((current) => ({
            ...current,
            [employeeId]: "overview",
          }));
        }
      }
      return newSet;
    });
  };

  const toggleShiftDetail = (employeeId: number, shiftId: any) => {
    const key = String(shiftId);
    setExpandedShiftDetails((prev) => {
      const list = Array.isArray(prev[employeeId]) ? [...prev[employeeId]] : [];
      const idx = list.indexOf(key);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(key);
      return { ...prev, [employeeId]: list };
    });
  };

  const isShiftExpanded = (employeeId: number, shiftId: any) => {
    const key = String(shiftId);
    const list = expandedShiftDetails[employeeId];
    return Array.isArray(list) && list.includes(key);
  };

  const parsePaymentAmount = (raw: string) => {
    const normalized = String(raw || "").replace(/\s+/g, "").replace(/,/g, ".");
    const num = Number(normalized);
    return Number.isFinite(num) ? num : NaN;
  };

  const openPaymentModal = (employee: Employee) => {
    setPaymentError(null);
    setPaymentModal({ open: true, employee });
    setPeriodCalcOpen(false);
    setPeriodCalcStart("");
    setPeriodCalcEnd("");
    setPeriodCalcSummary(null);

    // Auto-enable useActualKpi if selected month is in the past
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    const isClosedMonth = selectedYear < currentYear || (selectedYear === currentYear && selectedMonth < currentMonth);
    setUseActualKpi(isClosedMonth);

    setPaymentForm({
      amount: Math.round(Number(employee.balance) || 0).toString(),
      method: "CASH",
      notes: "",
      paymentType: "salary",
    });
  };

  const closePaymentModal = () => {
    setPaymentError(null);
    setPaymentModal({ open: false, employee: null });
    setPeriodCalcOpen(false);
    setPeriodCalcStart("");
    setPeriodCalcEnd("");
    setPeriodCalcSummary(null);
    setPaymentForm({
      amount: "",
      method: "CASH",
      notes: "",
      paymentType: "salary",
    });
  };

  const [confirmingDeleteId, setConfirmingDeleteId] = useState<number | null>(
    null,
  );

  const onDeletePaymentClick = async (paymentId: number) => {
    try {
      const response = await fetch(
        `/api/clubs/${clubId}/payments/${paymentId}`,
        {
          method: "DELETE",
        },
      );

      if (response.ok) {
        alert("Выплата удалена, зарплата пересчитана.");
        setConfirmingDeleteId(null);
        fetchData();
      } else {
        const error = await response.json();
        alert(`Ошибка: ${error.error}`);
      }
    } catch (error) {
      console.error("Delete error:", error);
      alert("Не удалось удалить выплату");
    }
  };

  const handleDeleteShift = async (shiftId: number | string) => {
    if (
      !confirm(
        "Вы уверены, что хотите удалить эту смену? Это действие нельзя отменить.",
      )
    ) {
      return;
    }

    try {
      const response = await fetch(`/api/clubs/${clubId}/shifts/${shiftId}`, {
        method: "DELETE",
      });

      if (response.ok) {
        alert("Смена удалена.");
        fetchData();
      } else {
        const error = await response.json();
        alert(`Ошибка: ${error.error}`);
      }
    } catch (error) {
      console.error("Delete shift error:", error);
      alert("Не удалось удалить смену");
    }
  };

  const handleDeleteBarPurchase = async (returnStock: boolean) => {
    if (!deleteBarModal.item) return;

    setProcessingDeleteBar(true);
    try {
      const response = await fetch(
        `/api/clubs/${clubId}/bar-purchases/${deleteBarModal.item.id}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ returnStock }),
        },
      );

      if (response.ok) {
        alert(
          returnStock
            ? "Покупка отменена: товар возвращен на склад, сумма списана из удержаний сотрудника."
            : "Покупка списана: сумма убрана из удержаний сотрудника (товар остался списанным со склада).",
        );
        setDeleteBarModal({ open: false, item: null });
        fetchData();
      } else {
        const error = await response.json();
        alert(`Ошибка: ${error.error || "Не удалось отменить покупку"}`);
      }
    } catch (error) {
      console.error("Delete bar purchase error:", error);
      alert("Не удалось отменить покупку");
    } finally {
      setProcessingDeleteBar(false);
    }
  };

  const handlePayment = async () => {
    if (!paymentModal.employee || processingPayment) return;

    const parsedAmount = parsePaymentAmount(paymentForm.amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setPaymentError("Введите корректную сумму больше нуля");
      return;
    }

    setPaymentError(null);
    setProcessingPayment(true);
    try {
      const response = await fetch(`/api/clubs/${clubId}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employee_id: paymentModal.employee.id,
          amount: parsedAmount,
          payment_method: paymentForm.method,
          month: selectedMonth,
          year: selectedYear,
          notes: paymentForm.notes,
          payment_type: paymentForm.paymentType,
        }),
      });

      if (response.ok) {
        closePaymentModal();
        await fetchData();
      } else {
        let message = `Ошибка сервера (${response.status})`;
        try {
          const text = await response.text();
          if (text) {
            const parsed = JSON.parse(text);
            if (parsed?.error) message = parsed.error;
          }
        } catch {
          // ignore non-JSON body
        }
        setPaymentError(message);
      }
    } catch (error) {
      console.error("Payment error:", error);
      setPaymentError("Не удалось отправить запрос. Проверьте соединение.");
    } finally {
      setProcessingPayment(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedMonth, selectedYear, clubId]);

  useEffect(() => {
    if (
      !paymentModal.open ||
      !paymentModal.employee ||
      !periodCalcStart ||
      !periodCalcEnd
    ) {
      setPeriodCalcSummary(null);
      return;
    }

    const toDateKey = (value: any) => {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "";
      return date.toLocaleDateString("en-CA");
    };

    const shifts = paymentModal.employee.shifts || [];
    const filtered = shifts.filter((s) => {
      const d = toDateKey(s.date);
      return d >= periodCalcStart && d <= periodCalcEnd;
    });

    const sumBonusesByType = (shift: any, types: string[]) => {
      const bonusesList = Array.isArray(shift?.bonuses) ? shift.bonuses : [];
      return bonusesList.reduce((acc: number, b: any) => {
        if (String(b?.payout_type || "").toUpperCase() === "VIRTUAL_BALANCE")
          return acc;
        if (!types.includes(String(b?.type || ""))) return acc;
        return acc + (Number(b?.amount) || 0);
      }, 0);
    };

    const sumMetric = (metricKeyRaw: any) => {
      const metricKey = String(metricKeyRaw || "total_revenue");
      return filtered.reduce((sum, s: any) => {
        if (metricKey === "total_revenue")
          return sum + (Number(s.total_revenue) || 0);
        if (metricKey === "revenue_cash")
          return sum + (Number(s.revenue_cash) || 0);
        if (metricKey === "revenue_card")
          return sum + (Number(s.revenue_card) || 0);
        if (metricKey === "total_hours")
          return sum + (Number(s.total_hours) || 0);
        const metrics = (s as any).metrics || {};
        return sum + (Number(metrics[metricKey]) || 0);
      }, 0);
    };

    const calcKpiForPeriod = () => {
      const kpis = Array.isArray((paymentModal.employee as any).period_bonuses)
        ? (paymentModal.employee as any).period_bonuses
        : [];
      const standardShifts =
        Number((paymentModal.employee as any).standard_monthly_shifts || 15) ||
        15;
      const shiftsCount = filtered.length;

      return kpis.reduce((sum: number, k: any) => {
        const payoutType = String(k?.payout_type || "REAL_MONEY").toUpperCase();
        if (payoutType === "VIRTUAL_BALANCE") return sum;

        const metricKey = k?.metric_key || k?.source || "total_revenue";
        const currentValue = sumMetric(metricKey);

        const rewardType = String(
          k?.reward_type || k?.current_reward_type || "PERCENT",
        ).toUpperCase();
        const mode = String(k?.bonus_mode || k?.mode || "MONTH").toUpperCase();
        const thresholds = Array.isArray(k?.thresholds) ? k.thresholds : [];

        if (thresholds.length === 0) return sum;

        const baseThresholds = thresholds.map((t: any) => ({
          from: Number(t?.original_from ?? t?.from ?? 0),
          percent: Number(t?.percent || 0),
          amount: Number(t?.amount || t?.bonus || 0),
        }));

        const scaled = [...baseThresholds]
          .sort((a, b) => a.from - b.from)
          .map((t) => ({
            ...t,
            scaled_from:
              mode === "SHIFT"
                ? t.from * shiftsCount
                : (t.from / standardShifts) * shiftsCount,
          }));

        let tier: any = null;
        for (let i = scaled.length - 1; i >= 0; i--) {
          if (currentValue >= scaled[i].scaled_from) {
            tier = scaled[i];
            break;
          }
        }
        if (!tier) return sum;

        if (rewardType === "FIXED") return sum + (Number(tier.amount) || 0);
        return sum + currentValue * ((Number(tier.percent) || 0) / 100);
      }, 0);
    };

    const base = filtered.reduce(
      (sum, s) => sum + (Number(s.base_salary) || 0),
      0,
    );
    const shiftBonuses = filtered.reduce(
      (sum, s) =>
        sum +
        sumBonusesByType(s, [
          "SHIFT_BONUS",
          "CHECKLIST_BONUS",
          "PERSONAL_OVERPLAN",
        ]),
      0,
    );
    const bar = filtered.reduce(
      (sum, s) => sum + (Number(s.bar_deduction) || 0),
      0,
    );
    const monthKpi = useActualKpi
      ? filtered.reduce((sum: number, s: any) => {
          const bonusesList = Array.isArray(s.bonuses) ? s.bonuses : [];
          const periodBonus = bonusesList.reduce((acc: number, b: any) => {
            if (
              b.type === "PERIOD_BONUS_CONTRIBUTION" &&
              String(b.payout_type || "").toUpperCase() !== "VIRTUAL_BALANCE"
            ) {
              return acc + (Number(b.amount) || 0);
            }
            return acc;
          }, 0);
          return sum + periodBonus;
        }, 0)
      : calcKpiForPeriod();
    const bonuses = monthKpi + shiftBonuses;
    const total = base + bonuses - bar;

    setPeriodCalcSummary({
      shiftsCount: filtered.length,
      base,
      monthKpi,
      shiftBonuses,
      bonuses,
      bar,
      total,
    });
  }, [
    paymentModal.employee,
    paymentModal.open,
    periodCalcEnd,
    periodCalcStart,
    useActualKpi,
  ]);

  const fetchData = async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/salaries/summary?month=${selectedMonth}&year=${selectedYear}`,
      );
      if (!res.ok) {
        console.error("Failed to load payroll data, status:", res.status);
        const errorText = await res.text();
        console.error("Error response:", errorText);
        throw new Error("Failed to load payroll data");
      }
      const json = await res.json();

      if (json.summary && Array.isArray(json.summary)) {
        setData({
          period: { month: selectedMonth, year: selectedYear },
          stats: {
            total_employees: json.summary.length,
            total_accrued: json.summary.reduce(
              (sum: number, emp: any) => sum + (emp.total_accrued || 0),
              0,
            ),
            total_paid: json.summary.reduce(
              (sum: number, emp: any) => sum + (emp.total_paid || 0),
              0,
            ),
            pending_payment: json.summary.reduce(
              (sum: number, emp: any) => sum + (emp.balance || 0),
              0,
            ),
          },
          employees: json.summary.map((emp: any) => ({
            ...emp,
            payment_status:
              emp.balance <= 0
                ? "PAID"
                : emp.total_paid > 0
                  ? "PARTIAL"
                  : "PENDING",
            has_active_kpi: emp.period_bonuses && emp.period_bonuses.length > 0,
            kpi_summary: Array.isArray(emp.period_bonuses)
              ? emp.period_bonuses.map((b: any) => ({
                  metric: b.name || b.metric_key,
                  progress: b.progress_percent || 0,
                  target: b.target_value || 0,
                  is_met: b.is_met || false,
                }))
              : [],
          })),
          timezone: json.timezone,
        });
      } else {
        setData(json);
      }
    } catch (error) {
      console.error("Failed to load payroll data:", error);
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const navigateMonth = (direction: number) => {
    let newMonth = selectedMonth + direction;
    let newYear = selectedYear;
    if (newMonth > 12) {
      newMonth = 1;
      newYear++;
    } else if (newMonth < 1) {
      newMonth = 12;
      newYear--;
    }
    setSelectedMonth(newMonth);
    setSelectedYear(newYear);
  };

  const filteredEmployees = (data?.employees || []).filter((emp) =>
    emp.full_name.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const formatCurrency = (amount: number) => {
    return (
      new Intl.NumberFormat("ru-RU", {
        maximumFractionDigits: 0,
      }).format(amount) + " ₽"
    );
  };

  const PayrollKpiTab = ({ employee }: { employee: any }) => {
    const shifts = (
      Array.isArray(employee.shifts) ? employee.shifts : []
    ).filter((s: any) => s.type !== "PERIOD_BONUS");
    const shiftBonusesBreakdown = Array.isArray(employee.shift_bonuses_breakdown)
      ? employee.shift_bonuses_breakdown
      : [];

    const shiftBonusesReal = shiftBonusesBreakdown
      .filter((b: any) => String(b.payout_type || b.payoutType) !== "VIRTUAL_BALANCE")
      .map((b: any) => ({
        name: b.name,
        payoutType: b.payout_type || b.payoutType || "REAL_MONEY",
        amount: b.amount || 0,
        type: b.type,
        count: b.count || 0,
        source_value: b.source_value || 0,
        original_type: b.original_type,
        source_key: b.source_key,
        thresholds: b.thresholds,
        split_by_shift_type: b.split_by_shift_type,
        use_thresholds: b.use_thresholds,
        day_thresholds: b.day_thresholds,
        night_thresholds: b.night_thresholds,
        day_percent: b.day_percent,
        night_percent: b.night_percent,
        threshold_counts: b.threshold_counts,
      }));

    const shiftBonusesVirtual = shiftBonusesBreakdown
      .filter((b: any) => String(b.payout_type || b.payoutType) === "VIRTUAL_BALANCE")
      .map((b: any) => ({
        name: b.name,
        payoutType: b.payout_type || b.payoutType || "VIRTUAL_BALANCE",
        amount: b.amount || 0,
        type: b.type,
        count: b.count || 0,
        source_value: b.source_value || 0,
        original_type: b.original_type,
        source_key: b.source_key,
        thresholds: b.thresholds,
        split_by_shift_type: b.split_by_shift_type,
        use_thresholds: b.use_thresholds,
        day_thresholds: b.day_thresholds,
        night_thresholds: b.night_thresholds,
        day_percent: b.day_percent,
        night_percent: b.night_percent,
        threshold_counts: b.threshold_counts,
      }));

    const rawMonthlyKpis = Array.isArray(employee.period_bonuses)
      ? employee.period_bonuses
      : [];
    const kpiGroups = new Map<string, any[]>();
    rawMonthlyKpis.forEach((k: any) => {
      const key = String(k?.metric_key || k?.source || k?.name || "");
      const arr = kpiGroups.get(key) || [];
      arr.push(k);
      kpiGroups.set(key, arr);
    });
    const kpiGroupMeta = new Map<
      string,
      { showRole: boolean; dedupe: boolean }
    >();
    kpiGroups.forEach((arr, key) => {
      if (!key || arr.length <= 1) {
        kpiGroupMeta.set(key, { showRole: false, dedupe: false });
        return;
      }
      const first = arr[0];
      const allSame = arr.every(
        (x: any) =>
          Number(x?.bonus_amount || 0) === Number(first?.bonus_amount || 0) &&
          Number(x?.target_value || 0) === Number(first?.target_value || 0) &&
          String(x?.payout_type || "REAL_MONEY") ===
            String(first?.payout_type || "REAL_MONEY"),
      );
      kpiGroupMeta.set(key, { showRole: !allSame, dedupe: allSame });
    });
    const seenKpiKeys = new Set<string>();
    const filteredPeriodBonuses = rawMonthlyKpis.filter((k: any) => {
      const key = String(k?.metric_key || k?.source || k?.name || "");
      const meta = kpiGroupMeta.get(key);
      if (meta?.dedupe) {
        if (seenKpiKeys.has(key)) return false;
        seenKpiKeys.add(key);
        return true;
      }
      return true;
    });

    const shiftKpis = [...shiftBonusesReal, ...shiftBonusesVirtual].map((sb) => {
      const isPercent = sb.original_type === "progressive_percent" || sb.original_type === "percent_revenue";
      const count = isPercent ? (sb.source_value || 0) : (sb.count || 0);
      const reward_value = isPercent
        ? (count > 0 ? (sb.amount / count) * 100 : 0)
        : (sb.count > 0 ? sb.amount / sb.count : 0);
      const reward_type = isPercent ? "PERCENT" : "FIXED";
      const source = isPercent
        ? (sb.source_key === "Bar" ? "Выручка бара (sum)" : "Выручка (sum)")
        : "За смены";

      return {
        name: sb.name,
        type: "per_unit", // Force render without progress bar
        payout_type: sb.payoutType,
        bonus_amount: sb.amount,
        current_value: count,
        target_value: 0,
        is_met: true,
        metric_key: isPercent ? "sum" : undefined,
        thresholds: sb.thresholds || undefined,
        split_by_shift_type: sb.split_by_shift_type || undefined,
        use_thresholds: sb.use_thresholds || undefined,
        day_thresholds: sb.day_thresholds || undefined,
        night_thresholds: sb.night_thresholds || undefined,
        day_percent: sb.day_percent,
        night_percent: sb.night_percent,
        threshold_counts: sb.threshold_counts || undefined,
        metric_breakdown: [
          {
            source,
            count,
            earned: sb.amount,
            reward_value,
            reward_type,
          },
        ],
      };
    });

    const monthlyKpis = [...filteredPeriodBonuses, ...shiftKpis];

    const monthCash = monthlyKpis.filter(
      (k: any) => k?.payout_type !== "VIRTUAL_BALANCE",
    );
    const monthVirtual = monthlyKpis.filter(
      (k: any) => k?.payout_type === "VIRTUAL_BALANCE",
    );

    const checklist = Array.isArray(employee.checklist_bonuses)
      ? employee.checklist_bonuses
      : [];

    const base = Number(employee.breakdown?.base_salary || 0);
    const premiumTotal = Number(employee.kpi_bonus_amount || 0);
    const perShiftBonusTotal = shiftBonusesReal.reduce(
      (sum: number, x: any) => sum + x.amount,
      0,
    );
    const deductions = Number(employee.total_bar_purchases || 0);
    const shortageDeduction = Number(employee.salary_deduction || 0);
    const total = Number(employee.total_accrued || 0);

    const instant = Number(employee.breakdown?.instant_payout || 0);
    const accrued = Number(employee.breakdown?.accrued_payout || 0);
    const virtualTotal = Number(employee.virtual_balance_accrued || 0);

    const progressPercent = (k: any) => {
      const p = Number(k?.progress_percent);
      if (Number.isFinite(p) && p > 0) return Math.max(0, Math.min(100, p));
      const cur = Number(k?.current_value || 0);
      const tgt = Number(k?.target_value || 0);
      if (tgt > 0) return Math.max(0, Math.min(100, (cur / tgt) * 100));
      return 0;
    };

    return (
      <div className="space-y-6">
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Начисления за месяц
              </div>
              <div className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                {formatCurrency(total)}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:min-w-65">
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 sm:p-3 text-center">
                <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
                  В конце смен
                </div>
                <div className="mt-1 text-base sm:text-lg font-bold text-slate-900">
                  {formatCurrency(instant)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 sm:p-3 text-center">
                <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
                  В накопление
                </div>
                <div className="mt-1 text-base sm:text-lg font-bold text-slate-900">
                  {formatCurrency(accrued)}
                </div>
              </div>
              <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 sm:p-3 text-center">
                <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
                  Виртуальный баланс
                </div>
                <div className="mt-1 text-base sm:text-lg font-bold text-slate-900">
                  {formatCurrency(virtualTotal)}
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4">
                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Что вошло
                </div>
                <div className="mt-3 space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <div className="text-slate-700">База</div>
                    <div className="font-bold text-slate-900 whitespace-nowrap">
                      {formatCurrency(base)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <div className="text-slate-700">Премия</div>
                    <div className={cn("font-bold whitespace-nowrap", premiumTotal > 0 ? "text-emerald-600" : "text-slate-500")}>
                      {premiumTotal > 0 ? `+${formatCurrency(premiumTotal)}` : formatCurrency(0)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <div className="text-slate-700">Удержания (бар)</div>
                    <div className={cn("font-bold whitespace-nowrap", deductions > 0 ? "text-rose-600" : "text-slate-500")}>
                      {deductions > 0 ? `-${formatCurrency(deductions)}` : formatCurrency(0)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <div className="text-slate-700">Списание по недостаче</div>
                    <div className={cn("font-bold whitespace-nowrap", shortageDeduction > 0 ? "text-rose-600" : "text-slate-500")}>
                      {shortageDeduction > 0 ? `-${formatCurrency(shortageDeduction)}` : formatCurrency(0)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4">
                <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Премия: состав
                </div>
                <div className="mt-3 space-y-2 text-sm">
                  {(() => {
                    const features = employee.scheme_features || {};

                    const showShift =
                      features.has_shift_premium !== undefined
                        ? !!features.has_shift_premium
                        : shiftBonusesReal.length > 0;
                    const showMonthKpi = monthlyKpis.length > 0;
                    const showChecklistMonth =
                      features.has_checklist_month !== undefined
                        ? !!features.has_checklist_month
                        : checklist.some(
                            (c: any) =>
                              String(c?.mode || "").toUpperCase() === "MONTH",
                          );
                    const showMaintenance =
                      features.has_maintenance !== undefined
                        ? !!features.has_maintenance
                        : !!employee.maintenance_status;

                    const shiftAmount = perShiftBonusTotal;
                    const monthKpiAmount = monthlyKpis
                      .filter(
                        (k: any) =>
                          String(k?.payout_type || "REAL_MONEY") !==
                          "VIRTUAL_BALANCE",
                      )
                      .reduce(
                        (sum: number, k: any) =>
                          sum + Number(k?.bonus_amount || 0),
                        0,
                      );
                    const checklistMonthAmount = checklist
                      .filter(
                        (c: any) =>
                          String(c?.mode || "").toUpperCase() === "MONTH" &&
                          String(c?.payout_type || "REAL_MONEY") !==
                            "VIRTUAL_BALANCE",
                      )
                      .reduce(
                        (sum: number, c: any) =>
                          sum + Number(c?.bonus_amount || 0),
                        0,
                      );
                    const maintenanceAmount =
                      employee.maintenance_status &&
                      String(
                        employee.maintenance_status.payout_type || "REAL_MONEY",
                      ) !== "VIRTUAL_BALANCE"
                        ? Number(employee.maintenance_status.bonus_amount || 0)
                        : 0;

                    return (
                      <>
                        {showShift && (
                          <div className="flex items-center justify-between gap-4">
                            <div className="text-slate-700">
                              Бонусы за смены
                            </div>
                            <div className="font-bold text-slate-900 whitespace-nowrap">
                              {formatCurrency(shiftAmount)}
                            </div>
                          </div>
                        )}
                        {monthlyKpis
                          .filter(
                            (k: any) =>
                              String(k?.payout_type || "REAL_MONEY") !==
                                "VIRTUAL_BALANCE" &&
                              Number(k?.bonus_amount || 0) !== 0,
                          )
                          .map((k: any, idx: number) => (
                            <div
                              key={`kpi-${idx}`}
                              className="flex items-center justify-between gap-4"
                            >
                              <div className="text-slate-700">
                                {k?.name || "KPI за месяц"}
                              </div>
                              <div className="font-bold text-slate-900 whitespace-nowrap">
                                {formatCurrency(Number(k?.bonus_amount || 0))}
                              </div>
                            </div>
                          ))}
                        {showChecklistMonth && (
                          <div className="flex items-center justify-between gap-4">
                            <div className="text-slate-700">
                              Чек-листы (месяц)
                            </div>
                            <div className="font-bold text-slate-900 whitespace-nowrap">
                              {formatCurrency(checklistMonthAmount)}
                            </div>
                          </div>
                        )}
                        {showMaintenance && (
                          <div className="flex items-center justify-between gap-4">
                            <div className="text-slate-700">Обслуживание</div>
                            <div className="font-bold text-slate-900 whitespace-nowrap">
                              {formatCurrency(maintenanceAmount)}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>
          </div>
        </div>

        <div className="pt-5 border-t border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="text-sm font-bold text-slate-900">
              KPI и Бонусы
            </div>
            <Badge
              variant="outline"
              className="bg-slate-50 text-slate-700 border-slate-200"
            >
              План:{" "}
              {employee.planned_shifts ||
                employee.standard_monthly_shifts ||
                15}{" "}
              смен
            </Badge>
          </div>

          {monthlyKpis.length > 0 ? (
            <div className="space-y-4">
              {monthlyKpis.map((k: any, idx: number) => {
                const percent = progressPercent(k);
                const bonusAmount = Number(k?.bonus_amount || 0);
                const payoutType = String(
                  k?.payout_type || "REAL_MONEY",
                ) as any;
                const current = Number(k?.current_value || 0);
                const target = Number(k?.target_value || 0);

                const thresholds = Array.isArray(k?.thresholds)
                  ? k.thresholds
                  : [];
                const sortedThresholds = [...thresholds].sort(
                  (a: any, b: any) =>
                    Number(a?.from || 0) - Number(b?.from || 0),
                );
                const metThresholdIndex = sortedThresholds.reduce(
                  (acc: number, t: any, i: number) => {
                    const from = Number(t?.from || 0);
                    return current >= from ? i : acc;
                  },
                  -1,
                );
                const currentTier =
                  metThresholdIndex >= 0
                    ? sortedThresholds[metThresholdIndex]
                    : null;
                const currentTierLabel = currentTier?.label
                  ? String(currentTier.label)
                  : currentTier
                    ? `≥ ${formatCurrency(Number(currentTier.from || 0))}`
                    : "—";

                const rewardType = String(
                  k?.current_reward_type || k?.reward_type || "",
                ).toUpperCase();
                const isPercentReward = rewardType !== "FIXED";
                const currentTierReward = currentTier
                  ? isPercentReward
                    ? `${Number(currentTier?.percent || 0)}%`
                    : formatCurrency(Number(currentTier?.amount || 0))
                  : null;
                const tierPos =
                  sortedThresholds.length > 0
                    ? `${Math.max(0, metThresholdIndex + 1)}/${sortedThresholds.length}`
                    : null;

                const isPerUnit = k?.type === "per_unit";
                const metricKey = String(
                  k?.metric_key || k?.source || k?.name || "",
                ).toLowerCase();

                const getSourceLabel = (src: string) => {
                  const labels: Record<string, string> = {
                    promo_new_players: "Новые игроки",
                    promo_new_paying_players: "Платные реги",
                    promo_topup_total_sum: "Сумма пополнений",
                    promo_service_count: "Сервисные услуги",
                  };
                  const cleanSrc = src ? src.replace(/\s*\(sum\)/g, "") : src;
                  return labels[cleanSrc] || cleanSrc;
                };

                const isMonetary =
                  metricKey.includes("revenue") ||
                  metricKey.includes("income") ||
                  metricKey.includes("sum") ||
                  metricKey.includes("amount") ||
                  metricKey.includes("balance") ||
                  metricKey.includes("bar") ||
                  metricKey.includes("бар");

                const displayCurrent = isMonetary
                  ? formatCurrency(current)
                  : new Intl.NumberFormat("ru-RU", {
                      maximumFractionDigits: 0,
                    }).format(current);
                const displayTarget = isMonetary
                  ? formatCurrency(target)
                  : new Intl.NumberFormat("ru-RU", {
                      maximumFractionDigits: 0,
                    }).format(target);

                const metricBreakdown = Array.isArray(k?.metric_breakdown)
                  ? k.metric_breakdown
                  : [];

                const isShiftBonus =
                  isPerUnit &&
                  (metricBreakdown[0]?.source === "За смены" ||
                    metricBreakdown[0]?.source?.includes("Выручка"));

                const hasDayNightThresholds =
                  Boolean(k?.split_by_shift_type) &&
                  ((Array.isArray(k?.day_thresholds) && k.day_thresholds.length > 0) ||
                    (Array.isArray(k?.night_thresholds) && k.night_thresholds.length > 0));

                const hasDayNightFlat =
                  Boolean(k?.split_by_shift_type) &&
                  !hasDayNightThresholds &&
                  (k?.day_percent !== undefined || k?.night_percent !== undefined);

                const effectiveTierLabel = isShiftBonus
                  ? hasDayNightThresholds
                    ? `День (${k?.day_thresholds?.length || 0} ст.) / Ночь (${k?.night_thresholds?.length || 0} ст.)`
                    : hasDayNightFlat
                      ? `День ${k?.day_percent ?? 0}% / Ночь ${k?.night_percent ?? 0}%`
                      : sortedThresholds.length > 0
                        ? `За смену (${sortedThresholds.length} ст.)`
                        : "—"
                  : currentTierLabel;

                return (
                  <PayrollManagerKpiCard
                    key={k?.id || idx}
                    title={k?.name || "KPI"}
                    payoutType={payoutType}
                    roleName={k?.role_name}
                    currentValue={displayCurrent}
                    targetValue={displayTarget}
                    bonusAmount={bonusAmount}
                    progressPercent={percent}
                    formatCurrency={formatCurrency}
                    tierLabel={effectiveTierLabel}
                    tierPosition={isShiftBonus ? undefined : tierPos || undefined}
                    tierReward={isShiftBonus ? undefined : currentTierReward || undefined}
                    expandLabel="Детали и расчет"
                    showProgress={!isPerUnit}
                  >
                    <div className="space-y-4">
                      {/* Metric Breakdown for per_unit/promo */}
                      {metricBreakdown.length > 0 && (
                        <div className="space-y-2">
                          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                            Детализация показателей
                          </span>
                          <div className="grid gap-2">
                            {metricBreakdown.map((m: any, mi: number) => (
                              <div
                                key={mi}
                                className="flex items-center justify-between p-3 rounded-xl bg-white border border-slate-200"
                              >
                                <div className="space-y-0.5">
                                  <div className="text-[11px] font-bold text-slate-900">
                                    {getSourceLabel(m.source)}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {new Intl.NumberFormat("ru-RU", {
                                      maximumFractionDigits: 0,
                                    }).format(m.count)}{" "}
                                    {m.source.includes("sum") ? "₽" : "ед."} ×{" "}
                                    {m.reward_type === "PERCENT"
                                      ? `${Number(m.reward_value || 0).toFixed(2).replace(/\.?0+$/, "")}%`
                                      : formatCurrency(m.reward_value)}
                                  </div>
                                </div>
                                <div className="text-[11px] font-black text-emerald-600">
                                  +{formatCurrency(m.earned)}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Detailed calculation explain */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-[11px] text-slate-700">
                        <span className="font-bold uppercase tracking-widest text-slate-400 block mb-1">
                          Расчет бонуса
                        </span>
                        {(() => {
                          if (isShiftBonus) {
                            return (
                              <>
                                Начисление происходит индивидуально в рамках каждой отработанной смены.{" "}
                                Здесь показана итоговая накопленная сумма.
                              </>
                            );
                          }

                          if (isPerUnit) {
                            return (
                              <>
                                Бонус суммируется за каждое выполненное действие (штуку/акцию) по фиксированному тарифу или проценту.
                              </>
                            );
                          }

                          return isPercentReward ? (
                            <>
                              База для расчета:{" "}
                              <span className="font-bold">
                                {formatCurrency(current)}
                              </span>{" "}
                              × Ступень:{" "}
                              <span className="font-bold">
                                {currentTierReward || "0%"}
                              </span>{" "}
                              = Итого:{" "}
                              <span className="font-bold">
                                {formatCurrency(bonusAmount)}
                              </span>
                            </>
                          ) : (
                            <>
                              Фиксированный бонус за достижение ступени:{" "}
                              <span className="font-bold">
                                {formatCurrency(bonusAmount)}
                              </span>
                            </>
                          );
                        })()}
                      </div>

                      {/* Shift-level Progressive Thresholds */}
                      {isShiftBonus && hasDayNightThresholds && (
                        <div className="space-y-3">
                          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                            Пороги сменных начислений (День / Ночь)
                          </span>
                          {[
                            {
                              prefix: "День",
                              title: "Дневная смена",
                              icon: <Sun className="h-3.5 w-3.5 text-orange-500" />,
                              list: [...(k.day_thresholds || [])].sort(
                                (a: any, b: any) => Number(a?.from || 0) - Number(b?.from || 0),
                              ),
                            },
                            {
                              prefix: "Ночь",
                              title: "Ночная смена",
                              icon: <Moon className="h-3.5 w-3.5 text-indigo-500" />,
                              list: [...(k.night_thresholds || [])].sort(
                                (a: any, b: any) => Number(a?.from || 0) - Number(b?.from || 0),
                              ),
                            },
                          ]
                            .filter((g) => g.list.length > 0)
                            .map((group) => (
                              <div key={group.prefix} className="space-y-1.5">
                                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                                  {group.icon}
                                  <span>{group.title}</span>
                                </div>
                                <div className="grid gap-2">
                                  {group.list.map((t: any, ti: number) => {
                                    const baseLabel = t.label || `Ступень ${ti + 1}`;
                                    const countReached =
                                      k.threshold_counts?.[`${group.prefix} · ${baseLabel}`] || 0;
                                    return (
                                      <div
                                        key={ti}
                                        className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100"
                                      >
                                        <div className="space-y-0.5">
                                          <div className="text-[11px] font-bold text-slate-700">
                                            {baseLabel} (от {formatCurrency(t.from || 0)})
                                          </div>
                                          {countReached > 0 && (
                                            <div className="text-[10px] text-slate-500 font-medium">
                                              Достигнуто в этом месяце:{" "}
                                              <span className="font-black text-emerald-600">
                                                {countReached} раз
                                              </span>
                                            </div>
                                          )}
                                        </div>
                                        <div className="text-[11px] font-black text-slate-900">
                                          {t.percent
                                            ? `${t.percent}%`
                                            : formatCurrency(t.amount || t.bonus || 0)}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                        </div>
                      )}

                      {isShiftBonus && hasDayNightFlat && (
                        <div className="space-y-2">
                          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                            Ставки по типу смены (День / Ночь)
                          </span>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100">
                              <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                                <Sun className="h-3.5 w-3.5 text-orange-500" />
                                Дневная смена
                              </span>
                              <span className="text-[11px] font-black text-slate-900">
                                {Number(k.day_percent ?? 0)}%
                              </span>
                            </div>
                            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100">
                              <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                                <Moon className="h-3.5 w-3.5 text-indigo-500" />
                                Ночная смена
                              </span>
                              <span className="text-[11px] font-black text-slate-900">
                                {Number(k.night_percent ?? 0)}%
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      {isShiftBonus && !hasDayNightThresholds && !hasDayNightFlat && sortedThresholds.length > 0 && (
                        <div className="space-y-2">
                          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                            Пороги сменных начислений
                          </span>
                          <div className="grid gap-2">
                            {sortedThresholds.map((t: any, ti: number) => {
                              const labelKey = t.label || `Ступень ${ti + 1}`;
                              const countReached = k.threshold_counts?.[labelKey] || 0;
                              return (
                                <div
                                  key={ti}
                                  className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100"
                                >
                                  <div className="space-y-0.5">
                                    <div className="text-[11px] font-bold text-slate-700">
                                      {t.label || `Ступень ${ti + 1}`} (от {formatCurrency(t.from || 0)})
                                    </div>
                                    {countReached > 0 && (
                                      <div className="text-[10px] text-slate-500 font-medium">
                                        Достигнуто в этом месяце: <span className="font-black text-emerald-600">{countReached} раз</span>
                                      </div>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-black text-slate-900">
                                    {t.percent ? `${t.percent}%` : formatCurrency(t.amount || t.bonus || 0)}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Monthly/Period Thresholds */}
                      {!isShiftBonus && sortedThresholds.length > 0 && (
                        <div className="space-y-2">
                          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                            Все ступени
                          </span>
                          <div className="grid gap-2">
                            {sortedThresholds.map((t: any, ti: number) => {
                              const isActive = ti === metThresholdIndex;
                              const isMet = current >= Number(t?.from || 0);

                              return (
                                <div
                                  key={ti}
                                  className={cn(
                                    "flex items-center justify-between p-2 rounded-lg text-[11px]",
                                    isActive
                                      ? "bg-slate-900 text-white font-bold"
                                      : isMet
                                        ? "bg-slate-100 text-slate-700"
                                        : "bg-white text-slate-400 border border-slate-100",
                                  )}
                                >
                                  <span>
                                    {t.label ? (
                                      `${t.label} (от ${isMonetary ? formatCurrency(Number(t.from || 0)) : new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(Number(t.from || 0))})`
                                    ) : (
                                      `≥ ${isMonetary ? formatCurrency(Number(t.from || 0)) : new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(Number(t.from || 0))}`
                                    )}
                                  </span>
                                  <span>
                                    {isPercentReward
                                      ? `${t.percent}%`
                                      : formatCurrency(Number(t.amount || 0))}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </PayrollManagerKpiCard>
                );
              })}
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">
              KPI за месяц не настроены
            </div>
          )}

          {employee.maintenance_status &&
          (employee.scheme_features?.has_maintenance ||
            Math.abs(Number(employee.maintenance_status.bonus_amount || 0)) >
              0 ||
            Number(employee.maintenance_status.current_value || 0) > 0 ||
            Number(employee.maintenance_status.target_value || 0) > 0) ? (
            <div className="pt-4 border-t border-slate-200">
              {(() => {
                const ms = employee.maintenance_status;
                const payoutType = String(
                  ms.payout_type || "REAL_MONEY",
                ) as any;

                return (
                  <PayrollManagerKpiCard
                    title={ms.name || "KPI Обслуживание"}
                    payoutType={payoutType}
                    currentValue={new Intl.NumberFormat("ru-RU", {
                      maximumFractionDigits: 0,
                    }).format(ms.current_value)}
                    targetValue={new Intl.NumberFormat("ru-RU", {
                      maximumFractionDigits: 0,
                    }).format(ms.target_value)}
                    bonusAmount={Number(ms.bonus_amount || 0)}
                    progressPercent={Number(ms.efficiency || 0)}
                    formatCurrency={formatCurrency}
                    expandLabel="Детали обслуживания"
                  >
                    <div className="space-y-4">
                      {/* Metric Breakdown for maintenance */}
                      {Array.isArray(ms.metric_breakdown) &&
                        ms.metric_breakdown.length > 0 && (
                          <div className="space-y-2">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                              Детализация работ
                            </span>
                            <div className="grid gap-2">
                              {ms.metric_breakdown.map((m: any, mi: number) => {
                                const isPenaltyRow = m.source.includes("Штраф");
                                const hasPenalizedTasks =
                                  Array.isArray(ms.penalized_tasks) &&
                                  ms.penalized_tasks.length > 0;
                                return (
                                  <div
                                    key={mi}
                                    className={cn(
                                      "flex items-center justify-between p-3 rounded-xl bg-white border border-slate-200 transition-colors",
                                      isPenaltyRow &&
                                        hasPenalizedTasks &&
                                        "cursor-pointer hover:border-rose-300 hover:bg-rose-50/40",
                                    )}
                                    onClick={() => {
                                      if (isPenaltyRow && hasPenalizedTasks) {
                                        setMaintenancePenaltyModal({
                                          open: true,
                                          employeeName: employee.full_name,
                                          tasks: ms.penalized_tasks,
                                        });
                                      }
                                    }}
                                  >
                                    <div className="space-y-0.5">
                                      <div className="text-[11px] font-bold text-slate-900 flex items-center gap-1.5">
                                        <span>{m.source}</span>
                                        {isPenaltyRow && hasPenalizedTasks && (
                                          <span className="text-[9px] font-bold uppercase tracking-wider text-rose-600 bg-rose-100/80 px-1.5 py-0.5 rounded-md">
                                            Снять / Настроить
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] text-slate-500">
                                        {new Intl.NumberFormat("ru-RU", {
                                          maximumFractionDigits: 0,
                                        }).format(m.count)}{" "}
                                        {m.source.includes("Штраф")
                                          ? "инцид."
                                          : "задач"}
                                        {m.reward_value > 0 &&
                                          ` × ${formatCurrency(m.reward_value)}`}
                                      </div>
                                    </div>
                                    <div
                                      className={cn(
                                        "text-[11px] font-bold",
                                        m.earned < 0
                                          ? "text-rose-600"
                                          : "text-emerald-600",
                                      )}
                                    >
                                      {m.earned < 0 ? "" : "+"}
                                      {formatCurrency(m.earned)}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                            {Array.isArray(ms.penalized_tasks) &&
                              ms.penalized_tasks.length > 0 && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setMaintenancePenaltyModal({
                                      open: true,
                                      employeeName: employee.full_name,
                                      tasks: ms.penalized_tasks,
                                    });
                                  }}
                                  className="w-full h-8 text-[11px] font-bold text-rose-700 bg-rose-50/60 hover:bg-rose-100 hover:border-rose-300 border-rose-200 flex items-center justify-center gap-1.5 cursor-pointer mt-1"
                                >
                                  <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                                  <span>
                                    Управление штрафами за обслуживание ({ms.penalized_tasks.length})
                                  </span>
                                </Button>
                              )}
                          </div>
                        )}

                      {/* Efficiency Info */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-[11px] text-slate-700">
                        <span className="font-bold uppercase tracking-widest text-slate-400 block mb-1">
                          Эффективность
                        </span>
                        Выполнено:{" "}
                        <span className="font-bold text-slate-900">
                          {new Intl.NumberFormat("ru-RU", {
                            maximumFractionDigits: 0,
                          }).format(ms.current_value)}
                        </span>{" "}
                        из{" "}
                        <span className="font-bold text-slate-900">
                          {new Intl.NumberFormat("ru-RU", {
                            maximumFractionDigits: 0,
                          }).format(ms.target_value)}
                        </span>
                        {" • "}
                        Эффективность:{" "}
                        <span className="font-bold text-slate-900">
                          {Number(ms.efficiency || 0).toFixed(0)}%
                        </span>
                      </div>

                      {ms.breakdown && ms.breakdown.length > 0 && (
                        <div className="space-y-2">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                            По типам оборудования
                          </span>
                          <div className="grid gap-2">
                            {ms.breakdown.map((item: any, index: number) => (
                              <div
                                key={index}
                                className="flex justify-between items-center p-2 rounded-lg bg-white border border-slate-200 text-[11px]"
                              >
                                <span className="text-slate-700 font-medium">
                                  {item.type}
                                </span>
                                <div className="flex items-center gap-3">
                                  <span className="text-slate-400">
                                    {item.count} шт.
                                  </span>
                                  <div className="flex items-center gap-1">
                                    <span className="text-emerald-600 font-bold">
                                      +{formatCurrency(item.gross)}
                                    </span>
                                    {item.penalty > 0 && (
                                      <span className="text-rose-500">
                                        -{formatCurrency(item.penalty)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 block mb-2">
                          Штрафы и проблемы
                        </span>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
                          <div className="flex justify-between">
                            <span className="text-slate-600">
                              Штраф за просрочку:
                            </span>
                            <span className={cn("font-bold", (ms.penalty_amount || 0) > 0 ? "text-rose-600" : "text-slate-500")}>
                              {(ms.penalty_amount || 0) > 0 ? `-${formatCurrency(ms.penalty_amount)}` : formatCurrency(0)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-600">
                              Просрочено открытых:
                            </span>
                            <span className={cn("font-bold", (ms.overdue_open_tasks || 0) > 0 ? "text-rose-600" : "text-slate-500")}>
                              {ms.overdue_open_tasks || 0}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-600">
                              Штраф за качество:
                            </span>
                            <span className={cn("font-bold", (ms.quality_penalty_units || 0) > 0 ? "text-rose-600" : "text-slate-500")}>
                              {(ms.quality_penalty_units || 0) > 0 ? `-${ms.quality_penalty_units}` : 0}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-600">
                              На доработке:
                            </span>
                            <span className={cn("font-bold", (ms.rework_open_tasks || 0) > 0 ? "text-amber-600" : "text-slate-500")}>
                              {ms.rework_open_tasks || 0}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </PayrollManagerKpiCard>
                );
              })()}
            </div>
          ) : null}
        </div>

        {shiftBonusesVirtual.length > 0 && (
          <div className="pt-5 border-t border-slate-200 space-y-3">
            <div className="text-sm font-bold text-slate-900">
              Виртуальный баланс
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 space-y-2">
              {shiftBonusesVirtual.map((b: any, i: number) => (
                <div
                  key={`sv-${i}`}
                  className="flex items-start justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-700 truncate">
                      {b.name}
                    </div>
                  </div>
                  <div className="text-sm font-bold text-slate-900 whitespace-nowrap">
                    +{formatCurrency(b.amount)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="pt-5 border-t border-slate-200 space-y-3">
          <div className="text-sm font-bold text-slate-900">Чек-листы</div>
          {checklist.length > 0 ? (
            <div className="space-y-3">
              {checklist.map((c: any, i: number) => {
                const isPerShift =
                  String(c.mode || "").toUpperCase() !== "MONTH";
                const showProgress =
                  (c.thresholds || []).length > 0 && !isPerShift;

                const metricBreakdown = Array.isArray(c.metric_breakdown)
                  ? c.metric_breakdown
                  : [];

                return (
                  <PayrollManagerKpiCard
                    key={c.id || i}
                    title={c.name || "Чек-листы"}
                    payoutType={c.payout_type}
                    currentValue={`${Math.round(c.current_value)}%`}
                    targetValue="100%"
                    bonusAmount={Number(c.bonus_amount || 0)}
                    progressPercent={c.current_value}
                    formatCurrency={formatCurrency}
                    expandLabel="Детали и расчет"
                    showProgress={showProgress}
                  >
                    <div className="space-y-4">
                      {/* Metric Breakdown for evaluations */}
                      {metricBreakdown.length > 0 && (
                        <div className="space-y-2">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                            История оценок
                          </span>
                          <div className="grid gap-2">
                            {metricBreakdown.map((m: any, mi: number) => (
                              <div
                                key={mi}
                                className="flex items-center justify-between p-3 rounded-xl bg-white border border-slate-200"
                              >
                                <div className="space-y-0.5">
                                  <div className="text-[11px] font-bold text-slate-900">
                                    {m.source}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    Результат: {Math.round(m.count)}%
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-[11px] text-slate-700">
                        <span className="font-bold uppercase tracking-widest text-slate-400 block mb-1">
                          Расчет бонуса
                        </span>
                        {c.bonus_amount > 0 ? (
                          <>
                            {isPerShift ? (
                              <span>
                                Суммарный бонус за все смены периода
                              </span>
                            ) : (
                              <span>
                                Средняя оценка: {Math.round(c.current_value)}
                                %. Бонус: {formatCurrency(c.bonus_amount)}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-slate-500 italic">
                            Цель не достигнута
                          </span>
                        )}
                      </div>
                    </div>
                  </PayrollManagerKpiCard>
                );
              })}
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">
              Чек-листы не настроены
            </div>
          )}
        </div>

        {(deductions > 0 || employee.salary_deduction > 0) && (
          <div className="pt-5 border-t border-slate-200 space-y-3">
            <div className="text-sm font-bold text-slate-900">Удержания</div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 space-y-2">
              {deductions > 0 && (
                <div className="flex items-center justify-between gap-4">
                  <div className="text-sm font-medium text-slate-700">
                    Бар (в счёт зарплаты)
                  </div>
                  <div className="text-sm font-bold text-rose-600 whitespace-nowrap">
                    -{formatCurrency(deductions)}
                  </div>
                </div>
              )}
              {employee.salary_deduction > 0 && (
                <div className="flex items-center justify-between gap-4">
                  <div className="text-sm font-medium text-slate-700">
                    Списание по недостаче
                  </div>
                  <div className="text-sm font-bold text-rose-600 whitespace-nowrap">
                    -{formatCurrency(employee.salary_deduction)}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const shiftTypeLabel = (v: any) => {
    const s = String(v || "").toUpperCase();
    if (s === "DAY") return "День";
    if (s === "NIGHT") return "Ночь";
    return s ? s : "—";
  };

  const dayOfWeekLabel = (d: Date) => {
    const js = d.getDay();
    if (js === 0) return "Вс";
    if (js === 1) return "Пн";
    if (js === 2) return "Вт";
    if (js === 3) return "Ср";
    if (js === 4) return "Чт";
    if (js === 5) return "Пт";
    return "Сб";
  };

  const bonusExplainLine = (b: any, shift: any) => {
    if (!b) return null;
    if (b.type === "PERSONAL_OVERPLAN") {
      const dow = String(b.day_of_week || "");
      const dowRu =
        dow === "MON"
          ? "Пн"
          : dow === "TUE"
            ? "Вт"
            : dow === "WED"
              ? "Ср"
              : dow === "THU"
                ? "Чт"
                : dow === "FRI"
                  ? "Пт"
                  : dow === "SAT"
                    ? "Сб"
                    : dow === "SUN"
                      ? "Вс"
                      : dow;
      const st = shiftTypeLabel(b.shift_type);
      const fact = Number(b.source_value || 0);
      const plan = Number(b.plan_per_shift || 0);
      const kpi = Math.round(Number(b.kpi_percent || 0));
      const over = Math.round(Number(b.over_percent || 0));
      const perc = Math.round(Number(b.bonus_percent || 0));
      const base = Number(b.base_amount || 0);
      return `${dowRu} / ${st}: факт ${formatCurrency(fact)} / план ${formatCurrency(plan)} (${kpi}%) → +${over}% → ${perc}% от базы ${formatCurrency(base)}`;
    }

    if (b.source_key) {
      const sourceLabels: Record<string, string> = {
        total_revenue: "Выручка",
        revenue_cash: "Наличные",
        revenue_card: "Безнал",
        total: "Выручка",
        cash: "Наличные",
        card: "Безнал",
        checklist_score: "Чек-лист",
        maintenance_tasks: "Обслуживание",
        promo_new_players: "Регистрации",
        promo_new_paying_players: "Регистрации (с пополнением)",
        promo_topup_total_sum: "Сумма пополнений",
        promo_service_count: "Награды/Услуги",
      };
      const label = sourceLabels[String(b.source_key)] || String(b.source_key);
      if (b.source_key === "checklist_score")
        return `${label}: ${Number(b.source_value || 0).toFixed(0)}%`;
      if (b.source_key === "promo_topup_total_sum")
        return `${label}: ${formatCurrency(Number(b.source_value || 0))}`;
      return b.source_value !== undefined && b.source_value !== null
        ? `${label}: ${Number(b.source_value || 0)}`
        : null;
    }

    return null;
  };

  if (loading) return <PageSkeleton />;
  if (!data)
    return (
      <EmptyState
        title="Нет данных"
        description="Не удалось загрузить расчёт зарплат за выбранный период"
      />
    );

  const stats = data.stats || {
    total_employees: 0,
    total_accrued: 0,
    total_paid: 0,
    pending_payment: 0,
  };
  const monthNames = [
    "Январь",
    "Февраль",
    "Март",
    "Апрель",
    "Май",
    "Июнь",
    "Июль",
    "Август",
    "Сентябрь",
    "Октябрь",
    "Ноябрь",
    "Декабрь",
  ];

  return (
    <div className="space-y-6 sm:space-y-8 pb-12">
      <PageHeader
        title="Зарплаты"
        description="Начисления, выплаты и остатки по сотрудникам"
        hideMobileBar
      >
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <div className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-1 md:w-auto">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigateMonth(-1)}
              className="h-8 w-8 rounded-lg"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0 flex-1 text-center text-sm font-semibold text-slate-900 md:min-w-36 md:flex-none">
              {monthNames[selectedMonth - 1]}{" "}
              <span className="text-slate-400 font-medium">{selectedYear}</span>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigateMonth(1)}
              className="h-8 w-8 rounded-lg"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Сотрудники" value={stats.total_employees} />
        <StatCard label="Начислено" value={formatCurrency(stats.total_accrued)} />
        <StatCard
          label="Выплачено"
          value={formatCurrency(stats.total_paid)}
          tone="success"
        />
        <StatCard
          label="К выплате"
          value={formatCurrency(stats.pending_payment)}
        />
      </div>

      {filteredEmployees.length === 0 ? (
        <EmptyState
          title="Сотрудники не найдены"
          description="В выбранном периоде нет сотрудников для расчёта"
        />
      ) : (
        <div className="space-y-4">
          {filteredEmployees.map((employee) => (
            <div
              key={employee.id}
              className="bg-white rounded-2xl border border-slate-200 overflow-hidden transition-colors hover:border-slate-300"
            >
              <div className="p-4 sm:p-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex-1">
                    <div className="mb-3 sm:mb-4 flex flex-wrap items-start gap-2">
                      <div>
                        <h3 className="font-bold text-base md:text-lg text-slate-900">
                          {employee.full_name}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {employee.role || "Сотрудник"}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 items-center">
                        {employee.has_active_kpi && (
                          <Badge
                            variant="secondary"
                            className="text-[10px] h-5 font-bold uppercase tracking-wider bg-slate-100 text-slate-600"
                          >
                            KPI
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-5 md:gap-3">
                      <div className="rounded-xl border border-slate-100/60 bg-slate-50/60 p-3">
                        <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                          Смены
                        </p>
                        <p className="font-bold text-slate-900">
                          {employee.shifts_count}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-100/60 bg-slate-50/60 p-3">
                        <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                          Начислено
                        </p>
                        <p className="font-bold text-slate-900">
                          {formatCurrency(employee.total_accrued)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-100/60 bg-slate-50/60 p-3">
                        <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                          Выплачено
                        </p>
                        <div className="flex flex-col">
                          <p className="font-bold text-slate-900">
                            {formatCurrency(employee.total_paid)}
                          </p>
                          {employee.total_paid_bonus &&
                          employee.total_paid_bonus > 0 ? (
                            <p className="text-[9px] text-slate-500 font-bold">
                              +{formatCurrency(employee.total_paid_bonus)} бон.
                            </p>
                          ) : null}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-100/60 bg-slate-50/60 p-3">
                        <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                          Остаток
                        </p>
                        <p className="font-bold text-slate-900">
                          {formatCurrency(employee.balance)}
                        </p>
                      </div>
                      {(() => {
                        const totalRevenue = employee.metrics?.total_revenue || 0;
                        const personalReceiptsCount = (employee.shifts || []).reduce(
                          (sum: number, s: any) => {
                            const rc = Number(s.metrics?.receipts_count || s.report_data?.receipts_count || 0);
                            return sum + rc;
                          },
                          0
                        );
                        const personalAverageCheck = personalReceiptsCount > 0 ? totalRevenue / personalReceiptsCount : 0;

                        const getReceiptWord = (count: number) => {
                          const mod10 = count % 10;
                          const mod100 = count % 100;
                          if (mod100 >= 11 && mod100 <= 19) {
                            return "чеков";
                          }
                          if (mod10 === 1) {
                            return "чек";
                          }
                          if (mod10 >= 2 && mod10 <= 4) {
                            return "чека";
                          }
                          return "чеков";
                        };

                        if (personalReceiptsCount === 0) return null;

                        return (
                          <div className="rounded-xl border border-slate-100/60 bg-slate-50/60 p-3">
                            <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                              Средний чек
                            </p>
                            <div className="flex flex-col">
                              <p className="font-bold text-slate-900">
                                {formatCurrency(personalAverageCheck)}
                              </p>
                              <p className="text-[9px] text-muted-foreground font-medium">
                                {personalReceiptsCount} {getReceiptWord(personalReceiptsCount)}
                              </p>
                            </div>
                          </div>
                        );
                      })()}
                      {(() => {
                        const lateShifts = (employee.shifts || []).filter(
                          (s: any) => s.lateness_status && s.lateness_status !== "NONE"
                        );
                        const pendingLate = lateShifts.filter((s: any) => s.lateness_status === "PENDING").length;
                        const totalLate = lateShifts.length;
                        
                        if (totalLate === 0) return null;

                        return (
                          <div className="rounded-xl border border-slate-100/60 bg-slate-50/60 p-3">
                            <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                              Опоздания
                            </p>
                            <p className="font-bold text-rose-600">
                              {totalLate} {totalLate === 1 ? 'раз' : 'раза'}
                              {pendingLate > 0 && (
                                <span className="text-[9px] text-amber-600 font-bold block mt-0.5">
                                  ({pendingLate} ожидает)
                                </span>
                              )}
                            </p>
                          </div>
                        );
                      })()}
                      {employee.total_bar_purchases &&
                      employee.total_bar_purchases > 0 ? (
                        <div className="rounded-xl border border-slate-100/60 bg-slate-50/60 p-3">
                          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                            Покупки бара
                          </p>
                          <p className="font-bold text-rose-600">
                            -{formatCurrency(employee.total_bar_purchases)}
                          </p>
                        </div>
                      ) : null}
                      {employee.has_kpi_feature && (
                        <div className="rounded-xl border border-slate-100/60 bg-slate-50/60 p-3">
                          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                            KPI премия
                          </p>
                          <p
                            className={`font-bold ${employee.kpi_bonus_amount && employee.kpi_bonus_amount > 0 ? "text-emerald-600" : "text-slate-900"}`}
                          >
                            {formatCurrency(employee.kpi_bonus_amount || 0)}
                          </p>
                        </div>
                      )}
                      {employee.has_virtual_balance_feature && (
                        <div className="rounded-xl border border-slate-100/60 bg-slate-50/60 p-3">
                          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
                            Бонусный баланс
                          </p>
                          <p className="font-bold text-slate-900">
                            {formatCurrency(employee.virtual_balance || 0)}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {expandedCards.has(employee.id) && (
                  <div className="mt-6 pt-6 border-t border-slate-100">
                    <PillTabs
                      className="mb-6"
                      items={[
                        { value: "overview", label: "Обзор" },
                        { value: "kpi", label: "KPI" },
                        { value: "adjustments", label: "Начисления и штрафы" },
                        { value: "shifts", label: "Смены" },
                        { value: "bar", label: "Бар" },
                        { value: "payments", label: "Выплаты" },
                      ]}
                      value={activeTabs[employee.id] || "overview"}
                      onChange={(tabId) =>
                        setActiveTabs((prev) => ({
                          ...prev,
                          [employee.id]: tabId,
                        }))
                      }
                    />

                    {activeTabs[employee.id] === "overview" && (
                      <div className="space-y-6">
                        {/* 1. Metrics Grid (copied from Shifts tab) */}
                        {(() => {
                          const totalRevenue =
                            employee.metrics?.total_revenue || 0;
                          
                          const personalReceiptsCount = (employee.shifts || []).reduce(
                            (sum: number, s: any) => {
                              const rc = Number(s.metrics?.receipts_count || s.report_data?.receipts_count || 0);
                              return sum + rc;
                            },
                            0
                          );
                          const personalAverageCheck = personalReceiptsCount > 0 ? totalRevenue / personalReceiptsCount : 0;

                          const getReceiptWord = (count: number) => {
                            const mod10 = count % 10;
                            const mod100 = count % 100;
                            if (mod100 >= 11 && mod100 <= 19) {
                              return "чеков";
                            }
                            if (mod10 === 1) {
                              return "чек";
                            }
                            if (mod10 >= 2 && mod10 <= 4) {
                              return "чека";
                            }
                            return "чеков";
                          };

                          return (
                            <div className="space-y-4">
                              {/* Total Revenue Card */}
                              <div className="bg-slate-50/60 p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200">
                                <div className="mb-3">
                                  <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest mb-1">
                                    Выручка за период
                                  </p>
                                  <p className="text-2xl md:text-3xl font-bold tracking-tight text-slate-900">
                                    {formatCurrency(totalRevenue)}
                                  </p>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-200">
                                  {(Array.isArray(employee.period_bonuses)
                                    ? employee.period_bonuses
                                    : []
                                  ).map((kpi: any, idx: number) => (
                                    <div
                                      key={kpi.id || idx}
                                      className="flex justify-between items-center text-xs"
                                    >
                                      <span className="text-muted-foreground font-medium">
                                        {kpi.name}
                                      </span>
                                      <span className="font-bold text-slate-900">
                                        {formatCurrency(kpi.current_value)}
                                      </span>
                                    </div>
                                  ))}
                                  <div className="flex justify-between items-center text-xs">
                                    <span className="text-muted-foreground font-medium">
                                      В среднем:
                                    </span>
                                    <span className="font-bold text-slate-900">
                                      {formatCurrency(
                                        employee.metrics
                                          ?.avg_revenue_per_shift || 0,
                                      )}
                                      /смена
                                    </span>
                                  </div>
                                  {personalReceiptsCount > 0 && (
                                    <div className="flex justify-between items-center text-xs">
                                      <span className="text-muted-foreground font-medium">
                                        Личный средний чек:
                                      </span>
                                      <span className="font-bold text-slate-900">
                                        {formatCurrency(personalAverageCheck)}
                                        <span className="text-[10px] text-muted-foreground font-normal ml-1">
                                          ({personalReceiptsCount} {getReceiptWord(personalReceiptsCount)})
                                        </span>
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {activeTabs[employee.id] === "kpi" && (
                      <div className="space-y-4">
                        <PayrollKpiTab employee={employee} />
                      </div>
                    )}

                    {activeTabs[employee.id] === "adjustments" && (
                      <div className="space-y-4">
                        <h4 className="font-bold text-sm text-slate-900">
                          Ручные начисления и штрафы
                        </h4>

                        {(!employee.manual_bonuses || employee.manual_bonuses.length === 0) ? (
                          <EmptyState
                            title="Нет ручных начислений или штрафов"
                            description="В этом периоде ручных корректировок не было"
                          />
                        ) : (
                          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/40 px-3.5 sm:px-4">
                            {employee.manual_bonuses.map((b: any) => (
                              <div key={b.id} className="py-3.5 flex items-center justify-between gap-4">
                                <div className="min-w-0">
                                  <div className="font-bold text-sm text-slate-800">{b.name}</div>
                                  {b.comment && (
                                    <div className="text-xs text-muted-foreground mt-0.5 max-w-md break-words italic">
                                      &ldquo;{b.comment}&rdquo;
                                    </div>
                                  )}
                                  <div className="text-[10px] text-slate-400 mt-1">
                                    {new Date(b.date).toLocaleDateString("ru-RU")}
                                  </div>
                                </div>
                                <div className="flex items-center gap-4 shrink-0">
                                  <span className={`text-sm font-bold ${b.amount >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                                    {b.amount >= 0 ? "+" : ""}
                                    {formatCurrency(b.amount)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteShift(b.id)}
                                    className="text-slate-400 hover:text-rose-600 p-2 hover:bg-rose-50 rounded-xl transition-all cursor-pointer"
                                    title="Удалить"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {activeTabs[employee.id] === "shifts" && (
                      <div className="space-y-4 animate-in slide-in-from-left-2 duration-300">
                        {/* Define identification again for the table below */}
                        {(() => {
                          const metadata = employee.metric_metadata || {};
                          const kpiKeys = (employee.period_bonuses || []).map(
                            (b: any) => b.metric_key,
                          );
                          const otherMetrics = Object.keys(metadata).filter(
                            (key) =>
                              metadata[key].category === "OTHER" &&
                              (kpiKeys.includes(key) ||
                                metadata[key].is_numeric !== false) &&
                              !key.includes("comment"),
                          );

                          const otherMetricLabel =
                            otherMetrics.length === 1
                              ? metadata[otherMetrics[0]].label
                              : "Доп. продажи";

                          // Check if any shift has virtual balance bonuses
                          const hasVirtualBonuses =
                            (employee.virtual_balance_accrued || 0) > 0 ||
                            (employee.shifts || []).some(
                              (s: any) => (s.virtual_balance_earned || 0) > 0,
                            );

                          return (
                            <div className="space-y-3 mt-4">
                              {(Array.isArray(employee.shifts)
                                ? employee.shifts
                                : []
                              )
                                .filter((s: any) => s.type !== "PERIOD_BONUS")
                                .map((shift: any) => {
                                  const sDate = new Date(shift.date);
                                  const dayOfWeek = sDate.toLocaleDateString(
                                    "ru-RU",
                                    { weekday: "short" },
                                  );
                                  const hours =
                                    shift.hours || shift.total_hours || 0;
                                  const revenue =
                                    shift.revenue || shift.total_revenue || 0;
                                  const isExpanded = isShiftExpanded(
                                    employee.id,
                                    shift.id,
                                  );

                                  const realBonuses = Array.isArray(
                                    shift.real_money_bonuses,
                                  )
                                    ? shift.real_money_bonuses
                                    : Array.isArray(shift.bonuses)
                                      ? shift.bonuses.filter(
                                          (b: any) =>
                                            b?.payout_type !==
                                            "VIRTUAL_BALANCE",
                                        )
                                      : [];
                                  const virtualBonuses = Array.isArray(
                                    shift.virtual_bonuses,
                                  )
                                    ? shift.virtual_bonuses
                                    : [];
                                  const deductions = Array.isArray(
                                    shift.deductions,
                                  )
                                    ? shift.deductions
                                    : [];

                                  const bonusesSum = realBonuses.reduce(
                                    (sum: number, b: any) =>
                                      sum + (parseFloat(b.amount) || 0),
                                    0,
                                  );
                                  const deductionsSum = deductions.reduce(
                                    (sum: number, d: any) =>
                                      sum + (parseFloat(d.amount) || 0),
                                    0,
                                  );
                                  const baseSum = Number(
                                    shift.base_salary || 0,
                                  );
                                  const barDeduction = Number(
                                    shift.bar_deduction || 0,
                                  );

                                  const statusLabel =
                                    shift.status === "PAID" || shift.is_paid
                                      ? "Оплачено"
                                      : "Ожидает";
                                  const statusClass =
                                    shift.status === "PAID" || shift.is_paid
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      : "bg-amber-50 text-amber-700 border-amber-200";
                                  const formattedHours =
                                    Math.round((Number(hours) || 0) * 10) / 10;

                                  return (
                                    <div
                                      key={shift.id}
                                      className="rounded-xl sm:rounded-2xl border border-slate-200 bg-white overflow-hidden"
                                    >
                                      <div
                                        role="button"
                                        tabIndex={0}
                                        className="w-full text-left p-3.5 sm:p-4 hover:bg-slate-50/70 transition-colors cursor-pointer"
                                        onClick={() =>
                                          toggleShiftDetail(
                                            employee.id,
                                            shift.id,
                                          )
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault();
                                            toggleShiftDetail(employee.id, shift.id);
                                          }
                                        }}
                                      >
                                        {/* Row 1: Date/Meta + Final Payout */}
                                        <div className="flex items-start justify-between gap-3">
                                          <div className="min-w-0 space-y-1.5">
                                            <div className="flex items-baseline gap-2 flex-wrap">
                                              <span className="text-sm sm:text-base font-bold text-slate-900 tabular-nums">
                                                {sDate.toLocaleDateString(
                                                  "ru-RU",
                                                  {
                                                    day: "2-digit",
                                                    month: "2-digit",
                                                  },
                                                )}
                                              </span>
                                              <span className="text-xs font-medium text-slate-400">
                                                {dayOfWeek} · {shiftTypeLabel(shift.shift_type)}
                                                {shift.date &&
                                                  ` · ${new Date(shift.date).toLocaleTimeString("ru-RU", {
                                                    hour: "2-digit",
                                                    minute: "2-digit",
                                                    timeZone: data?.timezone || "Europe/Moscow",
                                                  })}`}
                                              </span>
                                            </div>

                                            {/* Badges row */}
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              {shift.role_name ? (
                                                <span className="text-[10px] px-2 py-0.5 rounded-md font-medium border bg-slate-50 text-slate-600 border-slate-200">
                                                  {shift.role_name}
                                                </span>
                                              ) : null}
                                              <span
                                                className={`text-[10px] px-2 py-0.5 rounded-md font-semibold border ${statusClass}`}
                                              >
                                                {statusLabel}
                                              </span>
                                              {shift.lateness_status && shift.lateness_status !== 'NONE' && (
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    setLatenessModal({
                                                      open: true,
                                                      employeeId: employee.id,
                                                      employeeName: employee.full_name,
                                                      shift: shift
                                                    });
                                                  }}
                                                  className={`text-[10px] px-2 py-0.5 rounded-md font-semibold border transition-colors cursor-pointer flex items-center gap-1 ${
                                                    shift.lateness_status === 'PENDING'
                                                      ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                                                      : shift.lateness_status === 'CONFIRMED'
                                                        ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                                        : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                                                  }`}
                                                >
                                                  {shift.lateness_status === 'PENDING' && `Опоздание ${shift.lateness_minutes} мин`}
                                                  {shift.lateness_status === 'CONFIRMED' && `Штраф ${formatCurrency(shift.lateness_penalty)}`}
                                                  {shift.lateness_status === 'CANCELLED' && `Опоздание ${shift.lateness_minutes} мин прощено`}
                                                </button>
                                              )}
                                            </div>
                                          </div>

                                          <div className="text-right shrink-0">
                                            <div className="text-lg sm:text-xl font-bold text-slate-900 tabular-nums leading-tight">
                                              {formatCurrency(shift.calculated_salary)}
                                            </div>
                                            <div className="text-[10px] font-medium text-slate-400 mt-0.5">
                                              Итого за смену
                                            </div>
                                          </div>
                                        </div>

                                        {/* Row 2: Compact metrics strip without duplicates */}
                                        <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-slate-500">
                                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                            <span className="font-semibold text-slate-700 tabular-nums">
                                              {formattedHours} ч
                                            </span>
                                            <span className="text-slate-300">·</span>
                                            <span>
                                              Выручка{" "}
                                              <span className="font-semibold text-slate-900 tabular-nums">
                                                {formatCurrency(revenue)}
                                              </span>
                                            </span>
                                          </div>

                                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                                            <span>База {formatCurrency(baseSum)}</span>
                                            {bonusesSum > 0 && (
                                              <>
                                                <span className="text-slate-300">·</span>
                                                <span className="font-semibold text-emerald-600">
                                                  +{formatCurrency(bonusesSum)}
                                                </span>
                                              </>
                                            )}
                                            {deductionsSum > 0 && (
                                              <>
                                                <span className="text-slate-300">·</span>
                                                <span className="font-semibold text-rose-600">
                                                  -{formatCurrency(deductionsSum)}
                                                </span>
                                              </>
                                            )}
                                            {barDeduction > 0 && deductionsSum === 0 && (
                                              <>
                                                <span className="text-slate-300">·</span>
                                                <span className="font-semibold text-rose-600">
                                                  Бар -{formatCurrency(barDeduction)}
                                                </span>
                                              </>
                                            )}
                                          </div>
                                        </div>
                                      </div>

                                      {isExpanded && (
                                        <div className="border-t border-slate-200 p-3.5 sm:p-4 bg-slate-50/40 space-y-3">
                                          <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                              Расчёт по шагам
                                            </div>
                                            <div className="mt-2 text-sm font-semibold text-slate-900">
                                              {formatCurrency(baseSum)} +{" "}
                                              {formatCurrency(bonusesSum)} −{" "}
                                              {formatCurrency(deductionsSum)} ={" "}
                                              <span className="font-bold text-slate-900">
                                                {formatCurrency(
                                                  shift.calculated_salary,
                                                )}
                                              </span>
                                            </div>
                                          </div>

                                          <div className="grid gap-4 lg:grid-cols-2">
                                            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                                              <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                                                Выручка
                                              </div>
                                              <div className="grid grid-cols-3 gap-3">
                                                <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-3">
                                                  <div className="text-[10px] text-muted-foreground font-bold uppercase">
                                                    Итого
                                                  </div>
                                                  <div className="text-sm font-black mt-1">
                                                    {formatCurrency(
                                                      shift.total_revenue || 0,
                                                    )}
                                                  </div>
                                                </div>
                                                <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-3">
                                                  <div className="text-[10px] text-muted-foreground font-bold uppercase">
                                                    Нал
                                                  </div>
                                                  <div className="text-sm font-black mt-1">
                                                    {formatCurrency(
                                                      shift.revenue_cash || 0,
                                                    )}
                                                  </div>
                                                </div>
                                                <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-3">
                                                  <div className="text-[10px] text-muted-foreground font-bold uppercase">
                                                    Безнал
                                                  </div>
                                                  <div className="text-sm font-black mt-1">
                                                    {formatCurrency(
                                                      shift.revenue_card || 0,
                                                    )}
                                                  </div>
                                                </div>
                                              </div>
                                            </div>

                                            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                                              <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                                                Бонусы
                                              </div>
                                              {realBonuses.length > 0 ? (
                                                <div className="space-y-2">
                                                  {realBonuses.map(
                                                    (b: any, bi: number) => {
                                                      const line =
                                                        bonusExplainLine(
                                                          b,
                                                          shift,
                                                        );
                                                      return (
                                                        <div
                                                          key={`${shift.id}-b-${bi}`}
                                                          className="flex items-start justify-between gap-4"
                                                        >
                                                          <div className="min-w-0">
                                                            <div className="text-sm font-bold text-slate-900 truncate">
                                                              {b.name || b.type}
                                                            </div>
                                                            {line && (
                                                              <div className="text-[11px] text-muted-foreground whitespace-normal wrap-break-word leading-snug">
                                                                {line}
                                                              </div>
                                                            )}
                                                          </div>
                                                          <div className="text-sm font-black text-emerald-700 whitespace-nowrap">
                                                            +
                                                            {formatCurrency(
                                                              b.amount || 0,
                                                            )}
                                                          </div>
                                                        </div>
                                                      );
                                                    },
                                                  )}
                                                </div>
                                              ) : (
                                                <div className="text-xs text-muted-foreground italic">
                                                  Бонусов нет
                                                </div>
                                              )}

                                              {hasVirtualBonuses &&
                                              virtualBonuses.length > 0 ? (
                                                <div className="pt-3 border-t border-slate-200">
                                                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                                    Виртуальный баланс
                                                  </div>
                                                  <div className="mt-2 space-y-1">
                                                    {virtualBonuses.map(
                                                      (b: any, bi: number) => (
                                                        <div
                                                          key={`${shift.id}-vb-${bi}`}
                                                          className="flex items-center justify-between gap-4 text-[11px]"
                                                        >
                                                          <div className="text-slate-700 truncate">
                                                            {b.name || b.type}
                                                          </div>
                                                          <div className="font-bold text-slate-900 whitespace-nowrap">
                                                            +
                                                            {formatCurrency(
                                                              b.amount || 0,
                                                            )}
                                                          </div>
                                                        </div>
                                                      ),
                                                    )}
                                                  </div>
                                                </div>
                                              ) : null}
                                            </div>
                                          </div>

                                          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                                            <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                                              Удержания (в том числе бар в счёт
                                              З/П)
                                            </div>
                                            {deductions.length > 0 ? (
                                              <div className="space-y-2">
                                                {deductions.map(
                                                  (d: any, di: number) => (
                                                    <div
                                                      key={`${shift.id}-d-${di}`}
                                                      className="flex items-center justify-between gap-4"
                                                    >
                                                      <div className="text-sm font-bold text-slate-900 truncate">
                                                        {d.name}
                                                      </div>
                                                      <div className="text-sm font-black text-rose-700 whitespace-nowrap">
                                                        -
                                                        {formatCurrency(
                                                          d.amount || 0,
                                                        )}
                                                      </div>
                                                    </div>
                                                  ),
                                                )}
                                              </div>
                                            ) : (
                                              <div className="text-xs text-muted-foreground italic">
                                                Удержаний нет
                                              </div>
                                            )}
                                          </div>

                                          {shift.lateness_status && shift.lateness_status !== 'NONE' && (
                                            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
                                              <div className="flex items-center gap-2">
                                                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                                                  Управление опозданием ({shift.lateness_minutes} мин)
                                                </span>
                                              </div>

                                              <div className="text-sm text-slate-600">
                                                {shift.lateness_status === 'PENDING' ? (
                                                  <p>
                                                    Сотрудник опоздал на <span className="font-bold text-slate-900">{shift.lateness_minutes} мин</span>. 
                                                    Рекомендуемый штраф по настройкам: <span className="font-bold text-slate-900">{formatCurrency(shift.lateness_penalty)}</span>.
                                                  </p>
                                                ) : shift.lateness_status === 'CONFIRMED' ? (
                                                  <p className="text-rose-700 font-medium">
                                                    Штраф в размере <span className="font-black">{formatCurrency(shift.lateness_penalty)}</span> подтвержден.
                                                  </p>
                                                ) : (
                                                  <p className="text-slate-500 font-medium">
                                                    Опоздание прощено. Штраф списан.
                                                  </p>
                                                )}
                                              </div>

                                              <div className="flex flex-wrap items-center gap-2">
                                                <button
                                                  type="button"
                                                  onClick={async () => {
                                                    try {
                                                      const res = await fetch(`/api/clubs/${clubId}/shifts/${shift.id}`, {
                                                        method: 'PATCH',
                                                        headers: { 'Content-Type': 'application/json' },
                                                        body: JSON.stringify({
                                                          lateness_status: 'CONFIRMED',
                                                          lateness_penalty: shift.lateness_penalty
                                                        })
                                                      });
                                                      if (res.ok) {
                                                        alert('Штраф успешно подтвержден!');
                                                        fetchData();
                                                      } else {
                                                        alert('Ошибка обновления статуса');
                                                      }
                                                    } catch (e) {
                                                      console.error(e);
                                                      alert('Ошибка соединения');
                                                    }
                                                  }}
                                                  className="h-9 px-3 text-xs font-semibold rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
                                                >
                                                  Подтвердить штраф
                                                </button>

                                                <button
                                                  type="button"
                                                  onClick={async () => {
                                                    try {
                                                      const res = await fetch(`/api/clubs/${clubId}/shifts/${shift.id}`, {
                                                        method: 'PATCH',
                                                        headers: { 'Content-Type': 'application/json' },
                                                        body: JSON.stringify({
                                                          lateness_status: 'CANCELLED',
                                                          lateness_penalty: 0
                                                        })
                                                      });
                                                      if (res.ok) {
                                                        alert('Опоздание прощено!');
                                                        fetchData();
                                                      } else {
                                                        alert('Ошибка обновления статуса');
                                                      }
                                                    } catch (e) {
                                                      console.error(e);
                                                      alert('Ошибка соединения');
                                                    }
                                                  }}
                                                  className="h-9 px-3 text-xs font-semibold rounded-xl border border-slate-200 text-slate-700 bg-white hover:bg-slate-50 transition-colors cursor-pointer"
                                                >
                                                  Простить
                                                </button>

                                                <div className="flex items-center gap-1.5 ml-auto border border-slate-200 rounded-xl p-1 bg-slate-50/50">
                                                  <input
                                                    type="number"
                                                    id={`custom-penalty-${shift.id}`}
                                                    placeholder="Своя сумма"
                                                    className="w-20 h-7 bg-white text-xs font-semibold text-slate-800 rounded-lg px-2 border focus:outline-none focus:border-slate-400"
                                                  />
                                                  <button
                                                    type="button"
                                                    onClick={async () => {
                                                      const inputEl = document.getElementById(`custom-penalty-${shift.id}`) as HTMLInputElement;
                                                      const val = parseFloat(inputEl?.value || '');
                                                      if (isNaN(val) || val < 0) {
                                                        alert('Введите корректную сумму');
                                                        return;
                                                      }
                                                      try {
                                                        const res = await fetch(`/api/clubs/${clubId}/shifts/${shift.id}`, {
                                                          method: 'PATCH',
                                                          headers: { 'Content-Type': 'application/json' },
                                                          body: JSON.stringify({
                                                            lateness_status: 'CONFIRMED',
                                                            lateness_penalty: val
                                                          })
                                                        });
                                                        if (res.ok) {
                                                          alert('Штраф с произвольной суммой сохранен!');
                                                          if (inputEl) inputEl.value = '';
                                                          fetchData();
                                                        } else {
                                                          alert('Ошибка обновления статуса');
                                                        }
                                                      } catch (e) {
                                                        console.error(e);
                                                        alert('Ошибка соединения');
                                                      }
                                                    }}
                                                    className="h-7 px-2.5 text-[10px] font-black uppercase tracking-wider rounded-lg bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer"
                                                  >
                                                    Штраф
                                                  </button>
                                                </div>
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}

                              {(employee.shifts || []).filter(
                                (s: any) => s.type !== "PERIOD_BONUS",
                              ).length === 0 && (
                                <EmptyState
                                  title="Нет данных по сменам"
                                  description="В этом периоде отработанных смен нет"
                                />
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {activeTabs[employee.id] === "bar" && (
                      <div className="space-y-4 animate-in slide-in-from-left-2 duration-300">
                        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                          <div className="p-4 bg-slate-50/50 border-b border-slate-100 flex justify-between items-center">
                            <h4 className="font-bold text-sm text-slate-900">
                              Покупки из бара
                            </h4>
                            <div className="text-right">
                              <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                                Итого удержано
                              </p>
                              <p className={cn("text-lg font-bold", (employee.total_bar_purchases || 0) > 0 ? "text-rose-600" : "text-slate-500")}>
                                {(employee.total_bar_purchases || 0) > 0
                                  ? `-${formatCurrency(employee.total_bar_purchases || 0)}`
                                  : formatCurrency(0)}
                              </p>
                            </div>
                          </div>
                          <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-slate-200">
                            <table className="w-full text-[11px] md:text-xs">
                              <thead className="bg-slate-50 border-b border-slate-100">
                                <tr className="text-muted-foreground text-left whitespace-nowrap">
                                  <th className="px-4 py-3 font-bold uppercase tracking-wider">
                                    Дата
                                  </th>
                                  <th className="px-4 py-3 font-bold uppercase tracking-wider">
                                    Покупки
                                  </th>
                                  <th className="px-4 py-3 text-right font-bold uppercase tracking-wider">
                                    Сумма
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-50">
                                {(() => {
                                  const list = Array.isArray(
                                    employee.bar_details,
                                  )
                                    ? employee.bar_details
                                    : [];
                                  const groups = new Map<
                                    string,
                                    {
                                      key: string;
                                      date: number;
                                      items: any[];
                                      total: number;
                                    }
                                  >();

                                  list.forEach((item: any) => {
                                    const ts = new Date(item.date).getTime();
                                    const byShift = item.shift_id
                                      ? `shift:${item.shift_id}`
                                      : `date:${new Date(item.date).toISOString().slice(0, 10)}`;
                                    const g = groups.get(byShift);
                                    if (!g) {
                                      groups.set(byShift, {
                                        key: byShift,
                                        date: ts,
                                        items: [item],
                                        total: Number(item.amount || 0),
                                      });
                                      return;
                                    }
                                    g.items.push(item);
                                    g.total += Number(item.amount || 0);
                                    if (ts > g.date) g.date = ts;
                                  });

                                  const grouped = Array.from(
                                    groups.values(),
                                  ).sort((a, b) => b.date - a.date);

                                  return grouped.map((g, gIdx) => (
                                    <tr
                                      key={`${g.key}-${g.date}-${gIdx}`}
                                      className="hover:bg-slate-50 transition-colors"
                                    >
                                      <td className="px-4 py-3 whitespace-nowrap font-medium">
                                        {new Date(g.date).toLocaleDateString(
                                          "ru-RU",
                                        )}
                                      </td>
                                      <td className="px-4 py-3">
                                        <div className="space-y-1.5">
                                          {g.items.map(
                                            (item: any, idx: number) => (
                                              <div
                                                key={`${item.id}-${idx}`}
                                                className="flex items-start justify-between gap-3"
                                              >
                                                <div className="min-w-0">
                                                  <div>
                                                    <span className="font-bold text-slate-900 wrap-break-word">
                                                      {item.product_name}
                                                    </span>
                                                    {Number(item.quantity || 1) >
                                                    1 ? (
                                                      <span className="ml-1 text-muted-foreground">
                                                        × {item.quantity}
                                                      </span>
                                                    ) : null}
                                                  </div>
                                                  <div className="text-[10px] text-slate-400 font-medium flex items-center gap-1.5 mt-0.5">
                                                    <span>Чек №{item.id}</span>
                                                    <span className="w-1 h-1 rounded-full bg-slate-300"></span>
                                                    <span>
                                                      {new Date(item.date).toLocaleTimeString("ru-RU", {
                                                        hour: "2-digit",
                                                        minute: "2-digit",
                                                      })}
                                                    </span>
                                                  </div>
                                                </div>
                                                <Button
                                                  variant="ghost"
                                                  size="icon"
                                                  className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    setDeleteBarModal({
                                                      open: true,
                                                      item,
                                                    });
                                                  }}
                                                >
                                                  <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                              </div>
                                            ),
                                          )}
                                        </div>
                                      </td>
                                      <td className="px-4 py-3 text-right font-black text-rose-600 whitespace-nowrap">
                                        -{formatCurrency(g.total)}
                                      </td>
                                    </tr>
                                  ));
                                })()}
                                {(!employee.bar_details ||
                                  employee.bar_details.length === 0) && (
                                  <tr>
                                    <td
                                      colSpan={3}
                                      className="px-4 py-10 text-center text-sm text-slate-400"
                                    >
                                      В этом периоде покупок не было
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    )}

                    {activeTabs[employee.id] === "payments" && (
                      <div className="space-y-3">
                        <h5 className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                          История транзакций
                        </h5>
                        <div className="space-y-2.5">
                          {(employee.payment_history || []).map(
                            (payment: any, idx: number) => (
                              <div
                                key={idx}
                                className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 sm:p-4 bg-slate-50/50 rounded-xl border border-slate-200 gap-3"
                              >
                                <div>
                                  <p className="text-base font-bold text-slate-900">
                                    {formatCurrency(payment.amount)}
                                  </p>
                                  <p className="text-[11px] font-medium text-muted-foreground mt-0.5">
                                    {new Date(
                                      payment.date,
                                    ).toLocaleDateString("ru-RU", {
                                      day: "2-digit",
                                      month: "long",
                                    })}{" "}
                                    •{" "}
                                    {payment.method === "VIRTUAL"
                                      ? "Виртуально"
                                      : payment.method === "CASH"
                                        ? "Наличные"
                                        : "Безнал"}
                                  </p>
                                </div>
                                <div className="flex items-center justify-between sm:justify-end gap-3 border-t sm:border-none pt-3 sm:pt-0">
                                  <span
                                    className={`text-[10px] font-bold px-2.5 py-1 rounded-lg uppercase tracking-wider ${payment.payment_type === "advance" ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}
                                  >
                                    {payment.payment_type === "advance"
                                      ? "Аванс"
                                      : "Зарплата"}
                                  </span>
                                  {payment.id && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-9 w-9 text-muted-foreground hover:text-destructive hover:bg-destructive/5 rounded-xl transition-colors"
                                      onClick={() =>
                                        setConfirmingDeleteId(payment.id!)
                                      }
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  )}
                                </div>
                              </div>
                            ),
                          )}
                          {(employee.payment_history || []).length === 0 && (
                            <EmptyState
                              title="Выплат ещё не было"
                              description="В выбранном периоде транзакций не проводилось"
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2 mt-4 justify-end">
                  {expandedCards.has(employee.id) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                      onClick={() => {
                        setBonusForm({
                          amount: "",
                          name: "Ручная премия",
                          comment: "",
                          date: new Date().toLocaleDateString("en-CA"),
                          type: "PREMIUM",
                        });
                        setBonusModal({ open: true, employee });
                      }}
                    >
                      + Начислить / Списать
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleCard(employee.id)}
                  >
                    {expandedCards.has(employee.id) ? "↑ Свернуть" : "↓ Детали"}
                  </Button>
                  {employee.balance > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      className="touch-manipulation"
                      onClick={() => openPaymentModal(employee)}
                    >
                      Выплатить
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={paymentModal.open && Boolean(paymentModal.employee)}
        onOpenChange={(open) => {
          if (!open && !processingPayment) closePaymentModal();
        }}
      >
        {paymentModal.employee && (
          <DialogContent className="w-[calc(100%-1.5rem)] max-w-md max-h-[90dvh] p-0 gap-0 overflow-hidden flex flex-col rounded-2xl border-slate-200 bg-white shadow-none">
            <DialogHeader className="shrink-0 px-5 pt-5 pb-3 border-b border-slate-100 text-left pr-10">
              <DialogTitle className="text-xl font-bold tracking-tight text-slate-900">
                Выплата: {paymentModal.employee.full_name}
              </DialogTitle>
            </DialogHeader>

            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-4">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                  Сумма
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={paymentForm.amount}
                  onChange={(e) => {
                    const sanitized = e.target.value.replace(/[^0-9.,]/g, "");
                    setPaymentError(null);
                    setPaymentForm({ ...paymentForm, amount: sanitized });
                  }}
                  className="w-full h-12 bg-slate-50/50 border border-slate-200 rounded-xl px-4 text-base font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-slate-400 transition-colors"
                  placeholder="0"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Остаток к выплате:{" "}
                  {formatCurrency(paymentModal.employee.balance)}
                </p>
              </div>
              <div>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full touch-manipulation"
                  onClick={() => setPeriodCalcOpen((v) => !v)}
                >
                  Доп. расчёт по периоду
                </Button>
                {periodCalcOpen && (
                  <div className="mt-3 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/30 p-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                          С
                        </label>
                        <input
                          type="date"
                          value={periodCalcStart}
                          onChange={(e) => setPeriodCalcStart(e.target.value)}
                          className="w-full h-11 bg-white border border-slate-200 rounded-xl px-3 text-base font-medium text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                          По
                        </label>
                        <input
                          type="date"
                          value={periodCalcEnd}
                          onChange={(e) => setPeriodCalcEnd(e.target.value)}
                          className="w-full h-11 bg-white border border-slate-200 rounded-xl px-3 text-base font-medium text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2 mt-1 py-1">
                      <input
                        type="checkbox"
                        id="useActualKpi"
                        checked={useActualKpi}
                        onChange={(e) => setUseActualKpi(e.target.checked)}
                        className="rounded border-slate-300 text-slate-900 focus:ring-slate-900 w-4 h-4 cursor-pointer"
                      />
                      <label htmlFor="useActualKpi" className="text-xs font-semibold text-slate-700 cursor-pointer select-none">
                        Использовать фактический KPI месяца
                      </label>
                    </div>

                    {periodCalcSummary && (
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500">Смен</span>
                          <span className="font-bold text-slate-900">
                            {periodCalcSummary.shiftsCount}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500">За смены</span>
                          <span className="font-bold text-slate-900">
                            {formatCurrency(periodCalcSummary.base)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500">KPI (месяц)</span>
                          <span className="font-bold text-emerald-600">
                            +{formatCurrency(periodCalcSummary.monthKpi)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500">
                            Бонусы за смены
                          </span>
                          <span className="font-bold text-emerald-600">
                            +{formatCurrency(periodCalcSummary.shiftBonuses)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500">Бар</span>
                          <span className="font-bold text-rose-600">
                            -{formatCurrency(periodCalcSummary.bar)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4 pt-2 border-t border-slate-200">
                          <span className="text-slate-500">Итого</span>
                          <span className="font-bold text-slate-900">
                            {formatCurrency(periodCalcSummary.total)}
                          </span>
                        </div>
                        {paymentForm.paymentType !== "bonus" && (
                          <Button
                            type="button"
                            variant="default"
                            className="w-full mt-2 touch-manipulation"
                            onClick={() => {
                              setPaymentError(null);
                              setPaymentForm((prev) => ({
                                ...prev,
                                amount: Math.round(
                                  Number(periodCalcSummary.total) || 0,
                                ).toString(),
                              }));
                            }}
                          >
                            Подставить сумму
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-3">
                  Тип выплаты
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant={
                      paymentForm.paymentType === "advance"
                        ? "default"
                        : "outline"
                    }
                    className="flex-1 touch-manipulation"
                    onClick={() => {
                      const baseAmount =
                        paymentModal.employee?.breakdown?.base_salary || 0;
                      setPaymentError(null);
                      setPaymentForm((prev) => ({
                        ...prev,
                        paymentType: "advance",
                        amount: Math.round(Number(baseAmount) || 0).toString(),
                      }));
                    }}
                  >
                    Аванс
                  </Button>
                  <Button
                    type="button"
                    variant={
                      paymentForm.paymentType === "salary"
                        ? "default"
                        : "outline"
                    }
                    className="flex-1 touch-manipulation"
                    onClick={() => {
                      const fullAmount = paymentModal.employee?.balance || 0;
                      setPaymentError(null);
                      setPaymentForm((prev) => ({
                        ...prev,
                        paymentType: "salary",
                        amount: Math.round(Number(fullAmount) || 0).toString(),
                      }));
                    }}
                  >
                    Зарплата
                  </Button>
                  {paymentModal.employee.has_virtual_balance_feature && (
                    <Button
                      type="button"
                      variant={
                        paymentForm.paymentType === "bonus"
                          ? "default"
                          : "outline"
                      }
                      className="flex-1 touch-manipulation"
                      onClick={() => {
                        const bonusAmount =
                          paymentModal.employee?.virtual_balance || 0;
                        setPaymentError(null);
                        setPaymentForm((prev) => ({
                          ...prev,
                          paymentType: "bonus",
                          amount: Math.round(Number(bonusAmount) || 0).toString(),
                          method: "VIRTUAL",
                        }));
                      }}
                    >
                      Бонусы
                    </Button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {paymentForm.paymentType === "advance"
                    ? "Аванс: только базовая часть, KPI не замораживается"
                    : paymentForm.paymentType === "salary"
                      ? "Зарплата: полная сумма с KPI, смены замораживаются"
                      : "Бонусы: выплата с виртуального (бонусного) баланса"}
                </p>
              </div>

              {paymentForm.paymentType !== "bonus" && (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                    Способ оплаты
                  </label>
                  <select
                    value={paymentForm.method}
                    onChange={(e) =>
                      setPaymentForm({ ...paymentForm, method: e.target.value })
                    }
                    className="w-full h-12 bg-slate-50/50 border border-slate-200 rounded-xl px-4 text-base font-medium text-slate-900 focus:bg-white transition-colors"
                  >
                    <option value="CASH">Наличные</option>
                    <option value="CARD">Карта</option>
                    <option value="BANK_TRANSFER">Банковский перевод</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                  Комментарий
                </label>
                <textarea
                  value={paymentForm.notes}
                  onChange={(e) =>
                    setPaymentForm({ ...paymentForm, notes: e.target.value })
                  }
                  className="w-full min-h-20 bg-slate-50/50 border border-slate-200 rounded-xl px-4 py-3 text-base font-medium text-slate-900 focus:bg-white focus:outline-none focus:border-slate-400 transition-colors"
                  rows={2}
                  placeholder="Примечание..."
                />
              </div>

              {paymentError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
                  {paymentError}
                </div>
              )}
            </div>

            <DialogFooter className="shrink-0 px-5 py-4 border-t border-slate-100 bg-white flex-row gap-3 sm:space-x-0">
              <Button
                type="button"
                variant="outline"
                onClick={closePaymentModal}
                className="flex-1 h-11 rounded-xl touch-manipulation"
                disabled={processingPayment}
              >
                Отмена
              </Button>
              <Button
                type="button"
                onClick={handlePayment}
                className="flex-1 h-11 rounded-xl touch-manipulation"
                disabled={
                  processingPayment ||
                  !(parsePaymentAmount(paymentForm.amount) > 0)
                }
              >
                {processingPayment ? "Обработка..." : "Выплатить"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {confirmingDeleteId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-60">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl p-8 max-w-sm w-full mx-4 animate-in zoom-in duration-200">
            <div className="flex items-center gap-3 text-destructive mb-4">
              <div className="p-2 bg-destructive/10 rounded-full">
                <Trash2 className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold">Удалить выплату?</h3>
            </div>
            <p className="text-sm text-muted-foreground mb-6">
              Это действие отменит фиксацию зарплаты за этот период. Все смены
              снова станут доступны для пересчета.
            </p>
            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={() => setConfirmingDeleteId(null)}
                className="flex-1"
              >
                Отмена
              </Button>
              <Button
                variant="destructive"
                onClick={() => onDeletePaymentClick(confirmingDeleteId)}
                className="flex-1"
              >
                Удалить
              </Button>
            </div>
          </div>
        </div>
      )}

      {bonusModal.open && bonusModal.employee && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-stretch justify-stretch sm:items-center sm:justify-center sm:p-4">
          <div className="bg-white w-full h-full sm:h-auto sm:max-h-[90vh] overflow-y-auto sm:rounded-3xl border border-slate-200 shadow-2xl p-6 sm:p-8 sm:max-w-md animate-in zoom-in-95 duration-150 animate-out fade-out-0">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 mb-6">
              Ручная корректировка: {bonusModal.employee.full_name}
            </h2>
            <div className="space-y-4 pb-6 sm:pb-0">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                  Тип операции
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setBonusForm({ ...bonusForm, type: "PREMIUM", name: "Ручная премия" })}
                    className={`flex-1 h-10 rounded-xl font-semibold text-xs border transition-all cursor-pointer ${
                      bonusForm.type === "PREMIUM"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    Начисление (Премия)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBonusForm({ ...bonusForm, type: "FINE", name: "Ручной штраф" })}
                    className={`flex-1 h-10 rounded-xl font-semibold text-xs border transition-all cursor-pointer ${
                      bonusForm.type === "FINE"
                        ? "bg-rose-50 text-rose-700 border-rose-300"
                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    Списание (Штраф)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                  Дата проведения
                </label>
                <input
                  type="date"
                  value={bonusForm.date}
                  onChange={(e) =>
                    setBonusForm({ ...bonusForm, date: e.target.value })
                  }
                  className="w-full h-12 bg-slate-50/50 border border-slate-200 rounded-xl px-4 font-medium text-slate-900 focus:bg-white transition-colors"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                  Название операции
                </label>
                <input
                  type="text"
                  value={bonusForm.name}
                  onChange={(e) =>
                    setBonusForm({ ...bonusForm, name: e.target.value })
                  }
                  className="w-full h-12 bg-slate-50/50 border border-slate-200 rounded-xl px-4 font-medium text-slate-900 focus:bg-white transition-colors"
                  placeholder={bonusForm.type === "FINE" ? "Ручной штраф" : "Ручная премия"}
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                  Сумма (₽)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={bonusForm.amount}
                  onChange={(e) =>
                    setBonusForm({ ...bonusForm, amount: e.target.value })
                  }
                  className="w-full h-12 bg-slate-50/50 border border-slate-200 rounded-xl px-4 font-medium text-slate-900 focus:bg-white transition-colors"
                  placeholder="0.00"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">
                  Комментарий
                </label>
                <textarea
                  value={bonusForm.comment}
                  onChange={(e) =>
                    setBonusForm({ ...bonusForm, comment: e.target.value })
                  }
                  className="w-full h-20 bg-slate-50/50 border border-slate-200 rounded-xl px-4 py-2 font-medium text-slate-900 focus:bg-white transition-colors resize-none"
                  placeholder={bonusForm.type === "FINE" ? "Причина списания / штрафа" : "За отличную работу, дежурство и т.д."}
                />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <Button
                variant="outline"
                onClick={() => setBonusModal({ open: false, employee: null })}
                className="flex-1"
                disabled={processingBonus}
              >
                Отмена
              </Button>
              <Button
                onClick={handleAccrueBonusSubmit}
                className={`flex-1 text-white ${bonusForm.type === "FINE" ? "bg-rose-600 hover:bg-rose-700" : "bg-emerald-600 hover:bg-emerald-700"}`}
                disabled={
                  processingBonus ||
                  !bonusForm.amount ||
                  parseFloat(bonusForm.amount) <= 0
                }
              >
                {processingBonus ? "Обработка..." : bonusForm.type === "FINE" ? "Списать" : "Начислить"}
              </Button>
            </div>
          </div>
        </div>
      )}
      {latenessModal.open && latenessModal.shift && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-stretch justify-stretch sm:items-center sm:justify-center sm:p-4">
          <div className="bg-white w-full h-full sm:h-auto sm:max-h-[90vh] overflow-y-auto sm:rounded-3xl border border-slate-200 shadow-2xl p-6 sm:p-8 sm:max-w-md animate-in zoom-in-95 duration-150">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 mb-6">
              Опоздание: {latenessModal.employeeName}
            </h2>
            <div className="space-y-4 pb-6 sm:pb-0">
              <div className="bg-slate-50 border rounded-2xl p-4 text-sm text-slate-600">
                <p className="mb-2">
                  Дата смены: <span className="font-bold text-slate-900">{new Date(latenessModal.shift.date).toLocaleDateString("ru-RU")}</span>
                </p>
                <p className="mb-2">
                  Опоздание на: <span className="font-bold text-slate-900">{latenessModal.shift.lateness_minutes} минут</span>
                </p>
                <p className="mb-2">
                  Рекомендуемый штраф по настройкам: <span className="font-bold text-slate-900">{formatCurrency(latenessModal.shift.lateness_penalty)}</span>
                </p>
                <p>
                  Текущий статус: <span className="font-bold text-slate-900">
                    {latenessModal.shift.lateness_status === 'PENDING' && "Ожидает подтверждения"}
                    {latenessModal.shift.lateness_status === 'CONFIRMED' && "Подтвержден"}
                    {latenessModal.shift.lateness_status === 'CANCELLED' && "Прощено"}
                  </span>
                </p>
              </div>

              <div className="space-y-2 pt-2">
                <Button
                  onClick={() => handleLatenessResolve('CONFIRMED', latenessModal.shift.lateness_penalty)}
                  className="w-full bg-slate-900 text-white hover:bg-slate-800 h-11 rounded-xl font-medium cursor-pointer"
                  disabled={processingLateness}
                >
                  Подтвердить штраф {formatCurrency(latenessModal.shift.lateness_penalty)}
                </Button>

                <Button
                  variant="outline"
                  onClick={() => handleLatenessResolve('CANCELLED', 0)}
                  className="w-full h-11 rounded-xl font-medium border-slate-200 text-slate-700 bg-white hover:bg-slate-50 cursor-pointer"
                  disabled={processingLateness}
                >
                  Простить / Списать штраф
                </Button>

                <div className="border-t border-slate-100 pt-4 mt-2 space-y-2">
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Своя сумма штрафа (₽)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={customPenalty}
                      onChange={(e) => setCustomPenalty(e.target.value)}
                      placeholder="Например: 250"
                      className="flex-1 h-11 bg-slate-50/50 border border-slate-200 rounded-xl px-4 font-medium text-slate-900 focus:bg-white transition-colors"
                    />
                    <Button
                      onClick={() => {
                        const val = parseFloat(customPenalty);
                        if (isNaN(val) || val < 0) {
                          alert("Введите корректную сумму");
                          return;
                        }
                        handleLatenessResolve('CONFIRMED', val);
                      }}
                      className="bg-rose-600 hover:bg-rose-700 text-white h-11 rounded-xl font-medium px-4 cursor-pointer"
                      disabled={processingLateness || !customPenalty}
                    >
                      Применить
                    </Button>
                  </div>
                </div>
              </div>
            </div>
            <div className="mt-6 flex justify-end">
              <Button
                variant="ghost"
                onClick={() => {
                  setLatenessModal({ open: false, employeeId: 0, employeeName: "", shift: null });
                  setCustomPenalty("");
                }}
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
                disabled={processingLateness}
              >
                Закрыть
              </Button>
            </div>
          </div>
        </div>
      )}
      {deleteBarModal.open && deleteBarModal.item && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-stretch justify-stretch sm:items-center sm:justify-center sm:p-4">
          <div className="bg-white w-full h-full sm:h-auto sm:max-h-[90vh] overflow-y-auto sm:rounded-3xl border border-slate-200 shadow-2xl p-6 sm:p-8 sm:max-w-md animate-in zoom-in-95 duration-150">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 mb-1">
              Отмена покупки в баре
            </h2>
            <p className="text-xs text-slate-500 mb-5">
              Чек №{deleteBarModal.item.id}
            </p>

            <div className="space-y-4 pb-6 sm:pb-0">
              <div className="bg-slate-50 border rounded-2xl p-4 text-sm text-slate-600 space-y-2">
                <div className="flex justify-between items-start gap-2">
                  <span className="text-slate-500">Товар:</span>
                  <span className="font-bold text-slate-900 text-right">
                    {deleteBarModal.item.product_name || "Товар"}
                    {Number(deleteBarModal.item.quantity || 1) > 1 && (
                      <span className="text-muted-foreground ml-1">
                        × {deleteBarModal.item.quantity}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Чек:</span>
                  <span className="font-semibold text-slate-800">
                    №{deleteBarModal.item.id}
                  </span>
                </div>
                {deleteBarModal.item.date && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Дата:</span>
                    <span className="font-medium text-slate-700">
                      {new Date(deleteBarModal.item.date).toLocaleString("ru-RU", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                  <span className="text-slate-700 font-medium">Сумма к отмене:</span>
                  <span className="font-black text-rose-600 text-base">
                    {formatCurrency(deleteBarModal.item.amount)}
                  </span>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  onClick={() => handleDeleteBarPurchase(true)}
                  disabled={processingDeleteBar}
                  className="w-full text-left p-4 rounded-2xl border-2 border-emerald-500/30 bg-emerald-50/50 hover:bg-emerald-50 hover:border-emerald-500 transition-all cursor-pointer group disabled:opacity-50"
                >
                  <div className="flex items-center gap-2 font-bold text-emerald-950 group-hover:text-emerald-900">
                    <RotateCcw className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>Удалить и вернуть товар</span>
                  </div>
                  <p className="text-xs text-emerald-800/80 mt-1 pl-6">
                    Сумма спишется из долга сотрудника, а товар вернётся обратно на склад.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleDeleteBarPurchase(false)}
                  disabled={processingDeleteBar}
                  className="w-full text-left p-4 rounded-2xl border-2 border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-300 transition-all cursor-pointer group disabled:opacity-50"
                >
                  <div className="flex items-center gap-2 font-bold text-slate-900 group-hover:text-black">
                    <Package className="h-4 w-4 text-slate-600 shrink-0" />
                    <span>Просто убрать сумму</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 pl-6">
                    Сумма спишется из долга сотрудника, но товар останется списанным со склада.
                  </p>
                </button>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <Button
                variant="ghost"
                onClick={() => {
                  setDeleteBarModal({ open: false, item: null });
                }}
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
                disabled={processingDeleteBar}
              >
                Отмена
              </Button>
            </div>
          </div>
        </div>
      )}
      {maintenancePenaltyModal.open && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-stretch justify-stretch sm:items-center sm:justify-center sm:p-4">
          <div className="bg-white w-full h-full sm:h-auto sm:max-h-[90vh] overflow-y-auto sm:rounded-3xl border border-slate-200 shadow-2xl p-6 sm:p-8 sm:max-w-xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between gap-3 mb-1">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
                <ShieldAlert className="h-6 w-6 text-rose-600" />
                <span>Штрафы за обслуживание</span>
              </h2>
              <button
                type="button"
                onClick={() => {
                  setMaintenancePenaltyModal({
                    open: false,
                    employeeName: "",
                    tasks: [],
                  });
                  setEditingCustomPenaltyTaskId(null);
                  setCustomPenaltyValue("");
                }}
                className="h-8 w-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                title="Закрыть"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mb-6">
              Сотрудник: <span className="font-bold text-slate-800">{maintenancePenaltyModal.employeeName}</span>. Можно простить штраф за конкретную задачу или установить свою сумму.
            </p>

            <div className="space-y-3.5 pb-6 sm:pb-0">
              {(() => {
                const visibleTasks = (maintenancePenaltyModal.tasks || [])
                  .filter((task: any) => {
                    const hasPenalty =
                      Number(task.original_penalty || 0) > 0 ||
                      Number(task.effective_penalty || 0) > 0;
                    const isOverridden =
                      task.penalty_override_status === "WAIVED" ||
                      task.penalty_override_status === "CUSTOM";
                    return hasPenalty || isOverridden;
                  })
                  .sort((a: any, b: any) => {
                    const wsA = a.workstation_name || "";
                    const wsB = b.workstation_name || "";
                    return wsA.localeCompare(wsB, "ru", {
                      numeric: true,
                      sensitivity: "base",
                    });
                  });

                if (visibleTasks.length === 0) {
                  return (
                    <div className="p-8 text-center text-slate-400 italic bg-slate-50 rounded-2xl">
                      Задачи со штрафом не найдены
                    </div>
                  );
                }

                return visibleTasks.map((task: any) => {
                  const isWaived = task.penalty_override_status === "WAIVED";
                  const isCustom = task.penalty_override_status === "CUSTOM";
                  const isEditingCustom =
                    editingCustomPenaltyTaskId === String(task.id);

                  return (
                    <div
                      key={task.id}
                      className={cn(
                        "rounded-2xl border p-4 transition-all space-y-3",
                        isWaived
                          ? "border-emerald-200 bg-emerald-50/30"
                          : isCustom
                          ? "border-amber-200 bg-amber-50/30"
                          : "border-slate-200 bg-slate-50/60",
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 text-sm flex items-center gap-2 flex-wrap">
                            <span>{task.workstation_name || "Место"}</span>
                            <span className="text-slate-300">•</span>
                            <span className="text-slate-700 font-semibold">
                              {task.equipment_name}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            {task.due_date && (
                              <span>
                                Дедлайн:{" "}
                                {new Date(task.due_date).toLocaleDateString(
                                  "ru-RU",
                                )}
                              </span>
                            )}
                            {task.completed_at && (
                              <>
                                <span className="text-slate-300">•</span>
                                <span>
                                  Сдано:{" "}
                                  {new Date(
                                    task.completed_at,
                                  ).toLocaleDateString("ru-RU")}
                                </span>
                              </>
                            )}
                            {task.overdue_days > 0 && (
                              <>
                                <span className="text-slate-300">•</span>
                                <span className="text-rose-600 font-medium">
                                  Просрочка {task.overdue_days} дн.
                                </span>
                              </>
                            )}
                          </div>
                          {task.is_rescued && (
                            <div className="text-[11px] text-amber-700 font-medium mt-1">
                              Почистил другой админ:{" "}
                              {task.completed_by_name || "Коллега"} (штраф 50%)
                            </div>
                          )}
                        </div>

                        <div className="text-right shrink-0">
                          {isWaived ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                              Штраф списан (0 ₽)
                            </span>
                          ) : isCustom ? (
                            <div className="text-right">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                                Своя сумма
                              </span>
                              <div className="font-black text-rose-600 text-sm mt-0.5">
                                -{formatCurrency(task.effective_penalty)}
                              </div>
                            </div>
                          ) : (
                            <div className="font-black text-rose-600 text-sm">
                              -{formatCurrency(task.effective_penalty)}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Controls for this task */}
                      {isEditingCustom ? (
                        <div className="pt-2 border-t border-slate-200/80 flex items-center gap-2 animate-in fade-in duration-150">
                          <input
                            type="number"
                            min="0"
                            placeholder="Сумма (₽)"
                            value={customPenaltyValue}
                            onChange={(e) =>
                              setCustomPenaltyValue(e.target.value)
                            }
                            className="h-9 w-28 bg-white border border-slate-300 rounded-lg px-2.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-slate-900"
                            autoFocus
                          />
                          <Button
                            size="sm"
                            disabled={
                              processingPenaltyOverride ||
                              customPenaltyValue === ""
                            }
                            onClick={() => {
                              const val = parseFloat(customPenaltyValue);
                              if (isNaN(val) || val < 0) {
                                alert("Введите корректную сумму");
                                return;
                              }
                              handleMaintenancePenaltyOverride(
                                task.id,
                                "CUSTOM",
                                val,
                              );
                            }}
                            className="h-9 text-xs font-semibold px-3 cursor-pointer bg-slate-900 hover:bg-slate-800 text-white"
                          >
                            Сохранить
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingCustomPenaltyTaskId(null);
                              setCustomPenaltyValue("");
                            }}
                            className="h-9 text-xs text-slate-500 cursor-pointer"
                          >
                            Отмена
                          </Button>
                        </div>
                      ) : (
                        <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center gap-2">
                          {!isWaived && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={processingPenaltyOverride}
                              onClick={() =>
                                handleMaintenancePenaltyOverride(
                                  task.id,
                                  "WAIVED",
                                )
                              }
                              className="h-8 text-xs font-semibold text-emerald-700 bg-white hover:bg-emerald-50 border-emerald-300 hover:border-emerald-400 cursor-pointer"
                            >
                              Простить штраф (0 ₽)
                            </Button>
                          )}

                          <Button
                            size="sm"
                            variant="outline"
                            disabled={processingPenaltyOverride}
                            onClick={() => {
                              setEditingCustomPenaltyTaskId(String(task.id));
                              setCustomPenaltyValue(
                                String(task.effective_penalty || ""),
                              );
                            }}
                            className="h-8 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border-slate-300 cursor-pointer"
                          >
                            Своя сумма
                          </Button>

                          {(isWaived || isCustom) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={processingPenaltyOverride}
                              onClick={() =>
                                handleMaintenancePenaltyOverride(
                                  task.id,
                                  "DEFAULT",
                                )
                              }
                              className="h-8 text-xs text-slate-500 hover:text-slate-800 cursor-pointer ml-auto"
                            >
                              Сбросить (авторасчёт:{" "}
                              {formatCurrency(task.original_penalty)})
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                });
              })()}
            </div>

            <div className="mt-6 flex justify-end">
              <Button
                variant="ghost"
                onClick={() => {
                  setMaintenancePenaltyModal({
                    open: false,
                    employeeName: "",
                    tasks: [],
                  });
                  setEditingCustomPenaltyTaskId(null);
                  setCustomPenaltyValue("");
                }}
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
                disabled={processingPenaltyOverride}
              >
                Закрыть
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
