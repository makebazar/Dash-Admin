"use client";

import { useEffect, useState } from "react";
import {
  Shield,
  Loader2,
  Check,
  AlertTriangle,
  Settings2,
  Users,
  LayoutDashboard,
  Clock,
  Box,
  DollarSign,
  Info,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  PageShell,
  PageHeader,
  PageSkeleton,
  EmptyState,
} from "@/components/layout/PageShell";

type AccessLevel = "none" | "view" | "edit";

interface Role {
  id: number;
  name: string;
  employee_access_settings: Record<string, any>;
}

const MODULE_LABELS: Record<string, { label: string; desc: string }> = {
  employees_access: {
    label: "Управление сотрудниками",
    desc: "Доступ к списку команды, найму и профилям",
  },
  salaries_access: {
    label: "Зарплаты",
    desc: "Расчет, выплаты, штрафы и бонусы",
  },
  schedule_access: {
    label: "График смен",
    desc: "Просмотр и редактирование графиков",
  },
  requests_access: {
    label: "Запросы",
    desc: "Обработка отгулов, замен и обращений",
  },
  shifts_access: {
    label: "История смен",
    desc: "Просмотр закрытых смен и отчетов",
  },
  reviews_access: {
    label: "Центр проверок (Оценки)",
    desc: "Аудиты рабочих мест, фотоотчеты",
  },
  tasks_access: {
    label: "Сервисные задачи",
    desc: "Тех. обслуживание, прачечная",
  },
  inventory_access: { label: "Склад", desc: "Учет товаров, приход, списания" },
  equipment_access: {
    label: "Оборудование",
    desc: "Добавление ПК, ремонт, перемещения",
  },
  signage_access: {
    label: "Управление экранами",
    desc: "Телевизоры и трансляции",
  },
  finance_access: { label: "Финансы", desc: "P&L, расходы, доходы, кассы" },
  dashboard_access: {
    label: "Аналитика (Дашборд)",
    desc: "Главные цифры клуба",
  },
  kb_access: { label: "База знаний", desc: "Создание и редактирование статей" },
  settings_general_access: {
    label: "Общие настройки",
    desc: "Конфигурация, таймзоны, режимы работы",
  },
  settings_salary_access: {
    label: "Настройки зарплат",
    desc: "Схемы, ставки, параметры KPI",
  },
  settings_reports_access: {
    label: "Шаблоны отчетов",
    desc: "Конфигурация кассовых отчетов",
  },
  settings_checklists_access: {
    label: "Настройки чеклистов",
    desc: "Задачи на смену, приемка/сдача",
  },
};

const EMPLOYEE_FLAGS: Record<
  string,
  {
    label: string;
    desc: string;
    type: "boolean" | "select";
    options?: { value: string; label: string }[];
  }
> = {
  shift_start_enabled: {
    label: "Разрешить начало смены",
    desc: "Доступ к кнопке открытия смены",
    type: "boolean",
  },
  shift_end_mode: {
    label: "Режим закрытия смены",
    desc: "Требуется ли кассовый отчет при закрытии",
    type: "select",
    options: [
      { value: "FULL_REPORT", label: "Полный кассовый отчет" },
      { value: "NO_REPORT", label: "Без отчета" },
    ],
  },
  handover_checklist_on_start: {
    label: "Чеклист при открытии",
    desc: "Проверка оборудования и зон",
    type: "select",
    options: [
      { value: "DISABLED", label: "Отключен" },
      { value: "OPTIONAL", label: "По желанию" },
      { value: "REQUIRED", label: "Обязателен" },
    ],
  },
  closing_checklist_enabled: {
    label: "Чеклист при закрытии",
    desc: "Финальная проверка зон перед уходом",
    type: "boolean",
  },
  shift_zone_handover_enabled: {
    label: "Передача зон (принятие смены)",
    desc: "Инвентаризация холодильников/витрин",
    type: "boolean",
  },
  inventory_actions_enabled: {
    label: "Действия со складом на смене",
    desc: "Списания, приход, продажа",
    type: "boolean",
  },
  maintenance_enabled: {
    label: "Работа с задачами",
    desc: "Обслуживание ПК, прачечная",
    type: "boolean",
  },
  schedule_enabled: {
    label: "Просмотр своего графика",
    desc: "Доступ к календарю смен",
    type: "boolean",
  },
  requests_enabled: {
    label: "Отправка запросов",
    desc: "Замена, больничный, аванс",
    type: "boolean",
  },
  workstations_view_enabled: {
    label: "Мониторинг рабочих мест",
    desc: "Просмотр статуса ПК в зале",
    type: "boolean",
  },
};

