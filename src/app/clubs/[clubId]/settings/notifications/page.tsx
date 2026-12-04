"use client";

import { use, useEffect, useState } from "react";
import { Bell, Check, Loader2, Moon, Send, Smartphone, Users } from "lucide-react";
import { PageHeader, PageShell, PageSkeleton } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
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
    description: "Итоговая выручка и все настроенные показатели отчёта за смену",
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
  {
    key: "low_stock",
    title: "Заканчивается товар на складе",
    description: "Общий остаток товара упал до заданного порога или до нуля",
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
    return <PageSkeleton statsCount={0} showFilters={false} />;
  }

  if (error || !managerPrefs || !employeeSettings) {
    return (
      <PageShell maxWidth="6xl">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          {error || "Настройки недоступны"}
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell maxWidth="6xl">
      <PageHeader
        title="Push-уведомления"
        description={`${clubName ? `${clubName} · ` : ""}Рабочие уведомления в мобильном приложении`}
      >
        {savedNotice && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
            <Check className="h-3.5 w-3.5" />
            Сохранено
          </span>
        )}
        {saving && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
        <Button
          type="button"
          variant="outline"
          disabled={testingPush}
          onClick={handleTestPush}
          className="h-10 rounded-xl px-4 border-slate-200 text-slate-700 hover:bg-slate-50 font-medium"
        >
          {testingPush ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Send className="mr-2 h-4 w-4" />
          )}
          Тестовый пуш
        </Button>
      </PageHeader>

      <div className="space-y-6">
        {/* Device status */}
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <Smartphone className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">
                {devicesCount > 0
                  ? `Подключено устройств: ${devicesCount}`
                  : "Мобильное устройство не подключено"}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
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
              devicesCount > 0 ? "bg-emerald-500" : "bg-slate-300"
            )}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Manager personal notifications */}
          <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <Bell className="h-4 w-4 text-slate-500 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900">
                    Мои уведомления
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Персональные настройки владельца / управляющего
                  </p>
                </div>
              </div>
              <Switch
                checked={managerPrefs.enabled}
                onCheckedChange={(enabled) => updateManager({ enabled })}
                className="data-[state=checked]:bg-slate-900"
              />
            </div>

            <div className="divide-y divide-slate-100">
              {MANAGER_EVENT_ITEMS.map((item) => (
                <div
                  key={item.key}
                  className={cn(
                    "flex items-center justify-between gap-4 px-5 py-3.5 transition-opacity",
                    !managerPrefs.enabled && "opacity-50"
                  )}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{item.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{item.description}</p>
                  </div>
                  <Switch
                    checked={managerPrefs.events[item.key]}
                    disabled={!managerPrefs.enabled}
                    onCheckedChange={(val) => toggleManagerEvent(item.key, val)}
                    className="data-[state=checked]:bg-slate-900 shrink-0"
                  />
                </div>
              ))}
            </div>

            {/* Quiet hours */}
            <div
              className={cn(
                "border-t border-slate-100 bg-slate-50/50 px-5 py-4 transition-opacity",
                !managerPrefs.enabled && "opacity-50"
              )}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Moon className="h-4 w-4 text-slate-500 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">Тихие часы</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Не беспокоить рабочими пушами в выбранное время (по времени клуба)
                    </p>
                  </div>
                </div>
                <Switch
                  checked={managerPrefs.quietHoursEnabled}
                  disabled={!managerPrefs.enabled}
                  onCheckedChange={(quietHoursEnabled) => updateManager({ quietHoursEnabled })}
                  className="data-[state=checked]:bg-slate-900 shrink-0"
                />
              </div>

              {managerPrefs.quietHoursEnabled && (
                <div className="mt-3.5 flex flex-wrap items-center gap-3 pl-6">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">С</span>
                    <Input
                      type="time"
                      value={managerPrefs.quietStart}
                      disabled={!managerPrefs.enabled}
                      onChange={(e) => updateManager({ quietStart: e.target.value })}
                      className="h-9 w-28 rounded-xl border-slate-200 bg-white text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">До</span>
                    <Input
                      type="time"
                      value={managerPrefs.quietEnd}
                      disabled={!managerPrefs.enabled}
                      onChange={(e) => updateManager({ quietEnd: e.target.value })}
                      className="h-9 w-28 rounded-xl border-slate-200 bg-white text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Employee notifications */}
          <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center gap-2.5 border-b border-slate-100 px-5 py-4">
              <Users className="h-4 w-4 text-slate-500 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">
                  Уведомления сотрудникам
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Приложение «DashAdmin Сотрудник» (для всего клуба)
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {EMPLOYEE_EVENT_ITEMS.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-4 px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{item.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{item.description}</p>
                  </div>
                  <Switch
                    checked={employeeSettings[item.key]}
                    onCheckedChange={(val) => toggleEmployeeEvent(item.key, val)}
                    className="data-[state=checked]:bg-slate-900 shrink-0"
                  />
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </PageShell>
  );
}

