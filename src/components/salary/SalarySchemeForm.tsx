"use client";

import {
  useEffect,
  useState,
  useMemo,
  useRef,
  type ComponentProps,
} from "react";
import { useRouter } from "next/navigation";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Loader2,
  Plus,
  Wallet,
  Sun,
  Moon,
  Percent,
  Clock,
  DollarSign,
  Edit,
  Trash2,
  Save,
  ArrowLeft,
  HelpCircle,
  Calculator,
  Calendar,
  Info,
  TrendingUp,
  Wrench,
  ClipboardCheck,
  Coins,
  ShieldAlert,
  ArrowRight,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { PageHeader, PageSkeleton, PillTabs } from "@/components/layout/PageShell";

const BONUS_TYPES = [
  {
    type: "progressive_percent" as const,
    label: "Бонус за выполнение плана",
    description:
      "Премия за высокую выручку. Установите пороги: чем больше касса, тем выше бонус.",
    icon: TrendingUp,
    activeClass: "border-slate-900 ring-1 ring-slate-900 bg-slate-50/70",
    iconClass: "bg-slate-900 text-white",
    dotClass: "bg-slate-900",
  },
  {
    type: "personal_overplan" as const,
    label: "Личный бонус",
    description:
      "Процент от базы смены или от выручки, если сотрудник перевыполнил план.",
    icon: ShieldAlert,
    activeClass: "border-slate-900 ring-1 ring-slate-900 bg-slate-50/70",
    iconClass: "bg-slate-900 text-white",
    dotClass: "bg-slate-900",
  },
  {
    type: "maintenance_kpi" as const,
    label: "Бонус за обслуживание",
    description:
      "Оплата за техническое обслуживание ПК. За каждую задачу или бонус за месяц.",
    icon: Wrench,
    activeClass: "border-slate-900 ring-1 ring-slate-900 bg-slate-50/70",
    iconClass: "bg-slate-900 text-white",
    dotClass: "bg-slate-900",
  },
  {
    type: "percent_revenue" as const,
    label: "Процент от выручки",
    description:
      "Классический процент от выручки (общей, наличной или безналичной).",
    icon: Percent,
    activeClass: "border-slate-900 ring-1 ring-slate-900 bg-slate-50/70",
    iconClass: "bg-slate-900 text-white",
    dotClass: "bg-slate-900",
  },
  {
    type: "fixed" as const,
    label: "Фиксированный бонус",
    description: 'Фиксированная сумма за выход в смену (например, "на такси").',
    icon: Coins,
    activeClass: "border-slate-900 ring-1 ring-slate-900 bg-slate-50/70",
    iconClass: "bg-slate-900 text-white",
    dotClass: "bg-slate-900",
  },
  {
    type: "checklist" as const,
    label: "Бонус за чек-лист",
    description: "Бонус за качество работы. Зависит от оценки по чеклистам.",
    icon: ClipboardCheck,
    activeClass: "border-slate-900 ring-1 ring-slate-900 bg-slate-50/70",
    iconClass: "bg-slate-900 text-white",
    dotClass: "bg-slate-900",
  },
  {
    type: "per_unit" as const,
    label: "Бонус за акции (KPI)",
    description:
      "Оплата за каждое действие: регистрация, пополнение, продажа услуги.",
    icon: Calculator,
    activeClass: "border-slate-900 ring-1 ring-slate-900 bg-slate-50/70",
    iconClass: "bg-slate-900 text-white",
    dotClass: "bg-slate-900",
  },
];

export interface Formula {
  base: {
    type: "hourly" | "per_shift" | "none";
    amount?: number;
    day_rate?: number;
    night_rate?: number;
    full_shift_hours?: number;
    overtime_grace_hours?: number;
    payout_timing?: "SHIFT" | "MONTH";
    rate_tiers?: {
      metric_key?: string;
      tiers: { from: number; rate: number }[];
    };
  };
  bonuses: Bonus[];
  conditions: {
    shift_type: "day" | "night" | "any";
    min_hours?: number;
  };
}

export interface CalculationRule {
  source: string;
  amount?: number;
  percent?: number;
  reward_type?: "FIXED" | "PERCENT";
}

export interface Bonus {
  type:
    | "percent_revenue"
    | "fixed"
    | "progressive_percent"
    | "checklist"
    | "maintenance_kpi"
    | "personal_overplan"
    | "per_unit";
  name?: string;
  source?: string;
  percent?: number;
  day_percent?: number;
  night_percent?: number;
  split_by_shift_type?: boolean;
  amount?: number;
  amount_per_unit?: number;
  rules?: CalculationRule[];

  thresholds?: {
    from: number;
    percent?: number;
    amount?: number;
    label?: string;
  }[];
  day_thresholds?: {
    from: number;
    percent?: number;
    amount?: number;
    label?: string;
  }[];
  night_thresholds?: {
    from: number;
    percent?: number;
    amount?: number;
    label?: string;
  }[];
  plan_per_shift?: number;
  plan_by_day_of_week?: {
    MON?: { DAY?: number; NIGHT?: number };
    TUE?: { DAY?: number; NIGHT?: number };
    WED?: { DAY?: number; NIGHT?: number };
    THU?: { DAY?: number; NIGHT?: number };
    FRI?: { DAY?: number; NIGHT?: number };
    SAT?: { DAY?: number; NIGHT?: number };
    SUN?: { DAY?: number; NIGHT?: number };
  };
  tiers?: { from_over_percent: number; bonus_percent: number }[];
  checklist_template_id?: number;
  min_score?: number;
  mode?: "SHIFT" | "MONTH";
  use_thresholds?: boolean;
  checklist_thresholds?: { min_score: number; amount: number }[];
  calculation_mode?: "PER_TASK" | "MONTHLY";
  overdue_tolerance_days?: number;
  late_penalty_multiplier?: number;
  overdue_penalty_mode?:
    | "NONE"
    | "FIXED_PER_TASK"
    | "FIXED_PER_DAY"
    | "PERCENT_OF_REWARD";
  overdue_penalty_amount?: number;
  reward_type?: "MULTIPLIER" | "FIXED" | "PERCENT";
  efficiency_thresholds?: {
    from_percent: number;
    multiplier?: number;
    amount?: number;
  }[];
  payout_type?: "REAL_MONEY" | "VIRTUAL_BALANCE";
  payout_timing?: "SHIFT" | "MONTH";
  per_equipment_type_rewards?: {
    equipment_type_code: string;
    equipment_type_name: string;
    amount: number;
  }[];
  auto_create_next_task?: boolean;
}

export interface PeriodBonus {
  id: string;
  name: string;
  metric_key: string;
  type: "PROGRESSIVE";
  target_per_shift: number;
  reward_type: "FIXED" | "PERCENT";
  reward_value: number;
  thresholds?: {
    from: number;
    percent?: number;
    amount?: number;
    label?: string;
  }[];
  bonus_mode?: "MONTH" | "SHIFT";
  payout_type?: "REAL_MONEY" | "VIRTUAL_BALANCE";
}

export interface SalaryScheme {
  id: number;
  name: string;
  description: string;
  is_active: boolean;
  version: number;
  formula: Formula;
  period_bonuses?: PeriodBonus[];
  standard_monthly_shifts?: number;
  employee_count: number;
  created_at: string;
}

const defaultFormula: Formula = {
  base: { type: "hourly", amount: 0 },
  bonuses: [],
  conditions: { shift_type: "any" },
};

type NumericInputProps = Omit<
  ComponentProps<typeof Input>,
  "type" | "value" | "onChange"
> & {
  value: number;
  onValueChange: (value: number) => void;
  emptyValue?: number;
};

function NumericInput({
  value,
  onValueChange,
  emptyValue = 0,
  onBlur,
  onFocus,
  ...props
}: NumericInputProps) {
  const [raw, setRaw] = useState<string>(String(value ?? emptyValue));
  const isEditing = useRef(false);

  useEffect(() => {
    if (isEditing.current) return;
    setRaw(String(value ?? emptyValue));
  }, [emptyValue, value]);

  return (
    <Input
      {...props}
      type="number"
      value={raw}
      onFocus={(e) => {
        isEditing.current = true;
        onFocus?.(e);
      }}
      onBlur={(e) => {
        isEditing.current = false;
        if (raw.trim() === "") {
          const normalized = emptyValue;
          setRaw(String(normalized));
          onValueChange(normalized);
        } else {
          const parsed = Number(raw);
          if (Number.isFinite(parsed)) {
            setRaw(String(parsed));
            onValueChange(parsed);
          } else {
            const normalized = emptyValue;
            setRaw(String(normalized));
            onValueChange(normalized);
          }
        }
        onBlur?.(e);
      }}
      onChange={(e) => {
        const nextRaw = e.target.value;
        setRaw(nextRaw);
        if (nextRaw.trim() === "") return;
        const parsed = Number(nextRaw);
        if (Number.isFinite(parsed)) onValueChange(parsed);
      }}
    />
  );
}

interface ReportMetric {
  key: string;
  label: string;
  type: string;
  category: string;
}

const generateId = () => Math.random().toString(36).substring(2, 15);

interface SalarySchemeFormProps {
  clubId: string;
  schemeId?: string;
}

