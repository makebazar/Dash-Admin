"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Loader2, Settings, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { DialogFooter } from "@/components/ui/dialog";

interface PlannedProduct {
  name: string;
  category?: string | null;
  cost_price: number;
  selling_price: number;
  current_stock: number;
  min_stock_level: number;
  units_per_box: number;
  barcode?: string | null;
}

interface AiProductsPlan {
  summary?: string;
  products: PlannedProduct[];
}

interface AiProductsPanelProps {
  clubId: string;
  onApplied: () => Promise<void> | void;
  onCancel?: () => void;
}

export function AiProductsPanel({
  clubId,
  onApplied,
  onCancel,
}: AiProductsPanelProps) {
  const [prompt, setPrompt] = useState("");
  const [plan, setPlan] = useState<AiProductsPlan | null>(null);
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

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      setError("Опишите список товаров");
      return;
    }

    setIsGenerating(true);
    setError(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/inventory/ai-setup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview", prompt }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Не удалось распознать товары");
      }
      setPlan(data.plan);
      setProvider(data.provider || null);
    } catch (err: any) {
      setError(err?.message || "Ошибка генерации");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApply = async () => {
    if (!plan || plan.products.length === 0) return;

    setIsApplying(true);
    setError(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/inventory/ai-setup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "apply", plan }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Не удалось добавить товары");
      }
      await onApplied();
      setPlan(null);
      setPrompt("");
    } catch (err: any) {
      setError(err?.message || "Ошибка сохранения");
    } finally {
      setIsApplying(false);
    }
  };

  const removeProduct = (idx: number) => {
    if (!plan) return;
    setPlan({
      ...plan,
      products: plan.products.filter((_, i) => i !== idx),
    });
  };

  return (
    <>
      <div className="max-h-[60vh] overflow-y-auto space-y-4 py-1 pr-1">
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
                Чтобы использовать AI-заполнение товаров, добавьте API-ключ Polza.ai в общих настройках клуба.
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
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Вставьте прайс, накладную или опишите товары текстом (название, категория, цена закупки и продажи, остаток) — LLM подготовит список перед добавлением.
            </p>
            <Textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Например: Энергетики: Red Bull 0.25л — продажа 180р, закуп 110р, 24 шт; Burn 0.449 — продажа 170р, закуп 100р, 12 шт. Снеки: Lay's Сметана и зелень — 150р, закуп 95р, 10 шт..."
              rows={6}
              disabled={isGenerating}
              className="resize-none text-sm"
            />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                <Badge variant="secondary">
                  Товаров: {plan.products.length}
                </Badge>
              </div>
              {provider && (
                <span className="text-[11px] uppercase tracking-wider text-slate-400">
                  {provider}
                </span>
              )}
            </div>

            <div className="space-y-2">
              {plan.products.map((item, idx) => (
                <div
                  key={`${item.name}-${idx}`}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-slate-900">
                        {item.name}
                      </span>
                      {item.category && (
                        <Badge variant="outline" className="text-[10px]">
                          {item.category}
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                      <span>Продажа: {item.selling_price} ₽</span>
                      <span>Закуп: {item.cost_price} ₽</span>
                      <span>Остаток: {item.current_stock} шт</span>
                      {item.units_per_box > 1 && (
                        <span>В коробке: {item.units_per_box}</span>
                      )}
                      {item.barcode && <span>ШК: {item.barcode}</span>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeProduct(idx)}
                    className="shrink-0 p-1 text-slate-400 hover:text-red-600"
                    title="Убрать товар"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <DialogFooter className="gap-2 sm:gap-0 pt-2">
        {!plan ? (
          <>
            {onCancel && (
              <Button
                type="button"
                variant="outline"
                onClick={onCancel}
                disabled={isGenerating}
              >
                Отмена
              </Button>
            )}
            {hasPolzaKey !== false && (
              <Button
                type="button"
                onClick={handleGenerate}
                disabled={
                  isGenerating || !prompt.trim() || hasPolzaKey === null
                }
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Распознаю...
                  </>
                ) : (
                  <>
                    <Sparkles className="mr-2 h-4 w-4" />
                    Распознать товары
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
              onClick={() => setPlan(null)}
              disabled={isApplying}
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Изменить запрос
            </Button>
            <Button
              type="button"
              onClick={handleApply}
              disabled={isApplying || plan.products.length === 0}
            >
              {isApplying ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Добавляю...
                </>
              ) : (
                <>
                  <Check className="mr-2 h-4 w-4" />
                  Добавить ({plan.products.length})
                </>
              )}
            </Button>
          </>
        )}
      </DialogFooter>
    </>
  );
}
