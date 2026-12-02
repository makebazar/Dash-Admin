"use client";

import { use, useEffect, useState } from "react";
import { Bell, Check, Loader2, Moon, Send, Smartphone, Users } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type {
  ClubEmployeePushSettings,
  EmployeePushEventKey,
  ManagerPushEventKey,
  ManagerPushPreferences,
} from "@/lib/push-notifications";

const MANAGER_EVENT_ITEMS: Array<{
  key: ManagerPushEventKey;
  title: string;
  description: string;
}> = [
  {
    key: "shift_opened",
    title: "Открытие смены",
    description: "Кто вышел на смену и во сколько открыл её",
  },
  {
    key: "shift_closed",
    title: "Закрытие смены и отчёт",
    description: "Итоговая выручка за смену (наличные и безнал)",
  },
  {
    key: "equipment_issue",
    title: "Новая поломка оборудования",
    description: "Рабочее место, устройство и описание неисправности",
  },
  {
    key: "recruitment_application",
    title: "Новый отклик на вакансию",
    description: "Уведомление сразу при заполнении анкеты кандидата",
  },
  {
    key: "employee_task_done",
    title: "Задачи сотрудников",
    description: "Сотрудник выполнил задачу или оставил комментарий",
  },
  {
    key: "finance_expense",
    title: "Финансовые операции",
    description: "Добавлен расход или корректировка баланса кассы/счёта",
  },
];

const EMPLOYEE_EVENT_ITEMS: Array<{
  key: EmployeePushEventKey;
  title: string;
  description: string;
}> = [
  {
    key: "emp_schedule_changed",
    title: "Изменение графика работы",
    description: "Умная склейка: уходит 1 пуш через 90 сек после завершения правок",
  },
  {
    key: "emp_task_assigned",
    title: "Новая задача сотруднику",
    description: "При назначении задачи или поручения на сотрудника",
  },
  {
    key: "emp_salary_updated",
    title: "Зарплата, премии и штрафы",
    description: "Фиксация выплаты или корректировки баланса сотрудника",
  },
];

function Toggle({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none",
        checked ? "bg-foreground" : "bg-muted-foreground/25",
        disabled && "opacity-45 cursor-not-allowed"
      )}
    >
      <span
        className={cn(
          "inline-block h-4.5 w-4.5 rounded-full bg-background shadow-sm transition-transform",
          checked ? "translate-x-5.5" : "translate-x-0.5"
        )}
      />
    </button>
  );
}

export default function ClubNotificationsSettingsPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId } = use(params);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [clubName, setClubName] = useState("");
  const [devicesCount, setDevicesCount] = useState(0);
  const [managerPrefs, setManagerPrefs] = useState<ManagerPushPreferences | null>(null);
  const [employeeSettings, setEmployeeSettings] = useState<ClubEmployeePushSettings | null>(null);

  const [testingPush, setTestingPush] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/clubs/${clubId}/settings/notifications`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          if (active) setError(data.error || "Нет доступа к настройкам уведомлений");
          return;
        }
        if (active) {
          setClubName(data.clubName || "");
          setDevicesCount(Number(data.devicesCount || 0));
          setManagerPrefs(data.managerPreferences);
          setEmployeeSettings(data.clubEmployeeSettings);
        }
      } catch {
        if (active) setError("Не удалось загрузить настройки");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [clubId]);

  const persist = async (
    nextManager: ManagerPushPreferences | null,
    nextEmployee: ClubEmployeePushSettings | null
  ) => {
    setSaving(true);
    setSavedNotice(false);
    try {
      const res = await fetch(`/api/clubs/${clubId}/settings/notifications`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(nextManager ? { managerPreferences: nextManager } : {}),
          ...(nextEmployee ? { clubEmployeeSettings: nextEmployee } : {}),
        }),
      });
      if (res.ok) {
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 1800);
      }
    } finally {
      setSaving(false);
    }
  };

  const updateManager = (patch: Partial<ManagerPushPreferences>) => {
    if (!managerPrefs) return;
    const next: ManagerPushPreferences = { ...managerPrefs, ...patch };
    setManagerPrefs(next);
    void persist(next, null);
  };

  const toggleManagerEvent = (key: ManagerPushEventKey, value: boolean) => {
    if (!managerPrefs) return;
    const next: ManagerPushPreferences = {
      ...managerPrefs,
      events: { ...managerPrefs.events, [key]: value },
    };
    setManagerPrefs(next);
    void persist(next, null);
  };

  const toggleEmployeeEvent = (key: EmployeePushEventKey, value: boolean) => {
    if (!employeeSettings) return;
    const next: ClubEmployeePushSettings = { ...employeeSettings, [key]: value };
    setEmployeeSettings(next);
    void persist(null, next);
  };

  const handleTestPush = async () => {
    setTestingPush(true);
    setTestResult(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/settings/notifications`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setTestResult(data.error || "Ошибка отправки");
      } else if (data.sent > 0) {
        setTestResult(`Тестовый пуш отправлен (устройств: ${data.sent})`);
      } else if (data.tokensFound === 0) {
        setTestResult("Нет подключённых Android-устройств. Откройте приложение «DashAdmin Владелец».");
      } else {
        setTestResult("Не удалось доставить пуш. Проверьте разрешения уведомлений на телефоне.");
      }
    } catch {
      setTestResult("Ошибка сети при отправке");
    } finally {
      setTestingPush(false);
    }
  };

  if (loading) {
    return (
      <PageShell maxWidth="4xl">
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </PageShell>
    );
  }

  if (error || !managerPrefs || !employeeSettings) {
    return (
      <PageShell maxWidth="4xl">
        <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          {error || "Настройки недоступны"}
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell maxWidth="4xl">
      <div className="space-y-6 pb-12">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Push-уведомления
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {clubName ? `${clubName} · ` : ""}Рабочие уведомления в мобильном приложении
            </p>
          </div>
          <div className="flex items-center gap-2">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
                <Check className="h-3.5 w-3.5" />
                Сохранено
              </span>
            )}
            {saving && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testingPush}
              onClick={handleTestPush}
            >
              {testingPush ? (
                <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="mr-2 h-3.5 w-3.5" />
              )}
              Тестовый пуш
            </Button>
          </div>
        </div>

        {/* Device status */}
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted">
              <Smartphone className="h-4 w-4 text-foreground" />
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">
                {devicesCount > 0
                  ? `Подключено устройств: ${devicesCount}`
                  : "Мобильное устройство не подключено"}
              </p>
              <p className="text-xs text-muted-foreground">
                {testResult ||
                  (devicesCount > 0
                    ? "Уведомления приходят в приложение «DashAdmin Владелец»"
                    : "Войдите в приложение «DashAdmin Владелец» и разрешите уведомления")}
              </p>
            </div>
          </div>
          <span
            className={cn(
              "h-2.5 w-2.5 shrink-0 rounded-full",
              devicesCount > 0 ? "bg-emerald-500" : "bg-muted-foreground/40"
            )}
          />
        </div>

        {/* Manager personal notifications */}
        <section className="rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <div className="flex items-center gap-3">
              <Bell className="h-4 w-4 text-foreground" />
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Мои уведомления (владелец / управляющий)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Персональные настройки для вашего аккаунта
                </p>
              </div>
            </div>
            <Toggle
              checked={managerPrefs.enabled}
              onChange={(enabled) => updateManager({ enabled })}
            />
          </div>

          <div className="divide-y divide-border">
            {MANAGER_EVENT_ITEMS.map((item) => (
              <div
                key={item.key}
                className={cn(
                  "flex items-center justify-between gap-4 px-5 py-3.5 transition-opacity",
                  !managerPrefs.enabled && "opacity-50"
                )}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{item.title}</p>
                  <p className="text-xs text-muted-foreground">{item.description}</p>
                </div>
                <Toggle
                  checked={managerPrefs.events[item.key]}
                  disabled={!managerPrefs.enabled}
                  onChange={(val) => toggleManagerEvent(item.key, val)}
                />
              </div>
            ))}
          </div>

          {/* Quiet hours */}
          <div
            className={cn(
              "border-t border-border px-5 py-4 transition-opacity",
              !managerPrefs.enabled && "opacity-50"
            )}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Moon className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium text-foreground">Тихие часы</p>
                  <p className="text-xs text-muted-foreground">
                    Не беспокоить рабочими пушами в выбранное время (по времени клуба)
                  </p>
                </div>
              </div>
              <Toggle
                checked={managerPrefs.quietHoursEnabled}
                disabled={!managerPrefs.enabled}
                onChange={(quietHoursEnabled) => updateManager({ quietHoursEnabled })}
              />
            </div>

            {managerPrefs.quietHoursEnabled && (
              <div className="mt-3 flex items-center gap-3 pl-6">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">С</span>
                  <Input
                    type="time"
                    value={managerPrefs.quietStart}
                    disabled={!managerPrefs.enabled}
                    onChange={(e) => updateManager({ quietStart: e.target.value })}
                    className="h-8 w-28 text-xs"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">До</span>
                  <Input
                    type="time"
                    value={managerPrefs.quietEnd}
                    disabled={!managerPrefs.enabled}
                    onChange={(e) => updateManager({ quietEnd: e.target.value })}
                    className="h-8 w-28 text-xs"
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Employee notifications (controlled by manager for the club) */}
        <section className="rounded-xl border border-border bg-card">
          <div className="flex items-center gap-3 border-b border-border px-5 py-4">
            <Users className="h-4 w-4 text-foreground" />
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Уведомления сотрудникам клуба
              </h2>
              <p className="text-xs text-muted-foreground">
                Что отправлять в приложение «DashAdmin Сотрудник» (настраивается для всего клуба)
              </p>
            </div>
          </div>

          <div className="divide-y divide-border">
            {EMPLOYEE_EVENT_ITEMS.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-4 px-5 py-3.5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{item.title}</p>
                  <p className="text-xs text-muted-foreground">{item.description}</p>
                </div>
                <Toggle
                  checked={employeeSettings[item.key]}
                  onChange={(val) => toggleEmployeeEvent(item.key, val)}
                />
              </div>
            ))}
          </div>
        </section>
      </div>
    </PageShell>
  );
}