export default function SalarySchemeForm({
  clubId,
  schemeId,
}: SalarySchemeFormProps) {
  const router = useRouter();
  const isNew = !schemeId || schemeId === "new";

  const [isLoading, setIsLoading] = useState(!isNew);
  const [isSaving, setIsSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<"base" | "motivation" | "example">("base");
  const [reportMetrics, setReportMetrics] = useState<ReportMetric[]>([]);
  const [checklistTemplates, setChecklistTemplates] = useState<any[]>([]);
  const [equipmentTypes, setEquipmentTypes] = useState<any[]>([]);

  const [schemeName, setSchemeName] = useState("");
  const [schemeDescription, setSchemeDescription] = useState("");
  const [formula, setFormula] = useState<Formula>(defaultFormula);
  const [standardMonthlyShifts, setStandardMonthlyShifts] = useState(15);
  const [exampleHours, setExampleHours] = useState(12);
  const [exampleShiftType, setExampleShiftType] = useState<"DAY" | "NIGHT">(
    "DAY",
  );
  const [exampleDayOfWeek, setExampleDayOfWeek] = useState<
    "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN"
  >("MON");
  const [exampleShiftRevenue, setExampleShiftRevenue] = useState(0);
  const [exampleRevenueCash, setExampleRevenueCash] = useState(0);
  const [exampleRevenueCard, setExampleRevenueCard] = useState(0);
  const [exampleBarPurchases, setExampleBarPurchases] = useState(0);
  const [exampleMaintenanceRawSum, setExampleMaintenanceRawSum] = useState(0);
  const [
    exampleMaintenanceTasksCompleted,
    setExampleMaintenanceTasksCompleted,
  ] = useState(0);
  const [exampleMaintenanceTasksAssigned, setExampleMaintenanceTasksAssigned] =
    useState(0);
  const [exampleMaintenancePenalty, setExampleMaintenancePenalty] = useState(0);
  const [exampleMaintenanceTasksByType, setExampleMaintenanceTasksByType] =
    useState<Record<string, number>>({});
  const [exampleMonthShiftsWorked, setExampleMonthShiftsWorked] = useState(15);
  const [exampleMonthMetricOverrides, setExampleMonthMetricOverrides] =
    useState<Record<string, number>>({});
  const [exampleMonthChecklistScores, setExampleMonthChecklistScores] =
    useState<Record<string, number>>({});
  const [exampleMetricOverrides, setExampleMetricOverrides] = useState<
    Record<string, number>
  >({});
  const [exampleChecklistScores, setExampleChecklistScores] = useState<
    Record<string, number>
  >({});
  const [previewResult, setPreviewResult] = useState<any>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [examplePreviewMode, setExamplePreviewMode] = useState<
    "shift" | "month"
  >("shift");
  const [monthSpecialShifts, setMonthSpecialShifts] = useState<
    Array<{
      id: string;
      shift_type: "DAY" | "NIGHT";
      day_of_week: "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
      hours: number;
      revenue: number;
      revenue_cash?: number;
      revenue_card?: number;
      bar_purchases: number;
      checklistScores?: Record<string, number>;
    }>
  >([]);
  const [monthPreview, setMonthPreview] = useState<any>(null);

  useEffect(() => {
    fetchReportMetrics();
    fetchChecklistTemplates();
    fetchEquipmentTypes();
    if (!isNew && schemeId) fetchScheme(schemeId);
  }, [clubId, schemeId]);

  const fetchScheme = async (id: string) => {
    try {
      const res = await fetch(`/api/clubs/${clubId}/salary-schemes/${id}`);
      if (res.ok) {
        const data = await res.json();
        const scheme = data.scheme || data;
        setSchemeName(scheme.name);
        setSchemeDescription(scheme.description || "");

        let loadedFormula = scheme.formula || defaultFormula;
        let bonuses = loadedFormula.bonuses || [];

        // Merge legacy period bonuses into main bonuses array
        if (scheme.period_bonuses && scheme.period_bonuses.length > 0) {
          const convertedPeriodBonuses = scheme.period_bonuses.map(
            (b: PeriodBonus) => {
              // Fix legacy reward_type if needed
              let rewardType = b.reward_type;
              if (b.type === "PROGRESSIVE" && b.reward_type === "FIXED") {
                const hasPercent = b.thresholds?.some(
                  (t) => t.percent && t.percent > 0,
                );
                const hasAmount = b.thresholds?.some(
                  (t) => t.amount && t.amount > 0,
                );
                if (hasPercent && !hasAmount) {
                  rewardType = "PERCENT";
                }
              }

              return {
                type: "progressive_percent",
                name: b.name,
                source: b.metric_key as any,
                thresholds: b.thresholds,
                payout_type: b.payout_type,
                reward_type: rewardType,
                mode: "MONTH", // Explicitly set mode to MONTH
                id: b.id,
              } as Bonus;
            },
          );
          bonuses = [...bonuses, ...convertedPeriodBonuses];
        }

        const normalizedBase = (() => {
          const base = (loadedFormula as any)?.base || {};
          if (!base?.rate_tiers) return base;
          const tiersRaw = Array.isArray(base.rate_tiers?.tiers)
            ? base.rate_tiers.tiers
            : [];
          const tiers = tiersRaw.map((t: any) => ({
            ...t,
            id: t.id || generateId(),
          }));
          return { ...base, rate_tiers: { ...base.rate_tiers, tiers } };
        })();

        setFormula({ ...loadedFormula, base: normalizedBase, bonuses });
        setStandardMonthlyShifts(scheme.standard_monthly_shifts || 15);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchReportMetrics = async () => {
    try {
      const res = await fetch(`/api/clubs/${clubId}/settings/reports`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.systemMetrics)) {
        const numericMetrics = data.systemMetrics.filter((m: any) =>
          ["MONEY", "NUMBER", "DECIMAL", "currency", "number"].includes(
            m.type.toUpperCase(),
          ),
        );
        // Ensure 'total_revenue' is present
        if (!numericMetrics.some((m: any) => m.key === "total_revenue")) {
          numericMetrics.unshift({
            key: "total_revenue",
            label: "Общая выручка",
            type: "MONEY",
            category: "SYSTEM",
          });
        }

        // Add Promo Metrics
        numericMetrics.push({
          key: "promo_new_players",
          label: "Регистрации (Promo)",
          type: "NUMBER",
          category: "PROMO",
        });
        numericMetrics.push({
          key: "promo_new_paying_players",
          label: "Регистрации с пополнением (Promo)",
          type: "NUMBER",
          category: "PROMO",
        });
        numericMetrics.push({
          key: "promo_topup_total_sum",
          label: "Сумма пополнений (Promo)",
          type: "MONEY",
          category: "PROMO",
        });
        numericMetrics.push({
          key: "promo_service_count",
          label: "Выдано наград/услуг (Promo)",
          type: "NUMBER",
          category: "PROMO",
        });

        numericMetrics.push({
          key: "evaluation_score",
          label: "Оценка по чеклистам (%)",
          type: "NUMBER",
          category: "KPI",
        });
        setReportMetrics(numericMetrics);
      }
    } catch (error) {
      console.error(error);
    }
  };

  const fetchChecklistTemplates = async () => {
    try {
      const res = await fetch(`/api/clubs/${clubId}/evaluations/templates`);
      const data = await res.json();
      if (res.ok && Array.isArray(data)) setChecklistTemplates(data);
    } catch (error) {
      console.error(error);
    }
  };

  const fetchEquipmentTypes = async () => {
    try {
      const res = await fetch(`/api/clubs/${clubId}/equipment-types`);
      const data = await res.json();
      if (res.ok && Array.isArray(data)) setEquipmentTypes(data);
    } catch (error) {
      console.error(error);
    }
  };

  const handleSave = async () => {
    if (!schemeName.trim()) {
      alert("Введите название схемы");
      return;
    }
    setIsSaving(true);
    try {
      const url = isNew
        ? `/api/clubs/${clubId}/salary-schemes`
        : `/api/clubs/${clubId}/salary-schemes/${schemeId}`;
      const res = await fetch(url, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        // We send empty period_bonuses to clear the legacy field, as everything is now in formula.bonuses
        body: JSON.stringify({
          name: schemeName,
          description: schemeDescription,
          formula,
          period_bonuses: [],
          standard_monthly_shifts: standardMonthlyShifts,
        }),
      });
      if (res.ok) {
        router.push(`/clubs/${clubId}/settings/salary`);
        router.refresh();
      } else {
        const data = await res.json();
        alert(data.error || "Ошибка сохранения");
      }
    } catch (error) {
      console.error(error);
      alert("Ошибка сохранения");
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateBaseType = (type: "hourly" | "per_shift" | "none") => {
    setFormula((prev) => ({
      ...prev,
      base: {
        ...prev.base,
        type,
        amount:
          type !== "none"
            ? prev.base.amount || (type === "per_shift" ? 2000 : 0)
            : undefined,
        full_shift_hours:
          type === "per_shift" ? prev.base.full_shift_hours || 12 : undefined,
      },
    }));
  };

  const updateBaseAmount = (field: string, value: number) => {
    setFormula((prev) => ({ ...prev, base: { ...prev.base, [field]: value } }));
  };

  const addBonus = (type: Bonus["type"]) => {
    let newBonus: Bonus = {
      type,
      name: "Новый бонус",
      payout_type: "REAL_MONEY",
    };
    if (type === "percent_revenue") {
      newBonus.percent = 5;
      newBonus.source = "total";
    } else if (type === "fixed") newBonus.amount = 500;
    else if (type === "progressive_percent") {
      newBonus.source = "total";
      newBonus.thresholds = [{ from: 30000, percent: 3 }];
      newBonus.reward_type = "PERCENT";
    } else if (type === "personal_overplan") {
      newBonus.source = "total";
      (newBonus as any).reward_base = "BASE";
      newBonus.plan_per_shift = 10000;
      newBonus.plan_by_day_of_week = {
        MON: { DAY: 10000, NIGHT: 10000 },
        TUE: { DAY: 10000, NIGHT: 10000 },
        WED: { DAY: 10000, NIGHT: 10000 },
        THU: { DAY: 10000, NIGHT: 10000 },
        FRI: { DAY: 10000, NIGHT: 10000 },
        SAT: { DAY: 10000, NIGHT: 10000 },
        SUN: { DAY: 10000, NIGHT: 10000 },
      };
      newBonus.tiers = [
        { from_over_percent: 0, bonus_percent: 0 },
        { from_over_percent: 15, bonus_percent: 20 },
        { from_over_percent: 30, bonus_percent: 30 },
      ];
      newBonus.payout_timing = "MONTH";
    } else if (type === "checklist") {
      newBonus.amount = 500;
      newBonus.min_score = 100;
      newBonus.mode = "SHIFT";
    } else if (type === "maintenance_kpi") {
      newBonus.amount = 50;
      newBonus.calculation_mode = "PER_TASK";
      newBonus.reward_type = "FIXED";
    } else if (type === "per_unit") {
      newBonus.rules = [
        { source: "promo_new_players", amount: 50, reward_type: "FIXED" },
      ];
    }

    setFormula((prev) => {
      const newBonuses = [...prev.bonuses, newBonus];
      // Scroll to the new bonus after state update
      setTimeout(() => {
        const element = document.getElementById(
          `bonus-${newBonuses.length - 1}`,
        );
        if (element) {
          element.scrollIntoView({ behavior: "smooth", block: "center" });
          // Add highlight effect class temporarily if needed, or use CSS animation
        }
      }, 100);
      return { ...prev, bonuses: newBonuses };
    });
  };

  const removeBonus = (index: number) =>
    setFormula((prev) => ({
      ...prev,
      bonuses: prev.bonuses.filter((_, i) => i !== index),
    }));
  const updateBonus = (index: number, field: string, value: any) =>
    setFormula((prev) => ({
      ...prev,
      bonuses: prev.bonuses.map((b, i) =>
        i === index ? { ...b, [field]: value } : b,
      ),
    }));

  const updateBonusFields = (index: number, patch: Partial<Bonus>) =>
    setFormula((prev) => ({
      ...prev,
      bonuses: prev.bonuses.map((b, i) =>
        i === index ? { ...b, ...patch } : b,
      ),
    }));

  const toggleBonusPeriod = (
    index: number,
    targetMode: "daily" | "monthly",
  ) => {
    setFormula((prev) => ({
      ...prev,
      bonuses: prev.bonuses.map((b, i) =>
        i === index
          ? { ...b, mode: targetMode === "daily" ? "SHIFT" : "MONTH" }
          : b,
      ),
    }));
  };

  const isBonusActive = (type: string) => {
    return formula.bonuses.some((b) => b.type === type);
  };

  const normalizeBaseRateTiers = (input: any, fallbackRate: number) => {
    const period = (input as any)?.period || "SHIFT";
    const scope = (input as any)?.scope || "EMPLOYEE";
    const metric_key = (input as any)?.metric_key || "total_revenue";
    const tiersRaw = Array.isArray((input as any)?.tiers)
      ? (input as any).tiers
      : [];
    const tiers = tiersRaw
      .map((t: any) => ({
        id: t.id || generateId(),
        from: Number(t.from || 0),
        rate: Number(t.rate || 0),
      }))
      .sort((a: any, b: any) => (Number(a.from) || 0) - (Number(b.from) || 0));
    if (tiers.length === 0)
      tiers.push({
        id: generateId(),
        from: 0,
        rate: Number.isFinite(fallbackRate) ? fallbackRate : 0,
      });
    if ((Number(tiers[0].from) || 0) !== 0) tiers[0] = { ...tiers[0], from: 0 };
    return { metric_key, period, scope, tiers };
  };

  const toggleBaseRateTiers = (enabled: boolean) => {
    setFormula((prev) => {
      if (!enabled)
        return { ...prev, base: { ...prev.base, rate_tiers: undefined } };
      const baseRate = Number(prev.base.amount || 0);
      const normalized = normalizeBaseRateTiers(prev.base.rate_tiers, baseRate);
      return { ...prev, base: { ...prev.base, rate_tiers: normalized } };
    });
  };

  const addBaseRateTier = () => {
    setFormula((prev) => {
      const existing = prev.base.rate_tiers;
      const tiers = existing?.tiers?.length ? existing.tiers : [];
      const maxFrom = tiers.reduce(
        (acc, t) => Math.max(acc, Number(t.from) || 0),
        0,
      );
      return {
        ...prev,
        base: {
          ...prev.base,
          rate_tiers: {
            metric_key: existing?.metric_key || "total_revenue",
            period: (existing as any)?.period || "SHIFT",
            scope: (existing as any)?.scope || "EMPLOYEE",
            tiers: [
              ...tiers,
              {
                id: generateId(),
                from: maxFrom ? maxFrom + 5000 : 20000,
                rate: prev.base.amount || 0,
              },
            ],
          },
        },
      };
    });
  };

  const updateBaseRateTier = (
    id: string,
    patch: Partial<{ from: number; rate: number }>,
  ) => {
    setFormula((prev) => {
      const existing = prev.base.rate_tiers;
      if (!existing) return prev;
      const tiers = [...existing.tiers].map((t: any) => ({
        ...t,
        id: t.id || generateId(),
      }));
      const idx = tiers.findIndex((t: any) => String(t.id) === String(id));
      if (idx < 0) return prev;
      tiers[idx] = { ...tiers[idx], ...patch };
      tiers.sort(
        (a: any, b: any) => (Number(a.from) || 0) - (Number(b.from) || 0),
      );
      if (tiers.length && (Number(tiers[0].from) || 0) !== 0)
        tiers[0] = { ...tiers[0], from: 0 };
      return {
        ...prev,
        base: { ...prev.base, rate_tiers: { ...existing, tiers } },
      };
    });
  };

  const removeBaseRateTier = (id: string) => {
    setFormula((prev) => {
      const existing = prev.base.rate_tiers;
      if (!existing) return prev;
      const tiers = existing.tiers.filter(
        (t: any) => String(t.id || "") !== String(id),
      );
      return {
        ...prev,
        base: {
          ...prev.base,
          rate_tiers: tiers.length ? { ...existing, tiers } : undefined,
        },
      };
    });
  };

  const checklistTemplateLabel = (templateId: number) => {
    const template = checklistTemplates.find(
      (t) => Number(t.id) === Number(templateId),
    );
    return template?.name || `Шаблон #${templateId}`;
  };

  const dayOfWeekLabel = (v?: string) => {
    if (!v) return "";
    if (v === "MON") return "Пн";
    if (v === "TUE") return "Вт";
    if (v === "WED") return "Ср";
    if (v === "THU") return "Чт";
    if (v === "FRI") return "Пт";
    if (v === "SAT") return "Сб";
    if (v === "SUN") return "Вс";
    return v;
  };

  const shiftTypeLabel = (v?: string) => {
    if (!v) return "";
    if (v === "DAY") return "День";
    if (v === "NIGHT") return "Ночь";
    return v;
  };

  const formatRub = (value: any) => {
    const n = Number(value || 0);
    if (!Number.isFinite(n)) return "0";
    return Math.round(n).toLocaleString("ru-RU");
  };

  const metricOptionsForTiers = useMemo(() => {
    const base = [
      { key: "total_revenue", label: "Общая выручка" },
      { key: "revenue_cash", label: "Выручка (наличные)" },
      { key: "revenue_card", label: "Выручка (безнал)" },
    ];

    const existingKeys = new Set(base.map((b) => b.key));
    const extra = reportMetrics
      .filter((m) => !existingKeys.has(m.key))
      .map((m) => ({ key: m.key, label: m.label || m.key }));

    return [...base, ...extra];
  }, [reportMetrics]);

  const requiredMetricKeys = useMemo(() => {
    const keys = new Set<string>();

    if (formula.base.rate_tiers?.metric_key)
      keys.add(formula.base.rate_tiers.metric_key);
    formula.bonuses.forEach((b) => {
      if (
        b.type === "percent_revenue" ||
        b.type === "progressive_percent" ||
        b.type === "personal_overplan"
      ) {
        const sourceKey = b.source || "total";
        if (sourceKey === "total") keys.add("total_revenue");
        else if (sourceKey === "cash") keys.add("revenue_cash");
        else if (sourceKey === "card") keys.add("revenue_card");
        else keys.add(sourceKey);
      } else if (b.type === "maintenance_kpi") {
        keys.add("maintenance_raw_sum");
        keys.add("maintenance_tasks_completed");
        keys.add("maintenance_tasks_assigned");
      }
    });

    if (keys.size === 0) keys.add("total_revenue");

    return Array.from(keys);
  }, [formula]);

  const needsCashCardSplit = useMemo(() => {
    const tierKey = formula.base.rate_tiers?.metric_key;
    if (tierKey === "revenue_cash" || tierKey === "revenue_card") return true;
    return formula.bonuses.some(
      (b) =>
        (b.type === "percent_revenue" ||
          b.type === "progressive_percent" ||
          b.type === "personal_overplan") &&
        (b.source === "cash" ||
          b.source === "card" ||
          b.source === "revenue_cash" ||
          b.source === "revenue_card"),
    );
  }, [formula]);

  const hasPersonalOverplan = useMemo(() => {
    return formula.bonuses.some((b) => b.type === "personal_overplan");
  }, [formula.bonuses]);

  const personalOverplanPreview = useMemo(() => {
    if (!hasPersonalOverplan) return null;
    if (!previewResult?.breakdown) return null;

    const cfg = formula.bonuses.find((b) => b.type === "personal_overplan");
    if (!cfg) return null;

    const baseAmount = Number(previewResult.breakdown.base || 0);
    const cashRevenue = needsCashCardSplit
      ? Number(exampleRevenueCash || 0)
      : Number(exampleShiftRevenue || 0);
    const cardRevenue = needsCashCardSplit
      ? Number(exampleRevenueCard || 0)
      : 0;
    const totalRevenue = cashRevenue + cardRevenue;
    const metricValue =
      cfg.source === "total" || cfg.source === "total_revenue" || !cfg.source
        ? totalRevenue
        : cfg.source === "cash" || cfg.source === "revenue_cash"
          ? cashRevenue
          : cfg.source === "card" || cfg.source === "revenue_card"
            ? cardRevenue
            : Number(exampleMetricOverrides[cfg.source] || 0);

    const planPerShift =
      Number(cfg.plan_by_day_of_week?.[exampleDayOfWeek]?.[exampleShiftType]) ||
      Number(cfg.plan_per_shift || 0);

    const kpiPercent =
      planPerShift > 0 ? (metricValue / planPerShift) * 100 : 0;
    const overPercent = Math.max(0, kpiPercent - 100);

    const tiers = Array.isArray(cfg.tiers) ? cfg.tiers : [];
    const sorted = [...tiers].sort(
      (a, b) =>
        (Number(b.from_over_percent) || 0) - (Number(a.from_over_percent) || 0),
    );
    const tier = sorted.find(
      (t) => overPercent >= (Number(t.from_over_percent) || 0),
    );
    const bonusPercent = tier ? Number(tier.bonus_percent) || 0 : 0;
    const rewardBase = String((cfg as any).reward_base || "BASE").toUpperCase();
    const rewardBaseValue = rewardBase === "METRIC" ? metricValue : baseAmount;
    const amount = rewardBaseValue * (bonusPercent / 100);

    return {
      name: cfg.name || "Личный бонус",
      amount: parseFloat(amount.toFixed(2)),
      plan_per_shift: parseFloat((planPerShift || 0).toFixed(2)),
      kpi_percent: parseFloat(kpiPercent.toFixed(2)),
      over_percent: parseFloat(overPercent.toFixed(2)),
      bonus_percent: parseFloat(bonusPercent.toFixed(2)),
      metric_value: parseFloat(Number(metricValue || 0).toFixed(2)),
      base_amount: parseFloat(baseAmount.toFixed(2)),
      reward_base: rewardBase,
      reward_base_value: parseFloat(Number(rewardBaseValue || 0).toFixed(2)),
    };
  }, [
    hasPersonalOverplan,
    previewResult,
    formula.bonuses,
    needsCashCardSplit,
    exampleRevenueCash,
    exampleRevenueCard,
    exampleShiftRevenue,
    exampleMetricOverrides,
    exampleDayOfWeek,
    exampleShiftType,
  ]);

  const personalOverplanAdjustment = useMemo(() => {
    if (!hasPersonalOverplan) return null;
    if (!personalOverplanPreview) return null;
    if (!previewResult?.breakdown) return null;

    const bonuses = Array.isArray(previewResult.breakdown.bonuses)
      ? previewResult.breakdown.bonuses
      : [];
    const alreadyIncluded = bonuses.some(
      (b: any) =>
        b?.type === "PERSONAL_OVERPLAN" ||
        b?.name === personalOverplanPreview.name,
    );
    if (alreadyIncluded)
      return {
        total: 0,
        instant: 0,
        accrued: 0,
        virtual: 0,
        alreadyIncluded: true,
      };

    const cfg = formula.bonuses.find((b) => b.type === "personal_overplan");
    if (!cfg) return null;

    const amount = Number(personalOverplanPreview.amount || 0);
    const payoutType = (cfg as any).payout_type || "REAL_MONEY";
    const payoutTiming = (cfg as any).payout_timing || "MONTH";

    if (payoutType === "VIRTUAL_BALANCE") {
      return {
        total: 0,
        instant: 0,
        accrued: 0,
        virtual: amount,
        alreadyIncluded: false,
      };
    }

    if (payoutTiming === "SHIFT") {
      return {
        total: amount,
        instant: amount,
        accrued: 0,
        virtual: 0,
        alreadyIncluded: false,
      };
    }

    return {
      total: amount,
      instant: 0,
      accrued: amount,
      virtual: 0,
      alreadyIncluded: false,
    };
  }, [
    hasPersonalOverplan,
    personalOverplanPreview,
    previewResult,
    formula.bonuses,
  ]);

  const monthShiftBreakdown = useMemo(() => {
    if (!monthPreview) return null;

    const templateCount = Number(monthPreview?.templateCount || 0);
    const typicalBreakdown = monthPreview?.typical?.result?.breakdown;
    const special = Array.isArray(monthPreview?.special)
      ? monthPreview.special
      : [];

    const base =
      Number(typicalBreakdown?.base || 0) * templateCount +
      special.reduce(
        (acc: number, s: any) => acc + Number(s?.result?.breakdown?.base || 0),
        0,
      );

    const bonusMap = new Map<
      string,
      { name: string; type: string; amount: number; sample?: any }
    >();
    const addBonuses = (list: any[], multiplier: number) => {
      if (!Array.isArray(list)) return;
      list.forEach((b) => {
        const key = `${String(b?.type || "")}||${String(b?.name || "")}`;
        const prev = bonusMap.get(key);
        const amt = Number(b?.amount || 0) * multiplier;
        if (prev) bonusMap.set(key, { ...prev, amount: prev.amount + amt });
        else
          bonusMap.set(key, {
            name: String(b?.name || ""),
            type: String(b?.type || ""),
            amount: amt,
            sample: b,
          });
      });
    };
    addBonuses(typicalBreakdown?.bonuses, templateCount);
    special.forEach((s: any) => addBonuses(s?.result?.breakdown?.bonuses, 1));

    const deductionMap = new Map<string, { name: string; amount: number }>();
    const addDeductions = (list: any[], multiplier: number) => {
      if (!Array.isArray(list)) return;
      list.forEach((d) => {
        const key = String(d?.name || "");
        const prev = deductionMap.get(key);
        const amt = Number(d?.amount || 0) * multiplier;
        if (prev) deductionMap.set(key, { ...prev, amount: prev.amount + amt });
        else deductionMap.set(key, { name: key, amount: amt });
      });
    };
    addDeductions(typicalBreakdown?.deductions, templateCount);
    special.forEach((s: any) =>
      addDeductions(s?.result?.breakdown?.deductions, 1),
    );

    return {
      base: Math.round(base),
      bonuses: Array.from(bonusMap.values())
        .map((v) => ({ ...v, amount: Math.round(v.amount) }))
        .filter((v) => v.amount !== 0),
      deductions: Array.from(deductionMap.values())
        .map((v) => ({ ...v, amount: Math.round(v.amount) }))
        .filter((v) => v.amount !== 0),
    };
  }, [monthPreview]);

  const monthlyBonuses = useMemo(() => {
    return formula.bonuses.filter((b) => {
      if (b.type === "maintenance_kpi") return b.calculation_mode === "MONTHLY";
      return b.mode === "MONTH";
    });
  }, [formula.bonuses]);

  const shiftChecklistTemplateIds = useMemo(() => {
    return Array.from(
      new Set(
        formula.bonuses
          .filter((b) => b.type === "checklist" && b.mode !== "MONTH")
          .map((b) => Number(b.checklist_template_id))
          .filter(Boolean),
      ),
    );
  }, [formula.bonuses]);

  const monthlyMetricKeys = useMemo(() => {
    const keys = new Set<string>();
    monthlyBonuses.forEach((b) => {
      if (b.type === "progressive_percent" || b.type === "percent_revenue") {
        const sourceKey = b.source || "total";
        if (sourceKey === "total") keys.add("total_revenue");
        else if (sourceKey === "cash") keys.add("revenue_cash");
        else if (sourceKey === "card") keys.add("revenue_card");
        else keys.add(sourceKey);
      } else if (b.type === "maintenance_kpi") {
        keys.add("maintenance_raw_sum");
        keys.add("maintenance_tasks_completed");
        keys.add("maintenance_tasks_assigned");
      }
    });
    return Array.from(keys);
  }, [monthlyBonuses]);

  const hasMaintenanceKpi = useMemo(() => {
    return formula.bonuses.some((b) => b.type === "maintenance_kpi");
  }, [formula]);

  const exampleReportMetricsForPreview = useMemo(() => {
    const revenueCash = needsCashCardSplit
      ? Number(exampleRevenueCash || 0)
      : Number(exampleShiftRevenue || 0);
    const revenueCard = needsCashCardSplit
      ? Number(exampleRevenueCard || 0)
      : 0;
    const totalRevenue = revenueCash + revenueCard;

    const metrics: Record<string, number> = {
      total_revenue: totalRevenue,
      revenue_cash: revenueCash,
      revenue_card: revenueCard,
      ...Object.fromEntries(
        Object.entries(exampleMetricOverrides).map(([k, v]) => [
          k,
          Number(v || 0),
        ]),
      ),
    };

    if (hasMaintenanceKpi) {
      const tasksByType = exampleMaintenanceTasksByType || {};
      const maintenanceKpiBonus = formula.bonuses.find(
        (b) => b.type === "maintenance_kpi",
      );
      const perTypeRewards =
        maintenanceKpiBonus?.per_equipment_type_rewards || [];
      const defaultAmount = Number(maintenanceKpiBonus?.amount) || 0;

      let calculatedRawSum = 0;
      const usedTypes = new Set(Object.keys(tasksByType));

      for (const [typeCode, taskCount] of Object.entries(tasksByType)) {
        if (taskCount > 0) {
          const reward = perTypeRewards.find(
            (r: any) => r.equipment_type_code === typeCode,
          );
          const amount = reward ? Number(reward.amount) : defaultAmount;
          calculatedRawSum += taskCount * amount;
          usedTypes.add(typeCode);
        }
      }

      const totalTasks = Number(exampleMaintenanceTasksCompleted || 0);
      const unaccountedTasks =
        totalTasks - Object.values(tasksByType).reduce((a, b) => a + b, 0);
      if (unaccountedTasks > 0) {
        calculatedRawSum += unaccountedTasks * defaultAmount;
      }

      metrics.maintenance_raw_sum = calculatedRawSum;
      metrics.maintenance_tasks_completed = totalTasks;
      metrics.maintenance_tasks_assigned = Number(
        exampleMaintenanceTasksAssigned || 0,
      );
      metrics.maintenance_overdue_penalty_applied = Number(
        exampleMaintenancePenalty || 0,
      );
    }

    return metrics;
  }, [
    needsCashCardSplit,
    exampleRevenueCash,
    exampleRevenueCard,
    exampleShiftRevenue,
    exampleMetricOverrides,
    hasMaintenanceKpi,
    exampleMaintenanceRawSum,
    exampleMaintenanceTasksCompleted,
    exampleMaintenanceTasksAssigned,
    exampleMaintenancePenalty,
    exampleMaintenanceTasksByType,
    formula,
  ]);

  const describeMetric = (key?: string, value?: number) => {
    if (!key) return "";
    const metricLabel =
      key === "total_revenue"
        ? "выручки смены"
        : key === "revenue_cash"
          ? "выручки (наличные)"
          : key === "revenue_card"
            ? "выручки (безнал)"
            : reportMetrics.find((m) => m.key === key)?.label || key;
    if (value === undefined || value === null || Number.isNaN(Number(value)))
      return metricLabel;
    const v = Number(value);
    return `${metricLabel} (${v.toLocaleString("ru-RU")} ₽)`;
  };

  const baseTierExplanation = useMemo(() => {
    if (formula.base.type !== "hourly") return null;
    const tiers = formula.base.rate_tiers?.tiers;
    if (!tiers || tiers.length === 0) return null;

    const metricKey = formula.base.rate_tiers?.metric_key || "total_revenue";
    const metricValue = Number(exampleReportMetricsForPreview[metricKey] || 0);
    const sorted = [...tiers].sort(
      (a, b) => (Number(b.from) || 0) - (Number(a.from) || 0),
    );
    const tier = sorted.find((t) => metricValue >= (Number(t.from) || 0));
    if (!tier) {
      const minFrom = Math.min(...tiers.map((t) => Number(t.from) || 0));
      return `${describeMetric(metricKey, metricValue)} ниже первого порога ${minFrom.toLocaleString("ru-RU")} ₽`;
    }
    return `${describeMetric(metricKey, metricValue)} ≥ ${Number(tier.from || 0).toLocaleString("ru-RU")} ₽ → ставка ${Number(tier.rate || 0).toLocaleString("ru-RU")} ₽/ч`;
  }, [formula.base, exampleReportMetricsForPreview, describeMetric]);

  const exampleMonthMetrics = useMemo(() => {
    const metrics: Record<string, number> = {
      ...Object.fromEntries(
        Object.entries(exampleMonthMetricOverrides).map(([k, v]) => [
          k,
          Number(v || 0),
        ]),
      ),
    };

    if (
      monthlyMetricKeys.includes("total_revenue") &&
      metrics.total_revenue === undefined
    )
      metrics.total_revenue = 0;
    if (
      monthlyMetricKeys.includes("revenue_cash") &&
      metrics.revenue_cash === undefined
    )
      metrics.revenue_cash = 0;
    if (
      monthlyMetricKeys.includes("revenue_card") &&
      metrics.revenue_card === undefined
    )
      metrics.revenue_card = 0;

    if (monthlyMetricKeys.includes("maintenance_tasks_completed"))
      metrics.maintenance_tasks_completed = Number(
        exampleMaintenanceTasksCompleted || 0,
      );
    if (monthlyMetricKeys.includes("maintenance_tasks_assigned"))
      metrics.maintenance_tasks_assigned = Number(
        exampleMaintenanceTasksAssigned || 0,
      );

    if (monthlyMetricKeys.includes("maintenance_raw_sum")) {
      const tasksByType = exampleMaintenanceTasksByType || {};
      const maintenanceKpiBonus = monthlyBonuses.find(
        (b) => b.type === "maintenance_kpi",
      );
      const perTypeRewards =
        maintenanceKpiBonus?.per_equipment_type_rewards || [];
      const defaultAmount = Number(maintenanceKpiBonus?.amount) || 0;

      let calculatedRawSum = 0;
      for (const [typeCode, taskCount] of Object.entries(tasksByType)) {
        if (taskCount > 0) {
          const reward = perTypeRewards.find(
            (r: any) => r.equipment_type_code === typeCode,
          );
          const amount = reward ? Number(reward.amount) : defaultAmount;
          calculatedRawSum += taskCount * amount;
        }
      }

      const totalTasks = Number(exampleMaintenanceTasksCompleted || 0);
      const accountedTasks = Object.values(tasksByType).reduce(
        (a, b) => a + b,
        0,
      );
      const unaccountedTasks = Math.max(0, totalTasks - accountedTasks);
      if (unaccountedTasks > 0) {
        calculatedRawSum += unaccountedTasks * defaultAmount;
      }

      metrics.maintenance_raw_sum = calculatedRawSum;
    }

    return metrics;
  }, [
    exampleMonthMetricOverrides,
    monthlyMetricKeys,
    exampleMaintenanceTasksCompleted,
    exampleMaintenanceTasksAssigned,
    exampleMaintenanceTasksByType,
    monthlyBonuses,
  ]);

  const monthlyKpiPreview = useMemo(() => {
    if (!monthlyBonuses.length)
      return { totalReal: 0, totalVirtual: 0, items: [] as any[] };

    const shiftsWorked = Math.max(0, Number(exampleMonthShiftsWorked || 0));
    const standard = Math.max(1, Number(standardMonthlyShifts || 15));
    const scale = shiftsWorked > 0 ? shiftsWorked / standard : 1;

    let totalReal = 0;
    let totalVirtual = 0;
    const items: any[] = [];

    const getMonthlyMetricValue = (sourceKey?: string) => {
      const s = sourceKey || "total";
      if (s === "total") return Number(exampleMonthMetrics.total_revenue || 0);
      if (s === "cash") return Number(exampleMonthMetrics.revenue_cash || 0);
      if (s === "card") return Number(exampleMonthMetrics.revenue_card || 0);
      return Number(exampleMonthMetrics[s] || 0);
    };

    for (const bonus of monthlyBonuses) {
      const name = bonus.name || bonus.type;
      const payoutType = (bonus as any).payout_type || "REAL_MONEY";
      let amount = 0;
      let logic = "";

      if (bonus.type === "progressive_percent") {
        const metricValue = getMonthlyMetricValue(bonus.source);
        const thresholds = (bonus as any).thresholds || [];
        const rewardType = (bonus as any).reward_type || "PERCENT";

        if (thresholds.length) {
          const scaledThresholds = thresholds.map((t: any) => ({
            ...t,
            effective_from: (Number(t.from) || 0) * scale,
          }));
          const sorted = [...scaledThresholds].sort(
            (a, b) =>
              (Number(b.effective_from) || 0) - (Number(a.effective_from) || 0),
          );
          const hit = sorted.find(
            (t) => metricValue >= (Number(t.effective_from) || 0),
          );

          if (!hit) {
            const minFrom = Math.min(
              ...scaledThresholds.map(
                (t: any) => Number(t.effective_from) || 0,
              ),
            );
            logic = `${describeMetric((bonus.source as any) === "cash" ? "revenue_cash" : (bonus.source as any) === "card" ? "revenue_card" : bonus.source ? String(bonus.source) : "total_revenue", metricValue)} ниже порога ${minFrom.toLocaleString("ru-RU")} ₽ (масштаб ×${scale.toFixed(2)})`;
          } else if (rewardType === "FIXED") {
            amount = Number(hit.amount || 0);
            logic = `Порог ${Number(hit.effective_from || 0).toLocaleString("ru-RU")} ₽ (масштаб ×${scale.toFixed(2)}), фикс ${amount.toLocaleString("ru-RU")} ₽`;
          } else {
            const perc = Number(hit.percent || 0);
            amount = metricValue * (perc / 100);
            logic = `Порог ${Number(hit.effective_from || 0).toLocaleString("ru-RU")} ₽ (масштаб ×${scale.toFixed(2)}), ${perc.toFixed(1).replace(/\\.0$/, "")}% от ${metricValue.toLocaleString("ru-RU")} ₽`;
          }
        } else {
          logic = "Нет порогов";
        }
      } else if (bonus.type === "percent_revenue") {
        const metricValue = getMonthlyMetricValue(bonus.source);
        const percent = Number(bonus.percent || 0);
        amount = metricValue * (percent / 100);
        logic = `${percent.toFixed(1).replace(/\\.0$/, "")}% от ${metricValue.toLocaleString("ru-RU")} ₽`;
      } else if (bonus.type === "checklist") {
        const templateId = Number(bonus.checklist_template_id);
        const score = Number(
          exampleMonthChecklistScores[String(templateId)] ?? 100,
        );
        if (
          (bonus as any).checklist_thresholds &&
          Array.isArray((bonus as any).checklist_thresholds) &&
          (bonus as any).checklist_thresholds.length > 0
        ) {
          const sorted = [...(bonus as any).checklist_thresholds].sort(
            (a: any, b: any) =>
              (Number(b.min_score) || 0) - (Number(a.min_score) || 0),
          );
          const hit = sorted.find(
            (t: any) => score >= (Number(t.min_score) || 0),
          );
          if (hit) {
            amount = Number(hit.amount || 0);
            logic = `Оценка ${score.toFixed(0)}%, уровень ≥ ${Number(hit.min_score || 0)}%`;
          } else {
            const need = Math.max(
              ...(bonus as any).checklist_thresholds.map(
                (t: any) => Number(t.min_score) || 0,
              ),
            );
            logic = `Оценка ${score.toFixed(0)}% ниже порога ${need}%`;
          }
        } else {
          const minScore = Number(bonus.min_score || 0);
          if (score >= minScore) {
            amount = Number(bonus.amount || 0);
            logic = `Оценка ${score.toFixed(0)}% ≥ ${minScore}%`;
          } else {
            logic = `Оценка ${score.toFixed(0)}% ниже ${minScore}%`;
          }
        }
      } else if (bonus.type === "maintenance_kpi") {
        const completed = Number(
          exampleMonthMetrics.maintenance_tasks_completed || 0,
        );
        const assigned = Number(
          exampleMonthMetrics.maintenance_tasks_assigned || 0,
        );
        const rawSum = Number(exampleMonthMetrics.maintenance_raw_sum || 0);
        let efficiency = 100;
        if (assigned > 0) efficiency = (completed / assigned) * 100;

        const thresholds = (bonus as any).efficiency_thresholds || [];
        if (thresholds.length) {
          const sorted = [...thresholds].sort(
            (a: any, b: any) =>
              (Number(b.from_percent) || 0) - (Number(a.from_percent) || 0),
          );
          const hit = sorted.find(
            (t: any) => efficiency >= (Number(t.from_percent) || 0),
          );
          if (hit) {
            if (hit.amount !== undefined && hit.amount !== null) {
              amount = Number(hit.amount || 0);
              logic = `Эффективность ${efficiency.toFixed(0)}% ≥ ${Number(hit.from_percent || 0)}% → ${amount.toLocaleString("ru-RU")} ₽`;
            } else if (
              hit.multiplier !== undefined &&
              hit.multiplier !== null
            ) {
              const mult = Number(hit.multiplier || 1);
              amount = rawSum * mult;
              logic = `Сумма ${rawSum.toLocaleString("ru-RU")} ₽ × ${mult.toFixed(2)} (эффективность ${efficiency.toFixed(0)}%)`;
            } else {
              logic = `Эффективность ${efficiency.toFixed(0)}%`;
            }
          } else {
            const minFrom = Math.min(
              ...thresholds.map((t: any) => Number(t.from_percent) || 0),
            );
            logic = `Эффективность ${efficiency.toFixed(0)}% ниже ${minFrom}%`;
          }
        } else {
          logic = `Эффективность ${efficiency.toFixed(0)}%`;
        }
      }

      if (amount > 0) {
        if (payoutType === "VIRTUAL_BALANCE") totalVirtual += amount;
        else totalReal += amount;
      }

      items.push({
        name,
        payoutType,
        amount: parseFloat(amount.toFixed(2)),
        logic,
        isActive: amount > 0,
      });
    }

    return {
      totalReal: parseFloat(totalReal.toFixed(2)),
      totalVirtual: parseFloat(totalVirtual.toFixed(2)),
      scale: parseFloat(scale.toFixed(4)),
      shiftsWorked,
      standard,
      items,
    };
  }, [
    monthlyBonuses,
    exampleMonthShiftsWorked,
    standardMonthlyShifts,
    exampleMonthMetrics,
    exampleMonthChecklistScores,
    describeMetric,
  ]);

  const kpiNotAppliedNotes = useMemo(() => {
    const appliedNames = new Set<string>(
      Array.isArray(previewResult?.breakdown?.bonuses)
        ? previewResult.breakdown.bonuses.map((b: any) => String(b.name))
        : [],
    );

    const notes: { name: string; reason: string }[] = [];

    for (const bonus of formula.bonuses) {
      const name = bonus.name || bonus.type;
      if (appliedNames.has(String(name))) continue;

      if (bonus.type === "fixed") {
        if (Number(bonus.amount || 0) <= 0)
          notes.push({ name, reason: "Сумма 0 ₽" });
        continue;
      }

      if (bonus.type === "percent_revenue") {
        const sourceKey = bonus.source || "total";
        const metricKey =
          sourceKey === "total"
            ? "total_revenue"
            : sourceKey === "cash"
              ? "revenue_cash"
              : sourceKey === "card"
                ? "revenue_card"
                : sourceKey;
        const metricValue = Number(
          exampleReportMetricsForPreview[metricKey] || 0,
        );
        const isNight = exampleShiftType === "NIGHT";
        if (bonus.use_thresholds) {
          const thresholds = bonus.split_by_shift_type
            ? isNight
              ? bonus.night_thresholds || bonus.thresholds || []
              : bonus.day_thresholds || bonus.thresholds || []
            : bonus.thresholds || [];
          if (!thresholds.length) {
            notes.push({ name, reason: "Нет ступеней" });
          } else {
            const minFrom = Math.min(
              ...thresholds.map((t) => Number(t.from) || 0),
            );
            if (metricValue < minFrom) {
              notes.push({
                name,
                reason: `${describeMetric(metricKey, metricValue)} ниже порога ${minFrom.toLocaleString("ru-RU")} ₽`,
              });
            }
          }
          continue;
        }
        const percent = bonus.split_by_shift_type
          ? Number(
              isNight
                ? (bonus.night_percent ?? bonus.percent)
                : (bonus.day_percent ?? bonus.percent),
            ) || 0
          : Number(bonus.percent || 0);
        if (metricValue <= 0)
          notes.push({
            name,
            reason: `${describeMetric(metricKey, metricValue)} = 0`,
          });
        else if (percent <= 0) notes.push({ name, reason: "Процент 0%" });
        continue;
      }

      if (bonus.type === "progressive_percent") {
        if (bonus.mode === "MONTH") {
          notes.push({ name, reason: "Месячный KPI — не начисляется в смене" });
          continue;
        }
        const sourceKey = bonus.source || "total";
        const metricKey =
          sourceKey === "total"
            ? "total_revenue"
            : sourceKey === "cash"
              ? "revenue_cash"
              : sourceKey === "card"
                ? "revenue_card"
                : sourceKey;
        const metricValue = Number(
          exampleReportMetricsForPreview[metricKey] || 0,
        );
        const isNight = exampleShiftType === "NIGHT";
        const thresholds = bonus.split_by_shift_type
          ? isNight
            ? bonus.night_thresholds || bonus.thresholds || []
            : bonus.day_thresholds || bonus.thresholds || []
          : bonus.thresholds || [];
        if (!thresholds.length) {
          notes.push({ name, reason: "Нет порогов" });
          continue;
        }
        const minFrom = Math.min(...thresholds.map((t) => Number(t.from) || 0));
        if (metricValue < minFrom) {
          notes.push({
            name,
            reason: `${describeMetric(metricKey, metricValue)} ниже порога ${minFrom.toLocaleString("ru-RU")} ₽`,
          });
        }
        continue;
      }

      if (bonus.type === "checklist") {
        if (bonus.mode === "MONTH") {
          notes.push({ name, reason: "Месячный KPI — не начисляется в смене" });
          continue;
        }
        const templateId = Number(bonus.checklist_template_id);
        const score = Number(exampleChecklistScores[String(templateId)] ?? 100);
        if (
          Array.isArray(bonus.checklist_thresholds) &&
          bonus.checklist_thresholds.length > 0
        ) {
          const sorted = [...bonus.checklist_thresholds].sort(
            (a, b) => (Number(b.min_score) || 0) - (Number(a.min_score) || 0),
          );
          const hit = sorted.find((t) => score >= (Number(t.min_score) || 0));
          if (!hit) {
            const maxNeed = Math.max(
              ...bonus.checklist_thresholds.map(
                (t) => Number(t.min_score) || 0,
              ),
            );
            notes.push({
              name,
              reason: `Оценка ${score.toFixed(0)}% ниже порога ${maxNeed}%`,
            });
          }
          continue;
        }
        const minScore = Number(bonus.min_score || 0);
        if (score < minScore)
          notes.push({
            name,
            reason: `Оценка ${score.toFixed(0)}% ниже порога ${minScore}%`,
          });
        continue;
      }

      if (bonus.type === "maintenance_kpi") {
        const isMonthlyTiers =
          bonus.reward_type === "FIXED" || bonus.calculation_mode === "MONTHLY";
        if (isMonthlyTiers) {
          notes.push({ name, reason: "Месячный KPI — не начисляется в смене" });
          continue;
        }
        const raw = Number(
          exampleReportMetricsForPreview.maintenance_raw_sum || 0,
        );
        if (raw <= 0) notes.push({ name, reason: "Сумма по задачам 0 ₽" });
        continue;
      }
    }

    return notes;
  }, [
    formula.bonuses,
    previewResult,
    exampleReportMetricsForPreview,
    exampleChecklistScores,
    describeMetric,
  ]);

  const explainBonusLine = (b: any): string | null => {
    const cfg = formula.bonuses.find((x) => (x.name || x.type) === b.name);
    const metricKey: string | undefined = b.source_key;
    const metricValue: number | undefined =
      typeof b.source_value === "number" ? b.source_value : undefined;

    if (b.type === "CHECKLIST_BONUS") {
      const score = metricValue ?? 0;
      if (
        cfg &&
        Array.isArray(cfg.checklist_thresholds) &&
        cfg.checklist_thresholds.length > 0
      ) {
        const sorted = [...cfg.checklist_thresholds].sort(
          (a, c) => (Number(c.min_score) || 0) - (Number(a.min_score) || 0),
        );
        const level = sorted.find((t) => score >= (Number(t.min_score) || 0));
        if (level) {
          return `Оценка ${score.toFixed(0)}%, сработал уровень ≥ ${level.min_score}%`;
        }
      }
      if (cfg && cfg.min_score) {
        return `Оценка ${score.toFixed(0)}%, порог ${cfg.min_score}%`;
      }
      return `Оценка по чек-листу ${score.toFixed(0)}%`;
    }

    if (b.type === "MAINTENANCE_KPI") {
      const raw = metricValue ?? 0;
      if (b.multiplier && Number(b.multiplier) !== 1) {
        return `Сумма по задачам ${raw.toFixed(2)} ₽ × множитель эффективности ${Number(b.multiplier).toFixed(2)}`;
      }
      return `Сумма по задачам ${raw.toFixed(2)} ₽`;
    }

    if (!cfg) {
      if (metricKey && metricValue !== undefined)
        return describeMetric(metricKey, metricValue);
      return null;
    }

    if (cfg.type === "percent_revenue") {
      const isNight = exampleShiftType === "NIGHT";
      const shiftTag = cfg.split_by_shift_type
        ? isNight
          ? "Ночь: "
          : "День: "
        : "";
      if (cfg.use_thresholds) {
        const thresholds = cfg.split_by_shift_type
          ? isNight
            ? cfg.night_thresholds || cfg.thresholds || []
            : cfg.day_thresholds || cfg.thresholds || []
          : cfg.thresholds || [];
        if (!thresholds.length || metricValue === undefined) {
          return `${shiftTag}Ступенчатый % от ${describeMetric(metricKey)}`;
        }
        const sorted = [...thresholds].sort(
          (a, c) => (Number(c.from) || 0) - (Number(a.from) || 0),
        );
        const hit = sorted.find((t) => metricValue >= (Number(t.from) || 0));
        if (!hit) {
          const minFrom = Math.min(...thresholds.map((t) => Number(t.from) || 0));
          return `${shiftTag}Ниже порога ${minFrom.toLocaleString("ru-RU")} ₽`;
        }
        const perc = Number(hit.percent || 0);
        return `${shiftTag}Порог от ${Number(hit.from || 0).toLocaleString("ru-RU")} ₽, ${perc.toFixed(1).replace(/\.0$/, "")}% от ${describeMetric(metricKey, metricValue)}`;
      }
      const percent = cfg.split_by_shift_type
        ? Number(
            isNight
              ? (cfg.night_percent ?? cfg.percent)
              : (cfg.day_percent ?? cfg.percent),
          ) || 0
        : Number(cfg.percent || 0);
      return `${shiftTag}${percent.toFixed(1).replace(/\.0$/, "")}% от ${describeMetric(metricKey, metricValue)}`;
    }

    if (cfg.type === "progressive_percent") {
      const isNight = exampleShiftType === "NIGHT";
      const shiftTag = cfg.split_by_shift_type
        ? isNight
          ? "Ночь: "
          : "День: "
        : "";
      const thresholds = cfg.split_by_shift_type
        ? isNight
          ? cfg.night_thresholds || cfg.thresholds || []
          : cfg.day_thresholds || cfg.thresholds || []
        : cfg.thresholds || [];
      if (!thresholds.length || metricValue === undefined) {
        return `${shiftTag}Ступенчатый бонус от ${describeMetric(metricKey)}`;
      }
      const sorted = [...thresholds].sort(
        (a, c) => (Number(c.from) || 0) - (Number(a.from) || 0),
      );
      const hit = sorted.find((t) => metricValue >= (Number(t.from) || 0));
      if (!hit) {
        const minFrom = Math.min(...thresholds.map((t) => Number(t.from) || 0));
        return `${shiftTag}Текущая метрика ниже первого порога ${minFrom.toLocaleString("ru-RU")} ₽`;
      }
      const rt = cfg.reward_type || "PERCENT";
      if (rt === "FIXED") {
        const amt = Number(hit.amount || 0);
        return `${shiftTag}Порог от ${Number(hit.from || 0).toLocaleString("ru-RU")} ₽, фиксированный бонус ${amt.toLocaleString("ru-RU")} ₽`;
      }
      const perc = Number(hit.percent || cfg.percent || 0);
      return `${shiftTag}Порог от ${Number(hit.from || 0).toLocaleString("ru-RU")} ₽, ${perc.toFixed(1).replace(/\.0$/, "")}% от ${describeMetric(metricKey, metricValue)}`;
    }

    if (cfg.type === "personal_overplan") {
      const planPerShift = Number(b.plan_per_shift || 0);
      const kpiPercent = Number(b.kpi_percent || 0);
      const overPercent = Number(b.over_percent || 0);
      const bonusPercent = Number(b.bonus_percent || 0);
      const baseAmountLocal = Number(b.base_amount || 0);
      const fact = metricValue ?? 0;
      const dayOfWeek = b.day_of_week ? String(b.day_of_week) : "";
      const shiftType = b.shift_type ? String(b.shift_type) : "";
      const prefix =
        dayOfWeek || shiftType
          ? `${dayOfWeekLabel(dayOfWeek)}${dayOfWeek && shiftType ? " / " : ""}${shiftTypeLabel(shiftType)}: `
          : "";

      return `${prefix}факт ${fact.toLocaleString("ru-RU")} ₽ / план ${planPerShift.toLocaleString("ru-RU")} ₽ (${kpiPercent.toFixed(0)}%) → +${overPercent.toFixed(0)}% → ${bonusPercent.toFixed(0)}% от базы ${baseAmountLocal.toLocaleString("ru-RU")} ₽`;
    }

    if (cfg.type === "fixed") {
      const amt = Number(cfg.amount || b.amount || 0);
      return `Фиксированный бонус ${amt.toLocaleString("ru-RU")} ₽`;
    }

    if (metricKey && metricValue !== undefined) {
      return describeMetric(metricKey, metricValue);
    }
    return null;
  };

  const effectiveHourlyRateForExample = useMemo(() => {
    if (formula.base.type !== "hourly") return null;
    const baseRate = Number(formula.base.amount || 0);
    const tiers = formula.base.rate_tiers?.tiers;
    if (!tiers || tiers.length === 0) return baseRate;

    const metricKey = formula.base.rate_tiers?.metric_key || "total_revenue";
    const cashValue = needsCashCardSplit
      ? Number(exampleRevenueCash || 0)
      : Number(exampleShiftRevenue || 0);
    const cardValue = needsCashCardSplit ? Number(exampleRevenueCard || 0) : 0;
    const totalRevenue = cashValue + cardValue;
    const metricValue =
      metricKey === "revenue_cash"
        ? cashValue
        : metricKey === "revenue_card"
          ? cardValue
          : metricKey === "total_revenue"
            ? totalRevenue
            : Number(exampleMetricOverrides[metricKey] || 0);

    const sorted = [...tiers].sort(
      (a, b) => (Number(b.from) || 0) - (Number(a.from) || 0),
    );
    const tier = sorted.find((t) => metricValue >= (Number(t.from) || 0));
    if (!tier) return baseRate;
    const r = Number(tier.rate);
    return Number.isFinite(r) ? r : baseRate;
  }, [
    formula.base,
    exampleRevenueCash,
    exampleRevenueCard,
    exampleShiftRevenue,
    exampleMetricOverrides,
    needsCashCardSplit,
  ]);

  const handleCalculatePreview = async () => {
    setIsPreviewLoading(true);
    try {
      const revenueCash = needsCashCardSplit
        ? Number(exampleRevenueCash || 0)
        : Number(exampleShiftRevenue || 0);
      const revenueCard = needsCashCardSplit
        ? Number(exampleRevenueCard || 0)
        : 0;
      const totalRevenue = revenueCash + revenueCard;

      const reportMetricsPayload: Record<string, number> = {
        ...exampleReportMetricsForPreview,
        total_revenue: totalRevenue,
        revenue_cash: revenueCash,
        revenue_card: revenueCard,
      };
      const baseRateTiers = (formula.base as any)?.rate_tiers;
      if (
        baseRateTiers &&
        ((baseRateTiers as any).period || "SHIFT") === "MONTH"
      ) {
        const metricKey = String(baseRateTiers.metric_key || "total_revenue");
        const monthValue =
          metricKey === "total_revenue"
            ? Number(exampleMonthMetrics.total_revenue || 0)
            : metricKey === "revenue_cash"
              ? Number(exampleMonthMetrics.revenue_cash || 0)
              : metricKey === "revenue_card"
                ? Number(exampleMonthMetrics.revenue_card || 0)
                : Number((exampleMonthMetrics as any)[metricKey] || 0);
        reportMetricsPayload[`month_employee_${metricKey}`] = monthValue;
        reportMetricsPayload[`month_club_${metricKey}`] = monthValue;
      }

      const checklistBonuses = formula.bonuses.filter(
        (b) => b.type === "checklist" && b.mode !== "MONTH",
      );
      const checklistTemplateIds = Array.from(
        new Set(
          checklistBonuses
            .map((b) => Number(b.checklist_template_id))
            .filter(Boolean),
        ),
      );
      const hasAllChecklistsBonus = checklistBonuses.some(
        (b) => !b.checklist_template_id,
      );

      const evaluations = [
        ...checklistTemplateIds.map((templateId) => ({
          template_id: templateId,
          score_percent: Number(
            exampleChecklistScores[String(templateId)] ?? 100,
          ),
        })),
        ...(hasAllChecklistsBonus
          ? [
              {
                template_id: 0,
                score_percent: Number(exampleChecklistScores["all"] ?? 100),
              },
            ]
          : []),
      ];

      const schemePayload = {
        base: formula.base,
        bonuses: formula.bonuses,
        period_bonuses: [],
        standard_monthly_shifts: standardMonthlyShifts,
      };

      const shiftPayload = {
        id: "example",
        shift_type: exampleShiftType,
        day_of_week: exampleDayOfWeek,
        total_hours: Number(exampleHours || 0),
        bar_purchases: Number(exampleBarPurchases || 0),
        evaluations,
      };

      const res = await fetch(`/api/clubs/${clubId}/salary-schemes/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheme: schemePayload,
          shift: shiftPayload,
          reportMetrics: reportMetricsPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Ошибка расчёта");

      setPreviewResult(data);
    } catch (e: any) {
      alert(e?.message || "Ошибка расчёта");
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const addMonthSpecialShift = () => {
    setMonthSpecialShifts((prev) => {
      const id = generateId();
      return [
        ...prev,
        {
          id,
          shift_type: exampleShiftType,
          day_of_week: exampleDayOfWeek,
          hours: Number(exampleHours || 0),
          revenue: Number(exampleShiftRevenue || 0),
          revenue_cash: Number(exampleRevenueCash || 0),
          revenue_card: Number(exampleRevenueCard || 0),
          bar_purchases: Number(exampleBarPurchases || 0),
          checklistScores: { ...exampleChecklistScores },
        },
      ];
    });
  };

  const removeMonthSpecialShift = (id: string) => {
    setMonthSpecialShifts((prev) => prev.filter((s) => s.id !== id));
  };

  const updateMonthSpecialShift = (
    id: string,
    patch: Partial<{
      shift_type: "DAY" | "NIGHT";
      day_of_week: "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
      hours: number;
      revenue: number;
      revenue_cash: number;
      revenue_card: number;
      bar_purchases: number;
    }>,
  ) => {
    setMonthSpecialShifts((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    );
  };

  const updateMonthSpecialShiftChecklistScore = (
    id: string,
    templateId: number,
    score: number,
  ) => {
    setMonthSpecialShifts((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const next = { ...(s.checklistScores || {}) };
        next[String(templateId)] = score;
        return { ...s, checklistScores: next };
      }),
    );
  };

  const handleCalculateMonthPreview = async () => {
    setIsPreviewLoading(true);
    try {
      const schemePayload = {
        base: formula.base,
        bonuses: formula.bonuses.filter(
          (b) =>
            b.mode !== "MONTH" &&
            !(b.type === "maintenance_kpi" && b.calculation_mode === "MONTHLY"),
        ),
        period_bonuses: [],
        standard_monthly_shifts: standardMonthlyShifts,
      };

      const templateCount = Math.max(
        0,
        Number(exampleMonthShiftsWorked || 0) - monthSpecialShifts.length,
      );

      const baseRateTiers = (formula.base as any)?.rate_tiers;
      const tierMetricKey =
        baseRateTiers && ((baseRateTiers as any).period || "SHIFT") === "MONTH"
          ? String(baseRateTiers.metric_key || "total_revenue")
          : null;

      const computeMonthMetricFromShifts = (key: string) => {
        const typicalRevenueCash = needsCashCardSplit
          ? Number(exampleRevenueCash || 0)
          : Number(exampleShiftRevenue || 0);
        const typicalRevenueCard = needsCashCardSplit
          ? Number(exampleRevenueCard || 0)
          : 0;
        const typicalTotal = typicalRevenueCash + typicalRevenueCard;

        const sumTypical =
          key === "revenue_cash"
            ? typicalRevenueCash * templateCount
            : key === "revenue_card"
              ? typicalRevenueCard * templateCount
              : typicalTotal * templateCount;

        const sumSpecial = monthSpecialShifts.reduce((acc, s) => {
          const rc = needsCashCardSplit
            ? Number(s.revenue_cash || 0)
            : Number(s.revenue || 0);
          const rcard = needsCashCardSplit ? Number(s.revenue_card || 0) : 0;
          if (key === "revenue_cash") return acc + rc;
          if (key === "revenue_card") return acc + rcard;
          return acc + (rc + rcard);
        }, 0);

        return Number((sumTypical + sumSpecial).toFixed(2));
      };

      const monthTierValue =
        tierMetricKey === "total_revenue"
          ? computeMonthMetricFromShifts("total_revenue")
          : tierMetricKey === "revenue_cash"
            ? computeMonthMetricFromShifts("revenue_cash")
            : tierMetricKey === "revenue_card"
              ? computeMonthMetricFromShifts("revenue_card")
              : tierMetricKey
                ? Number((exampleMonthMetrics as any)[tierMetricKey] || 0)
                : 0;

      const buildShiftRequest = (shiftInput: {
        shift_type?: "DAY" | "NIGHT";
        day_of_week?: "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
        hours: number;
        revenue: number;
        revenue_cash?: number;
        revenue_card?: number;
        bar_purchases: number;
        checklistScores?: Record<string, number>;
      }) => {
        const revenueCash = needsCashCardSplit
          ? Number(shiftInput.revenue_cash || 0)
          : Number(shiftInput.revenue || 0);
        const revenueCard = needsCashCardSplit
          ? Number(shiftInput.revenue_card || 0)
          : 0;
        const totalRevenue = revenueCash + revenueCard;

        const reportMetricsPayload: Record<string, number> = {
          ...exampleReportMetricsForPreview,
          total_revenue: totalRevenue,
          revenue_cash: revenueCash,
          revenue_card: revenueCard,
        };
        const baseRateTiers = (formula.base as any)?.rate_tiers;
        if (
          baseRateTiers &&
          ((baseRateTiers as any).period || "SHIFT") === "MONTH"
        ) {
          const metricKey = String(baseRateTiers.metric_key || "total_revenue");
          reportMetricsPayload[`month_employee_${metricKey}`] = monthTierValue;
          reportMetricsPayload[`month_club_${metricKey}`] = monthTierValue;
        }

        const hasAllChecklistsBonus = formula.bonuses.some(
          (b) =>
            b.type === "checklist" &&
            b.mode !== "MONTH" &&
            !b.checklist_template_id,
        );
        const evaluations = [
          ...shiftChecklistTemplateIds.map((templateId) => ({
            template_id: templateId,
            score_percent: Number(
              (shiftInput.checklistScores || {})[String(templateId)] ??
                exampleChecklistScores[String(templateId)] ??
                100,
            ),
          })),
          ...(hasAllChecklistsBonus
            ? [
                {
                  template_id: 0,
                  score_percent: Number(
                    (shiftInput.checklistScores || {})["all"] ??
                      exampleChecklistScores["all"] ??
                      100,
                  ),
                },
              ]
            : []),
        ];

        const shiftPayload = {
          id: "example",
          shift_type: shiftInput.shift_type || exampleShiftType,
          day_of_week: shiftInput.day_of_week || exampleDayOfWeek,
          total_hours: Number(shiftInput.hours || 0),
          bar_purchases: Number(shiftInput.bar_purchases || 0),
          evaluations,
        };

        return {
          scheme: schemePayload,
          shift: shiftPayload,
          reportMetrics: reportMetricsPayload,
        };
      };

      const typicalRequest = buildShiftRequest({
        shift_type: exampleShiftType,
        day_of_week: exampleDayOfWeek,
        hours: Number(exampleHours || 0),
        revenue: Number(exampleShiftRevenue || 0),
        revenue_cash: Number(exampleRevenueCash || 0),
        revenue_card: Number(exampleRevenueCard || 0),
        bar_purchases: Number(exampleBarPurchases || 0),
        checklistScores: { ...exampleChecklistScores },
      });

      const fetchPreview = async (payload: any) => {
        const res = await fetch(`/api/clubs/${clubId}/salary-schemes/preview`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Ошибка расчёта");
        return data;
      };

      const typicalResult = await fetchPreview(typicalRequest);
      const specialResults = await Promise.all(
        monthSpecialShifts.map(async (s) => {
          const payload = buildShiftRequest({
            shift_type: s.shift_type,
            day_of_week: s.day_of_week,
            hours: Number(s.hours || 0),
            revenue: Number(s.revenue || 0),
            revenue_cash: Number(s.revenue_cash || 0),
            revenue_card: Number(s.revenue_card || 0),
            bar_purchases: Number(s.bar_purchases || 0),
            checklistScores: s.checklistScores || {},
          });
          const result = await fetchPreview(payload);
          return { id: s.id, input: s, result };
        }),
      );

      const sumShiftReal =
        Number(typicalResult?.breakdown?.total || 0) * templateCount +
        specialResults.reduce(
          (acc, r) => acc + Number(r.result?.breakdown?.total || 0),
          0,
        );
      const sumShiftVirtual =
        Number(typicalResult?.breakdown?.virtual_balance_total || 0) *
          templateCount +
        specialResults.reduce(
          (acc, r) =>
            acc + Number(r.result?.breakdown?.virtual_balance_total || 0),
          0,
        );
      const sumShiftInstant =
        Number(typicalResult?.breakdown?.instant_payout || 0) * templateCount +
        specialResults.reduce(
          (acc, r) => acc + Number(r.result?.breakdown?.instant_payout || 0),
          0,
        );
      const sumShiftAccrued =
        Number(typicalResult?.breakdown?.accrued_payout || 0) * templateCount +
        specialResults.reduce(
          (acc, r) => acc + Number(r.result?.breakdown?.accrued_payout || 0),
          0,
        );

      const monthReal = parseFloat(
        (sumShiftReal + Number(monthlyKpiPreview.totalReal || 0)).toFixed(2),
      );
      const monthVirtual = parseFloat(
        (sumShiftVirtual + Number(monthlyKpiPreview.totalVirtual || 0)).toFixed(
          2,
        ),
      );
      const monthInstant = parseFloat(sumShiftInstant.toFixed(2));
      const monthAccrued = parseFloat(
        (sumShiftAccrued + Number(monthlyKpiPreview.totalReal || 0)).toFixed(2),
      );

      setMonthPreview({
        templateCount,
        specialCount: monthSpecialShifts.length,
        totalCount: Number(exampleMonthShiftsWorked || 0),
        typical: { input: typicalRequest, result: typicalResult },
        special: specialResults,
        shifts: {
          real: parseFloat(sumShiftReal.toFixed(2)),
          virtual: parseFloat(sumShiftVirtual.toFixed(2)),
          instant: parseFloat(sumShiftInstant.toFixed(2)),
          accrued: parseFloat(sumShiftAccrued.toFixed(2)),
        },
        monthly: monthlyKpiPreview,
        totals: {
          real: monthReal,
          virtual: monthVirtual,
          instant: monthInstant,
          accrued: monthAccrued,
        },
      });
    } catch (e: any) {
      alert(e?.message || "Ошибка расчёта");
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const baseRateSummary = useMemo(() => {
    const unit = formula.base.type === "hourly" ? "₽/ч" : "₽/смена";
    if (formula.base.day_rate !== undefined || formula.base.night_rate !== undefined) {
      return `День ${formula.base.day_rate ?? 0} / Ночь ${formula.base.night_rate ?? 0} ${unit}`;
    }
    if (formula.base.rate_tiers) {
      const count = formula.base.rate_tiers.tiers?.length || 0;
      return `По порогам (${count} ступ.)`;
    }
    return `${formula.base.amount ?? 0} ${unit}`;
  }, [formula.base]);

  if (isLoading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={isNew ? "Создание схемы оплаты" : `Схема: ${schemeName || "Без названия"}`}
        description={
          isNew
            ? "Шаг за шагом: настройте базовую ставку, бонусы и проверьте расчёт на примере"
            : "При сохранении изменений будет создана новая версия схемы"
        }
      >
        <Button
          type="button"
          variant="outline"
          className="h-10 rounded-xl px-4 border-slate-200"
          onClick={() => router.back()}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Назад
        </Button>
        <Button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="h-10 rounded-xl px-5 gap-2 bg-slate-900 text-white hover:bg-slate-800"
        >
          {isSaving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Сохранить схему
        </Button>
      </PageHeader>

      {/* Live Summary Strip */}
      <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="flex items-center gap-2">
            <span className="text-slate-500">Ставка:</span>
            <span className="font-semibold text-slate-900">{baseRateSummary}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-500">Выплата базы:</span>
            <span className="font-semibold text-slate-900">
              {formula.base.payout_timing === "SHIFT" ? "В конце смены" : "В конце месяца"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-500">Бонусы и KPI:</span>
            <span className="font-semibold text-slate-900">
              {formula.bonuses.length > 0 ? `${formula.bonuses.length} шт.` : "Не добавлены"}
            </span>
          </div>
        </div>
        {activeTab !== "example" && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setActiveTab("example")}
            className="h-8 px-3 rounded-lg text-slate-700 hover:bg-slate-100 font-medium"
          >
            Проверить на примере
            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "base" | "motivation" | "example")}
        className="space-y-6"
      >
        <PillTabs
          items={[
            { value: "base", label: "1. База и ставка" },
            {
              value: "motivation",
              label: "2. Бонусы и KPI",
              count: formula.bonuses.length > 0 ? formula.bonuses.length : undefined,
            },
            { value: "example", label: "3. Проверка расчёта" },
          ]}
          value={activeTab}
          onChange={(v) => setActiveTab(v as "base" | "motivation" | "example")}
          fullWidthOnMobile
        />

        <TabsContent
          value="base"
          className="space-y-6"
        >
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-5 sm:p-6 space-y-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Базовые настройки</h2>
                <p className="text-sm text-slate-500 mt-0.5">
                  Название должности, тип ставки и правила выплаты
                </p>
              </div>
              <div className="space-y-6">
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label className="text-sm font-medium ml-1">
                      Название схемы *
                    </Label>
                    <Input
                      value={schemeName}
                      onChange={(e) => setSchemeName(e.target.value)}
                      placeholder="Например: Старший администратор (Ночь)"
                      className="h-11 rounded-xl bg-slate-50/50"
                    />
                    <p className="text-xs text-muted-foreground ml-1">
                      Укажите понятное название, чтобы не запутаться при
                      назначении сотрудникам.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium ml-1">
                      Эталон смен
                    </Label>
                    <div className="flex items-center gap-3">
                      <NumericInput
                        value={standardMonthlyShifts}
                        onValueChange={(v) =>
                          setStandardMonthlyShifts(Math.max(1, Math.trunc(v)))
                        }
                        emptyValue={15}
                        className="h-11 w-24 rounded-xl bg-slate-50/50 text-center font-bold"
                      />
                      <span className="text-xs text-muted-foreground font-medium">
                        смен в месяц (норма)
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground ml-1">
                      Используется для расчета KPI. Если сотрудник работает
                      больше нормы — план растет.
                    </p>
                  </div>
                </div>

                <div className="space-y-4 pt-4 border-t border-slate-100">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-base text-slate-900">Базовая ставка</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Фиксированная оплата за выход или отработанные часы
                      </p>
                    </div>
                    <div className="flex p-1 bg-slate-100 rounded-xl h-10 items-center w-fit">
                      <button
                        type="button"
                        onClick={() => handleUpdateBaseType("hourly")}
                        className={`px-4 h-8 rounded-lg text-sm font-medium transition-all ${formula.base.type === "hourly" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                      >
                        Почасовая
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateBaseType("per_shift")}
                        className={`px-4 h-8 rounded-lg text-sm font-medium transition-all ${formula.base.type === "per_shift" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                      >
                        За смену
                      </button>
                    </div>
                  </div>

                  {formula.base.type !== "none" && (
                    <div className="bg-slate-50/70 rounded-2xl p-5 sm:p-6 space-y-6 border border-slate-200">
                      <div className="flex flex-col md:flex-row items-start justify-between gap-8">
                        <div className="space-y-4 flex-1 w-full">
                          <div className="flex items-center justify-between">
                            <Label className="text-sm font-medium">
                              Размер ставки
                            </Label>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-medium text-muted-foreground">
                                Ночной тариф
                              </span>
                              <Switch
                                checked={
                                  !!(
                                    formula.base.day_rate ||
                                    formula.base.night_rate
                                  )
                                }
                                disabled={!!formula.base.rate_tiers}
                                onCheckedChange={(checked) => {
                                  if (checked) {
                                    updateBaseAmount(
                                      "day_rate",
                                      formula.base.amount || 500,
                                    );
                                    updateBaseAmount(
                                      "night_rate",
                                      (formula.base.amount || 500) * 1.2,
                                    );
                                  } else {
                                    setFormula((prev) => ({
                                      ...prev,
                                      base: {
                                        type: prev.base.type,
                                        amount:
                                          prev.base.day_rate ||
                                          prev.base.amount ||
                                          500,
                                      },
                                    }));
                                  }
                                }}
                                className="data-[state=checked]:bg-slate-900"
                              />
                            </div>
                          </div>

                          {formula.base.day_rate !== undefined ? (
                            <div className="space-y-3">
                              <div className="grid grid-cols-2 gap-4">
                                <div className="relative group">
                                  <div className="absolute left-3 top-1/2 -translate-y-1/2 text-orange-500">
                                    <Sun className="h-4 w-4" />
                                  </div>
                                  <NumericInput
                                    value={Number(formula.base.day_rate || 0)}
                                    onValueChange={(v) =>
                                      updateBaseAmount("day_rate", v)
                                    }
                                    className="h-11 rounded-xl border-slate-200 bg-white pl-10 pr-8 text-sm font-medium"
                                  />
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                                    ₽
                                  </span>
                                </div>
                                <div className="relative group">
                                  <div className="absolute left-3 top-1/2 -translate-y-1/2 text-indigo-500">
                                    <Moon className="h-4 w-4" />
                                  </div>
                                  <NumericInput
                                    value={Number(formula.base.night_rate || 0)}
                                    onValueChange={(v) =>
                                      updateBaseAmount("night_rate", v)
                                    }
                                    className="h-11 rounded-xl border-slate-200 bg-white pl-10 pr-8 text-sm font-medium"
                                  />
                                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                                    ₽
                                  </span>
                                </div>
                              </div>
                              <p className="text-xs text-muted-foreground leading-snug">
                                Ночной тариф применяется автоматически для смен,
                                которые начинаются или заканчиваются в ночное
                                время (обычно с 22:00 до 08:00).
                              </p>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {!formula.base.rate_tiers && (
                                <>
                                  <div className="relative group max-w-[160px]">
                                    <NumericInput
                                      value={Number(formula.base.amount || 0)}
                                      onValueChange={(v) =>
                                        updateBaseAmount("amount", v)
                                      }
                                      className="h-11 rounded-xl border-slate-200 bg-white pl-4 pr-8 text-sm font-medium"
                                    />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                                      ₽
                                    </span>
                                  </div>
                                  <p className="text-xs text-muted-foreground leading-snug">
                                    {formula.base.type === "hourly"
                                      ? "Оплата за один час работы. Умножается на количество отработанных часов."
                                      : "Фиксированная сумма за одну смену. Выплачивается при выполнении нормы часов."}
                                  </p>
                                </>
                              )}

                              {(formula.base.type === "hourly" ||
                                formula.base.type === "per_shift") && (
                                <div className="pt-4 mt-4 border-t border-slate-100 space-y-4">
                                  <div className="flex items-center justify-between">
                                    <div>
                                      <p className="text-sm font-medium">
                                        Ставка по порогам
                                      </p>
                                      <p className="text-xs text-muted-foreground">
                                        Автоматически выбирает ставку по метрике
                                      </p>
                                    </div>
                                    <Switch
                                      checked={!!formula.base.rate_tiers}
                                      onCheckedChange={toggleBaseRateTiers}
                                      className="data-[state=checked]:bg-slate-900"
                                    />
                                  </div>

                                  {formula.base.rate_tiers && (
                                    <div className="space-y-4">
                                      <div className="grid md:grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                          <Label className="text-xs font-medium text-muted-foreground">
                                            Период
                                          </Label>
                                          <Select
                                            value={
                                              (formula.base.rate_tiers as any)
                                                .period || "SHIFT"
                                            }
                                            onValueChange={(v) =>
                                              setFormula((prev) => {
                                                const current =
                                                  prev.base.rate_tiers;
                                                if (!current) return prev;
                                                const next = {
                                                  ...current,
                                                  period: v,
                                                };
                                                const nextBase = {
                                                  ...prev.base,
                                                  rate_tiers: next,
                                                };
                                                if (
                                                  v === "MONTH" &&
                                                  nextBase.payout_timing ===
                                                    "SHIFT"
                                                ) {
                                                  nextBase.payout_timing =
                                                    "MONTH";
                                                }
                                                return {
                                                  ...prev,
                                                  base: nextBase,
                                                };
                                              })
                                            }
                                          >
                                            <SelectTrigger className="h-11 rounded-xl bg-white border-slate-200">
                                              <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                              <SelectItem value="SHIFT">
                                                За смену
                                              </SelectItem>
                                              <SelectItem value="MONTH">
                                                За месяц
                                              </SelectItem>
                                            </SelectContent>
                                          </Select>
                                        </div>
                                        <div className="space-y-2">
                                          <Label className="text-xs font-medium text-muted-foreground">
                                            Считать по
                                          </Label>
                                          <Select
                                            value={
                                              (formula.base.rate_tiers as any)
                                                .scope || "EMPLOYEE"
                                            }
                                            onValueChange={(v) =>
                                              setFormula((prev) => {
                                                const current =
                                                  prev.base.rate_tiers;
                                                if (!current) return prev;
                                                return {
                                                  ...prev,
                                                  base: {
                                                    ...prev.base,
                                                    rate_tiers: {
                                                      ...current,
                                                      scope: v,
                                                    },
                                                  },
                                                };
                                              })
                                            }
                                            disabled={
                                              ((formula.base.rate_tiers as any)
                                                .period || "SHIFT") !== "MONTH"
                                            }
                                          >
                                            <SelectTrigger className="h-11 rounded-xl bg-white border-slate-200">
                                              <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                              <SelectItem value="EMPLOYEE">
                                                Сотруднику
                                              </SelectItem>
                                              <SelectItem value="CLUB">
                                                Клубу
                                              </SelectItem>
                                            </SelectContent>
                                          </Select>
                                        </div>
                                      </div>

                                      <div className="flex flex-col md:flex-row gap-3 md:items-end md:justify-between">
                                        <div className="space-y-2">
                                          <Label className="text-xs font-medium text-muted-foreground">
                                            Метрика для порогов
                                          </Label>
                                          <Select
                                            value={
                                              formula.base.rate_tiers
                                                .metric_key || "total_revenue"
                                            }
                                            onValueChange={(v) =>
                                              setFormula((prev) => ({
                                                ...prev,
                                                base: {
                                                  ...prev.base,
                                                  rate_tiers: prev.base
                                                    .rate_tiers
                                                    ? {
                                                        ...prev.base.rate_tiers,
                                                        metric_key: v,
                                                      }
                                                    : {
                                                        metric_key: v,
                                                        period: "SHIFT",
                                                        scope: "EMPLOYEE",
                                                        tiers: [],
                                                      },
                                                },
                                              }))
                                            }
                                          >
                                            <SelectTrigger className="h-11 rounded-xl bg-white border-slate-200 w-full md:w-[320px]">
                                              <SelectValue placeholder="Выберите метрику" />
                                            </SelectTrigger>
                                            <SelectContent>
                                              {metricOptionsForTiers.map(
                                                (m) => (
                                                  <SelectItem
                                                    key={m.key}
                                                    value={m.key}
                                                  >
                                                    {m.label}
                                                  </SelectItem>
                                                ),
                                              )}
                                            </SelectContent>
                                          </Select>
                                        </div>
                                        <Button
                                          type="button"
                                          variant="outline"
                                          className="h-11 rounded-xl px-4 border-slate-200 w-full md:w-auto"
                                          onClick={addBaseRateTier}
                                        >
                                          <Plus className="mr-2 h-4 w-4" />
                                          Добавить порог
                                        </Button>
                                      </div>

                                      <div className="space-y-2">
                                        {formula.base.rate_tiers.tiers.map(
                                          (t: any, idx: number) => (
                                            <div
                                              key={String(t.id)}
                                              className="flex flex-col md:flex-row md:items-center gap-3 bg-white border border-slate-200 rounded-2xl p-4"
                                            >
                                              <div className="flex items-center gap-3 w-full">
                                                <div className="flex-1">
                                                  <Label className="text-xs font-medium text-muted-foreground">
                                                    От (₽)
                                                  </Label>
                                                  <NumericInput
                                                    value={Number(t.from || 0)}
                                                    onValueChange={(v) =>
                                                      updateBaseRateTier(
                                                        String(t.id),
                                                        { from: v },
                                                      )
                                                    }
                                                    disabled={idx === 0}
                                                    className="h-11 rounded-xl border-slate-200"
                                                  />
                                                </div>
                                                <div className="flex-1">
                                                  <Label className="text-xs font-medium text-muted-foreground">
                                                    {formula.base.type ===
                                                    "hourly"
                                                      ? "Ставка (₽/ч)"
                                                      : "Ставка (₽/смена)"}
                                                  </Label>
                                                  <NumericInput
                                                    value={Number(t.rate || 0)}
                                                    onValueChange={(v) =>
                                                      updateBaseRateTier(
                                                        String(t.id),
                                                        { rate: v },
                                                      )
                                                    }
                                                    className="h-11 rounded-xl border-slate-200"
                                                  />
                                                </div>
                                              </div>
                                              <Button
                                                type="button"
                                                variant="outline"
                                                size="icon"
                                                disabled={idx === 0}
                                                className={`h-11 w-11 rounded-xl border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700 ${idx === 0 ? "opacity-50 cursor-not-allowed hover:bg-transparent hover:text-rose-600" : ""}`}
                                                onClick={() =>
                                                  removeBaseRateTier(
                                                    String(t.id),
                                                  )
                                                }
                                              >
                                                <Trash2 className="h-4 w-4" />
                                              </Button>
                                            </div>
                                          ),
                                        )}
                                        {formula.base.rate_tiers.tiers
                                          .length === 0 && (
                                          <div className="text-xs text-muted-foreground italic">
                                            Добавьте пороги, чтобы ставка
                                            менялась автоматически.
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="hidden md:block w-px bg-slate-200 self-stretch" />

                        <div className="space-y-4 flex-1 w-full">
                          <Label className="text-sm font-medium">
                            Условия выплаты
                          </Label>
                          <div className="space-y-3">
                            <div className="flex flex-col gap-2">
                              <span className="text-xs font-medium text-slate-500">
                                Когда выплачивать?
                              </span>
                              <div className="flex p-1 bg-slate-100/50 rounded-xl h-11 items-center w-fit">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormula((prev) => ({
                                      ...prev,
                                      base: {
                                        ...prev.base,
                                        payout_timing: "MONTH",
                                      },
                                    }))
                                  }
                                  className={`px-3 h-9 rounded-lg text-xs font-medium transition-all ${!formula.base.payout_timing || formula.base.payout_timing === "MONTH" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                                >
                                  В конце месяца
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormula((prev) => ({
                                      ...prev,
                                      base: {
                                        ...prev.base,
                                        payout_timing: "SHIFT",
                                      },
                                    }))
                                  }
                                  disabled={
                                    !!formula.base.rate_tiers &&
                                    ((formula.base.rate_tiers as any).period ||
                                      "SHIFT") === "MONTH"
                                  }
                                  className={`px-3 h-9 rounded-lg text-xs font-medium transition-all ${formula.base.payout_timing === "SHIFT" ? "bg-white text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"} ${!!formula.base.rate_tiers && ((formula.base.rate_tiers as any).period || "SHIFT") === "MONTH" ? "opacity-50 cursor-not-allowed hover:text-muted-foreground" : ""}`}
                                >
                                  В конце смены
                                </button>
                              </div>
                              <p className="text-xs text-muted-foreground leading-snug">
                                {!formula.base.payout_timing ||
                                formula.base.payout_timing === "MONTH"
                                  ? "Сумма будет копиться на балансе и выплачиваться в расчетный день."
                                  : "Система предложит выдать деньги из кассы сразу после закрытия смены."}
                              </p>
                            </div>

                            {formula.base.type === "per_shift" && (
                              <div className="space-y-2 mt-4 pt-4 border-t border-slate-100">
                                <div className="flex items-center gap-3">
                                  <span className="text-sm font-medium">
                                    Полная смена от:
                                  </span>
                                  <div className="relative w-20">
                                    <NumericInput
                                      value={Number(
                                        formula.base.full_shift_hours ?? 12,
                                      )}
                                      onValueChange={(v) =>
                                        updateBaseAmount(
                                          "full_shift_hours",
                                          Math.max(0, v),
                                        )
                                      }
                                      emptyValue={12}
                                      className="h-11 rounded-xl border-slate-200 text-center font-medium pr-6"
                                    />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                                      ч
                                    </span>
                                  </div>
                                </div>
                                <p className="text-xs text-muted-foreground leading-snug">
                                  Если отработано меньше — оплата снизится
                                  пропорционально.
                                </p>
                                <div className="flex items-center gap-3 mt-3">
                                  <span className="text-sm font-medium">
                                    Льготный период переработки:
                                  </span>
                                  <div className="relative w-20">
                                    <NumericInput
                                      value={Number(
                                        formula.base.overtime_grace_hours ?? 0,
                                      )}
                                      onValueChange={(v) =>
                                        updateBaseAmount(
                                          "overtime_grace_hours",
                                          Math.max(0, v),
                                        )
                                      }
                                      emptyValue={0}
                                      className="h-11 rounded-xl border-slate-200 text-center font-medium pr-6"
                                    />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                                      ч
                                    </span>
                                  </div>
                                </div>
                                <p className="text-xs text-muted-foreground leading-snug">
                                  Часов сверх нормы без доплаты. 0 — переработка считается с первой минуты.
                                </p>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex justify-end pt-4 border-t border-slate-100">
                <Button
                  type="button"
                  onClick={() => setActiveTab("motivation")}
                  className="h-10 rounded-xl px-5 bg-slate-900 text-white hover:bg-slate-800 font-medium"
                >
                  Далее: Бонусы и KPI
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </TabsContent>

        <TabsContent
          value="motivation"
          className="space-y-6"
        >
          {/* Daily Bonuses Section */}
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-5 sm:p-6 space-y-6">
                <div className="flex flex-col gap-1">
                  <h2 className="text-lg font-bold text-slate-900">Бонусы и KPI</h2>
                  <p className="text-sm text-slate-500 max-w-3xl">
                    Выберите нужные типы мотивации ниже — каждый выбранный блок добавится в формулу расчёта.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {BONUS_TYPES.map((item) => {
                    const isActive = isBonusActive(item.type);
                    return (
                      <button
                        key={item.type}
                        type="button"
                        onClick={() => addBonus(item.type)}
                        className={cn(
                          "relative flex flex-col items-start p-4 rounded-xl border transition-colors text-left group",
                          isActive
                            ? item.activeClass
                            : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70",
                        )}
                      >
                        <div className="flex items-start justify-between w-full mb-2.5">
                          <div
                            className={cn(
                              "h-9 w-9 rounded-lg flex items-center justify-center transition-colors",
                              isActive
                                ? item.iconClass
                                : "bg-slate-100 text-slate-600",
                            )}
                          >
                            <item.icon className="h-4 w-4" />
                          </div>
                          {isActive && (
                            <Badge variant="outline" className="bg-white text-slate-700 border-slate-200 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md">
                              Активен
                            </Badge>
                          )}
                        </div>

                        <div className="font-semibold text-sm text-slate-900 mb-1 flex items-center gap-2">
                          {item.label}
                        </div>
                        <p className="text-xs leading-relaxed text-slate-500">
                          {item.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
                {formula.bonuses.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-500 border border-slate-200 rounded-2xl bg-slate-50/50 text-center px-6">
                    <div className="h-12 w-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center mb-3">
                      <Percent className="h-5 w-5 text-slate-400" />
                    </div>
                    <p className="text-sm font-semibold text-slate-900">
                      Бонусы пока не добавлены
                    </p>
                    <p className="text-xs mt-1 text-slate-500">
                      Нажмите на любую карточку выше, чтобы добавить бонус в схему
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-5">
                    {formula.bonuses.map((bonus, index) => (
                      <div
                        id={`bonus-${index}`}
                        key={index}
                        className="group relative rounded-2xl p-5 sm:p-6 border border-slate-200 bg-white"
                      >
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                          <div className="flex items-center gap-3.5 flex-1">
                            <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                              {bonus.type === "percent_revenue" && (
                                <Percent className="h-5 w-5" />
                              )}
                              {bonus.type === "fixed" && (
                                <Coins className="h-5 w-5" />
                              )}
                              {bonus.type === "progressive_percent" && (
                                <TrendingUp className="h-5 w-5" />
                              )}
                              {bonus.type === "personal_overplan" && (
                                <ShieldAlert className="h-5 w-5" />
                              )}
                              {bonus.type === "checklist" && (
                                <ClipboardCheck className="h-5 w-5" />
                              )}
                              {bonus.type === "maintenance_kpi" && (
                                <Wrench className="h-5 w-5" />
                              )}
                              {bonus.type === "per_unit" && (
                                <Calculator className="h-5 w-5" />
                              )}
                            </div>
                            <div className="space-y-1.5 flex-1 min-w-0">
                              <Badge
                                variant="secondary"
                                className="text-xs font-medium px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700"
                              >
                                {bonus.type === "percent_revenue" &&
                                  "Процент от выручки"}
                                {bonus.type === "fixed" &&
                                  "Фиксированный бонус"}
                                {bonus.type === "progressive_percent" &&
                                  "Бонус за выполнение плана"}
                                {bonus.type === "personal_overplan" &&
                                  "Личный бонус"}
                                {bonus.type === "checklist" &&
                                  "Бонус за чек-лист"}
                                {bonus.type === "maintenance_kpi" &&
                                  "Бонус за обслуживание"}
                                {bonus.type === "per_unit" &&
                                  "Бонус за акции (KPI)"}
                              </Badge>
                              <Input
                                value={bonus.name || ""}
                                onChange={(e) =>
                                  updateBonus(index, "name", e.target.value)
                                }
                                className="h-10 text-xl font-semibold bg-transparent border-none p-0 focus-visible:ring-0 focus-visible:outline-none placeholder:text-slate-300"
                                placeholder="Название бонуса..."
                              />
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-10 w-10 rounded-xl hover:bg-red-500 hover:text-white transition-all shrink-0"
                            onClick={() => removeBonus(index)}
                          >
                            <Trash2 className="h-5 w-5" />
                          </Button>
                        </div>
                        <div className="space-y-6">
                          <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4">
                            <div className="flex items-start gap-3">
                              <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                              <div className="space-y-0.5">
                                <h5 className="text-xs font-semibold text-slate-700">
                                  Как это работает
                                </h5>
                                <p className="text-xs text-slate-500 leading-relaxed">
                                  {bonus.type === "percent_revenue" &&
                                    "Сотрудник получает указанный % от каждой заработанной суммы. Например, при выручке 50 000 ₽ и бонусе 5% к зарплате добавится 2 500 ₽."}
                                  {bonus.type === "fixed" &&
                                    "Фиксированная сумма за выход в смену. Добавляется к базовой ставке независимо от выручки."}
                                  {bonus.type === "progressive_percent" &&
                                    "Мотивирует зарабатывать сверх плана. Чем больше выручка, тем выше процент или сумма бонуса."}
                                  {bonus.type === "personal_overplan" &&
                                    "Личный бонус за перевыполнение плана. Сначала считается % выполнения (факт / план на смену), затем по ступеням перевыполнения начисляется % от базы смены или выручки."}
                                  {bonus.type === "checklist" &&
                                    "Премия за качество работы. Начисляется, если средний балл по чек-листам за смену (или месяц) не ниже заданного порога."}
                                  {bonus.type === "maintenance_kpi" &&
                                    "Оплата за техническое обслуживание ПК — фиксированно за каждую выполненную задачу или по итогам месяца."}
                                  {bonus.type === "per_unit" &&
                                    "Оплата за конкретные акции (KPI). Установите цену за единицу, и система умножит её на показатель из Promo-системы."}
                                </p>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-end gap-5">
                            <div className="flex flex-col gap-2">
                              <Label className="text-xs font-medium text-slate-600">
                                Куда зачислять бонус
                              </Label>
                              <div className="flex p-1 bg-slate-100 rounded-xl h-10 items-center w-fit">
                                <button
                                  type="button"
                                  className={`flex items-center gap-1.5 px-4 h-8 rounded-lg text-xs font-medium transition-colors ${bonus.payout_type === "REAL_MONEY" || !bonus.payout_type ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                  onClick={() =>
                                    updateBonus(
                                      index,
                                      "payout_type",
                                      "REAL_MONEY",
                                    )
                                  }
                                >
                                  <Coins className="h-3.5 w-3.5" /> Деньги
                                </button>
                                <button
                                  type="button"
                                  className={`flex items-center gap-1.5 px-4 h-8 rounded-lg text-xs font-medium transition-colors ${bonus.payout_type === "VIRTUAL_BALANCE" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                  onClick={() =>
                                    updateBonus(
                                      index,
                                      "payout_type",
                                      "VIRTUAL_BALANCE",
                                    )
                                  }
                                >
                                  <Wallet className="h-3.5 w-3.5" /> На депозит
                                </button>
                              </div>
                            </div>

                            {bonus.payout_type !== "VIRTUAL_BALANCE" && (
                              <div className="flex flex-col gap-2">
                                <Label className="text-xs font-medium text-slate-600">
                                  Когда выплачивать
                                </Label>
                                <div className="flex p-1 bg-slate-100 rounded-xl h-10 items-center w-fit">
                                  <button
                                    type="button"
                                    className={`px-4 h-8 rounded-lg text-xs font-medium transition-colors ${!bonus.payout_timing || bonus.payout_timing === "MONTH" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                    onClick={() =>
                                      updateBonus(
                                        index,
                                        "payout_timing",
                                        "MONTH",
                                      )
                                    }
                                  >
                                    В конце месяца
                                  </button>
                                  <button
                                    type="button"
                                    className={`px-4 h-8 rounded-lg text-xs font-medium transition-colors ${bonus.payout_timing === "SHIFT" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                    onClick={() =>
                                      updateBonus(
                                        index,
                                        "payout_timing",
                                        "SHIFT",
                                      )
                                    }
                                  >
                                    В конце смены
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="space-y-4 pt-4 border-t border-slate-100">
                            <div className="space-y-4">
                              <Label className="text-sm font-semibold text-slate-900">
                                Настройки расчёта
                              </Label>
                              {bonus.type === "percent_revenue" && (
                                <div className="space-y-4">
                                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-100">
                                    <div className="flex items-center gap-2 flex-1">
                                      <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
                                        Показатель:
                                      </span>
                                      <Select
                                        value={bonus.source || "total"}
                                        onValueChange={(value) =>
                                          updateBonus(index, "source", value as any)
                                        }
                                      >
                                        <SelectTrigger className="flex-1 h-10 rounded-xl border-slate-200 bg-white font-medium text-sm">
                                          <SelectValue placeholder="Выберите показатель" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {reportMetrics.length > 0 ? (
                                            <>
                                              {!reportMetrics.some(
                                                (m) => m.key === "total_revenue",
                                              ) && (
                                                <SelectItem value="total_revenue">
                                                  Общая выручка
                                                </SelectItem>
                                              )}
                                              {reportMetrics.map((m) => (
                                                <SelectItem
                                                  key={m.key}
                                                  value={m.key}
                                                >
                                                  {m.label}
                                                </SelectItem>
                                              ))}
                                            </>
                                          ) : (
                                            <>
                                              <SelectItem value="total_revenue">
                                                Общая выручка
                                              </SelectItem>
                                              <SelectItem value="cash">
                                                Наличных
                                              </SelectItem>
                                              <SelectItem value="card">
                                                Безналичных
                                              </SelectItem>
                                            </>
                                          )}
                                        </SelectContent>
                                      </Select>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-4 pt-1 sm:pt-0">
                                      <div className="flex items-center gap-2">
                                        <span className="text-xs font-medium text-slate-600">
                                          Ступени
                                        </span>
                                        <Switch
                                          checked={!!bonus.use_thresholds}
                                          onCheckedChange={(checked) => {
                                            if (checked) {
                                              const basePct = Number(bonus.percent ?? 2) || 2;
                                              const dayPct = Number(bonus.day_percent ?? basePct) || basePct;
                                              const nightPct = Number(bonus.night_percent ?? basePct) || basePct;
                                              updateBonusFields(index, {
                                                use_thresholds: true,
                                                thresholds:
                                                  bonus.thresholds && bonus.thresholds.length > 0
                                                    ? bonus.thresholds
                                                    : [{ from: 10000, percent: basePct }],
                                                ...(bonus.split_by_shift_type
                                                  ? {
                                                      day_thresholds:
                                                        bonus.day_thresholds && bonus.day_thresholds.length > 0
                                                          ? bonus.day_thresholds
                                                          : [{ from: 20000, percent: dayPct }],
                                                      night_thresholds:
                                                        bonus.night_thresholds && bonus.night_thresholds.length > 0
                                                          ? bonus.night_thresholds
                                                          : [{ from: 14000, percent: nightPct }],
                                                    }
                                                  : {}),
                                              });
                                            } else {
                                              updateBonus(index, "use_thresholds", false);
                                            }
                                          }}
                                          className="data-[state=checked]:bg-slate-900"
                                        />
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <span className="text-xs font-medium text-slate-600">
                                          День / Ночь
                                        </span>
                                        <Switch
                                          checked={!!bonus.split_by_shift_type}
                                          onCheckedChange={(checked) => {
                                            if (checked) {
                                              const basePct = Number(bonus.percent ?? 1);
                                              const baseT =
                                                bonus.thresholds && bonus.thresholds.length > 0
                                                  ? bonus.thresholds.map((t) => ({ ...t }))
                                                  : [{ from: 15000, percent: basePct || 2 }];
                                              updateBonusFields(index, {
                                                split_by_shift_type: true,
                                                day_percent: bonus.day_percent ?? basePct,
                                                night_percent: bonus.night_percent ?? basePct,
                                                day_thresholds:
                                                  bonus.day_thresholds && bonus.day_thresholds.length > 0
                                                    ? bonus.day_thresholds
                                                    : baseT.map((t) => ({ ...t })),
                                                night_thresholds:
                                                  bonus.night_thresholds && bonus.night_thresholds.length > 0
                                                    ? bonus.night_thresholds
                                                    : baseT.map((t) => ({ ...t })),
                                              });
                                            } else {
                                              updateBonus(index, "split_by_shift_type", false);
                                            }
                                          }}
                                          className="data-[state=checked]:bg-slate-900"
                                        />
                                      </div>
                                    </div>
                                  </div>

                                  {!bonus.use_thresholds ? (
                                    bonus.split_by_shift_type ? (
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="flex items-center gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                                          <Sun className="h-4 w-4 text-orange-500 shrink-0" />
                                          <span className="text-xs font-medium text-slate-700 flex-1">
                                            Дневная смена
                                          </span>
                                          <div className="relative w-24">
                                            <NumericInput
                                              value={Number(bonus.day_percent ?? bonus.percent ?? 0)}
                                              onValueChange={(v) =>
                                                updateBonus(index, "day_percent", v)
                                              }
                                              className="h-9 rounded-lg text-center font-semibold text-sm border-slate-200 bg-white pr-6"
                                            />
                                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                                              %
                                            </span>
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                                          <Moon className="h-4 w-4 text-indigo-500 shrink-0" />
                                          <span className="text-xs font-medium text-slate-700 flex-1">
                                            Ночная смена
                                          </span>
                                          <div className="relative w-24">
                                            <NumericInput
                                              value={Number(bonus.night_percent ?? bonus.percent ?? 0)}
                                              onValueChange={(v) =>
                                                updateBonus(index, "night_percent", v)
                                              }
                                              className="h-9 rounded-lg text-center font-semibold text-sm border-slate-200 bg-white pr-6"
                                            />
                                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                                              %
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="flex items-center gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                                        <span className="text-xs font-medium text-slate-600">
                                          Процент:
                                        </span>
                                        <div className="relative w-28">
                                          <NumericInput
                                            value={Number(bonus.percent ?? 0)}
                                            onValueChange={(v) =>
                                              updateBonus(index, "percent", v)
                                            }
                                            className="h-10 rounded-xl text-center font-semibold text-base border-slate-200 bg-white pr-7"
                                          />
                                          <span className="absolute right-3 top-1/2 -translate-y-1/2 font-medium text-muted-foreground">
                                            %
                                          </span>
                                        </div>
                                      </div>
                                    )
                                  ) : (
                                    <div className="space-y-4">
                                      {(bonus.split_by_shift_type
                                        ? ([
                                            {
                                              field: "day_thresholds" as const,
                                              title: "Дневная смена",
                                              icon: <Sun className="h-4 w-4 text-orange-500" />,
                                              list: bonus.day_thresholds || [],
                                            },
                                            {
                                              field: "night_thresholds" as const,
                                              title: "Ночная смена",
                                              icon: <Moon className="h-4 w-4 text-indigo-500" />,
                                              list: bonus.night_thresholds || [],
                                            },
                                          ] as const)
                                        : ([
                                            {
                                              field: "thresholds" as const,
                                              title: "Ступени процента",
                                              icon: null,
                                              list: bonus.thresholds || [],
                                            },
                                          ] as const)
                                      ).map((group) => (
                                        <div key={group.field} className="space-y-2.5">
                                          <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                              {group.icon}
                                              <Label className="text-xs font-semibold text-slate-700">
                                                {group.title}
                                              </Label>
                                            </div>
                                            <Button
                                              type="button"
                                              variant="outline"
                                              size="sm"
                                              className="h-8 rounded-lg px-3 border-slate-200 text-xs font-medium"
                                              onClick={() => {
                                                const last = group.list[group.list.length - 1];
                                                updateBonus(index, group.field, [
                                                  ...group.list,
                                                  {
                                                    from: last ? (Number(last.from) || 0) + 5000 : 10000,
                                                    percent: last ? (Number(last.percent) || 0) + 1 : 2,
                                                  },
                                                ]);
                                              }}
                                            >
                                              <Plus className="mr-1.5 h-3.5 w-3.5" />
                                              Добавить ступень
                                            </Button>
                                          </div>
                                          <div className="space-y-2">
                                            {group.list.map((thresh, tIdx) => (
                                              <div
                                                key={tIdx}
                                                className="flex flex-col sm:flex-row sm:items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3"
                                              >
                                                <div className="flex-1 flex items-center gap-2">
                                                  <span className="text-xs text-slate-500 whitespace-nowrap">
                                                    От
                                                  </span>
                                                  <div className="relative flex-1">
                                                    <NumericInput
                                                      value={Number(thresh.from || 0)}
                                                      onValueChange={(v) => {
                                                        const next = [...group.list];
                                                        next[tIdx] = { ...thresh, from: v };
                                                        updateBonus(index, group.field, next);
                                                      }}
                                                      className="h-9 rounded-lg border-slate-200 bg-white pr-7 text-sm font-medium"
                                                    />
                                                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                                                      ₽
                                                    </span>
                                                  </div>
                                                </div>
                                                <ArrowRight className="hidden sm:block h-4 w-4 text-slate-400 shrink-0" />
                                                <div className="flex items-center gap-2 sm:w-44">
                                                  <span className="text-xs text-slate-500 whitespace-nowrap">
                                                    Ставка
                                                  </span>
                                                  <div className="relative flex-1">
                                                    <NumericInput
                                                      value={Number(thresh.percent || 0)}
                                                      onValueChange={(v) => {
                                                        const next = [...group.list];
                                                        next[tIdx] = { ...thresh, percent: v };
                                                        updateBonus(index, group.field, next);
                                                      }}
                                                      className="h-9 rounded-lg border-slate-200 bg-white pr-7 text-sm font-semibold text-slate-900"
                                                    />
                                                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
                                                      %
                                                    </span>
                                                  </div>
                                                  <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-9 w-9 rounded-lg hover:bg-rose-50 text-rose-500 shrink-0"
                                                    onClick={() =>
                                                      updateBonus(
                                                        index,
                                                        group.field,
                                                        group.list.filter((_, i) => i !== tIdx),
                                                      )
                                                    }
                                                  >
                                                    <Trash2 className="h-4 w-4" />
                                                  </Button>
                                                </div>
                                              </div>
                                            ))}
                                            {group.list.length === 0 && (
                                              <div className="rounded-xl border border-slate-200 bg-slate-50/50 py-3 text-center text-xs text-slate-500">
                                                Добавьте хотя бы одну ступень
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {bonus.split_by_shift_type && (
                                    <p className="text-xs text-muted-foreground leading-snug">
                                      Расчёт подстраивается автоматически по типу смены (день или ночь) — даже если дневной сотрудник вышел в ночную смену и наоборот.
                                    </p>
                                  )}
                                </div>
                              )}
                              {bonus.type === "fixed" && (
                                <div className="relative max-w-xs group">
                                  <NumericInput
                                    value={Number(bonus.amount ?? 0)}
                                    onValueChange={(v) =>
                                      updateBonus(index, "amount", v)
                                    }
                                    className="h-11 rounded-xl border-slate-200 bg-slate-50 pl-6 pr-12 text-lg font-medium text-slate-700"
                                  />
                                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                                    ₽
                                  </span>
                                </div>
                              )}

                              {bonus.type === "per_unit" && (
                                <div className="flex flex-col gap-4 bg-slate-50 p-6 rounded-2xl border border-slate-100">
                                  <div className="space-y-4">
                                    {(
                                      bonus.rules || [
                                        {
                                          source:
                                            bonus.source || "promo_new_players",
                                          amount: bonus.amount_per_unit || 0,
                                          reward_type: "FIXED" as const,
                                        },
                                      ]
                                    ).map((rule, rIdx) => (
                                      <div
                                        key={rIdx}
                                        className="flex flex-col sm:flex-row sm:items-center gap-4 group/rule bg-white p-4 sm:p-2 rounded-xl border sm:border-0 border-slate-200"
                                      >
                                        <Select
                                          value={rule.reward_type || "FIXED"}
                                          onValueChange={(value) => {
                                            const newRules = [
                                              ...(bonus.rules || [
                                                {
                                                  source:
                                                    bonus.source ||
                                                    "promo_new_players",
                                                  amount:
                                                    bonus.amount_per_unit || 0,
                                                  reward_type: "FIXED" as const,
                                                },
                                              ]),
                                            ];
                                            newRules[rIdx] = {
                                              ...rule,
                                              reward_type: value as
                                                | "FIXED"
                                                | "PERCENT",
                                            };
                                            updateBonus(
                                              index,
                                              "rules",
                                              newRules,
                                            );
                                          }}
                                        >
                                          <SelectTrigger className="w-full sm:w-[130px] h-11 rounded-xl border-slate-200 bg-white font-medium text-sm">
                                            <SelectValue />
                                          </SelectTrigger>
                                          <SelectContent>
                                            <SelectItem value="FIXED">
                                              Фикс (₽)
                                            </SelectItem>
                                            <SelectItem value="PERCENT">
                                              Процент (%)
                                            </SelectItem>
                                          </SelectContent>
                                        </Select>

                                        <div className="relative w-full sm:w-28 flex-shrink-0">
                                          <NumericInput
                                            value={Number(
                                              rule.reward_type === "PERCENT"
                                                ? (rule.percent ?? 0)
                                                : (rule.amount ?? 0),
                                            )}
                                            onValueChange={(v) => {
                                              const newRules = [
                                                ...(bonus.rules || [
                                                  {
                                                    source:
                                                      bonus.source ||
                                                      "promo_new_players",
                                                    amount:
                                                      bonus.amount_per_unit ||
                                                      0,
                                                    reward_type:
                                                      "FIXED" as const,
                                                  },
                                                ]),
                                              ];
                                              if (
                                                rule.reward_type === "PERCENT"
                                              ) {
                                                newRules[rIdx] = {
                                                  ...rule,
                                                  percent: v,
                                                };
                                              } else {
                                                newRules[rIdx] = {
                                                  ...rule,
                                                  amount: v,
                                                };
                                              }
                                              updateBonus(
                                                index,
                                                "rules",
                                                newRules,
                                              );
                                            }}
                                            className="h-11 rounded-xl text-center font-medium text-lg border-slate-200 w-full"
                                          />
                                          <span className="absolute right-3 top-1/2 -translate-y-1/2 font-medium text-muted-foreground">
                                            {rule.reward_type === "PERCENT"
                                              ? "%"
                                              : "₽"}
                                          </span>
                                        </div>
                                        <span className="hidden sm:inline text-xs font-medium text-muted-foreground whitespace-nowrap">
                                          {rule.reward_type === "PERCENT"
                                            ? "от"
                                            : "за 1 ед."}
                                        </span>
                                        <Select
                                          value={rule.source}
                                          onValueChange={(value) => {
                                            const newRules = [
                                              ...(bonus.rules || [
                                                {
                                                  source:
                                                    bonus.source ||
                                                    "promo_new_players",
                                                  amount:
                                                    bonus.amount_per_unit || 0,
                                                  reward_type: "FIXED" as const,
                                                },
                                              ]),
                                            ];
                                            newRules[rIdx] = {
                                              ...rule,
                                              source: value,
                                            };
                                            updateBonus(
                                              index,
                                              "rules",
                                              newRules,
                                            );
                                          }}
                                        >
                                          <SelectTrigger className="flex-1 h-11 rounded-xl border-slate-200 bg-white font-medium text-sm w-full">
                                            <SelectValue placeholder="Выберите показатель" />
                                          </SelectTrigger>
                                          <SelectContent>
                                            {reportMetrics
                                              .filter((m) =>
                                                m.key.startsWith("promo_"),
                                              )
                                              .map((m) => (
                                                <SelectItem
                                                  key={m.key}
                                                  value={m.key}
                                                >
                                                  {m.label}
                                                </SelectItem>
                                              ))}
                                          </SelectContent>
                                        </Select>
                                        {(bonus.rules?.length || 0) > 1 && (
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-9 w-9 rounded-full text-rose-500 hover:bg-rose-50 absolute sm:relative top-2 right-2 sm:top-0 sm:right-0"
                                            onClick={() => {
                                              const newRules = [
                                                ...(bonus.rules || []),
                                              ];
                                              newRules.splice(rIdx, 1);
                                              updateBonus(
                                                index,
                                                "rules",
                                                newRules,
                                              );
                                            }}
                                          >
                                            <Trash2 className="h-4 w-4" />
                                          </Button>
                                        )}
                                      </div>
                                    ))}
                                  </div>

                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="w-full h-10 rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50 bg-white"
                                    onClick={() => {
                                      const currentRules = bonus.rules || [
                                        {
                                          source:
                                            bonus.source || "promo_new_players",
                                          amount: bonus.amount_per_unit || 0,
                                          reward_type: "FIXED" as const,
                                        },
                                      ];
                                      updateBonus(index, "rules", [
                                        ...currentRules,
                                        {
                                          source: "promo_new_players",
                                          amount: 0,
                                          reward_type: "FIXED" as const,
                                        },
                                      ]);
                                    }}
                                  >
                                    <Plus className="h-4 w-4 mr-2" />
                                    Добавить показатель
                                  </Button>

                                  <p className="text-[10px] text-muted-foreground px-1 border-t border-slate-100 pt-3 mt-2 italic">
                                    Сумма бонуса = Σ (цена за ед. × значение
                                    показателя за смену)
                                  </p>
                                </div>
                              )}
                              {bonus.type === "personal_overplan" && (
                                <div className="space-y-4">
                                  <div className="space-y-2">
                                    <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                      Считать бонус от
                                    </Label>
                                    <Select
                                      value={String(
                                        (bonus as any).reward_base || "BASE",
                                      )}
                                      onValueChange={(value) =>
                                        updateBonus(
                                          index,
                                          "reward_base",
                                          value as any,
                                        )
                                      }
                                    >
                                      <SelectTrigger className="h-11 rounded-xl border-slate-200 bg-white font-bold">
                                        <SelectValue placeholder="Выберите базу" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="BASE">
                                          База смены
                                        </SelectItem>
                                        <SelectItem value="METRIC">
                                          Выручка (как в плане)
                                        </SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </div>

                                  <div className="space-y-3 p-4 bg-slate-50/50 rounded-2xl border border-slate-200">
                                    <Label className="text-[10px] font-black uppercase text-slate-700">
                                      Планы по дням недели и сменам
                                    </Label>
                                    <div className="grid sm:grid-cols-2 gap-4">
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Пн (день)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.MON
                                              ?.DAY ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                MON: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.MON || {}),
                                                  DAY: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Пн (ночь)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.MON
                                              ?.NIGHT ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                MON: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.MON || {}),
                                                  NIGHT: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Вт (день)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.TUE
                                              ?.DAY ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                TUE: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.TUE || {}),
                                                  DAY: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Вт (ночь)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.TUE
                                              ?.NIGHT ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                TUE: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.TUE || {}),
                                                  NIGHT: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Ср (день)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.WED
                                              ?.DAY ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                WED: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.WED || {}),
                                                  DAY: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Ср (ночь)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.WED
                                              ?.NIGHT ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                WED: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.WED || {}),
                                                  NIGHT: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                    </div>

                                    <div className="grid sm:grid-cols-2 gap-4">
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Чт (день)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.THU
                                              ?.DAY ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                THU: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.THU || {}),
                                                  DAY: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Чт (ночь)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.THU
                                              ?.NIGHT ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                THU: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.THU || {}),
                                                  NIGHT: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Пт (день)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.FRI
                                              ?.DAY ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                FRI: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.FRI || {}),
                                                  DAY: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Пт (ночь)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.FRI
                                              ?.NIGHT ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                FRI: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.FRI || {}),
                                                  NIGHT: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Сб (день)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.SAT
                                              ?.DAY ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                SAT: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.SAT || {}),
                                                  DAY: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Сб (ночь)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.SAT
                                              ?.NIGHT ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                SAT: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.SAT || {}),
                                                  NIGHT: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Вс (день)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.SUN
                                              ?.DAY ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                SUN: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.SUN || {}),
                                                  DAY: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                          Вс (ночь)
                                        </Label>
                                        <NumericInput
                                          value={Number(
                                            bonus.plan_by_day_of_week?.SUN
                                              ?.NIGHT ??
                                              bonus.plan_per_shift ??
                                              0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "plan_by_day_of_week",
                                              {
                                                ...(bonus.plan_by_day_of_week ||
                                                  {}),
                                                SUN: {
                                                  ...(bonus.plan_by_day_of_week
                                                    ?.SUN || {}),
                                                  NIGHT: v,
                                                },
                                              },
                                            )
                                          }
                                          className="h-11 rounded-xl border-slate-200 bg-white font-bold"
                                        />
                                      </div>
                                    </div>
                                  </div>

                                  <div className="space-y-2">
                                    <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                      Метрика
                                    </Label>
                                    <Select
                                      value={bonus.source || "total_revenue"}
                                      onValueChange={(value) =>
                                        updateBonus(index, "source", value)
                                      }
                                    >
                                      <SelectTrigger className="w-full h-11 rounded-xl border-slate-200 bg-white font-medium text-sm">
                                        <SelectValue placeholder="Выберите показатель" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {metricOptionsForTiers.map((m) => (
                                          <SelectItem key={m.key} value={m.key}>
                                            {m.label}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </div>

                                  <div className="space-y-3 p-4 bg-slate-50/50 rounded-2xl border border-slate-200">
                                    <div className="flex items-center justify-between gap-3">
                                      <Label className="text-[10px] font-black uppercase text-slate-700">
                                        Ступени (перевыполнение → % от базы)
                                      </Label>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-9 rounded-xl border-slate-200"
                                        onClick={() => {
                                          const tiers = Array.isArray(
                                            bonus.tiers,
                                          )
                                            ? bonus.tiers
                                            : [];
                                          updateBonus(index, "tiers", [
                                            ...tiers,
                                            {
                                              from_over_percent: 10,
                                              bonus_percent: 10,
                                            },
                                          ]);
                                        }}
                                      >
                                        <Plus className="mr-2 h-4 w-4" />
                                        Добавить
                                      </Button>
                                    </div>
                                    <div className="space-y-2">
                                      {(Array.isArray(bonus.tiers)
                                        ? bonus.tiers
                                        : []
                                      ).map((t, tIdx) => (
                                        <div
                                          key={tIdx}
                                          className="flex items-center gap-2"
                                        >
                                          <div className="flex-1 bg-white border border-slate-200 rounded-xl p-2">
                                            <div className="grid grid-cols-2 gap-2">
                                              <div className="relative">
                                                <NumericInput
                                                  value={Number(
                                                    t.from_over_percent || 0,
                                                  )}
                                                  onValueChange={(v) => {
                                                    const next = [
                                                      ...(bonus.tiers || []),
                                                    ];
                                                    next[tIdx] = {
                                                      ...t,
                                                      from_over_percent: v,
                                                    };
                                                    next.sort(
                                                      (a, b) =>
                                                        (Number(
                                                          a.from_over_percent,
                                                        ) || 0) -
                                                        (Number(
                                                          b.from_over_percent,
                                                        ) || 0),
                                                    );
                                                    updateBonus(
                                                      index,
                                                      "tiers",
                                                      next,
                                                    );
                                                  }}
                                                  className="h-10 rounded-lg text-center font-bold"
                                                />
                                                <span className="absolute left-2 -top-2 bg-white px-1 text-[8px] font-black text-muted-foreground uppercase rounded">
                                                  Перевыполн. от %
                                                </span>
                                              </div>
                                              <div className="relative">
                                                <NumericInput
                                                  value={Number(
                                                    t.bonus_percent || 0,
                                                  )}
                                                  onValueChange={(v) => {
                                                    const next = [
                                                      ...(bonus.tiers || []),
                                                    ];
                                                    next[tIdx] = {
                                                      ...t,
                                                      bonus_percent: v,
                                                    };
                                                    updateBonus(
                                                      index,
                                                      "tiers",
                                                      next,
                                                    );
                                                  }}
                                                  className="h-10 rounded-lg text-center font-bold"
                                                />
                                                <span className="absolute left-2 -top-2 bg-white px-1 text-[8px] font-black text-muted-foreground uppercase rounded">
                                                  Бонус %
                                                </span>
                                              </div>
                                            </div>
                                          </div>
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="icon"
                                            className="h-10 w-10 rounded-xl border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                            onClick={() => {
                                              const next = (
                                                bonus.tiers || []
                                              ).filter((_, i) => i !== tIdx);
                                              updateBonus(index, "tiers", next);
                                            }}
                                          >
                                            <Trash2 className="h-4 w-4" />
                                          </Button>
                                        </div>
                                      ))}
                                      {(!bonus.tiers ||
                                        bonus.tiers.length === 0) && (
                                        <div className="text-xs text-muted-foreground italic">
                                          Добавьте ступени, чтобы бонус зависел
                                          от перевыполнения.
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}

                              {bonus.type === "progressive_percent" && (
                                <div className="space-y-5">
                                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="space-y-2">
                                      <Label className="text-xs font-medium text-slate-600">
                                        Период расчёта
                                      </Label>
                                      <div className="flex p-1 bg-slate-100 rounded-xl h-10 items-center">
                                        <button
                                          type="button"
                                          className={`flex-1 h-8 rounded-lg text-xs font-medium transition-colors ${!bonus.mode || bonus.mode === "SHIFT" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                          onClick={() =>
                                            toggleBonusPeriod(index, "daily")
                                          }
                                        >
                                          За смену
                                        </button>
                                        <button
                                          type="button"
                                          className={`flex-1 h-8 rounded-lg text-xs font-medium transition-colors ${bonus.mode === "MONTH" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                          onClick={() =>
                                            toggleBonusPeriod(index, "monthly")
                                          }
                                        >
                                          За месяц
                                        </button>
                                      </div>
                                    </div>
                                    <div className="space-y-2">
                                      <Label className="text-xs font-medium text-slate-600">
                                        Тип награды
                                      </Label>
                                      <div className="flex p-1 bg-slate-100 rounded-xl h-10 items-center">
                                        <button
                                          type="button"
                                          className={`flex-1 h-8 rounded-lg text-xs font-medium transition-colors ${!bonus.reward_type || bonus.reward_type === "PERCENT" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                          onClick={() =>
                                            updateBonus(
                                              index,
                                              "reward_type",
                                              "PERCENT",
                                            )
                                          }
                                        >
                                          % Процент
                                        </button>
                                        <button
                                          type="button"
                                          className={`flex-1 h-8 rounded-lg text-xs font-medium transition-colors ${bonus.reward_type === "FIXED" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                          onClick={() =>
                                            updateBonus(
                                              index,
                                              "reward_type",
                                              "FIXED",
                                            )
                                          }
                                        >
                                          ₽ Фикс
                                        </button>
                                      </div>
                                    </div>
                                    <div className="space-y-2">
                                      <Label className="text-xs font-medium text-slate-600">
                                        Что отслеживаем
                                      </Label>
                                      <Select
                                        value={bonus.source || "total"}
                                        onValueChange={(value) =>
                                          updateBonus(index, "source", value)
                                        }
                                      >
                                        <SelectTrigger className="h-10 px-3 rounded-xl border border-slate-200 bg-white font-medium text-sm">
                                          <SelectValue placeholder="Выберите показатель" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {reportMetrics.map((m) => (
                                            <SelectItem key={m.key} value={m.key}>
                                              {m.label}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  </div>

                                  <div className="space-y-3 pt-2">
                                    {bonus.mode !== "MONTH" && (
                                      <div className="flex items-center justify-between gap-2 bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-100">
                                        <span className="text-xs font-medium text-slate-700">
                                          Разные пороги для Дня и Ночи
                                        </span>
                                        <Switch
                                          checked={!!bonus.split_by_shift_type}
                                          onCheckedChange={(checked) => {
                                            if (checked) {
                                              const baseT =
                                                bonus.thresholds && bonus.thresholds.length > 0
                                                  ? bonus.thresholds.map((t) => ({ ...t }))
                                                  : [{ from: 0, percent: 5, amount: 500 }];
                                              updateBonusFields(index, {
                                                split_by_shift_type: true,
                                                day_thresholds:
                                                  bonus.day_thresholds && bonus.day_thresholds.length > 0
                                                    ? bonus.day_thresholds
                                                    : baseT.map((t) => ({ ...t })),
                                                night_thresholds:
                                                  bonus.night_thresholds && bonus.night_thresholds.length > 0
                                                    ? bonus.night_thresholds
                                                    : baseT.map((t) => ({ ...t })),
                                              });
                                            } else {
                                              updateBonus(index, "split_by_shift_type", false);
                                            }
                                          }}
                                          className="data-[state=checked]:bg-slate-900"
                                        />
                                      </div>
                                    )}

                                    {(bonus.mode !== "MONTH" && bonus.split_by_shift_type
                                      ? ([
                                          {
                                            field: "day_thresholds" as const,
                                            title: "Пороги: Дневная смена",
                                            icon: <Sun className="h-4 w-4 text-orange-500" />,
                                            list: bonus.day_thresholds || [],
                                          },
                                          {
                                            field: "night_thresholds" as const,
                                            title: "Пороги: Ночная смена",
                                            icon: <Moon className="h-4 w-4 text-indigo-500" />,
                                            list: bonus.night_thresholds || [],
                                          },
                                        ] as const)
                                      : ([
                                          {
                                            field: "thresholds" as const,
                                            title: "Настройка порогов",
                                            icon: null,
                                            list: bonus.thresholds || [],
                                          },
                                        ] as const)
                                    ).map((group) => (
                                      <div key={group.field} className="space-y-2.5">
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex items-center gap-2">
                                            {group.icon}
                                            <Label className="text-xs font-medium text-slate-600">
                                              {group.title}
                                            </Label>
                                          </div>
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-8 rounded-lg px-3 border-slate-200 text-xs font-medium"
                                            onClick={() => {
                                              updateBonus(index, group.field, [
                                                ...group.list,
                                                { from: 0, percent: 5, amount: 500 },
                                              ]);
                                            }}
                                          >
                                            <Plus className="mr-1.5 h-3.5 w-3.5" />
                                            Добавить порог
                                          </Button>
                                        </div>

                                        <div className="space-y-2.5">
                                          {group.list.map((thresh, tIdx) => (
                                            <div
                                              key={tIdx}
                                              className="flex flex-col sm:flex-row sm:items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3"
                                            >
                                              <div className="flex-1 flex items-center gap-2">
                                                <span className="text-xs text-slate-500 whitespace-nowrap">
                                                  {bonus.mode === "MONTH"
                                                    ? "За месяц от"
                                                    : "Порог от"}
                                                </span>
                                                <div className="relative flex-1">
                                                  <NumericInput
                                                    value={Number(thresh.from || 0)}
                                                    onValueChange={(v) => {
                                                      const newT = [...group.list];
                                                      newT[tIdx] = {
                                                        ...thresh,
                                                        from: v,
                                                      };
                                                      updateBonus(
                                                        index,
                                                        group.field,
                                                        newT,
                                                      );
                                                    }}
                                                    className="h-9 rounded-lg border-slate-200 bg-white pr-7 text-sm font-medium"
                                                  />
                                                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                                                    ₽
                                                  </span>
                                                </div>
                                              </div>
                                              <ArrowRight className="hidden sm:block h-4 w-4 text-slate-400 shrink-0" />
                                              <div className="flex items-center gap-2 sm:w-44">
                                                <span className="text-xs text-slate-500 whitespace-nowrap">
                                                  Награда
                                                </span>
                                                <div className="relative flex-1">
                                                  {!bonus.reward_type ||
                                                  bonus.reward_type === "PERCENT" ? (
                                                    <>
                                                      <NumericInput
                                                        value={Number(
                                                          thresh.percent || 0,
                                                        )}
                                                        onValueChange={(v) => {
                                                          const newT = [...group.list];
                                                          newT[tIdx] = {
                                                            ...thresh,
                                                            percent: v,
                                                          };
                                                          updateBonus(
                                                            index,
                                                            group.field,
                                                            newT,
                                                          );
                                                        }}
                                                        className="h-9 rounded-lg border-slate-200 bg-white pr-7 text-sm font-semibold text-slate-900"
                                                      />
                                                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
                                                        %
                                                      </span>
                                                    </>
                                                  ) : (
                                                    <>
                                                      <NumericInput
                                                        value={Number(
                                                          thresh.amount || 0,
                                                        )}
                                                        onValueChange={(v) => {
                                                          const newT = [...group.list];
                                                          newT[tIdx] = {
                                                            ...thresh,
                                                            amount: v,
                                                          };
                                                          updateBonus(
                                                            index,
                                                            group.field,
                                                            newT,
                                                          );
                                                        }}
                                                        className="h-9 rounded-lg border-slate-200 bg-white pr-7 text-sm font-semibold text-slate-900"
                                                      />
                                                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
                                                        ₽
                                                      </span>
                                                    </>
                                                  )}
                                                </div>
                                                <Button
                                                  type="button"
                                                  variant="ghost"
                                                  size="icon"
                                                  className="h-9 w-9 rounded-lg hover:bg-rose-50 text-rose-500 shrink-0"
                                                  onClick={() => {
                                                    updateBonus(
                                                      index,
                                                      group.field,
                                                      group.list.filter(
                                                        (_, i) => i !== tIdx,
                                                      ),
                                                    );
                                                  }}
                                                >
                                                  <Trash2 className="h-4 w-4" />
                                                </Button>
                                              </div>
                                            </div>
                                          ))}
                                          {group.list.length === 0 && (
                                            <div className="rounded-xl border border-slate-200 bg-slate-50/50 py-4 text-center text-xs text-slate-500">
                                              Добавьте хотя бы один порог расчёта
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {bonus.type === "checklist" && (
                                <div className="space-y-4">
                                  <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                      <Label className="text-[10px] font-black uppercase text-muted-foreground">
                                        Шаблон
                                      </Label>
                                      <Select
                                        value={
                                          bonus.checklist_template_id?.toString() ||
                                          ""
                                        }
                                        onValueChange={(value) =>
                                          updateBonus(
                                            index,
                                            "checklist_template_id",
                                            value ? parseInt(value) : null,
                                          )
                                        }
                                      >
                                        <SelectTrigger className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white font-medium text-sm">
                                          <SelectValue placeholder="Все чек-листы" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="none">
                                            Все чек-листы
                                          </SelectItem>
                                          {checklistTemplates.map((t) => (
                                            <SelectItem
                                              key={t.id}
                                              value={t.id.toString()}
                                            >
                                              {t.name}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    </div>
                                    <div className="space-y-2">
                                      <Label className="text-xs font-medium text-slate-600">
                                        Период
                                      </Label>
                                      <div className="flex p-1 bg-slate-100 rounded-xl h-10 items-center">
                                        <button
                                          type="button"
                                          className={`flex-1 h-8 rounded-lg text-xs font-medium transition-colors ${bonus.mode === "SHIFT" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                          onClick={() =>
                                            updateBonus(index, "mode", "SHIFT")
                                          }
                                        >
                                          Смена
                                        </button>
                                        <button
                                          type="button"
                                          className={`flex-1 h-8 rounded-lg text-xs font-medium transition-colors ${bonus.mode === "MONTH" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                          onClick={() =>
                                            updateBonus(index, "mode", "MONTH")
                                          }
                                        >
                                          Месяц
                                        </button>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="space-y-3 p-4 bg-slate-50/70 rounded-xl border border-slate-200">
                                    <div className="flex items-center justify-between gap-2">
                                      <Label className="text-xs font-medium text-slate-600">
                                        Настройка порогов
                                      </Label>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-8 rounded-lg px-3 border-slate-200 bg-white text-xs font-medium"
                                        onClick={() =>
                                          updateBonus(
                                            index,
                                            "checklist_thresholds",
                                            [
                                              ...(bonus.checklist_thresholds ||
                                                []),
                                              { min_score: 90, amount: 300 },
                                            ],
                                          )
                                        }
                                      >
                                        <Plus className="mr-1.5 h-3.5 w-3.5" />
                                        Добавить порог
                                      </Button>
                                    </div>
                                    <div className="space-y-2">
                                      {(
                                        bonus.checklist_thresholds || [
                                          { min_score: 90, amount: 500 },
                                        ]
                                      ).map((thresh, thIdx) => (
                                        <div
                                          key={thIdx}
                                          className="flex items-center gap-2.5"
                                        >
                                          <div className="flex-1 flex items-center gap-2">
                                            <span className="text-xs text-slate-500 whitespace-nowrap">
                                              Оценка от
                                            </span>
                                            <div className="relative flex-1">
                                              <NumericInput
                                                value={Number(
                                                  thresh.min_score || 0,
                                                )}
                                                onValueChange={(v) => {
                                                  const newT = [
                                                    ...(bonus.checklist_thresholds ||
                                                      []),
                                                  ];
                                                  newT[thIdx] = {
                                                    ...thresh,
                                                    min_score: v,
                                                  };
                                                  updateBonus(
                                                    index,
                                                    "checklist_thresholds",
                                                    newT,
                                                  );
                                                }}
                                                className="h-9 rounded-lg border-slate-200 bg-white pr-7 text-sm font-medium"
                                              />
                                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                                                %
                                              </span>
                                            </div>
                                          </div>
                                          <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />
                                          <div className="relative w-28">
                                            <NumericInput
                                              value={Number(thresh.amount || 0)}
                                              onValueChange={(v) => {
                                                const newT = [
                                                  ...(bonus.checklist_thresholds ||
                                                    []),
                                                ];
                                                newT[thIdx] = {
                                                  ...thresh,
                                                  amount: v,
                                                };
                                                updateBonus(
                                                  index,
                                                  "checklist_thresholds",
                                                  newT,
                                                );
                                              }}
                                              className="h-9 rounded-lg border-slate-200 bg-white pr-7 text-sm font-semibold text-slate-900"
                                            />
                                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                                              ₽
                                            </span>
                                          </div>
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="h-9 w-9 text-rose-500 hover:bg-rose-50 shrink-0"
                                            onClick={() => {
                                              const newT = (
                                                bonus.checklist_thresholds || []
                                              ).filter((_, i) => i !== thIdx);
                                              updateBonus(
                                                index,
                                                "checklist_thresholds",
                                                newT,
                                              );
                                            }}
                                          >
                                            <Trash2 className="h-4 w-4" />
                                          </Button>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Maintenance KPI Settings */}
                              {bonus.type === "maintenance_kpi" && (
                                <div className="space-y-4">
                                  <div className="space-y-2">
                                    <Label className="text-xs font-medium text-slate-600">
                                      Режим оплаты
                                    </Label>
                                    <div className="flex p-1 bg-slate-100 rounded-xl h-10 items-center w-fit">
                                      <button
                                        type="button"
                                        className={`px-4 h-8 rounded-lg text-xs font-medium transition-colors ${bonus.calculation_mode === "PER_TASK" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                        onClick={() =>
                                          updateBonus(
                                            index,
                                            "calculation_mode",
                                            "PER_TASK",
                                          )
                                        }
                                      >
                                        За задачу
                                      </button>
                                      <button
                                        type="button"
                                        className={`px-4 h-8 rounded-lg text-xs font-medium transition-colors ${bonus.calculation_mode === "MONTHLY" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                        onClick={() =>
                                          updateBonus(
                                            index,
                                            "calculation_mode",
                                            "MONTHLY",
                                          )
                                        }
                                      >
                                        Бонус за месяц
                                      </button>
                                    </div>
                                  </div>

                                  {bonus.calculation_mode === "PER_TASK" ? (
                                    <div className="space-y-4 p-4 bg-slate-50/70 rounded-xl border border-slate-200">
                                      <div className="space-y-2">
                                        <Label className="text-xs font-medium text-slate-600">
                                          Тип оплаты за задачу
                                        </Label>
                                        <div className="flex p-1 bg-slate-100 rounded-xl h-10 items-center w-fit">
                                          <button
                                            type="button"
                                            className={`px-4 h-8 rounded-lg text-xs font-medium transition-colors ${!bonus.per_equipment_type_rewards?.length ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                            onClick={() =>
                                              updateBonus(
                                                index,
                                                "per_equipment_type_rewards",
                                                undefined,
                                              )
                                            }
                                          >
                                            Единая сумма
                                          </button>
                                          <button
                                            type="button"
                                            className={`px-4 h-8 rounded-lg text-xs font-medium transition-colors ${bonus.per_equipment_type_rewards?.length ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                                            onClick={() => {
                                              if (
                                                !bonus
                                                  .per_equipment_type_rewards
                                                  ?.length &&
                                                equipmentTypes.length > 0
                                              ) {
                                                const defaultRewards =
                                                  equipmentTypes
                                                    .slice(0, 3)
                                                    .map((et) => ({
                                                      equipment_type_code:
                                                        et.code,
                                                      equipment_type_name:
                                                        et.name_ru ||
                                                        et.name ||
                                                        et.code,
                                                      amount:
                                                        Number(bonus.amount) ||
                                                        50,
                                                    }));
                                                updateBonus(
                                                  index,
                                                  "per_equipment_type_rewards",
                                                  defaultRewards,
                                                );
                                              }
                                            }}
                                          >
                                            По типу оборудования
                                          </button>
                                        </div>
                                      </div>

                                      {!bonus.per_equipment_type_rewards
                                        ?.length ? (
                                        <div className="flex items-center gap-3">
                                          <span className="text-xs font-medium text-slate-600">
                                            Выплачивать
                                          </span>
                                          <div className="relative w-32">
                                            <NumericInput
                                              value={Number(bonus.amount ?? 0)}
                                              onValueChange={(v) =>
                                                updateBonus(index, "amount", v)
                                              }
                                              className="h-10 rounded-xl pl-4 pr-8 font-semibold text-slate-900 border-slate-200 bg-white"
                                            />
                                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
                                              ₽
                                            </span>
                                          </div>
                                          <span className="text-xs font-medium text-slate-600">
                                            за каждую задачу
                                          </span>
                                        </div>
                                      ) : (
                                        <div className="space-y-3">
                                          <Label className="text-xs font-medium text-slate-600">
                                            Вознаграждение по типам оборудования
                                          </Label>
                                          {bonus.per_equipment_type_rewards?.map(
                                            (reward, rewardIdx) => (
                                              <div
                                                key={rewardIdx}
                                                className="flex items-center gap-2 bg-white/50 p-2 rounded-xl"
                                              >
                                                <div className="flex-1 min-w-0">
                                                  <Select
                                                    value={
                                                      reward.equipment_type_code
                                                    }
                                                    onValueChange={(code) => {
                                                      const type =
                                                        equipmentTypes.find(
                                                          (et) =>
                                                            et.code === code,
                                                        );
                                                      const newRewards = [
                                                        ...(bonus.per_equipment_type_rewards ||
                                                          []),
                                                      ];
                                                      newRewards[rewardIdx] = {
                                                        ...reward,
                                                        equipment_type_code:
                                                          code,
                                                        equipment_type_name:
                                                          type?.name_ru ||
                                                          type?.name ||
                                                          code,
                                                      };
                                                      updateBonus(
                                                        index,
                                                        "per_equipment_type_rewards",
                                                        newRewards,
                                                      );
                                                    }}
                                                  >
                                                    <SelectTrigger className="h-9 rounded-lg bg-white text-xs font-medium">
                                                      <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                      {equipmentTypes
                                                        .filter(
                                                          (et) =>
                                                            !bonus.per_equipment_type_rewards?.some(
                                                              (r, i) =>
                                                                i !==
                                                                  rewardIdx &&
                                                                r.equipment_type_code ===
                                                                  et.code,
                                                            ),
                                                        )
                                                        .map((et) => (
                                                          <SelectItem
                                                            key={et.code}
                                                            value={et.code}
                                                          >
                                                            {et.name_ru ||
                                                              et.name ||
                                                              et.code}
                                                          </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                  </Select>
                                                </div>
                                                <div className="relative w-24">
                                                  <NumericInput
                                                    value={reward.amount}
                                                    onValueChange={(v) => {
                                                      const newRewards = [
                                                        ...(bonus.per_equipment_type_rewards ||
                                                          []),
                                                      ];
                                                      newRewards[rewardIdx] = {
                                                        ...reward,
                                                        amount: v,
                                                      };
                                                      updateBonus(
                                                        index,
                                                        "per_equipment_type_rewards",
                                                        newRewards,
                                                      );
                                                    }}
                                                    className="h-9 rounded-lg pl-3 pr-8 font-bold text-xs text-indigo-700 border-indigo-200 bg-white"
                                                  />
                                                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-black text-indigo-400">
                                                    ₽
                                                  </span>
                                                </div>
                                                <Button
                                                  type="button"
                                                  variant="ghost"
                                                  size="icon"
                                                  className="h-8 w-8 text-red-400 shrink-0"
                                                  onClick={() => {
                                                    const newRewards = (
                                                      bonus.per_equipment_type_rewards ||
                                                      []
                                                    ).filter(
                                                      (_, i) => i !== rewardIdx,
                                                    );
                                                    updateBonus(
                                                      index,
                                                      "per_equipment_type_rewards",
                                                      newRewards.length > 0
                                                        ? newRewards
                                                        : undefined,
                                                    );
                                                  }}
                                                >
                                                  <Trash2 className="h-3 w-3" />
                                                </Button>
                                              </div>
                                            ),
                                          )}
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="w-full h-9 border-dashed border-indigo-200 text-[10px] font-bold uppercase tracking-wider text-indigo-600 hover:bg-indigo-100/50"
                                            onClick={() => {
                                              const availableTypes =
                                                equipmentTypes.filter(
                                                  (et) =>
                                                    !bonus.per_equipment_type_rewards?.some(
                                                      (r) =>
                                                        r.equipment_type_code ===
                                                        et.code,
                                                    ),
                                                );
                                              if (availableTypes.length > 0) {
                                                const newType =
                                                  availableTypes[0];
                                                const newRewards = [
                                                  ...(bonus.per_equipment_type_rewards ||
                                                    []),
                                                  {
                                                    equipment_type_code:
                                                      newType.code,
                                                    equipment_type_name:
                                                      newType.name_ru ||
                                                      newType.name ||
                                                      newType.code,
                                                    amount:
                                                      Number(bonus.amount) ||
                                                      50,
                                                  },
                                                ];
                                                updateBonus(
                                                  index,
                                                  "per_equipment_type_rewards",
                                                  newRewards,
                                                );
                                              }
                                            }}
                                          >
                                            + Добавить тип оборудования
                                          </Button>
                                          <div className="text-xs text-slate-500 bg-white border border-slate-200 rounded-lg p-2.5">
                                            Типы без настройки получат базовую
                                            сумму:{" "}
                                            <span className="font-semibold text-slate-900">
                                              {Number(bonus.amount) || 0} ₽
                                            </span>
                                          </div>
                                        </div>
                                      )}

                                      <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                                        <Checkbox
                                          id={`auto-create-${index}`}
                                          checked={
                                            bonus.auto_create_next_task !==
                                            false
                                          }
                                          onCheckedChange={(
                                            checked: boolean | "indeterminate",
                                          ) =>
                                            updateBonus(
                                              index,
                                              "auto_create_next_task",
                                              checked === true
                                                ? undefined
                                                : false,
                                            )
                                          }
                                          className="data-[state=checked]:bg-slate-900 data-[state=checked]:border-slate-900"
                                        />
                                        <Label
                                          htmlFor={`auto-create-${index}`}
                                          className="text-xs font-medium text-slate-700 cursor-pointer"
                                        >
                                          Автоматически создавать следующую
                                          задачу после завершения
                                        </Label>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-4">
                                      <div className="space-y-3 p-4 bg-slate-50/70 rounded-xl border border-slate-200">
                                        <div className="flex items-center justify-between gap-2">
                                          <Label className="text-xs font-medium text-slate-600">
                                            Настройка порогов
                                          </Label>
                                          <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-8 rounded-lg px-3 border-slate-200 bg-white text-xs font-medium"
                                            onClick={() =>
                                              updateBonus(
                                                index,
                                                "efficiency_thresholds",
                                                [
                                                  ...(bonus.efficiency_thresholds ||
                                                    []),
                                                  {
                                                    from_percent: 0,
                                                    amount: 1000,
                                                  },
                                                ],
                                              )
                                            }
                                          >
                                            <Plus className="mr-1.5 h-3.5 w-3.5" />
                                            Добавить уровень
                                          </Button>
                                        </div>
                                        <div className="space-y-2">
                                          {bonus.efficiency_thresholds?.map(
                                            (thresh, thIdx) => (
                                              <div
                                                key={thIdx}
                                                className="flex items-center gap-2.5"
                                              >
                                                <div className="flex-1 flex items-center gap-2">
                                                  <span className="text-xs text-slate-500 whitespace-nowrap">
                                                    Выполнено от
                                                  </span>
                                                  <div className="relative flex-1">
                                                    <NumericInput
                                                      value={Number(
                                                        thresh.from_percent ||
                                                          0,
                                                      )}
                                                      onValueChange={(v) => {
                                                        const newT = [
                                                          ...bonus.efficiency_thresholds!,
                                                        ];
                                                        newT[thIdx] = {
                                                          ...thresh,
                                                          from_percent: v,
                                                        };
                                                        updateBonus(
                                                          index,
                                                          "efficiency_thresholds",
                                                          newT,
                                                        );
                                                      }}
                                                      className="h-9 rounded-lg border-slate-200 bg-white pr-7 text-sm font-medium"
                                                    />
                                                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                                                      %
                                                    </span>
                                                  </div>
                                                </div>
                                                <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />
                                                <div className="relative w-28">
                                                  <NumericInput
                                                    value={Number(
                                                      thresh.amount || 0,
                                                    )}
                                                    onValueChange={(v) => {
                                                      const newT = [
                                                        ...bonus.efficiency_thresholds!,
                                                      ];
                                                      newT[thIdx] = {
                                                        ...thresh,
                                                        amount: v,
                                                      };
                                                      updateBonus(
                                                        index,
                                                        "efficiency_thresholds",
                                                        newT,
                                                      );
                                                    }}
                                                    className="h-9 rounded-lg border-slate-200 bg-white pr-7 text-sm font-semibold text-slate-900"
                                                  />
                                                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                                                    ₽
                                                  </span>
                                                </div>
                                                <Button
                                                  type="button"
                                                  variant="ghost"
                                                  size="icon"
                                                  className="h-9 w-9 text-rose-500 hover:bg-rose-50 shrink-0"
                                                  onClick={() =>
                                                    updateBonus(
                                                      index,
                                                      "efficiency_thresholds",
                                                      bonus.efficiency_thresholds?.filter(
                                                        (_, i) => i !== thIdx,
                                                      ),
                                                    )
                                                  }
                                                >
                                                  <Trash2 className="h-4 w-4" />
                                                </Button>
                                              </div>
                                            ),
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  )}

                                  <div className="mt-4 rounded-2xl border border-rose-100 bg-rose-50/50 p-4">
                                    <div className="text-[10px] font-black uppercase tracking-widest text-rose-600 mb-3">
                                      Штраф за просрочку обслуживания
                                    </div>
                                    <div className="grid gap-3 md:grid-cols-3">
                                      <div className="relative">
                                        <NumericInput
                                          value={Number(
                                            bonus.overdue_tolerance_days ?? 0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "overdue_tolerance_days",
                                              Math.max(0, Math.trunc(v)),
                                            )
                                          }
                                          className="h-10 rounded-xl"
                                        />
                                        <span className="absolute left-3 -top-2 bg-white px-1 text-[8px] font-black uppercase text-muted-foreground rounded">
                                          Льготные дни
                                        </span>
                                      </div>

                                      <div className="relative">
                                        <Select
                                          value={
                                            bonus.overdue_penalty_mode || "NONE"
                                          }
                                          onValueChange={(value) =>
                                            updateBonus(
                                              index,
                                              "overdue_penalty_mode",
                                              value,
                                            )
                                          }
                                        >
                                          <SelectTrigger className="h-10 rounded-xl">
                                            <SelectValue />
                                          </SelectTrigger>
                                          <SelectContent>
                                            <SelectItem value="NONE">
                                              Без штрафа
                                            </SelectItem>
                                            <SelectItem value="FIXED_PER_TASK">
                                              Фикс за задачу
                                            </SelectItem>
                                            <SelectItem value="FIXED_PER_DAY">
                                              Фикс за день
                                            </SelectItem>
                                            <SelectItem value="PERCENT_OF_REWARD">
                                              % от награды
                                            </SelectItem>
                                          </SelectContent>
                                        </Select>
                                        <span className="absolute left-3 -top-2 bg-white px-1 text-[8px] font-black uppercase text-muted-foreground rounded">
                                          Тип штрафа
                                        </span>
                                      </div>

                                      <div className="relative">
                                        <NumericInput
                                          value={Number(
                                            bonus.overdue_penalty_amount ?? 0,
                                          )}
                                          onValueChange={(v) =>
                                            updateBonus(
                                              index,
                                              "overdue_penalty_amount",
                                              v,
                                            )
                                          }
                                          className="h-10 rounded-xl"
                                        />
                                        <span className="absolute left-3 -top-2 bg-white px-1 text-[8px] font-black uppercase text-muted-foreground rounded">
                                          Размер штрафа
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setActiveTab("base")}
                    className="h-10 rounded-xl px-4 border-slate-200 font-medium"
                  >
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Назад: База
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setActiveTab("example")}
                    className="h-10 rounded-xl px-5 bg-slate-900 text-white hover:bg-slate-800 font-medium"
                  >
                    Далее: Проверка расчёта
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        <TabsContent
          value="example"
          className="space-y-6"
        >
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="p-5 sm:p-6 space-y-6">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-slate-900">Пример расчёта</h2>
                  <p className="text-sm text-slate-500">
                    Введите цифры и посмотрите детальный разбор: база, бонусы,
                    удержания и итог к выплате
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex p-1 bg-slate-100 rounded-xl h-10 items-center">
                    <button
                      type="button"
                      onClick={() => setExamplePreviewMode("shift")}
                      className={`px-4 h-8 rounded-lg text-sm font-medium transition-all ${examplePreviewMode === "shift" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                    >
                      Смена
                    </button>
                    <button
                      type="button"
                      onClick={() => setExamplePreviewMode("month")}
                      className={`px-4 h-8 rounded-lg text-sm font-medium transition-all ${examplePreviewMode === "month" ? "bg-white text-slate-900" : "text-slate-500 hover:text-slate-900"}`}
                    >
                      Месяц
                    </button>
                  </div>
                  <Button
                    onClick={() =>
                      examplePreviewMode === "month"
                        ? handleCalculateMonthPreview()
                        : handleCalculatePreview()
                    }
                    disabled={isPreviewLoading}
                    className="h-10 rounded-xl px-5 gap-2 bg-slate-900 text-white hover:bg-slate-800"
                  >
                    {isPreviewLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Calculator className="h-4 w-4" />
                    )}
                    Рассчитать
                  </Button>
                </div>
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <Card className="rounded-2xl border-slate-200 shadow-none">
                  <CardHeader>
                    <CardTitle className="text-base">Исходные данные</CardTitle>
                    <CardDescription>
                      Это не сохраняется — только для проверки логики
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label className="text-sm font-medium">
                          Часы в смене
                        </Label>
                        <NumericInput
                          value={Number(exampleHours || 0)}
                          onValueChange={setExampleHours}
                          className="h-11 rounded-xl"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-sm font-medium">
                          Бар (в счёт зарплаты)
                        </Label>
                        <NumericInput
                          value={Number(exampleBarPurchases || 0)}
                          onValueChange={setExampleBarPurchases}
                          className="h-11 rounded-xl"
                        />
                      </div>
                    </div>

                    {(hasPersonalOverplan ||
                      formula.base.day_rate !== undefined ||
                      formula.base.night_rate !== undefined ||
                      formula.bonuses.some((b) => b.split_by_shift_type)) && (
                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label className="text-sm font-medium">
                            Тип смены
                          </Label>
                          <Select
                            value={exampleShiftType}
                            onValueChange={(v: any) => setExampleShiftType(v)}
                          >
                            <SelectTrigger className="h-11 rounded-xl bg-white border-slate-200">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="DAY">День</SelectItem>
                              <SelectItem value="NIGHT">Ночь</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        {hasPersonalOverplan && (
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">
                              День недели
                            </Label>
                            <Select
                              value={exampleDayOfWeek}
                              onValueChange={(v: any) => setExampleDayOfWeek(v)}
                            >
                              <SelectTrigger className="h-11 rounded-xl bg-white border-slate-200">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="MON">Пн</SelectItem>
                                <SelectItem value="TUE">Вт</SelectItem>
                                <SelectItem value="WED">Ср</SelectItem>
                                <SelectItem value="THU">Чт</SelectItem>
                                <SelectItem value="FRI">Пт</SelectItem>
                                <SelectItem value="SAT">Сб</SelectItem>
                                <SelectItem value="SUN">Вс</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <Label className="text-sm font-medium">
                          Выручка смены
                        </Label>
                        {needsCashCardSplit && (
                          <Badge
                            variant="outline"
                            className="bg-slate-50 text-slate-700 border-slate-200"
                          >
                            Итого:{" "}
                            {Number(exampleRevenueCash || 0) +
                              Number(exampleRevenueCard || 0)}{" "}
                            ₽
                          </Badge>
                        )}
                      </div>
                      {needsCashCardSplit ? (
                        <div className="grid sm:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">
                              Наличные
                            </Label>
                            <NumericInput
                              value={Number(exampleRevenueCash || 0)}
                              onValueChange={setExampleRevenueCash}
                              className="h-11 rounded-xl"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">
                              Безнал
                            </Label>
                            <NumericInput
                              value={Number(exampleRevenueCard || 0)}
                              onValueChange={setExampleRevenueCard}
                              className="h-11 rounded-xl"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <NumericInput
                            value={Number(exampleShiftRevenue || 0)}
                            onValueChange={setExampleShiftRevenue}
                            className="h-11 rounded-xl"
                          />
                        </div>
                      )}

                      {formula.base.type === "hourly" && (
                        <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-1">
                          <div className="flex items-center justify-between">
                            <div className="text-sm font-medium">
                              Эффективная ставка (₽/ч)
                            </div>
                            <div className="text-sm font-bold">
                              {effectiveHourlyRateForExample ?? 0}
                            </div>
                          </div>
                          {baseTierExplanation && (
                            <div className="text-[11px] text-muted-foreground truncate">
                              {baseTierExplanation}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {(examplePreviewMode === "month" ||
                      monthlyBonuses.length > 0) && (
                      <div className="space-y-4 pt-4 border-t border-slate-100">
                        <div className="flex items-center justify-between gap-3 flex-wrap">
                          <div>
                            <p className="text-sm font-medium">
                              Контекст месяца
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {examplePreviewMode === "month"
                                ? "Используется для расчёта зарплаты за месяц и KPI “за месяц”"
                                : "Нужен для KPI “за месяц” (ступени масштабируются по отработанным сменам)"}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge
                              variant="outline"
                              className="bg-slate-50 text-slate-700 border-slate-200"
                            >
                              Норма: {standardMonthlyShifts} смен
                            </Badge>
                            {examplePreviewMode === "month" && (
                              <Button
                                type="button"
                                variant="outline"
                                className="h-11 rounded-xl px-4 border-slate-200"
                                onClick={addMonthSpecialShift}
                              >
                                <Plus className="mr-2 h-4 w-4" />
                                Особая смена
                              </Button>
                            )}
                          </div>
                        </div>

                        <div className="grid sm:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">
                              {examplePreviewMode === "month"
                                ? "Смен в месяце (всего)"
                                : "Смен отработано за месяц"}
                            </Label>
                            <NumericInput
                              value={Number(exampleMonthShiftsWorked || 0)}
                              onValueChange={setExampleMonthShiftsWorked}
                              className="h-11 rounded-xl"
                            />
                          </div>
                          {examplePreviewMode === "month" ? (
                            <div className="space-y-2">
                              <Label className="text-sm font-medium">
                                Смен по шаблону
                              </Label>
                              <Input
                                type="number"
                                value={Math.max(
                                  0,
                                  Number(exampleMonthShiftsWorked || 0) -
                                    monthSpecialShifts.length,
                                )}
                                disabled
                                className="h-11 rounded-xl"
                              />
                            </div>
                          ) : null}
                        </div>

                        {examplePreviewMode === "month" &&
                          monthSpecialShifts.length > 0 && (
                            <div className="space-y-3">
                              <Label className="text-sm font-medium">
                                Особые смены
                              </Label>
                              <div className="space-y-3">
                                {monthSpecialShifts.map((s, idx) => (
                                  <div
                                    key={s.id}
                                    className="rounded-2xl border border-slate-200 bg-white p-4"
                                  >
                                    <div className="flex items-center justify-between gap-3">
                                      <div className="text-sm font-medium">
                                        Особая смена #{idx + 1}
                                      </div>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        className="h-10 w-10 rounded-xl border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                        onClick={() =>
                                          removeMonthSpecialShift(s.id)
                                        }
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </Button>
                                    </div>
                                    {hasPersonalOverplan && (
                                      <div className="grid sm:grid-cols-2 gap-4 mt-4">
                                        <div className="space-y-2">
                                          <Label className="text-sm font-medium">
                                            Тип смены
                                          </Label>
                                          <Select
                                            value={s.shift_type}
                                            onValueChange={(v: any) =>
                                              updateMonthSpecialShift(s.id, {
                                                shift_type: v,
                                              })
                                            }
                                          >
                                            <SelectTrigger className="h-11 rounded-xl bg-white border-slate-200">
                                              <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                              <SelectItem value="DAY">
                                                День
                                              </SelectItem>
                                              <SelectItem value="NIGHT">
                                                Ночь
                                              </SelectItem>
                                            </SelectContent>
                                          </Select>
                                        </div>
                                        <div className="space-y-2">
                                          <Label className="text-sm font-medium">
                                            День недели
                                          </Label>
                                          <Select
                                            value={s.day_of_week}
                                            onValueChange={(v: any) =>
                                              updateMonthSpecialShift(s.id, {
                                                day_of_week: v,
                                              })
                                            }
                                          >
                                            <SelectTrigger className="h-11 rounded-xl bg-white border-slate-200">
                                              <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                              <SelectItem value="MON">
                                                Пн
                                              </SelectItem>
                                              <SelectItem value="TUE">
                                                Вт
                                              </SelectItem>
                                              <SelectItem value="WED">
                                                Ср
                                              </SelectItem>
                                              <SelectItem value="THU">
                                                Чт
                                              </SelectItem>
                                              <SelectItem value="FRI">
                                                Пт
                                              </SelectItem>
                                              <SelectItem value="SAT">
                                                Сб
                                              </SelectItem>
                                              <SelectItem value="SUN">
                                                Вс
                                              </SelectItem>
                                            </SelectContent>
                                          </Select>
                                        </div>
                                      </div>
                                    )}
                                    <div className="grid sm:grid-cols-2 gap-4 mt-4">
                                      <div className="space-y-2">
                                        <Label className="text-sm font-medium">
                                          Часы
                                        </Label>
                                        <NumericInput
                                          value={Number(s.hours || 0)}
                                          onValueChange={(v) =>
                                            updateMonthSpecialShift(s.id, {
                                              hours: v,
                                            })
                                          }
                                          className="h-11 rounded-xl"
                                        />
                                      </div>
                                      <div className="space-y-2">
                                        <Label className="text-sm font-medium">
                                          Бар
                                        </Label>
                                        <NumericInput
                                          value={Number(s.bar_purchases || 0)}
                                          onValueChange={(v) =>
                                            updateMonthSpecialShift(s.id, {
                                              bar_purchases: v,
                                            })
                                          }
                                          className="h-11 rounded-xl"
                                        />
                                      </div>
                                    </div>
                                    <div className="mt-4 space-y-3">
                                      <div className="flex items-center justify-between">
                                        <Label className="text-sm font-medium">
                                          Выручка смены
                                        </Label>
                                        {needsCashCardSplit && (
                                          <Badge
                                            variant="outline"
                                            className="bg-slate-50 text-slate-700 border-slate-200"
                                          >
                                            Итого:{" "}
                                            {Number(s.revenue_cash || 0) +
                                              Number(s.revenue_card || 0)}{" "}
                                            ₽
                                          </Badge>
                                        )}
                                      </div>
                                      {needsCashCardSplit ? (
                                        <div className="grid sm:grid-cols-2 gap-4">
                                          <div className="space-y-2">
                                            <Label className="text-sm font-medium">
                                              Наличные
                                            </Label>
                                            <NumericInput
                                              value={Number(
                                                s.revenue_cash ?? 0,
                                              )}
                                              onValueChange={(v) =>
                                                updateMonthSpecialShift(s.id, {
                                                  revenue_cash: v,
                                                })
                                              }
                                              className="h-11 rounded-xl"
                                            />
                                          </div>
                                          <div className="space-y-2">
                                            <Label className="text-sm font-medium">
                                              Безнал
                                            </Label>
                                            <NumericInput
                                              value={Number(
                                                s.revenue_card ?? 0,
                                              )}
                                              onValueChange={(v) =>
                                                updateMonthSpecialShift(s.id, {
                                                  revenue_card: v,
                                                })
                                              }
                                              className="h-11 rounded-xl"
                                            />
                                          </div>
                                        </div>
                                      ) : (
                                        <div className="space-y-2">
                                          <NumericInput
                                            value={Number(s.revenue || 0)}
                                            onValueChange={(v) =>
                                              updateMonthSpecialShift(s.id, {
                                                revenue: v,
                                              })
                                            }
                                            className="h-11 rounded-xl"
                                          />
                                        </div>
                                      )}
                                    </div>

                                    {shiftChecklistTemplateIds.length > 0 && (
                                      <div className="mt-4 space-y-3">
                                        <Label className="text-sm font-medium">
                                          Чек-листы смены (оценка, %)
                                        </Label>
                                        <div className="grid sm:grid-cols-2 gap-4">
                                          {shiftChecklistTemplateIds.map(
                                            (tid) => (
                                              <div
                                                key={tid}
                                                className="space-y-2"
                                              >
                                                <Label className="text-sm font-medium">
                                                  {checklistTemplateLabel(tid)}
                                                </Label>
                                                <NumericInput
                                                  value={Number(
                                                    (s.checklistScores || {})[
                                                      String(tid)
                                                    ] ??
                                                      exampleChecklistScores[
                                                        String(tid)
                                                      ] ??
                                                      100,
                                                  )}
                                                  onValueChange={(v) =>
                                                    updateMonthSpecialShiftChecklistScore(
                                                      s.id,
                                                      tid,
                                                      v,
                                                    )
                                                  }
                                                  className="h-11 rounded-xl"
                                                />
                                              </div>
                                            ),
                                          )}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                        {(() => {
                          const keys = monthlyMetricKeys.filter(
                            (k) =>
                              ![
                                "maintenance_raw_sum",
                                "maintenance_tasks_completed",
                                "maintenance_tasks_assigned",
                              ].includes(k),
                          );
                          if (keys.length === 0) return null;

                          return (
                            <div className="space-y-3">
                              <Label className="text-sm font-medium">
                                Показатели за месяц
                              </Label>
                              <div className="grid sm:grid-cols-2 gap-4">
                                {keys.map((k) => {
                                  const label =
                                    k === "total_revenue"
                                      ? "Выручка за месяц"
                                      : k === "revenue_cash"
                                        ? "Выручка за месяц (наличные)"
                                        : k === "revenue_card"
                                          ? "Выручка за месяц (безнал)"
                                          : reportMetrics.find(
                                              (m) => m.key === k,
                                            )?.label || k;
                                  return (
                                    <div key={k} className="space-y-2">
                                      <Label className="text-sm font-medium">
                                        {label}
                                      </Label>
                                      <NumericInput
                                        value={Number(
                                          exampleMonthMetricOverrides[k] ?? 0,
                                        )}
                                        onValueChange={(v) =>
                                          setExampleMonthMetricOverrides(
                                            (prev) => ({ ...prev, [k]: v }),
                                          )
                                        }
                                        className="h-11 rounded-xl"
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })()}

                        {monthlyBonuses.some(
                          (b) => b.type === "maintenance_kpi",
                        ) && (
                          <div className="space-y-3">
                            <Label className="text-sm font-medium">
                              Обслуживание за месяц
                            </Label>
                            <div className="grid sm:grid-cols-2 gap-4">
                              <div className="space-y-2">
                                <Label className="text-sm font-medium">
                                  Задач выполнено
                                </Label>
                                <NumericInput
                                  value={Number(
                                    exampleMaintenanceTasksCompleted || 0,
                                  )}
                                  onValueChange={
                                    setExampleMaintenanceTasksCompleted
                                  }
                                  className="h-11 rounded-xl"
                                />
                              </div>
                              <div className="space-y-2">
                                <Label className="text-sm font-medium">
                                  Задач назначено
                                </Label>
                                <NumericInput
                                  value={Number(
                                    exampleMaintenanceTasksAssigned || 0,
                                  )}
                                  onValueChange={
                                    setExampleMaintenanceTasksAssigned
                                  }
                                  className="h-11 rounded-xl"
                                />
                              </div>
                            </div>
                            {(() => {
                              const maintenanceKpi = monthlyBonuses.find(
                                (b) => b.type === "maintenance_kpi",
                              );
                              if (
                                !maintenanceKpi?.per_equipment_type_rewards
                                  ?.length
                              )
                                return null;
                              return (
                                <div className="space-y-2 pt-2">
                                  <Label className="text-sm font-medium">
                                    Задачи по типам оборудования
                                  </Label>
                                  <div className="grid sm:grid-cols-3 gap-3">
                                    {maintenanceKpi.per_equipment_type_rewards.map(
                                      (reward: any) => (
                                        <div
                                          key={reward.equipment_type_code}
                                          className="space-y-1"
                                        >
                                          <Label className="text-xs font-medium text-muted-foreground">
                                            {reward.equipment_type_name}
                                          </Label>
                                          <NumericInput
                                            value={
                                              exampleMaintenanceTasksByType[
                                                reward.equipment_type_code
                                              ] || 0
                                            }
                                            onValueChange={(v) =>
                                              setExampleMaintenanceTasksByType(
                                                (prev) => ({
                                                  ...prev,
                                                  [reward.equipment_type_code]:
                                                    v,
                                                }),
                                              )
                                            }
                                            className="h-9 rounded-lg"
                                            placeholder="0"
                                          />
                                        </div>
                                      ),
                                    )}
                                  </div>
                                </div>
                              );
                            })()}
                            <div className="space-y-2 pt-2">
                              <Label className="text-xs font-medium text-muted-foreground">
                                Сумма вознаграждения (рассчитывается)
                              </Label>
                              <div className="flex items-center h-11 px-4 rounded-xl bg-muted/50 border text-sm font-medium">
                                {Number(
                                  exampleReportMetricsForPreview.maintenance_raw_sum ||
                                    0,
                                ).toLocaleString("ru-RU")}{" "}
                                ₽
                              </div>
                            </div>
                          </div>
                        )}

                        {(() => {
                          const templateIds = Array.from(
                            new Set(
                              monthlyBonuses
                                .filter((b) => b.type === "checklist")
                                .map((b) => Number(b.checklist_template_id))
                                .filter(Boolean),
                            ),
                          );
                          if (templateIds.length === 0) return null;

                          return (
                            <div className="space-y-3">
                              <Label className="text-sm font-medium">
                                Чек-листы за месяц (средняя оценка, %)
                              </Label>
                              <div className="grid sm:grid-cols-2 gap-4">
                                {templateIds.map((id) => (
                                  <div key={id} className="space-y-2">
                                    <Label className="text-sm font-medium">
                                      {checklistTemplateLabel(id)}
                                    </Label>
                                    <NumericInput
                                      value={Number(
                                        exampleMonthChecklistScores[
                                          String(id)
                                        ] ?? 100,
                                      )}
                                      onValueChange={(v) =>
                                        setExampleMonthChecklistScores(
                                          (prev) => ({
                                            ...prev,
                                            [String(id)]: v,
                                          }),
                                        )
                                      }
                                      className="h-11 rounded-xl"
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {hasMaintenanceKpi && (
                      <div className="space-y-3">
                        <Label className="text-sm font-medium">
                          Обслуживание (KPI)
                        </Label>
                        <div className="grid sm:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">
                              Задач выполнено
                            </Label>
                            <NumericInput
                              value={Number(
                                exampleMaintenanceTasksCompleted || 0,
                              )}
                              onValueChange={
                                setExampleMaintenanceTasksCompleted
                              }
                              className="h-11 rounded-xl"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">
                              Задач назначено
                            </Label>
                            <NumericInput
                              value={Number(
                                exampleMaintenanceTasksAssigned || 0,
                              )}
                              onValueChange={setExampleMaintenanceTasksAssigned}
                              className="h-11 rounded-xl"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">
                              Штраф за просрочку
                            </Label>
                            <NumericInput
                              value={Number(exampleMaintenancePenalty || 0)}
                              onValueChange={setExampleMaintenancePenalty}
                              className="h-11 rounded-xl"
                            />
                          </div>
                        </div>
                        {(() => {
                          const maintenanceKpi = formula.bonuses.find(
                            (b) => b.type === "maintenance_kpi",
                          );
                          if (
                            !maintenanceKpi?.per_equipment_type_rewards?.length
                          )
                            return null;
                          return (
                            <div className="space-y-2 pt-2">
                              <Label className="text-sm font-medium">
                                Задачи по типам оборудования
                              </Label>
                              <div className="grid sm:grid-cols-3 gap-3">
                                {maintenanceKpi.per_equipment_type_rewards.map(
                                  (reward: any) => (
                                    <div
                                      key={reward.equipment_type_code}
                                      className="space-y-1"
                                    >
                                      <Label className="text-xs font-medium text-muted-foreground">
                                        {reward.equipment_type_name}
                                      </Label>
                                      <NumericInput
                                        value={
                                          exampleMaintenanceTasksByType[
                                            reward.equipment_type_code
                                          ] || 0
                                        }
                                        onValueChange={(v) =>
                                          setExampleMaintenanceTasksByType(
                                            (prev) => ({
                                              ...prev,
                                              [reward.equipment_type_code]: v,
                                            }),
                                          )
                                        }
                                        className="h-9 rounded-lg"
                                        placeholder="0"
                                      />
                                    </div>
                                  ),
                                )}
                              </div>
                            </div>
                          );
                        })()}
                        <div className="space-y-2 pt-2">
                          <Label className="text-xs font-medium text-muted-foreground">
                            Сумма вознаграждения (рассчитывается)
                          </Label>
                          <div className="flex items-center h-11 px-4 rounded-xl bg-muted/50 border text-sm font-medium">
                            {Number(
                              exampleReportMetricsForPreview.maintenance_raw_sum ||
                                0,
                            ).toLocaleString("ru-RU")}{" "}
                            ₽
                          </div>
                        </div>
                      </div>
                    )}

                    {(() => {
                      const excluded = new Set([
                        "total_revenue",
                        "revenue_cash",
                        "revenue_card",
                        "maintenance_raw_sum",
                        "maintenance_tasks_completed",
                        "maintenance_tasks_assigned",
                        "maintenance_overdue_penalty_applied",
                      ]);
                      const keys = requiredMetricKeys.filter(
                        (k) => !excluded.has(k),
                      );
                      if (keys.length === 0) return null;

                      return (
                        <div className="space-y-3">
                          <Label className="text-sm font-medium">
                            Показатели для KPI/бонусов
                          </Label>
                          <div className="grid sm:grid-cols-2 gap-4">
                            {keys.map((k) => {
                              const label =
                                reportMetrics.find((m) => m.key === k)?.label ||
                                k;
                              return (
                                <div key={k} className="space-y-2">
                                  <Label className="text-sm font-medium">
                                    {label}
                                  </Label>
                                  <NumericInput
                                    value={Number(
                                      exampleMetricOverrides[k] ?? 0,
                                    )}
                                    onValueChange={(v) =>
                                      setExampleMetricOverrides((prev) => ({
                                        ...prev,
                                        [k]: v,
                                      }))
                                    }
                                    className="h-11 rounded-xl"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    {(() => {
                      const shiftChecklists = formula.bonuses.filter(
                        (b) => b.type === "checklist" && b.mode !== "MONTH",
                      );
                      const templateIds = Array.from(
                        new Set(
                          shiftChecklists
                            .map((b) => Number(b.checklist_template_id))
                            .filter(Boolean),
                        ),
                      );
                      const hasAllChecklists = shiftChecklists.some(
                        (b) => !b.checklist_template_id,
                      );
                      if (templateIds.length === 0 && !hasAllChecklists)
                        return null;

                      return (
                        <div className="space-y-3">
                          <Label className="text-sm font-medium">
                            Чек-листы
                          </Label>
                          <div className="grid sm:grid-cols-2 gap-4">
                            {hasAllChecklists && (
                              <div className="space-y-2">
                                <Label className="text-sm font-medium">
                                  Все чек-листы (%)
                                </Label>
                                <NumericInput
                                  value={Number(
                                    exampleChecklistScores["all"] ?? 100,
                                  )}
                                  onValueChange={(v) =>
                                    setExampleChecklistScores((prev) => ({
                                      ...prev,
                                      all: v,
                                    }))
                                  }
                                  className="h-11 rounded-xl"
                                />
                              </div>
                            )}
                            {templateIds.map((id) => (
                              <div key={id} className="space-y-2">
                                <Label className="text-sm font-medium">
                                  {checklistTemplateLabel(id)}
                                </Label>
                                <NumericInput
                                  value={Number(
                                    exampleChecklistScores[String(id)] ?? 100,
                                  )}
                                  onValueChange={(v) =>
                                    setExampleChecklistScores((prev) => ({
                                      ...prev,
                                      [String(id)]: v,
                                    }))
                                  }
                                  className="h-11 rounded-xl"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </CardContent>
                </Card>

                <Card className="rounded-2xl border-slate-200 shadow-none">
                  <CardHeader>
                    <CardTitle className="text-base">Результат</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    {examplePreviewMode === "shift" ? (
                      !previewResult ? (
                        <div className="text-sm text-muted-foreground">
                          Нажмите “Рассчитать”, чтобы увидеть разбор.
                        </div>
                      ) : (
                        <div className="space-y-6">
                          <div className="grid sm:grid-cols-2 gap-4">
                            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                              <div className="text-xs text-muted-foreground">
                                Итого зарплата
                              </div>
                              <div className="text-xl font-bold">
                                {formatRub(
                                  Number(previewResult?.breakdown?.total || 0) +
                                    Number(
                                      personalOverplanAdjustment?.total || 0,
                                    ),
                                )}{" "}
                                ₽
                              </div>
                            </div>
                            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                              <div className="text-xs text-muted-foreground">
                                Итого виртуальный баланс
                              </div>
                              <div className="text-xl font-bold">
                                {formatRub(
                                  Number(
                                    previewResult?.breakdown
                                      ?.virtual_balance_total || 0,
                                  ) +
                                    Number(
                                      personalOverplanAdjustment?.virtual || 0,
                                    ),
                                )}{" "}
                                ₽
                              </div>
                            </div>
                            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                              <div className="text-xs text-muted-foreground">
                                К выдаче в конце смены
                              </div>
                              <div className="text-xl font-bold">
                                {formatRub(
                                  Number(
                                    previewResult?.breakdown?.instant_payout ||
                                      0,
                                  ) +
                                    Number(
                                      personalOverplanAdjustment?.instant || 0,
                                    ),
                                )}{" "}
                                ₽
                              </div>
                            </div>
                            <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                              <div className="text-xs text-muted-foreground">
                                В накопление (зарплата)
                              </div>
                              <div className="text-xl font-bold">
                                {formatRub(
                                  Number(
                                    previewResult?.breakdown?.accrued_payout ||
                                      0,
                                  ) +
                                    Number(
                                      personalOverplanAdjustment?.accrued || 0,
                                    ),
                                )}{" "}
                                ₽
                              </div>
                            </div>
                          </div>

                          <div className="rounded-2xl border border-slate-200 p-4">
                            <div className="flex items-center justify-between">
                              <div className="text-sm font-medium">База</div>
                              <div className="text-sm font-bold">
                                {formatRub(previewResult?.breakdown?.base ?? 0)}{" "}
                                ₽
                              </div>
                            </div>
                          </div>

                          {Array.isArray(previewResult?.breakdown?.bonuses) &&
                            previewResult.breakdown.bonuses.length > 0 && (
                              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                                <div className="text-sm font-medium">
                                  KPI и бонусы
                                </div>
                                <div className="space-y-2">
                                  {previewResult.breakdown.bonuses.map(
                                    (b: any, idx: number) => (
                                      <div
                                        key={idx}
                                        className="flex items-center justify-between gap-3 text-sm"
                                      >
                                        <div className="flex-1 min-w-0">
                                          <div className="truncate font-medium text-slate-800">
                                            {b.name}
                                          </div>
                                          {(() => {
                                            const line = explainBonusLine(b);
                                            if (!line) return null;
                                            return (
                                              <div className="text-[11px] text-muted-foreground whitespace-normal break-words leading-snug">
                                                {line}
                                              </div>
                                            );
                                          })()}
                                        </div>
                                        <div className="font-bold whitespace-nowrap">
                                          {formatRub(b.amount)} ₽
                                        </div>
                                      </div>
                                    ),
                                  )}
                                </div>
                              </div>
                            )}

                          {Array.isArray(
                            previewResult?.breakdown?.deductions,
                          ) &&
                            previewResult.breakdown.deductions.length > 0 && (
                              <div className="rounded-2xl border border-rose-200 bg-rose-50/30 p-4 space-y-3">
                                <div className="text-sm font-medium text-rose-700">
                                  Удержания
                                </div>
                                <div className="space-y-2">
                                  {previewResult.breakdown.deductions.map(
                                    (d: any, idx: number) => (
                                      <div
                                        key={idx}
                                        className="flex items-center justify-between text-sm"
                                      >
                                        <div className="text-rose-700 truncate pr-3">
                                          {d.name}
                                        </div>
                                        <div className="font-bold whitespace-nowrap text-rose-700">
                                          -{formatRub(d.amount)} ₽
                                        </div>
                                      </div>
                                    ),
                                  )}
                                </div>
                              </div>
                            )}

                          {monthlyBonuses.length > 0 && (
                            <div className="rounded-2xl border border-slate-200 p-4 space-y-4">
                              <div className="flex items-center justify-between gap-3 flex-wrap">
                                <div className="text-sm font-medium">
                                  KPI и бонусы за месяц
                                </div>
                                <Badge
                                  variant="outline"
                                  className="bg-slate-50 text-slate-700 border-slate-200"
                                >
                                  Масштаб: {monthlyKpiPreview.shiftsWorked}/
                                  {monthlyKpiPreview.standard} смен (×
                                  {monthlyKpiPreview.scale?.toFixed(2)})
                                </Badge>
                              </div>

                              <div className="grid sm:grid-cols-2 gap-4">
                                <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                                  <div className="text-xs text-muted-foreground">
                                    Итого за месяц (деньги)
                                  </div>
                                  <div className="text-lg font-bold">
                                    {formatRub(
                                      monthlyKpiPreview.totalReal ?? 0,
                                    )}{" "}
                                    ₽
                                  </div>
                                </div>
                                <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                                  <div className="text-xs text-muted-foreground">
                                    Итого за месяц (депозит)
                                  </div>
                                  <div className="text-lg font-bold">
                                    {formatRub(
                                      monthlyKpiPreview.totalVirtual ?? 0,
                                    )}{" "}
                                    ₽
                                  </div>
                                </div>
                              </div>

                              <div className="space-y-2">
                                {monthlyKpiPreview.items.map(
                                  (it: any, idx: number) => (
                                    <div
                                      key={idx}
                                      className="flex items-center justify-between gap-3 text-sm"
                                    >
                                      <div className="flex-1 min-w-0">
                                        <div
                                          className={cn(
                                            "truncate font-medium",
                                            it.isActive
                                              ? "text-slate-800"
                                              : "text-slate-500",
                                          )}
                                        >
                                          {it.name}
                                        </div>
                                        {it.logic && (
                                          <div className="text-[11px] text-muted-foreground whitespace-normal break-words leading-snug">
                                            {it.logic}
                                          </div>
                                        )}
                                      </div>
                                      <div
                                        className={cn(
                                          "font-bold whitespace-nowrap",
                                          it.isActive
                                            ? "text-slate-900"
                                            : "text-slate-400",
                                        )}
                                      >
                                        {formatRub(it.amount)} ₽
                                      </div>
                                    </div>
                                  ),
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    ) : !monthPreview ? (
                      <div className="text-sm text-muted-foreground">
                        Нажмите “Рассчитать”, чтобы увидеть зарплату за месяц.
                      </div>
                    ) : (
                      <div className="space-y-6">
                        <div className="grid sm:grid-cols-2 gap-4">
                          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                            <div className="text-xs text-muted-foreground">
                              Итого зарплата за месяц
                            </div>
                            <div className="text-xl font-bold">
                              {formatRub(monthPreview?.totals?.real ?? 0)} ₽
                            </div>
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                            <div className="text-xs text-muted-foreground">
                              Итого депозит за месяц
                            </div>
                            <div className="text-xl font-bold">
                              {formatRub(monthPreview?.totals?.virtual ?? 0)} ₽
                            </div>
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                            <div className="text-xs text-muted-foreground">
                              Выплачено в течение месяца
                            </div>
                            <div className="text-xl font-bold">
                              {formatRub(monthPreview?.totals?.instant ?? 0)} ₽
                            </div>
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                            <div className="text-xs text-muted-foreground">
                              К выплате в конце месяца
                            </div>
                            <div className="text-xl font-bold">
                              {formatRub(monthPreview?.totals?.accrued ?? 0)} ₽
                            </div>
                          </div>
                        </div>

                        <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                          <div className="flex items-center justify-between gap-3 flex-wrap">
                            <div className="text-sm font-medium">Смены</div>
                            <Badge
                              variant="outline"
                              className="bg-slate-50 text-slate-700 border-slate-200"
                            >
                              {monthPreview?.templateCount ?? 0} по шаблону +{" "}
                              {monthPreview?.specialCount ?? 0} особых ={" "}
                              {monthPreview?.totalCount ?? 0}
                            </Badge>
                          </div>
                          <div className="space-y-2">
                            <div className="flex items-center justify-between text-sm">
                              <div className="text-muted-foreground truncate pr-3">
                                Шаблонные смены
                              </div>
                              <div className="font-bold whitespace-nowrap">
                                {formatRub(
                                  Number(
                                    monthPreview?.typical?.result?.breakdown
                                      ?.total || 0,
                                  ) * Number(monthPreview?.templateCount || 0),
                                )}{" "}
                                ₽
                              </div>
                            </div>
                            {Array.isArray(monthPreview?.special) &&
                              monthPreview.special.length > 0 &&
                              monthPreview.special.map(
                                (s: any, idx: number) => (
                                  <div
                                    key={s.id}
                                    className="flex items-center justify-between text-sm"
                                  >
                                    <div className="text-muted-foreground truncate pr-3">
                                      Особая смена #{idx + 1}
                                    </div>
                                    <div className="font-bold whitespace-nowrap">
                                      {formatRub(
                                        s?.result?.breakdown?.total ?? 0,
                                      )}{" "}
                                      ₽
                                    </div>
                                  </div>
                                ),
                              )}
                          </div>
                          <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-sm">
                            <div className="font-medium">Итого по сменам</div>
                            <div className="font-bold">
                              {formatRub(monthPreview?.shifts?.real ?? 0)} ₽
                            </div>
                          </div>
                        </div>

                        {monthShiftBreakdown && (
                          <>
                            <div className="rounded-2xl border border-slate-200 p-4">
                              <div className="flex items-center justify-between">
                                <div className="text-sm font-medium">
                                  База (по сменам)
                                </div>
                                <div className="text-sm font-bold">
                                  {formatRub(monthShiftBreakdown.base)} ₽
                                </div>
                              </div>
                            </div>

                            {monthShiftBreakdown.bonuses.length > 0 && (
                              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                                <div className="text-sm font-medium">
                                  KPI и бонусы (по сменам)
                                </div>
                                <div className="space-y-2">
                                  {monthShiftBreakdown.bonuses.map(
                                    (b: any, idx: number) => (
                                      <div
                                        key={idx}
                                        className="flex items-center justify-between gap-3 text-sm"
                                      >
                                        <div className="flex-1 min-w-0">
                                          <div className="truncate font-medium text-slate-800">
                                            {b.name}
                                          </div>
                                          {(() => {
                                            const line = b.sample
                                              ? explainBonusLine(b.sample)
                                              : null;
                                            if (!line) return null;
                                            return (
                                              <div className="text-[11px] text-muted-foreground whitespace-normal break-words leading-snug">
                                                {line}
                                              </div>
                                            );
                                          })()}
                                        </div>
                                        <div className="font-bold whitespace-nowrap">
                                          {formatRub(b.amount)} ₽
                                        </div>
                                      </div>
                                    ),
                                  )}
                                </div>
                              </div>
                            )}

                            {monthShiftBreakdown.deductions.length > 0 && (
                              <div className="rounded-2xl border border-rose-200 bg-rose-50/30 p-4 space-y-3">
                                <div className="text-sm font-medium text-rose-700">
                                  Удержания (по сменам)
                                </div>
                                <div className="space-y-2">
                                  {monthShiftBreakdown.deductions.map(
                                    (d: any, idx: number) => (
                                      <div
                                        key={idx}
                                        className="flex items-center justify-between text-sm"
                                      >
                                        <div className="text-rose-700 truncate pr-3">
                                          {d.name}
                                        </div>
                                        <div className="font-bold whitespace-nowrap text-rose-700">
                                          -{formatRub(d.amount)} ₽
                                        </div>
                                      </div>
                                    ),
                                  )}
                                </div>
                              </div>
                            )}
                          </>
                        )}

                        {monthlyBonuses.length > 0 && (
                          <div className="rounded-2xl border border-slate-200 p-4 space-y-4">
                            <div className="flex items-center justify-between gap-3 flex-wrap">
                              <div className="text-sm font-medium">
                                KPI и бонусы за месяц
                              </div>
                              <Badge
                                variant="outline"
                                className="bg-slate-50 text-slate-700 border-slate-200"
                              >
                                Масштаб: {monthPreview?.monthly?.shiftsWorked}/
                                {monthPreview?.monthly?.standard} смен (×
                                {monthPreview?.monthly?.scale?.toFixed(2)})
                              </Badge>
                            </div>

                            <div className="grid sm:grid-cols-2 gap-4">
                              <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                                <div className="text-xs text-muted-foreground">
                                  Итого за месяц (деньги)
                                </div>
                                <div className="text-lg font-bold">
                                  {formatRub(
                                    monthPreview?.monthly?.totalReal ?? 0,
                                  )}{" "}
                                  ₽
                                </div>
                              </div>
                              <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                                <div className="text-xs text-muted-foreground">
                                  Итого за месяц (депозит)
                                </div>
                                <div className="text-lg font-bold">
                                  {formatRub(
                                    monthPreview?.monthly?.totalVirtual ?? 0,
                                  )}{" "}
                                  ₽
                                </div>
                              </div>
                            </div>

                            <div className="space-y-2">
                              {monthPreview?.monthly?.items?.map(
                                (it: any, idx: number) => (
                                  <div
                                    key={idx}
                                    className="flex items-center justify-between gap-3 text-sm"
                                  >
                                    <div className="flex-1 min-w-0">
                                      <div
                                        className={cn(
                                          "truncate font-medium",
                                          it.isActive
                                            ? "text-slate-800"
                                            : "text-slate-500",
                                        )}
                                      >
                                        {it.name}
                                      </div>
                                      {it.logic && (
                                        <div className="text-[11px] text-muted-foreground whitespace-normal break-words leading-snug">
                                          {it.logic}
                                        </div>
                                      )}
                                    </div>
                                    <div
                                      className={cn(
                                        "font-bold whitespace-nowrap",
                                        it.isActive
                                          ? "text-slate-900"
                                          : "text-slate-400",
                                      )}
                                    >
                                      {formatRub(it.amount)} ₽
                                    </div>
                                  </div>
                                ),
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
