"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { cn, formatLocalDate } from "@/lib/utils";
import {
  Sun,
  Moon,
  Plus,
  Loader2,
  GripVertical,
  ArrowLeftRight,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { PillTabs } from "@/components/layout/PageShell";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

interface WorkScheduleGridProps {
  clubId: string;
  month: number;
  year: number;
  initialData: any;
  refreshData: () => void;
  readOnly?: boolean;
  allowSelfReplacementUserId?: string | null;
}

type ScheduleMap = Record<string, Record<string, string>>;
type ScheduleMetaItem = {
  status: string;
  replaced_by_user_id: string | null;
  replaces_user_id: string | null;
  note: string | null;
};
type ScheduleMetaMap = Record<string, Record<string, ScheduleMetaItem>>;

function SortableRow({
  emp,
  days,
  month,
  year,
  localSchedule,
  scheduleMeta,
  actualShifts,
  employeeNameMap,
  showFactDots,
  isUpdating,
  onCellClick,
  onCellContextMenu,
  readOnly,
  allowSelfReplacementUserId,
  todayStr,
  countFullAsTwo,
}: any) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: emp.id, disabled: readOnly });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : "auto",
    position: isDragging ? ("relative" as const) : ("static" as const),
  };

  const shiftCount = useMemo(() => {
    if (!localSchedule[emp.id]) return 0;
    const prefix = `${year}-${month.toString().padStart(2, "0")}`;
    const counts: Record<string, number> = { FULL: 0, DAY: 0, NIGHT: 0 };
    Object.entries(localSchedule[emp.id])
      .filter(([date]) => String(date).startsWith(prefix))
      .forEach(([date, type]: any) => {
        const meta = scheduleMeta?.[emp.id]?.[date];
        if (meta?.status === "REPLACED" || meta?.status === "NO_SHOW") return;
        const typeKey = type as string;
        if (Object.prototype.hasOwnProperty.call(counts, typeKey)) {
          counts[typeKey]++;
        }
      });

    return counts.FULL * (countFullAsTwo ? 2 : 1) + counts.DAY + counts.NIGHT;
  }, [localSchedule, scheduleMeta, emp.id, month, year, countFullAsTwo]);

  const shortMobileName = useMemo(() => {
    const parts = String(emp.full_name || "").trim().split(/\s+/);
    if (parts.length <= 1) return parts[0] || "—";
    return `${parts[0]} ${parts[1][0]}.`;
  }, [emp.full_name]);

  return (
    <tr
      ref={setNodeRef}
      style={style}
      className={cn(
        "group transition-colors h-12 md:h-14",
        isDragging ? "bg-slate-100" : "hover:bg-slate-50/60",
      )}
    >
      <td className="sticky left-0 z-20 bg-white p-0 border-r border-slate-200 w-[112px] min-w-[112px] max-w-[112px] md:w-64 md:min-w-[256px] md:max-w-[256px]">
        <div className="flex h-full min-h-12 md:min-h-14 items-center">
          {!readOnly && (
            <button
              {...attributes}
              {...listeners}
              className="hidden md:flex items-center justify-center w-9 h-full cursor-grab active:cursor-grabbing hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors shrink-0"
              title="Перетащить"
            >
              <GripVertical className="h-4 w-4" />
            </button>
          )}
          <div
            className={cn(
              "flex flex-col flex-1 justify-center py-1.5 px-2.5 md:py-2 md:pr-3 min-w-0",
              readOnly && "md:pl-4",
              emp.dismissed_at && "opacity-60",
            )}
          >
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <span className="font-semibold text-xs md:text-sm text-slate-900 truncate md:hidden">
                {shortMobileName}
              </span>
              <span className="hidden md:inline font-semibold text-sm text-slate-900 truncate">
                {emp.full_name}
              </span>
              {shiftCount > 0 && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 tabular-nums shrink-0">
                  {shiftCount}
                </span>
              )}
            </div>
            <div className="hidden md:flex items-center gap-1.5 mt-0.5">
              <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider truncate">
                {emp.role}
              </span>
              {emp.dismissed_at && (
                <span className="text-[9px] font-semibold text-rose-600 bg-rose-50 px-1 py-0.2 rounded border border-rose-200">
                  Увол.
                </span>
              )}
            </div>
          </div>
        </div>
      </td>
      {days.map((d: any) => {
        const dateStr = d.dateStr;
        const type = localSchedule[emp.id]?.[dateStr];
        const meta: ScheduleMetaItem | undefined = scheduleMeta?.[emp.id]?.[dateStr];
        const isReplaced = meta?.status === "REPLACED" || meta?.status === "NO_SHOW";
        const isReplacement = Boolean(meta?.replaces_user_id);
        const hasActualShift = Boolean(actualShifts?.[emp.id]?.[dateStr]);
        const isPast = dateStr < todayStr;
        const isToday = dateStr === todayStr;
        const cellId = `${emp.id}-${dateStr}`;
        const updating = isUpdating === cellId;

        const replacedByName = meta?.replaced_by_user_id
          ? employeeNameMap.get(meta.replaced_by_user_id)
          : null;
        const replacesName = meta?.replaces_user_id
          ? employeeNameMap.get(meta.replaces_user_id)
          : null;

        const titleParts: string[] = [];
        if (isReplaced && replacedByName) {
          titleParts.push(`Заменён → ${replacedByName}`);
        } else if (isReplacement && replacesName) {
          titleParts.push(`Замена за ${replacesName}`);
        }
        if (meta?.note) titleParts.push(meta.note);
        if (showFactDots && dateStr <= todayStr) {
          if (hasActualShift) titleParts.push("Факт: смена открыта");
          else if (isPast && type && !isReplaced) titleParts.push("Факт: смена не открыта");
        }

        const canSelfReplace = Boolean(
          readOnly &&
          allowSelfReplacementUserId &&
          String(emp.id) === String(allowSelfReplacementUserId) &&
          type,
        );
        const isCellInteractive = !readOnly || canSelfReplace;

        return (
          <td
            key={dateStr}
            title={titleParts.join(" · ") || undefined}
            onClick={() => isCellInteractive && onCellClick(emp.id, dateStr)}
            onContextMenu={(e) => {
              if (readOnly) return;
              e.preventDefault();
              onCellContextMenu(emp.id, dateStr);
            }}
            className={cn(
              "p-0 border-r border-slate-100 relative group/cell transition-colors min-w-[38px] md:min-w-[42px]",
              isCellInteractive && "cursor-pointer hover:bg-slate-50",
              !isCellInteractive && "cursor-default",
              d.isOutside && "opacity-40",
              isToday && "bg-slate-900/[0.03]",
            )}
          >
            <div
              className={cn(
                "w-full h-12 md:h-14 flex items-center justify-center transition-all duration-150 relative",
                type === "DAY" && "bg-amber-500/10 text-amber-600",
                type === "NIGHT" && "bg-indigo-500/10 text-indigo-500",
                type === "FULL" && "bg-slate-900/[0.06] text-slate-700",
                !type && "text-slate-300",
                isReplaced && "opacity-40",
                updating && "opacity-40 scale-90",
              )}
            >
              {type === "DAY" && <Sun className="h-4 w-4 md:h-5 md:w-5" />}
              {type === "NIGHT" && <Moon className="h-4 w-4 md:h-5 md:w-5" />}
              {type === "FULL" && (
                <div className="flex items-center gap-0.5 md:gap-1">
                  <Sun className="h-3.5 w-3.5 md:h-4 md:w-4 text-amber-500" />
                  <Moon className="h-3.5 w-3.5 md:h-4 md:w-4 text-indigo-500" />
                </div>
              )}
              {!type && !readOnly && (
                <Plus className="h-3 w-3 opacity-0 group-hover/cell:opacity-100 transition-opacity" />
              )}

              {(isReplaced || isReplacement) && (
                <span
                  className={cn(
                    "absolute bottom-0.5 left-0.5 text-[8px] font-bold uppercase leading-none px-1 py-0.5 rounded",
                    isReplaced
                      ? "bg-rose-100 text-rose-700"
                      : "bg-sky-100 text-sky-700",
                  )}
                >
                  зам
                </span>
              )}

              {showFactDots && dateStr <= todayStr && (hasActualShift || (isPast && type && !isReplaced)) && (
                <span
                  className={cn(
                    "absolute top-1 right-1 h-1.5 w-1.5 rounded-full",
                    hasActualShift ? "bg-emerald-500" : "bg-rose-400",
                  )}
                />
              )}
            </div>
            {updating && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" />
              </div>
            )}
          </td>
        );
      })}
    </tr>
  );
}

