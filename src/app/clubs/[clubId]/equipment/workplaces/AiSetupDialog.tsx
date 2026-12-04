"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Loader2, Settings, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { COMPONENT_TYPES } from "@/lib/equipment-status";

const COMPONENT_TYPE_SET = new Set<string>(COMPONENT_TYPES);

interface PlannedEquipment {
  type: string;
  type_name?: string;
  name: string;
  brand?: string | null;
  model?: string | null;
  warranty_expires?: string | null;
}

interface PlannedWorkstation {
  name: string;
  equipment: PlannedEquipment[];
}

interface PlannedZone {
  name: string;
  workstations: PlannedWorkstation[];
}

interface AiSetupPlan {
  summary?: string;
  zones: PlannedZone[];
}

interface AiSetupPanelProps {
  clubId: string;
  onApplied: () => Promise<void> | void;
  onCancel?: () => void;
  onBusyChange?: (busy: boolean) => void;
  embedded?: boolean;
}

interface AiSetupDialogProps {
  clubId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApplied: () => Promise<void> | void;
}

export function AiSetupPanel({
  clubId,
  onApplied,
  onCancel,
  onBusyChange,
  embedded = false,
}: AiSetupPanelProps) {
  const [prompt, setPrompt] = useState("");
  const [plan, setPlan] = useState<AiSetupPlan | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasPolzaKey, setHasPolzaKey] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/clubs/${clubId}/studio/brand`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        setHasPolzaKey(data ? Boolean(data.keyMask) : true);
      })
      .catch(() => {
        if (active) setHasPolzaKey(true);
      });
    return () => {
      active = false;
    };
  }, [clubId]);

  const stats = useMemo(() => {
    if (!plan) return { zones: 0, workstations: 0, equipment: 0 };
    let workstations = 0;
    let equipment = 0;
    for (const z of plan.zones) {
      workstations += z.workstations.length;
      for (const ws of z.workstations) {
        equipment += ws.equipment.length;
      }
    }
    return { zones: plan.zones.length, workstations, equipment };
  }, [plan]);

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      setError("Опишите зоны, места и оборудование");
      return;
    }

    setIsGenerating(true);
    onBusyChange?.(true);
    setError(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/workplaces/ai-setup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview", prompt }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Не удалось сгенерировать схему");
      }
      setPlan(data.plan);
      setProvider(data.provider || null);
    } catch (err: any) {
      setError(err?.message || "Ошибка генерации");
    } finally {
      setIsGenerating(false);
      onBusyChange?.(false);
    }
  };

  const handleApply = async () => {
    if (!plan || plan.zones.length === 0) return;

    setIsApplying(true);
    onBusyChange?.(true);
    setError(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/workplaces/ai-setup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "apply", plan }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Не удалось сохранить схему");
      }
      await onApplied();
      setPlan(null);
      setPrompt("");
    } catch (err: any) {
      setError(err?.message || "Ошибка сохранения");
    } finally {
      setIsApplying(false);
      onBusyChange?.(false);
    }
  };

  const removeZone = (zoneIdx: number) => {
    if (!plan) return;
    setPlan({
      ...plan,
      zones: plan.zones.filter((_, idx) => idx !== zoneIdx),
    });
  };

  const removeWorkstation = (zoneIdx: number, wsIdx: number) => {
    if (!plan) return;
    const nextZones = plan.zones
      .map((z, idx) =>
        idx === zoneIdx
          ? {
              ...z,
              workstations: z.workstations.filter((_, wIdx) => wIdx !== wsIdx),
            }
          : z,
      )
      .filter((z) => z.workstations.length > 0);
    setPlan({ ...plan, zones: nextZones });
  };

  const content = (
    <div className={embedded ? "flex-1 overflow-y-auto bg-white p-4 sm:p-6 space-y-4" : "flex-1 overflow-y-auto space-y-4 py-2 pr-1"}>
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {hasPolzaKey === false ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-amber-950">
              Ключ Polza.ai не подключён
            </h3>
            <p className="text-xs text-amber-800">
              Чтобы использовать AI-заполнение оборудования, зон и мест, добавьте API-ключ Polza.ai в общих настройках клуба.
            </p>
          </div>
          <Button asChild size="sm" className="rounded-lg">
            <Link href={`/clubs/${clubId}/settings/general`}>
              <Settings className="mr-2 h-3.5 w-3.5" />
              Перейти в настройки
            </Link>
          </Button>
        </div>
      ) : !plan ? (
        <div className="space-y-3">
          {embedded && (
            <div>
              <h3 className="text-base font-semibold text-slate-950">
                Массовое заполнение через AI
              </h3>
              <p className="text-sm text-muted-foreground">
                Опишите зоны, количество мест, сборки ПК, периферию и гарантию — LLM создаст структуру и покажет предпросмотр перед сохранением.
              </p>
            </div>
          )}
          <Textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Например: Зал Стандарт — 10 мест (ПК 1 - ПК 10), в каждом ПК с RTX 4060, монитор 165Гц, мышь и клавиатура. VIP-зал — 5 мест (VIP 1 - VIP 5) с RTX 4080 и монитором 240Гц..."
            rows={embedded ? 7 : 5}
            disabled={isGenerating}
            className="resize-none text-sm"
          />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
              <Badge variant="secondary">Зон: {stats.zones}</Badge>
              <Badge variant="secondary">Мест: {stats.workstations}</Badge>
              <Badge variant="secondary">Оборудования: {stats.equipment}</Badge>
            </div>
            {provider && (
              <span className="text-[11px] uppercase tracking-wider text-slate-400">
                {provider}
              </span>
            )}
          </div>

          {plan.zones.map((zone, zoneIdx) => (
            <div
              key={`${zone.name}-${zoneIdx}`}
              className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {zone.name}
                  </span>
                  <Badge variant="outline" className="text-[11px]">
                    {zone.workstations.length} мест
                  </Badge>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-slate-400 hover:text-red-600"
                  onClick={() => removeZone(zoneIdx)}
                  title="Удалить зону из импорта"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {zone.workstations.map((ws, wsIdx) => (
                  <div
                    key={`${ws.name}-${wsIdx}`}
                    className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800">
                        {ws.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeWorkstation(zoneIdx, wsIdx)}
                        className="text-slate-400 hover:text-red-600"
                        title="Убрать место"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    {ws.equipment.length > 0 ? (
                      <ul className="mt-1 space-y-0.5 text-[11px] text-slate-500">
                        {ws.equipment.map((eq, eqIdx) => {
                          const isComp = COMPONENT_TYPE_SET.has(eq.type);
                          const brandModel = [eq.brand, eq.model]
                            .filter(Boolean)
                            .join(" ");
                          const showBrandModel =
                            brandModel &&
                            !eq.name
                              .toLowerCase()
                              .includes(
                                (eq.model || brandModel).toLowerCase(),
                              );
                          return (
                            <li
                              key={eqIdx}
                              className={`flex items-center gap-1.5 truncate ${isComp ? "pl-3 text-slate-400" : ""}`}
                            >
                              <span className="shrink-0">
                                {isComp ? "↳" : "•"}
                              </span>
                              <span className="truncate">
                                {eq.name}
                                {showBrandModel ? ` (${brandModel})` : ""}
                              </span>
                              <span className="ml-auto flex shrink-0 items-center gap-1">
                                {eq.warranty_expires && (
                                  <span className="rounded bg-emerald-50 px-1 py-0.2 text-[9px] font-medium text-emerald-700">
                                    до {eq.warranty_expires.slice(5, 7)}.
                                    {eq.warranty_expires.slice(0, 4)}
                                  </span>
                                )}
                                <span className="rounded bg-slate-200/70 px-1 py-0.2 text-[9px] font-medium text-slate-500">
                                  {eq.type_name || eq.type}
                                </span>
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="mt-1 text-[11px] text-slate-400">
                        Без оборудования
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const footerButtons = !plan ? (
    <>
      {onCancel && (
        <Button
          type="button"
          variant="outline"
          className={embedded ? "w-full sm:w-auto" : undefined}
          onClick={onCancel}
          disabled={isGenerating}
        >
          Отмена
        </Button>
      )}
      {hasPolzaKey !== false && (
        <Button
          type="button"
          className={embedded ? "w-full sm:w-auto" : undefined}
          onClick={handleGenerate}
          disabled={isGenerating || !prompt.trim() || hasPolzaKey === null}
        >
          {isGenerating ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Генерирую...
            </>
          ) : (
            <>
              <Sparkles className="mr-2 h-4 w-4" />
              Сгенерировать схему
            </>
          )}
        </Button>
      )}
    </>
  ) : (
    <>
      <Button
        type="button"
        variant="outline"
        className={embedded ? "w-full sm:w-auto" : undefined}
        onClick={() => setPlan(null)}
        disabled={isApplying}
      >
        <ArrowLeft className="mr-2 h-4 w-4" />
        Изменить запрос
      </Button>
      <Button
        type="button"
        className={embedded ? "w-full sm:w-auto" : undefined}
        onClick={handleApply}
        disabled={isApplying || stats.zones === 0}
      >
        {isApplying ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Сохраняю...
          </>
        ) : (
          <>
            <Check className="mr-2 h-4 w-4" />
            Создать ({stats.workstations} мест)
          </>
        )}
      </Button>
    </>
  );

  return (
    <>
      {content}
      <DialogFooter
        className={
          embedded
            ? "flex-col-reverse gap-2 border-t bg-slate-50 p-4 sm:flex-row sm:justify-end sm:p-6"
            : "gap-2 sm:gap-0"
        }
      >
        {footerButtons}
      </DialogFooter>
    </>
  );
}

export default function AiSetupDialog({
  clubId,
  open,
  onOpenChange,
  onApplied,
}: AiSetupDialogProps) {
  const [isBusy, setIsBusy] = useState(false);

  const handleClose = (nextOpen: boolean) => {
    if (isBusy) return;
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-violet-600" />
            AI-настройка зон и мест
          </DialogTitle>
          <DialogDescription>
            Опишите зоны, количество мест и оборудование обычным текстом — LLM подготовит структуру и покажет предпросмотр.
          </DialogDescription>
        </DialogHeader>

        <AiSetupPanel
          clubId={clubId}
          onBusyChange={setIsBusy}
          onCancel={() => handleClose(false)}
          onApplied={async () => {
            await onApplied();
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
