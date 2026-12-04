"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { EmptyState, PageHeader, PageShell, PageSkeleton } from "@/components/layout/PageShell";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { WorkScheduleGrid } from "@/components/schedule/WorkScheduleGrid";

export default function SchedulePage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const clubId = params.clubId as string;

  const now = useMemo(() => new Date(), []);
  const monthParam = searchParams.get("month");
  const yearParam = searchParams.get("year");

  const initialMonth = useMemo(() => {
    const m = monthParam ? parseInt(monthParam, 10) : NaN;
    if (!Number.isFinite(m) || m < 1 || m > 12) return now.getMonth() + 1;
    return m;
  }, [monthParam, now]);

  const initialYear = useMemo(() => {
    const y = yearParam ? parseInt(yearParam, 10) : NaN;
    if (!Number.isFinite(y) || y < 1970 || y > 3000) return now.getFullYear();
    return y;
  }, [yearParam, now]);

  const [month, setMonth] = useState(initialMonth);
  const [year, setYear] = useState(initialYear);
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [scheduleAccess, setScheduleAccess] = useState<"view" | "edit">("view");

  useEffect(() => {
    const fetchPermissions = async () => {
      try {
        const res = await fetch(`/api/clubs/${clubId}/my-permissions`);
        const json = await res.json();
        if (res.ok) {
          setScheduleAccess(json.modules?.schedule || "view");
        }
      } catch (e) {
        console.error("Failed to fetch permissions", e);
      }
    };
    fetchPermissions();
  }, [clubId]);

  useEffect(() => {
    setMonth(initialMonth);
    setYear(initialYear);
  }, [initialMonth, initialYear]);

  useEffect(() => {
    if (!monthParam || !yearParam) {
      router.replace(`?month=${initialMonth}&year=${initialYear}`);
    }
  }, [monthParam, yearParam, router, initialMonth, initialYear]);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/work-schedule?month=${month}&year=${year}`,
      );
      const json = await res.json();
      if (res.ok) {
        setData(json);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (clubId) fetchData();
  }, [clubId, month, year]);

  const handleMonthChange = (move: number) => {
    let newMonth = month + move;
    let newYear = year;
    if (newMonth > 12) {
      newMonth = 1;
      newYear++;
    } else if (newMonth < 1) {
      newMonth = 12;
      newYear--;
    }
    setMonth(newMonth);
    setYear(newYear);
    router.replace(`?month=${newMonth}&year=${newYear}`);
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
    <PageShell maxWidth="6xl">
      <PageHeader
        title="График работы"
        description="Планирование смен сотрудников по дням месяца"
        hideMobileBar
      >
        <div className="flex w-full sm:w-auto items-center justify-between gap-1 bg-white border border-slate-200 rounded-xl h-10 p-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-lg shrink-0 text-slate-500 hover:text-slate-900"
            onClick={() => handleMonthChange(-1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="flex min-w-36 items-center justify-center gap-1.5 px-2 text-center">
            <span className="text-sm font-semibold tracking-tight text-slate-900 capitalize">
              {monthNames[month - 1]}
            </span>
            <span className="text-sm font-medium text-slate-400">{year}</span>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-lg shrink-0 text-slate-500 hover:text-slate-900"
            onClick={() => handleMonthChange(1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </PageHeader>

      {isLoading ? (
        <PageSkeleton embedded variant="grid" rowsCount={4} />
      ) : data?.error ? (
        <EmptyState
          title="Не удалось загрузить график"
          description={data.error}
          action={
            <Button variant="outline" onClick={fetchData}>
              Попробовать снова
            </Button>
          }
        />
      ) : !data || !data.employees ? (
        <EmptyState
          title="Нет данных"
          description="Данные не найдены или отсутствуют сотрудники"
        />
      ) : (
        <WorkScheduleGrid
          clubId={clubId}
          month={month}
          year={year}
          initialData={data}
          refreshData={fetchData}
          readOnly={scheduleAccess !== "edit"}
        />
      )}
    </PageShell>
  );
}