export function WorkScheduleGrid({
  clubId,
  month,
  year,
  initialData,
  refreshData,
  readOnly = false,
  allowSelfReplacementUserId = null,
}: WorkScheduleGridProps) {
  if (!initialData) return null;

  const {
    employees: initialEmployees,
    schedule,
    scheduleMeta = {},
    actualShifts = {},
    clubSettings,
  } = initialData;

  const [localSchedule, setLocalSchedule] = useState<ScheduleMap>(
    schedule || {},
  );
  const [localMeta, setLocalMeta] = useState<ScheduleMetaMap>(scheduleMeta || {});
  const [localEmployees, setLocalEmployees] = useState(initialEmployees || []);
  const [isUpdating, setIsUpdating] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const localScheduleRef = useRef<ScheduleMap>(schedule || {});
  const updateQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const updateTokenRef = useRef<Map<string, symbol>>(new Map());

  const [interactionMode, setInteractionMode] = useState<"shifts" | "replace">("shifts");
  const [countFullAsTwo, setCountFullAsTwo] = useState(true);
  const [showFactDots, setShowFactDots] = useState(true);

  const [replaceDialog, setReplaceDialog] = useState<{
    open: boolean;
    fromUserId: string;
    dateStr: string;
    shiftType: string;
  } | null>(null);
  const [replaceToUserId, setReplaceToUserId] = useState<string>("");
  const [replaceReason, setReplaceReason] = useState<string>("");
  const [isSavingReplace, setIsSavingReplace] = useState(false);

  // Auto-fill dialog state
  const [isAutoFillOpen, setIsAutoFillOpen] = useState(false);
  const [autoFillTab, setAutoFillTab] = useState<"cycle" | "copy">("cycle");
  const [autoUserId, setAutoUserId] = useState<string>("");
  const [autoPattern, setAutoPattern] = useState<"2/2-day" | "2/2-night" | "day-night-2off" | "full-2off" | "5/2-day">("2/2-day");
  const [autoStartDay, setAutoStartDay] = useState<string>("1");
  const [autoOverwrite, setAutoOverwrite] = useState(false);
  const [autoContinueCycle, setAutoContinueCycle] = useState(true);
  const [isAutoFilling, setIsAutoFilling] = useState(false);

  const AUTO_FILL_PATTERNS: Record<string, Array<string | null>> = {
    "2/2-day": ["DAY", "DAY", null, null],
    "2/2-night": ["NIGHT", "NIGHT", null, null],
    "day-night-2off": ["DAY", "NIGHT", null, null],
    "full-2off": ["FULL", null, null],
    "5/2-day": ["DAY", "DAY", "DAY", "DAY", "DAY", null, null],
  };

  const detectedCycleContinuation = useMemo(() => {
    if (!autoUserId || autoUserId === "all") return null;
    const pattern = AUTO_FILL_PATTERNS[autoPattern];
    if (!pattern) return null;
    const L = pattern.length;
    const prevDateStrs = [2, 1, 0].map((i) =>
      formatLocalDate(new Date(year, month - 1, -i)),
    );

    const actualTail = prevDateStrs.map((dateStr) => localSchedule[autoUserId]?.[dateStr] || null);
    if (actualTail.every((v) => v === null)) return null;

    let bestOffset = 0;
    let bestScore = -1;
    for (let offset = 0; offset < L; offset++) {
      let score = 0;
      for (let i = 0; i < actualTail.length; i++) {
        const daysBack = actualTail.length - i;
        const expected = pattern[((offset - daysBack) % L + L) % L];
        if (actualTail[i] === expected) {
          score += (i + 1) * 2;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestOffset = offset;
      }
    }

    const firstShift = pattern[bestOffset];
    const firstLabel =
      firstShift === "DAY" ? "дневной смены" :
      firstShift === "NIGHT" ? "ночной смены" :
      firstShift === "FULL" ? "суток" :
      "выходного";
    return { offset: bestOffset, firstLabel };
  }, [autoUserId, autoPattern, year, month, localSchedule]);

  const openAutoFillDialog = () => {
    const firstActive = (localEmployees || []).find((e: any) => !e.dismissed_at);
    setAutoUserId(firstActive ? String(firstActive.id) : "");
    setAutoStartDay("1");
    setAutoContinueCycle(true);
    setIsAutoFillOpen(true);
  };

  const handleAutoFill = async () => {
    setIsAutoFilling(true);
    try {
      if (autoFillTab === "copy") {
        const res = await fetch(`/api/clubs/${clubId}/work-schedule`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "copy_prev_month",
            year,
            month,
            userId: autoUserId === "all" || !autoUserId ? null : autoUserId,
            overwriteExisting: autoOverwrite,
          }),
        });
        if (res.ok) {
          setIsAutoFillOpen(false);
          refreshData();
        }
        return;
      }

      if (!autoUserId || autoUserId === "all") return;
      const pattern = AUTO_FILL_PATTERNS[autoPattern] || AUTO_FILL_PATTERNS["2/2-day"];
      const startDayNum = Math.max(1, parseInt(autoStartDay, 10) || 1);
      const phaseOffset =
        startDayNum === 1 && autoContinueCycle && detectedCycleContinuation
          ? detectedCycleContinuation.offset
          : 0;
      const daysInMonth = new Date(year, month, 0).getDate();
      const entries: Array<{ userId: string; date: string; shiftType: string | null }> = [];
      for (let d = startDayNum; d <= daysInMonth; d++) {
        const idx = (phaseOffset + (d - startDayNum)) % pattern.length;
        const shiftType = pattern[idx];
        const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        entries.push({ userId: autoUserId, date: dateStr, shiftType });
      }
      const res = await fetch(`/api/clubs/${clubId}/work-schedule`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_fill",
          entries,
          overwriteExisting: autoOverwrite,
        }),
      });
      if (res.ok) {
        setIsAutoFillOpen(false);
        refreshData();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsAutoFilling(false);
    }
  };

  useEffect(() => {
    try {
      const fullVal = window.localStorage.getItem(`work-schedule:count-full-as-two:${clubId}`);
      if (fullVal === "1") setCountFullAsTwo(false);
      if (fullVal === "2") setCountFullAsTwo(true);

      const factVal = window.localStorage.getItem(`work-schedule:show-fact-dots:${clubId}`);
      if (factVal === "0") setShowFactDots(false);
      if (factVal === "1") setShowFactDots(true);
    } catch {}
  }, [clubId]);

  const updateCountFullAsTwo = (next: boolean) => {
    setCountFullAsTwo(next);
    try {
      window.localStorage.setItem(`work-schedule:count-full-as-two:${clubId}`, next ? "2" : "1");
    } catch {}
  };

  const updateShowFactDots = (next: boolean) => {
    setShowFactDots(next);
    try {
      window.localStorage.setItem(`work-schedule:show-fact-dots:${clubId}`, next ? "1" : "0");
    } catch {}
  };

  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, "0")}-${d.getDate().toString().padStart(2, "0")}`;
  }, []);

  const employeeNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const emp of localEmployees || []) {
      m.set(String(emp.id), String(emp.full_name || ""));
    }
    return m;
  }, [localEmployees]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    let isDown = false;
    let startX: number;
    let scrollLeft: number;

    const onMouseDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("button, td, th")) return;
      isDown = true;
      container.style.cursor = "grabbing";
      startX = e.pageX - container.offsetLeft;
      scrollLeft = container.scrollLeft;
    };

    const onMouseLeave = () => {
      isDown = false;
      container.style.cursor = "";
    };

    const onMouseUp = () => {
      isDown = false;
      container.style.cursor = "";
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - container.offsetLeft;
      const walk = (x - startX) * 2;
      container.scrollLeft = scrollLeft - walk;
    };

    container.addEventListener("mousedown", onMouseDown);
    container.addEventListener("mouseleave", onMouseLeave);
    container.addEventListener("mouseup", onMouseUp);
    container.addEventListener("mousemove", onMouseMove);

    const handleWheel = (e: WheelEvent) => {
      if (e.deltaY !== 0 && !e.shiftKey) {
        if (container.scrollWidth > container.clientWidth) {
          e.preventDefault();
          container.scrollLeft += e.deltaY;
        }
      }
    };
    container.addEventListener("wheel", handleWheel, { passive: false });

    return () => {
      container.removeEventListener("mousedown", onMouseDown);
      container.removeEventListener("mouseleave", onMouseLeave);
      container.removeEventListener("mouseup", onMouseUp);
      container.removeEventListener("mousemove", onMouseMove);
      container.removeEventListener("wheel", handleWheel);
    };
  }, []);

  useEffect(() => {
    const next = schedule || {};
    localScheduleRef.current = next;
    setLocalSchedule(next);
  }, [schedule]);

  useEffect(() => {
    setLocalMeta(scheduleMeta || {});
  }, [scheduleMeta]);

  useEffect(() => {
    setLocalEmployees(initialEmployees || []);
  }, [initialEmployees]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    if (readOnly) return;
    const { active, over } = event;
    if (active.id !== over?.id) {
      setLocalEmployees((items: any[]) => {
        const oldIndex = items.findIndex((i) => i.id === active.id);
        const newIndex = items.findIndex((i) => i.id === over?.id);
        const newItems = arrayMove(items, oldIndex, newIndex);

        const orderData = newItems.map((item, index) => ({
          id: item.id,
          order: index,
        }));
        fetch(`/api/clubs/${clubId}/employees/reorder`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: orderData }),
        }).catch(console.error);

        return newItems;
      });
    }
  };

  const days = useMemo(() => {
    const result = [];
    for (let i = 2; i >= 0; i--) {
      const date = new Date(year, month - 1, -i);
      result.push({
        day: date.getDate(),
        month: date.getMonth() + 1,
        year: date.getFullYear(),
        dateStr: formatLocalDate(date),
        isOutside: true,
      });
    }
    const daysInMonth = new Date(year, month, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month - 1, d);
      result.push({
        day: d,
        month,
        year,
        dateStr: formatLocalDate(date),
        isOutside: false,
      });
    }
    return result;
  }, [month, year]);

  const enqueueShiftUpdate = (
    cellId: string,
    payload: { userId: string; date: string; shiftType: string | null },
  ) => {
    const token = Symbol(cellId);
    updateTokenRef.current.set(cellId, token);
    setIsUpdating(cellId);

    const prev = updateQueueRef.current.get(cellId) ?? Promise.resolve();
    const next = prev
      .catch(() => undefined)
      .then(async () => {
        try {
          const res = await fetch(`/api/clubs/${clubId}/work-schedule`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          if (!res.ok) throw new Error("Failed to update");
        } catch (e) {
          console.error(e);
          refreshData();
        }
      });

    updateQueueRef.current.set(cellId, next);
    next.finally(() => {
      if (updateTokenRef.current.get(cellId) === token) setIsUpdating(null);
    });
  };

  const toggleShift = (userId: string, dateStr: string) => {
    if (readOnly) return;

    const prev = localScheduleRef.current;
    const currentType = prev[userId]?.[dateStr];

    let nextType: string | null = null;
    if (!currentType) nextType = "DAY";
    else if (currentType === "DAY") nextType = "NIGHT";
    else if (currentType === "NIGHT") nextType = "FULL";
    else nextType = null;

    const nextSchedule: ScheduleMap = { ...prev };
    const userSchedule = { ...(nextSchedule[userId] || {}) };
    if (nextType === null) {
      delete userSchedule[dateStr];
    } else {
      userSchedule[dateStr] = nextType;
    }
    nextSchedule[userId] = userSchedule;

    localScheduleRef.current = nextSchedule;
    setLocalSchedule(nextSchedule);

    const cellId = `${userId}-${dateStr}`;
    enqueueShiftUpdate(cellId, { userId, date: dateStr, shiftType: nextType });
  };

  const openReplacementDialog = (userId: string, dateStr: string) => {
    const isSelfReplace = Boolean(
      readOnly &&
      allowSelfReplacementUserId &&
      String(userId) === String(allowSelfReplacementUserId) &&
      localScheduleRef.current[userId]?.[dateStr],
    );
    if (readOnly && !isSelfReplace) return;
    const existingType = localScheduleRef.current[userId]?.[dateStr] || "DAY";
    const meta = localMeta?.[userId]?.[dateStr];
    setReplaceToUserId(meta?.replaced_by_user_id || "");
    setReplaceReason(meta?.note || "");
    setReplaceDialog({
      open: true,
      fromUserId: userId,
      dateStr,
      shiftType: existingType,
    });
  };

  const handleCellClick = (userId: string, dateStr: string) => {
    if (readOnly) {
      if (allowSelfReplacementUserId && String(userId) === String(allowSelfReplacementUserId)) {
        openReplacementDialog(userId, dateStr);
      }
      return;
    }
    if (interactionMode === "replace") {
      openReplacementDialog(userId, dateStr);
    } else {
      toggleShift(userId, dateStr);
    }
  };

  const replacementApiUrl = readOnly && allowSelfReplacementUserId
    ? `/api/employee/clubs/${clubId}/schedule`
    : `/api/clubs/${clubId}/work-schedule`;

  const handleSaveReplacement = async () => {
    if (!replaceDialog || !replaceToUserId) return;
    setIsSavingReplace(true);
    try {
      const res = await fetch(replacementApiUrl, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "replace",
          fromUserId: replaceDialog.fromUserId,
          toUserId: replaceToUserId,
          date: replaceDialog.dateStr,
          shiftType: replaceDialog.shiftType,
          reason: replaceReason,
          status: "REPLACED",
        }),
      });
      if (res.ok) {
        setReplaceDialog(null);
        refreshData();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsSavingReplace(false);
    }
  };

  const handleClearReplacement = async () => {
    if (!replaceDialog) return;
    setIsSavingReplace(true);
    try {
      const res = await fetch(replacementApiUrl, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "clear_replacement",
          userId: replaceDialog.fromUserId,
          date: replaceDialog.dateStr,
        }),
      });
      if (res.ok) {
        setReplaceDialog(null);
        refreshData();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsSavingReplace(false);
    }
  };

  const coverage = useMemo(() => {
    const map: Record<string, { DAY: number; NIGHT: number }> = {};
    days.forEach((d) => {
      map[d.dateStr] = { DAY: 0, NIGHT: 0 };
      localEmployees.forEach((emp: any) => {
        const type = localSchedule[emp.id]?.[d.dateStr];
        const meta = localMeta?.[emp.id]?.[d.dateStr];
        if (meta?.status === "REPLACED" || meta?.status === "NO_SHOW") return;
        if (type === "DAY") map[d.dateStr].DAY++;
        if (type === "NIGHT") map[d.dateStr].NIGHT++;
        if (type === "FULL") {
          map[d.dateStr].DAY++;
          map[d.dateStr].NIGHT++;
        }
      });
    });
    return map;
  }, [days, localEmployees, localSchedule, localMeta]);

  const tableContent = (
    <table className="w-full border-collapse min-w-max">
      <thead>
        <tr className="bg-slate-50/80 border-b border-slate-200">
          <th className="sticky left-0 z-20 bg-slate-50 p-0 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 w-[112px] min-w-[112px] max-w-[112px] md:w-64 md:min-w-[256px] md:max-w-[256px] border-r border-slate-200 pl-2.5 md:pl-4 py-3">
            Сотрудник
          </th>
          {days.map((d) => {
            const date = new Date(d.year, d.month - 1, d.day);
            const isWeekend = date.getDay() === 0 || date.getDay() === 6;
            const isToday = d.dateStr === todayStr;
            return (
              <th
                key={d.dateStr}
                className={cn(
                  "py-2 px-1 text-center border-r border-slate-100 min-w-[38px] md:min-w-[42px] transition-colors relative",
                  isWeekend && "bg-rose-50/60",
                  d.isOutside && "opacity-40",
                  isToday && "bg-slate-900/[0.04]",
                )}
              >
                {isToday && (
                  <div className="absolute top-0 inset-x-0 h-0.5 bg-slate-900 mx-1 rounded-b-full" />
                )}
                <div
                  className={cn(
                    "text-[9px] md:text-[10px] font-semibold uppercase tracking-wider leading-none mb-1",
                    isToday ? "text-slate-900" : "text-slate-400",
                  )}
                >
                  {new Intl.DateTimeFormat("ru-RU", { weekday: "short" }).format(date)}
                </div>
                <div
                  className={cn(
                    "text-xs md:text-sm font-semibold tabular-nums",
                    isWeekend ? "text-rose-600" : "text-slate-900",
                  )}
                >
                  {d.day}
                </div>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        <SortableContext
          items={localEmployees.map((e: any) => e.id)}
          strategy={verticalListSortingStrategy}
        >
          {localEmployees.map((emp: any) => (
            <SortableRow
              key={emp.id}
              emp={emp}
              days={days}
              month={month}
              year={year}
              localSchedule={localSchedule}
              scheduleMeta={localMeta}
              actualShifts={actualShifts}
              employeeNameMap={employeeNameMap}
              showFactDots={showFactDots}
              isUpdating={isUpdating}
              onCellClick={handleCellClick}
              onCellContextMenu={openReplacementDialog}
              readOnly={readOnly}
              allowSelfReplacementUserId={allowSelfReplacementUserId}
              todayStr={todayStr}
              countFullAsTwo={countFullAsTwo}
            />
          ))}
        </SortableContext>

        <tr className="bg-slate-50/80 border-t border-slate-200">
          <td className="sticky left-0 z-20 bg-slate-50 px-2.5 md:px-4 py-2.5 text-[10px] md:text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-r border-slate-200">
            Покрытие (Д / Н)
          </td>
          {days.map((d) => {
            const isToday = d.dateStr === todayStr;
            const dayCount = coverage[d.dateStr]?.DAY ?? 0;
            const nightCount = coverage[d.dateStr]?.NIGHT ?? 0;
            const hasGap = !d.isOutside && (dayCount === 0 || nightCount === 0);
            return (
              <td
                key={d.dateStr}
                className={cn(
                  "py-1.5 px-0.5 border-r border-slate-100 text-center tabular-nums",
                  d.isOutside && "opacity-40",
                  hasGap && "bg-rose-50/70",
                  isToday && !hasGap && "bg-slate-900/[0.04]",
                )}
              >
                <div className="flex flex-col gap-0.5 text-[10px] md:text-xs font-semibold leading-tight">
                  <span className={dayCount > 0 ? "text-amber-600" : "text-rose-500"}>
                    {dayCount}
                  </span>
                  <span className={nightCount > 0 ? "text-indigo-500" : "text-rose-500"}>
                    {nightCount}
                  </span>
                </div>
              </td>
            );
          })}
        </tr>
      </tbody>
    </table>
  );

  const selectedReplaceMeta = replaceDialog
    ? localMeta?.[replaceDialog.fromUserId]?.[replaceDialog.dateStr]
    : null;

  const [scrollMetrics, setScrollMetrics] = useState({ left: 0, max: 0, ratio: 1 });
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbDragRef = useRef<{ startX: number; startLeft: number } | null>(null);
  const scrollRafRef = useRef<number | null>(null);

  const syncScrollMetrics = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const max = Math.max(0, el.scrollWidth - el.clientWidth);
    const ratio = el.scrollWidth > 0 ? Math.min(1, el.clientWidth / el.scrollWidth) : 1;
    setScrollMetrics({ left: el.scrollLeft, max, ratio });
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    syncScrollMetrics();
    const ro = new ResizeObserver(syncScrollMetrics);
    ro.observe(el);
    return () => ro.disconnect();
  }, [days.length, localEmployees.length]);

  const smoothScrollTo = (nextLeft: number) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ left: nextLeft, behavior: "smooth" });
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = thumbDragRef.current;
      const el = scrollContainerRef.current;
      const track = trackRef.current;
      if (!drag || !el || !track) return;

      const max = Math.max(1, el.scrollWidth - el.clientWidth);
      const thumbWidth = Math.max(36, track.clientWidth * Math.min(1, el.clientWidth / el.scrollWidth));
      const availableTrack = Math.max(1, track.clientWidth - thumbWidth);
      const deltaX = e.clientX - drag.startX;
      const targetLeft = Math.min(max, Math.max(0, drag.startLeft + (deltaX / availableTrack) * max));

      if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = requestAnimationFrame(() => {
        el.scrollLeft = targetLeft;
      });
    };

    const onPointerUp = () => {
      thumbDragRef.current = null;
      document.body.style.userSelect = "";
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);
    };
  }, []);

  const thumbWidthPercent = Math.max(12, Math.round(scrollMetrics.ratio * 100));
  const thumbOffsetPercent =
    scrollMetrics.max > 0
      ? (scrollMetrics.left / scrollMetrics.max) * (100 - thumbWidthPercent)
      : 0;

  return (
    <div className="space-y-4">
      {/* Main Grid Card — full-bleed on mobile for max calendar space */}
      <div className="-mx-4 border-y border-slate-200 bg-white overflow-hidden md:mx-0 md:rounded-2xl md:border">
        {!readOnly ? (
          <div className="px-3.5 py-2.5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <PillTabs
                items={[
                  { value: "shifts", label: "Смены" },
                  { value: "replace", label: "Замена" },
                ]}
                value={interactionMode}
                onChange={(val) => setInteractionMode(val as "shifts" | "replace")}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-3 text-xs bg-white"
                onClick={openAutoFillDialog}
              >
                <CalendarPlus className="mr-1.5 h-3.5 w-3.5" />
                Автозаполнение
              </Button>
            </div>
            <span className="text-xs text-slate-500">
              {interactionMode === "replace"
                ? "Нажмите на ячейку сотрудника, чтобы оформить замену"
                : "Нажмите на ячейку для смены (ПКМ — замена)"}
            </span>
          </div>
        ) : allowSelfReplacementUserId ? (
          <div className="px-3.5 py-2.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              Нажмите на свою смену, чтобы указать замену и причину
            </span>
          </div>
        ) : null}

        <div
          ref={scrollContainerRef}
          onScroll={syncScrollMetrics}
          className="overflow-x-auto md:no-scrollbar"
        >
          {readOnly ? (
            tableContent
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              {tableContent}
            </DndContext>
          )}
        </div>

        {/* Desktop UI Horizontal Scrollbar */}
        {scrollMetrics.max > 4 && (
          <div className="hidden md:flex items-center gap-2 px-4 py-2 border-t border-slate-100 bg-slate-50/70">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 rounded-lg text-slate-500 hover:text-slate-900 shrink-0"
              disabled={scrollMetrics.left <= 0}
              onClick={() => smoothScrollTo(Math.max(0, scrollMetrics.left - 280))}
              title="Прокрутить влево"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>

            <div
              ref={trackRef}
              onClick={(e) => {
                if ((e.target as HTMLElement).dataset.thumb === "true") return;
                const track = trackRef.current;
                const el = scrollContainerRef.current;
                if (!track || !el) return;
                const rect = track.getBoundingClientRect();
                const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                smoothScrollTo(ratio * scrollMetrics.max);
              }}
              className="relative flex-1 h-2.5 rounded-full bg-slate-200/80 cursor-pointer overflow-hidden"
            >
              <div
                data-thumb="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const el = scrollContainerRef.current;
                  if (!el) return;
                  thumbDragRef.current = { startX: e.clientX, startLeft: el.scrollLeft };
                  document.body.style.userSelect = "none";
                }}
                style={{
                  width: `${thumbWidthPercent}%`,
                  left: `${thumbOffsetPercent}%`,
                }}
                className="absolute top-0 bottom-0 rounded-full bg-slate-400 hover:bg-slate-600 active:bg-slate-900 transition-colors cursor-grab active:cursor-grabbing"
              />
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 rounded-lg text-slate-500 hover:text-slate-900 shrink-0"
              disabled={scrollMetrics.left >= scrollMetrics.max - 2}
              onClick={() => smoothScrollTo(Math.min(scrollMetrics.max, scrollMetrics.left + 280))}
              title="Прокрутить вправо"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      {/* Settings & Legend Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Настройки и обозначения</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              День: {clubSettings?.day_start_hour || "09"}:00–{clubSettings?.night_start_hour || "21"}:00 · Ночь: {clubSettings?.night_start_hour || "21"}:00–{clubSettings?.day_start_hour || "09"}:00
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <span>Сутки = 2 смены</span>
              <Switch
                checked={countFullAsTwo}
                onCheckedChange={updateCountFullAsTwo}
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <span>Сверка План / Факт</span>
              <Switch
                checked={showFactDots}
                onCheckedChange={updateShowFactDots}
              />
            </label>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-amber-500/15 text-amber-600">
              <Sun className="h-3 w-3" />
            </span>
            <span>День</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-indigo-500/15 text-indigo-500">
              <Moon className="h-3 w-3" />
            </span>
            <span>Ночь</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-4 w-5 items-center justify-center rounded bg-slate-900/10 text-slate-700">
              <Sun className="h-2.5 w-2.5 text-amber-500" />
              <Moon className="h-2.5 w-2.5 text-indigo-500" />
            </span>
            <span>Сутки</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-sky-100 px-1 py-0.5 text-[9px] font-bold uppercase text-sky-700">зам</span>
            <span>Замена</span>
          </div>
          {showFactDots && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span>Смена открыта</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-400" />
                <span>Не вышел (прошедшие дни)</span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Replacement Dialog */}
      <Dialog
        open={Boolean(replaceDialog?.open)}
        onOpenChange={(open) => !open && setReplaceDialog(null)}
      >
        <DialogContent className="sm:max-w-[420px] rounded-2xl border border-slate-200 bg-white p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <ArrowLeftRight className="h-4 w-4 text-slate-500" />
              Замена в смене
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {replaceDialog
                ? `${employeeNameMap.get(replaceDialog.fromUserId) || "Сотрудник"} · ${replaceDialog.dateStr}`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {replaceDialog && (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Тип смены
                </Label>
                <Select
                  value={replaceDialog.shiftType}
                  onValueChange={(v) =>
                    setReplaceDialog((prev) => (prev ? { ...prev, shiftType: v } : null))
                  }
                >
                  <SelectTrigger className="h-10 rounded-xl border-slate-200 bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DAY">Дневная</SelectItem>
                    <SelectItem value="NIGHT">Ночная</SelectItem>
                    <SelectItem value="FULL">Сутки</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Кто выходит на замену
                </Label>
                <Select value={replaceToUserId} onValueChange={setReplaceToUserId}>
                  <SelectTrigger className="h-10 rounded-xl border-slate-200 bg-white">
                    <SelectValue placeholder="Выберите сотрудника" />
                  </SelectTrigger>
                  <SelectContent>
                    {localEmployees
                      .filter((e: any) => String(e.id) !== String(replaceDialog.fromUserId) && !e.dismissed_at)
                      .map((e: any) => (
                        <SelectItem key={e.id} value={String(e.id)}>
                          {e.full_name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Причина (необязательно)
                </Label>
                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {["Подмена", "Болезнь", "Прогул"].map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      variant={replaceReason === preset ? "default" : "outline"}
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setReplaceReason(preset)}
                    >
                      {preset}
                    </Button>
                  ))}
                </div>
                <Input
                  value={replaceReason}
                  onChange={(e) => setReplaceReason(e.target.value)}
                  placeholder="Комментарий..."
                  className="h-10 rounded-xl border-slate-200 bg-white"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 pt-2">
            {(selectedReplaceMeta?.replaced_by_user_id || selectedReplaceMeta?.replaces_user_id) && (
              <Button
                type="button"
                variant="outline"
                className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                disabled={isSavingReplace}
                onClick={handleClearReplacement}
              >
                Снять замену
              </Button>
            )}
            <Button
              type="button"
              onClick={handleSaveReplacement}
              disabled={!replaceToUserId || isSavingReplace}
            >
              {isSavingReplace ? "Сохранение..." : "Сохранить замену"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Auto-Fill Dialog */}
      <Dialog open={isAutoFillOpen} onOpenChange={setIsAutoFillOpen}>
        <DialogContent className="sm:max-w-[440px] rounded-2xl border border-slate-200 bg-white p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <CalendarPlus className="h-4 w-4 text-slate-500" />
              Автозаполнение графика
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Быстрая расстановка смен по циклу или копирование с прошлого месяца
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <PillTabs
              items={[
                { value: "cycle", label: "По циклу" },
                { value: "copy", label: "Из прошлого месяца" },
              ]}
              value={autoFillTab}
              onChange={(val) => {
                const next = val as "cycle" | "copy";
                setAutoFillTab(next);
                if (next === "copy") setAutoUserId("all");
                else if (autoUserId === "all") {
                  const first = (localEmployees || []).find((e: any) => !e.dismissed_at);
                  setAutoUserId(first ? String(first.id) : "");
                }
              }}
              fullWidthOnMobile
            />

            <div className="space-y-1.5">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Сотрудник
              </Label>
              <Select value={autoUserId} onValueChange={setAutoUserId}>
                <SelectTrigger className="h-10 rounded-xl border-slate-200 bg-white">
                  <SelectValue placeholder="Выберите сотрудника" />
                </SelectTrigger>
                <SelectContent>
                  {autoFillTab === "copy" && (
                    <SelectItem value="all">Вся команда</SelectItem>
                  )}
                  {(localEmployees || [])
                    .filter((e: any) => !e.dismissed_at)
                    .map((e: any) => (
                      <SelectItem key={e.id} value={String(e.id)}>
                        {e.full_name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            {autoFillTab === "cycle" && (
              <>
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Шаблон
                  </Label>
                  <Select value={autoPattern} onValueChange={(v) => setAutoPattern(v as any)}>
                    <SelectTrigger className="h-10 rounded-xl border-slate-200 bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2/2-day">2/2 · Дневные</SelectItem>
                      <SelectItem value="2/2-night">2/2 · Ночные</SelectItem>
                      <SelectItem value="day-night-2off">День / Ночь / 2 вых.</SelectItem>
                      <SelectItem value="full-2off">Сутки / 2 вых.</SelectItem>
                      <SelectItem value="5/2-day">5/2 · Дневные</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Начать с числа месяца
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={new Date(year, month, 0).getDate()}
                    value={autoStartDay}
                    onChange={(e) => setAutoStartDay(e.target.value)}
                    className="h-10 rounded-xl border-slate-200 bg-white"
                  />
                </div>
                {Number(autoStartDay) === 1 && detectedCycleContinuation && (
                  <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-slate-900">
                        Продолжить цикл с прошлого месяца
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        1-е число начнётся с {detectedCycleContinuation.firstLabel}
                      </div>
                    </div>
                    <Switch
                      checked={autoContinueCycle}
                      onCheckedChange={setAutoContinueCycle}
                    />
                  </label>
                )}
              </>
            )}

            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-medium text-slate-700 cursor-pointer">
              <span>Перезаписать уже заполненные дни</span>
              <Switch
                checked={autoOverwrite}
                onCheckedChange={setAutoOverwrite}
              />
            </label>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAutoFillOpen(false)}
              disabled={isAutoFilling}
            >
              Отмена
            </Button>
            <Button
              type="button"
              onClick={handleAutoFill}
              disabled={isAutoFilling || (autoFillTab === "cycle" && (!autoUserId || autoUserId === "all"))}
            >
              {isAutoFilling ? "Заполнение..." : "Применить"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