export default function AccessSettingsPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const [clubId, setClubId] = useState("");
  const [roles, setRoles] = useState<Role[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    params.then((p) => {
      setClubId(p.clubId);
      fetchRoles(p.clubId);
    });
  }, [params]);

  const fetchRoles = async (id: string) => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/clubs/${id}/settings/permissions`);
      const data = await res.json();
      if (res.ok) {
        setRoles(data.roles || []);
        setCanEdit(!!data.canEdit);
        if (data.roles?.length > 0 && !selectedRoleId) {
          setSelectedRoleId(data.roles[0].id);
        }
      }
    } catch (error) {
      console.error("Error fetching roles:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateSetting = async (
    roleId: number,
    key: string,
    value: any,
  ) => {
    if (!canEdit) return;
    const role = roles.find((r) => r.id === roleId);
    if (!role) return;

    const newSettings = { ...role.employee_access_settings, [key]: value };

    // Optimistic update
    setRoles(
      roles.map((r) =>
        r.id === roleId ? { ...r, employee_access_settings: newSettings } : r,
      ),
    );

    setIsSaving(true);
    setSaveSuccess(false);
    try {
      const res = await fetch(`/api/clubs/${clubId}/settings/permissions`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleId,
          employee_access_settings: newSettings,
        }),
      });
      if (res.ok) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2000);
      } else {
        fetchRoles(clubId);
      }
    } catch (error) {
      console.error("Error updating role:", error);
      fetchRoles(clubId);
    } finally {
      setIsSaving(false);
    }
  };

  const selectedRole = roles.find((r) => r.id === selectedRoleId);
  const isEmployeeOnly = !!selectedRole?.employee_access_settings.employee_only;
  const isFullAccess = !!selectedRole?.employee_access_settings.is_full_access;
  const cabinetModulesDisabled = !canEdit || isEmployeeOnly || isFullAccess;

  if (isLoading && roles.length === 0) {
    return (
      <PageShell maxWidth="6xl">
        <PageHeader
          title="Доступ и роли"
          description="Настройте права для кастомизируемых ролей в вашем клубе"
        />
        <PageSkeleton embedded statsCount={0} showFilters={false} rowsCount={4} />
      </PageShell>
    );
  }

  return (
    <PageShell maxWidth="6xl">
      <PageHeader
        title="Доступ и роли"
        description="Настройте права для кастомизируемых ролей в вашем клубе"
        hideMobileBar
      >
        <div className="flex items-center gap-2">
          {!canEdit && (
            <Badge
              variant="outline"
              className="border-slate-200 bg-slate-50 text-slate-600 font-medium"
            >
              Только просмотр
            </Badge>
          )}
          {isSaving ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Сохранение…
            </span>
          ) : saveSuccess ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-900">
              <Check className="h-3.5 w-3.5" />
              Сохранено
            </span>
          ) : null}
        </div>
      </PageHeader>

      {roles.length === 0 ? (
        <EmptyState
          title="Нет настраиваемых ролей"
          description="Обратитесь к главному администратору, чтобы добавить роли для настройки в клубе."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-16">
          {/* Roles List */}
          <div className="lg:col-span-4 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 px-1">
              Настраиваемые роли ({roles.length})
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {roles.map((role) => {
                const isSelected = selectedRoleId === role.id;
                const roleEmployeeOnly =
                  !!role.employee_access_settings.employee_only;
                const roleFullAccess =
                  !!role.employee_access_settings.is_full_access;

                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => setSelectedRoleId(role.id)}
                    className={cn(
                      "w-full text-left p-3.5 rounded-2xl border transition-colors",
                      isSelected
                        ? "bg-slate-900 border-slate-900 text-white"
                        : "bg-white border-slate-200 hover:border-slate-300 text-slate-900",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Shield
                          className={cn(
                            "h-4 w-4 shrink-0",
                            isSelected ? "text-slate-300" : "text-slate-400",
                          )}
                        />
                        <span className="text-sm font-semibold truncate">
                          {role.name}
                        </span>
                      </div>
                      {roleFullAccess ? (
                        <Badge
                          variant="outline"
                          className={cn(
                            "shrink-0 text-[10px] font-medium",
                            isSelected
                              ? "border-slate-700 bg-slate-800 text-slate-200"
                              : "border-slate-200 bg-slate-50 text-slate-700",
                          )}
                        >
                          Полный доступ
                        </Badge>
                      ) : roleEmployeeOnly ? (
                        <Badge
                          variant="outline"
                          className={cn(
                            "shrink-0 text-[10px] font-medium",
                            isSelected
                              ? "border-slate-700 bg-slate-800 text-slate-200"
                              : "border-slate-200 bg-slate-50 text-slate-700",
                          )}
                        >
                          Только смена
                        </Badge>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="bg-slate-50/70 border border-slate-200 p-4 rounded-2xl space-y-1.5">
              <div className="flex items-center gap-2 text-slate-700">
                <Info className="h-4 w-4 shrink-0" />
                <h4 className="text-xs font-semibold uppercase tracking-wider">
                  Подсказка
                </h4>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                {!canEdit
                  ? "У вас доступ только для просмотра. Изменять права может только владелец."
                  : "Изменения сохраняются автоматически и применяются только к этому клубу."}
              </p>
            </div>
          </div>

          {/* Settings Editor */}
          <div className="lg:col-span-8">
            {selectedRole ? (
              <Card className="rounded-2xl border-slate-200 shadow-none overflow-hidden bg-white">
                <CardHeader className="border-b border-slate-100 px-6 py-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-lg font-semibold text-slate-900">
                        {selectedRole.name}
                      </CardTitle>
                      <CardDescription className="text-xs text-slate-500 mt-0.5">
                        Локальная матрица прав доступа к разделам клуба
                      </CardDescription>
                    </div>
                    {isEmployeeOnly && (
                      <Badge
                        variant="outline"
                        className="border-slate-200 bg-slate-50 text-slate-700"
                      >
                        Только кабинет сотрудника
                      </Badge>
                    )}
                    {isFullAccess && (
                      <Badge className="bg-slate-900 text-white hover:bg-slate-900">
                        Полный доступ
                      </Badge>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="p-6 space-y-8">
                  {/* 0. Режим доступа */}
                  <section>
                    <SectionHeader
                      icon={Settings2}
                      title="Режим доступа"
                    />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <BooleanSettingItem
                        label="Только кабинет сотрудника"
                        description="Отключает доступ в управ-кабинет полностью."
                        active={isEmployeeOnly}
                        onToggle={(v) =>
                          handleUpdateSetting(
                            selectedRole.id,
                            "employee_only",
                            v,
                          )
                        }
                        disabled={!canEdit}
                        variant="warning"
                      />
                      <BooleanSettingItem
                        label="Полный доступ (Владелец)"
                        description="Переопределяет все флаги ниже, давая полные права на всё."
                        active={isFullAccess}
                        onToggle={(v) =>
                          handleUpdateSetting(
                            selectedRole.id,
                            "is_full_access",
                            v,
                          )
                        }
                        disabled={!canEdit}
                        variant="danger"
                      />
                    </div>
                  </section>

                  <hr className="border-slate-100" />

                  {/* Кабинет управления */}
                  <div className="space-y-6">
                    {(isEmployeeOnly || isFullAccess) && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                        {isFullAccess
                          ? "Права разделов кабинета управления не требуются: для роли включён полный доступ."
                          : "Разделы кабинета управления недоступны: для роли включён режим «Только кабинет сотрудника»."}
                      </div>
                    )}

                    {CABINET_SECTIONS.map((section) => (
                      <section key={section.title}>
                        <SectionHeader
                          icon={section.icon}
                          title={section.title}
                        />
                        <div className="space-y-2.5">
                          {section.keys.map((key) => (
                            <AccessLevelItem
                              key={key}
                              roleId={selectedRole.id}
                              settingKey={key}
                              settings={selectedRole.employee_access_settings}
                              onUpdate={handleUpdateSetting}
                              disabled={cabinetModulesDisabled}
                            />
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>

                  <hr className="border-slate-100" />

                  {/* Права в рабочем кабинете (смена) */}
                  <section>
                    <SectionHeader
                      icon={LayoutDashboard}
                      title="Права в рабочем кабинете (смена)"
                    />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {Object.entries(EMPLOYEE_FLAGS).map(([key, config]) =>
                        config.type === "boolean" ? (
                          <BooleanSettingItem
                            key={key}
                            label={config.label}
                            description={config.desc}
                            active={
                              !!selectedRole.employee_access_settings[key]
                            }
                            onToggle={(v) =>
                              handleUpdateSetting(selectedRole.id, key, v)
                            }
                            disabled={!canEdit}
                          />
                        ) : (
                          <SelectSettingItem
                            key={key}
                            label={config.label}
                            description={config.desc}
                            value={
                              selectedRole.employee_access_settings[key] ||
                              config.options?.[0]?.value ||
                              ""
                            }
                            options={config.options || []}
                            onChange={(v) =>
                              handleUpdateSetting(selectedRole.id, key, v)
                            }
                            disabled={!canEdit}
                          />
                        ),
                      )}
                    </div>
                  </section>
                </CardContent>
              </Card>
            ) : (
              <EmptyState
                title="Выберите роль"
                description="Выберите роль из списка слева, чтобы настроить её права для вашего клуба."
              />
            )}
          </div>
        </div>
      )}
    </PageShell>
  );
}

const CABINET_SECTIONS = [
  {
    icon: Users,
    title: "Команда и HR",
    keys: [
      "employees_access",
      "salaries_access",
      "schedule_access",
      "requests_access",
    ],
  },
  {
    icon: Clock,
    title: "Операции и смены",
    keys: ["shifts_access", "reviews_access", "tasks_access"],
  },
  {
    icon: Box,
    title: "Активы и инфраструктура",
    keys: ["inventory_access", "equipment_access", "signage_access"],
  },
  {
    icon: DollarSign,
    title: "Финансы и данные",
    keys: ["finance_access", "dashboard_access", "kb_access"],
  },
  {
    icon: Settings2,
    title: "Системные настройки",
    keys: [
      "settings_general_access",
      "settings_salary_access",
      "settings_reports_access",
      "settings_checklists_access",
    ],
  },
] as const;

function SectionHeader({
  icon: Icon,
  title,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
}) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <Icon className="h-3.5 w-3.5 text-slate-400" />
      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
        {title}
      </h4>
    </div>
  );
}

function AccessLevelItem({
  roleId,
  settingKey,
  settings,
  onUpdate,
  disabled = false,
}: {
  roleId: number;
  settingKey: string;
  settings: Record<string, any>;
  onUpdate: (id: number, key: string, val: string) => void;
  disabled?: boolean;
}) {
  let currentLevel: AccessLevel = "none";
  if (
    settings[settingKey] === "edit" ||
    settings[settingKey] === "view" ||
    settings[settingKey] === "none"
  ) {
    currentLevel = settings[settingKey];
  } else if (settings[settingKey] === true) {
    currentLevel = "edit";
  }

  const config = MODULE_LABELS[settingKey];

  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors",
        disabled
          ? "bg-slate-50/70 border-slate-100 opacity-60"
          : "border-slate-200 bg-white hover:border-slate-300",
      )}
    >
      <div className="min-w-0">
        <Label className="text-sm font-medium text-slate-900">
          {config.label}
        </Label>
        <p className="text-xs text-slate-500 mt-0.5">{config.desc}</p>
      </div>

      <div
        className={cn(
          "inline-flex bg-slate-100 p-1 rounded-lg shrink-0 self-start sm:self-center",
          disabled && "pointer-events-none",
        )}
      >
        <button
          type="button"
          onClick={() => onUpdate(roleId, settingKey, "none")}
          className={cn(
            "px-3 py-1.5 text-xs font-medium rounded-md transition-colors",
            currentLevel === "none"
              ? "bg-white text-slate-900"
              : "text-slate-500 hover:text-slate-900",
          )}
        >
          Нет
        </button>
        <button
          type="button"
          onClick={() => onUpdate(roleId, settingKey, "view")}
          className={cn(
            "px-3 py-1.5 text-xs font-medium rounded-md transition-colors",
            currentLevel === "view"
              ? "bg-white text-slate-900 ring-1 ring-slate-300"
              : "text-slate-500 hover:text-slate-900",
          )}
        >
          Чтение
        </button>
        <button
          type="button"
          onClick={() => onUpdate(roleId, settingKey, "edit")}
          className={cn(
            "px-3 py-1.5 text-xs font-medium rounded-md transition-colors",
            currentLevel === "edit"
              ? "bg-slate-900 text-white"
              : "text-slate-500 hover:text-slate-900",
          )}
        >
          Полный
        </button>
      </div>
    </div>
  );
}

function BooleanSettingItem({
  label,
  description,
  active,
  onToggle,
  variant = "default",
  disabled = false,
}: {
  label: string;
  description?: string;
  active: boolean;
  onToggle: (v: boolean) => void;
  variant?: "default" | "warning" | "danger";
  disabled?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 p-3.5 rounded-xl border transition-colors",
        disabled
          ? "bg-slate-50/70 border-slate-100 opacity-60"
          : active
            ? "bg-white border-slate-200"
            : "bg-slate-50/50 border-slate-200/80",
      )}
    >
      <div className="flex-1 space-y-1">
        <div
          className={cn(
            "flex items-center gap-1.5",
            disabled && "pointer-events-none",
          )}
        >
          <Label
            className="text-sm font-medium text-slate-900 cursor-pointer"
            onClick={() => onToggle(!active)}
          >
            {label}
          </Label>
          {variant === "warning" && (
            <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
          )}
          {variant === "danger" && (
            <AlertTriangle className="h-3.5 w-3.5 text-rose-500 shrink-0" />
          )}
        </div>
        {description && (
          <p className="text-xs text-slate-500 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      <Switch
        checked={active}
        onCheckedChange={onToggle}
        disabled={disabled}
        className="data-[state=checked]:bg-slate-900"
      />
    </div>
  );
}

function SelectSettingItem({
  label,
  description,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  description?: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2.5 p-3.5 rounded-xl border transition-colors",
        disabled
          ? "bg-slate-50/70 border-slate-100 opacity-60"
          : "bg-white border-slate-200",
      )}
    >
      <div className="flex-1 space-y-1">
        <Label className="text-sm font-medium text-slate-900">{label}</Label>
        {description && (
          <p className="text-xs text-slate-500 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger className="h-9 bg-white border-slate-200 rounded-lg text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="rounded-xl">
          {options.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
