"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  DollarSign,
  ExternalLink,
  Eye,
  EyeOff,
  ImageIcon,
  Layers,
  List,
  Loader2,
  Monitor,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Type,
  Upload,
  UtensilsCrossed,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SignageBarCanvas } from "@/components/signage/SignageBarCanvas";
import {
  BAR_BUILTIN_FONTS,
  BAR_FONT_WEIGHTS,
  BAR_QUICK_COLORS,
  BAR_QUICK_CURRENCIES,
  createBarBlock,
  getBarFontFormatHint,
  isValidBarHex,
  normalizeBarHex,
  type SignageBarBlock,
  type SignageBarBlockType,
  type SignageBarCatalog,
  type SignageBarConfig,
  type SignageBarFont,
} from "@/lib/signage-bar";
import { createSignageSlide, normalizeSignageLayout } from "@/lib/signage-layout";
import { cn } from "@/lib/utils";

export type ClubSignageDeviceOption = {
  id: number;
  name: string | null;
  screen_label: string | null;
  orientation: "landscape" | "portrait";
};

type BarSlideRecord = {
  id: string;
  clubId: number;
  name: string;
  templateType: string;
  config: SignageBarConfig;
  createdAt: string;
  updatedAt: string;
};

function ColorHexPicker({
  value,
  onChange,
  showSwatches = true,
}: {
  value: string;
  onChange: (hex: string) => void;
  showSwatches?: boolean;
}) {
  const safeHex = normalizeBarHex(value, "#FFFFFF");
  const [draft, setDraft] = useState(safeHex);

  useEffect(() => {
    setDraft(normalizeBarHex(value, "#FFFFFF"));
  }, [value]);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <label className="relative h-8 w-8 rounded-md border border-slate-200 overflow-hidden shrink-0 cursor-pointer">
          <input
            type="color"
            value={safeHex}
            onChange={(e) => {
              const next = e.target.value.toUpperCase();
              setDraft(next);
              onChange(next);
            }}
            className="absolute -inset-2 w-12 h-12 cursor-pointer border-none bg-transparent"
          />
        </label>
        <Input
          value={draft}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            if (isValidBarHex(raw)) {
              onChange(normalizeBarHex(raw, safeHex));
            }
          }}
          onBlur={() => setDraft(normalizeBarHex(draft, safeHex))}
          placeholder="#FFFFFF"
          className="h-8 text-xs font-mono uppercase"
          maxLength={7}
        />
      </div>
      {showSwatches ? (
        <div className="flex flex-wrap gap-1">
          {BAR_QUICK_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => {
                setDraft(hex);
                onChange(hex);
              }}
              title={hex}
              className={cn(
                "w-5 h-5 rounded border transition-transform hover:scale-110",
                safeHex === hex
                  ? "ring-2 ring-blue-500 ring-offset-1 border-blue-500"
                  : "border-slate-300",
              )}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function SignageBarEditor({
  clubId,
  devices,
}: {
  clubId: string;
  devices: ClubSignageDeviceOption[];
}) {
  const [slides, setSlides] = useState<BarSlideRecord[]>([]);
  const [catalog, setCatalog] = useState<SignageBarCatalog>({
    warehouses: [],
    categories: [],
    products: [],
  });
  const [activeSlideId, setActiveSlideId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftConfig, setDraftConfig] = useState<SignageBarConfig | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [addingToDeviceId, setAddingToDeviceId] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadBarSlides = useCallback(async () => {
    if (!clubId) return;
    setIsLoading(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/signage/bar-slides`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Не удалось загрузить редактор бара");
      }
      const nextSlides = Array.isArray(data.slides)
        ? (data.slides as BarSlideRecord[])
        : [];
      setSlides(nextSlides);
      if (data.catalog) {
        setCatalog(data.catalog as SignageBarCatalog);
      }

      if (nextSlides.length > 0) {
        setActiveSlideId((prev) => {
          const exists = prev && nextSlides.some((s) => s.id === prev);
          const chosen = exists
            ? nextSlides.find((s) => s.id === prev)!
            : nextSlides[0];
          setDraftName(chosen.name);
          setDraftConfig(chosen.config);
          setSelectedBlockId(chosen.config.blocks[0]?.id ?? null);
          setIsDirty(false);
          return chosen.id;
        });
      } else {
        setActiveSlideId(null);
        setDraftName("");
        setDraftConfig(null);
        setSelectedBlockId(null);
        setIsDirty(false);
      }
    } catch (err: any) {
      console.error(err);
      setStatusMessage(err?.message || "Ошибка загрузки");
    } finally {
      setIsLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    void loadBarSlides();
  }, [loadBarSlides]);

  const selectSlide = (slide: BarSlideRecord) => {
    setActiveSlideId(slide.id);
    setDraftName(slide.name);
    setDraftConfig(slide.config);
    setSelectedBlockId(slide.config.blocks[0]?.id ?? null);
    setIsDirty(false);
    setStatusMessage(null);
  };

  const updateConfig = useCallback(
    (updater: (prev: SignageBarConfig) => SignageBarConfig) => {
      setDraftConfig((prev) => {
        if (!prev) return prev;
        setIsDirty(true);
        return updater(prev);
      });
    },
    [],
  );

  const updateBlock = useCallback(
    (blockId: string, patch: Partial<SignageBarBlock>) => {
      updateConfig((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) =>
          b.id === blockId ? { ...b, ...patch } : b,
        ),
      }));
    },
    [updateConfig],
  );

  const selectedBlock = useMemo(
    () =>
      draftConfig?.blocks.find((b) => b.id === selectedBlockId) ?? null,
    [draftConfig, selectedBlockId],
  );

  // Keyboard nudge & delete for selected block
  useEffect(() => {
    if (!selectedBlockId || isPreviewMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const step = e.shiftKey ? 10 : 2;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        updateBlock(selectedBlockId, { x: (selectedBlock?.x ?? 0) - step });
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        updateBlock(selectedBlockId, { x: (selectedBlock?.x ?? 0) + step });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        updateBlock(selectedBlockId, { y: (selectedBlock?.y ?? 0) - step });
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        updateBlock(selectedBlockId, { y: (selectedBlock?.y ?? 0) + step });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isPreviewMode, selectedBlock?.x, selectedBlock?.y, selectedBlockId, updateBlock]);

  const uploadRawFile = async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("preserveOriginal", "1");
    const res = await fetch("/api/upload", { method: "POST", body: formData });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Ошибка загрузки" }));
      throw new Error(err.error || `Upload failed (${res.status})`);
    }
    return res.json() as Promise<{ url: string }>;
  };

  const handleBackgroundUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setIsUploading(true);
    try {
      const data = await uploadRawFile(file);
      updateConfig((prev) => ({ ...prev, backgroundImageUrl: data.url }));
    } catch (err: any) {
      alert(err?.message || "Ошибка загрузки фона");
    } finally {
      setIsUploading(false);
    }
  };

  const handleFontsUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    setIsUploading(true);
    try {
      const uploaded: SignageBarFont[] = [];
      for (const file of files) {
        const data = await uploadRawFile(file);
        const cleanName =
          file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() ||
          "Шрифт";
        uploaded.push({
          id: uuidv4(),
          name: cleanName,
          url: data.url,
          format: getBarFontFormatHint(file.name),
        });
      }
      updateConfig((prev) => ({
        ...prev,
        fonts: [...prev.fonts, ...uploaded],
      }));
      if (selectedBlockId && uploaded[0]) {
        updateBlock(selectedBlockId, { fontId: uploaded[0].id });
      }
    } catch (err: any) {
      alert(err?.message || "Ошибка загрузки шрифта");
    } finally {
      setIsUploading(false);
    }
  };

  const handleCreateSlide = async (orientation: "landscape" | "portrait" = "landscape") => {
    setIsCreating(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/signage/bar-slides`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `Барное меню ${slides.length + 1}`,
          orientation,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.slide) {
        throw new Error(data.error || "Не удалось создать слайд");
      }
      const created = data.slide as BarSlideRecord;
      setSlides((prev) => [...prev, created]);
      selectSlide(created);
    } catch (err: any) {
      alert(err?.message || "Не удалось создать слайд");
    } finally {
      setIsCreating(false);
    }
  };

  const handleSave = async () => {
    if (!activeSlideId || !draftConfig) return;
    setIsSaving(true);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/signage/bar-slides/${activeSlideId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: draftName.trim() || "Барное меню",
            config: draftConfig,
          }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.slide) {
        throw new Error(data.error || "Не удалось сохранить");
      }
      const updated = data.slide as BarSlideRecord;
      setSlides((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setDraftName(updated.name);
      setDraftConfig(updated.config);
      setIsDirty(false);
      setStatusMessage("Сохранено");
      window.setTimeout(() => setStatusMessage(null), 2500);
    } catch (err: any) {
      alert(err?.message || "Ошибка сохранения");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteSlide = async () => {
    if (!activeSlideId) return;
    if (!confirm(`Удалить барный слайд «${draftName}»?`)) return;
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/signage/bar-slides/${activeSlideId}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Не удалось удалить");
      const remaining = slides.filter((s) => s.id !== activeSlideId);
      setSlides(remaining);
      if (remaining[0]) {
        selectSlide(remaining[0]);
      } else {
        setActiveSlideId(null);
        setDraftName("");
        setDraftConfig(null);
        setSelectedBlockId(null);
      }
    } catch (err: any) {
      alert(err?.message || "Ошибка удаления");
    }
  };

  const addBlock = (type: SignageBarBlockType) => {
    if (!draftConfig) return;
    const maxZ = draftConfig.blocks.reduce((m, b) => Math.max(m, b.zIndex), 0);
    const defaultFontId =
      draftConfig.fonts[draftConfig.fonts.length - 1]?.id || "builtin-sans";
    const block = createBarBlock(type, {
      zIndex: maxZ + 1,
      fontId: defaultFontId,
      categoryId: catalog.categories[0]?.id ?? null,
      productId: catalog.products[0]?.id ?? null,
    });
    updateConfig((prev) => ({ ...prev, blocks: [...prev.blocks, block] }));
    setSelectedBlockId(block.id);
    setIsPreviewMode(false);
  };

  const removeBlock = (blockId: string) => {
    updateConfig((prev) => ({
      ...prev,
      blocks: prev.blocks.filter((b) => b.id !== blockId),
    }));
    if (selectedBlockId === blockId) {
      setSelectedBlockId(null);
    }
  };

  const publicSlideUrl =
    activeSlideId && typeof window !== "undefined"
      ? `${window.location.origin}/signage/bar/${activeSlideId}`
      : activeSlideId
        ? `/signage/bar/${activeSlideId}`
        : "";

  const handleCopyUrl = () => {
    if (!publicSlideUrl) return;
    void navigator.clipboard.writeText(publicSlideUrl);
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handleAddToDevice = async (device: ClubSignageDeviceOption) => {
    if (!activeSlideId || !publicSlideUrl) return;
    if (isDirty) {
      await handleSave();
    }
    setAddingToDeviceId(device.id);
    try {
      const getRes = await fetch(
        `/api/clubs/${clubId}/signage/devices/${device.id}/layout`,
        { cache: "no-store" },
      );
      const getData = await getRes.json().catch(() => ({}));
      if (!getRes.ok) {
        throw new Error(getData.error || "Не удалось загрузить слайды экрана");
      }
      const layout = normalizeSignageLayout(getData.layout, device.orientation);
      const alreadyExists = layout.slides.some(
        (s) => s.imageUrl === publicSlideUrl,
      );
      if (alreadyExists) {
        setStatusMessage("Этот слайд уже есть на выбранном экране");
        return;
      }

      const newSlide = createSignageSlide({
        title: draftName.trim() || "Барное меню",
        imageUrl: publicSlideUrl,
        mediaType: "website",
        durationSec: 15,
        order: layout.slides.length,
      });

      const patchRes = await fetch(
        `/api/clubs/${clubId}/signage/devices/${device.id}/layout`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orientation: device.orientation,
            layout: {
              ...layout,
              slides: [...layout.slides, newSlide],
            },
          }),
        },
      );
      if (!patchRes.ok) {
        const err = await patchRes.json().catch(() => ({}));
        throw new Error(err.error || "Не удалось добавить слайд на экран");
      }
      setStatusMessage(
        `Добавлено на «${device.name || device.screen_label || `Экран #${device.id}`}»`,
      );
      window.setTimeout(() => setStatusMessage(null), 3500);
    } catch (err: any) {
      alert(err?.message || "Ошибка добавления на экран");
    } finally {
      setAddingToDeviceId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (!draftConfig || !activeSlideId) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
          <UtensilsCrossed className="h-6 w-6" />
        </div>
        <h3 className="text-lg font-semibold text-slate-900">
          Редактор барных слайдов
        </h3>
        <p className="mt-1.5 max-w-md text-sm text-slate-500">
          Загрузите свой фон, добавьте фирменный шрифт и разместите поверх фона
          позиции и цены, привязанные к остаткам склада. Закончившиеся товары
          автоматически скрываются с экрана.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button
            onClick={() => void handleCreateSlide("landscape")}
            disabled={isCreating}
            className="h-10 rounded-xl bg-slate-900 text-white hover:bg-slate-800"
          >
            {isCreating ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Plus className="mr-2 h-4 w-4" />
            )}
            Создать горизонтальный (16:9)
          </Button>
          <Button
            variant="outline"
            onClick={() => void handleCreateSlide("portrait")}
            disabled={isCreating}
            className="h-10 rounded-xl"
          >
            <Plus className="mr-2 h-4 w-4" />
            Создать вертикальный (9:16)
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={activeSlideId}
            onValueChange={(id) => {
              const found = slides.find((s) => s.id === id);
              if (found) selectSlide(found);
            }}
          >
            <SelectTrigger className="h-9 w-[200px] rounded-xl text-xs font-medium">
              <SelectValue placeholder="Выберите макет" />
            </SelectTrigger>
            <SelectContent>
              {slides.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            value={draftName}
            onChange={(e) => {
              setDraftName(e.target.value);
              setIsDirty(true);
            }}
            className="h-9 w-[180px] rounded-xl text-xs"
            placeholder="Название макета"
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleCreateSlide(draftConfig.orientation)}
            disabled={isCreating}
            className="h-9 rounded-xl text-xs"
          >
            <Plus className="mr-1 h-3.5 w-3.5" />
            Новый
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {statusMessage ? (
            <span className="text-xs font-medium text-emerald-600">
              {statusMessage}
            </span>
          ) : null}

          <Button
            type="button"
            variant={isPreviewMode ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setIsPreviewMode((v) => !v);
              if (!isPreviewMode) setSelectedBlockId(null);
            }}
            className="h-9 rounded-xl text-xs"
          >
            {isPreviewMode ? (
              <>
                <EyeOff className="mr-1.5 h-3.5 w-3.5" />
                Выйти из превью
              </>
            ) : (
              <>
                <Eye className="mr-1.5 h-3.5 w-3.5" />
                Предпросмотр
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyUrl}
            className="h-9 rounded-xl text-xs"
            title="Скопировать ссылку на слайд"
          >
            {copiedUrl ? (
              <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="mr-1.5 h-3.5 w-3.5" />
            )}
            {copiedUrl ? "Скопировано" : "Ссылка"}
          </Button>

          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-9 rounded-xl text-xs"
          >
            <a href={publicSlideUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
              Открыть
            </a>
          </Button>

          {devices.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={addingToDeviceId !== null}
                  className="h-9 rounded-xl text-xs border-blue-200 bg-blue-50/60 text-blue-700 hover:bg-blue-100"
                >
                  {addingToDeviceId !== null ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Monitor className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  На экран
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {devices.map((dev) => (
                  <DropdownMenuItem
                    key={dev.id}
                    onClick={() => void handleAddToDevice(dev)}
                  >
                    <Monitor className="mr-2 h-3.5 w-3.5 text-slate-400" />
                    {dev.name || dev.screen_label || `Экран #${dev.id}`}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}

          <Button
            type="button"
            size="sm"
            onClick={() => void handleSave()}
            disabled={isSaving}
            className={cn(
              "h-9 rounded-xl text-xs",
              isDirty
                ? "bg-slate-900 text-white hover:bg-slate-800"
                : "bg-slate-800 text-white hover:bg-slate-700",
            )}
          >
            {isSaving ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="mr-1.5 h-3.5 w-3.5" />
            )}
            Сохранить{isDirty ? " *" : ""}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => void handleDeleteSlide()}
            className="h-9 w-9 rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            title="Удалить макет"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Main 3-Column Editor Workspace */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[270px_minmax(0,1fr)_310px]">
        {/* Left Sidebar: Canvas, Background, Fonts, Layers */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
          {/* Orientation */}
          <div className="space-y-2">
            <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Формат холста
            </Label>
            <div className="grid grid-cols-2 gap-1.5">
              {(["landscape", "portrait"] as const).map((ori) => (
                <button
                  key={ori}
                  type="button"
                  onClick={() =>
                    updateConfig((prev) => ({ ...prev, orientation: ori }))
                  }
                  className={cn(
                    "rounded-xl border px-2.5 py-2 text-xs font-medium transition",
                    draftConfig.orientation === ori
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50",
                  )}
                >
                  {ori === "landscape" ? "16:9 (1920×1080)" : "9:16 (1080×1920)"}
                </button>
              ))}
            </div>
          </div>

          {/* Background */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Фон слайда
            </Label>
            <div className="flex gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isUploading}
                className="relative h-8 flex-1 rounded-lg text-xs"
              >
                {isUploading ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ImageIcon className="mr-1.5 h-3.5 w-3.5" />
                )}
                {draftConfig.backgroundImageUrl ? "Заменить фон" : "Загрузить фон"}
                <input
                  type="file"
                  accept="image/*,.svg"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  onChange={handleBackgroundUpload}
                />
              </Button>
              {draftConfig.backgroundImageUrl ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-slate-400 hover:text-rose-600"
                  onClick={() =>
                    updateConfig((prev) => ({
                      ...prev,
                      backgroundImageUrl: null,
                    }))
                  }
                  title="Убрать картинку фона"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>

            <ColorHexPicker
              value={draftConfig.backgroundColor}
              onChange={(hex) =>
                updateConfig((prev) => ({ ...prev, backgroundColor: hex }))
              }
              showSwatches={false}
            />
          </div>

          {/* Custom Fonts (matching PriceTagTemplateTab) */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Свои шрифты ({draftConfig.fonts.length})
              </Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isUploading}
                className="relative h-7 rounded-lg px-2 text-[11px]"
              >
                <Upload className="mr-1 h-3 w-3" />
                Загрузить
                <input
                  type="file"
                  multiple
                  accept=".ttf,.otf,.woff,.woff2"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  onChange={handleFontsUpload}
                />
              </Button>
            </div>
            {draftConfig.fonts.length === 0 ? (
              <p className="text-[11px] text-slate-400">
                Поддерживаются .ttf, .otf, .woff, .woff2
              </p>
            ) : (
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {draftConfig.fonts.map((font) => (
                  <div
                    key={font.id}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1"
                  >
                    <input
                      value={font.name}
                      onChange={(e) =>
                        updateConfig((prev) => ({
                          ...prev,
                          fonts: prev.fonts.map((f) =>
                            f.id === font.id ? { ...f, name: e.target.value } : f,
                          ),
                        }))
                      }
                      className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-700 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateConfig((prev) => ({
                          ...prev,
                          fonts: prev.fonts.filter((f) => f.id !== font.id),
                        }))
                      }
                      className="text-slate-400 hover:text-rose-600"
                      title="Удалить шрифт"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add Blocks */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Добавить блок
            </Label>
            <div className="grid grid-cols-1 gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => addBlock("category_list")}
                className="h-8 justify-start rounded-lg text-xs"
              >
                <List className="mr-2 h-3.5 w-3.5 text-amber-600" />
                Список со склада
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => addBlock("product_price")}
                className="h-8 justify-start rounded-lg text-xs"
              >
                <DollarSign className="mr-2 h-3.5 w-3.5 text-emerald-600" />
                Цена одного товара
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => addBlock("text")}
                className="h-8 justify-start rounded-lg text-xs"
              >
                <Type className="mr-2 h-3.5 w-3.5 text-blue-600" />
                Произвольный текст
              </Button>
            </div>
          </div>

          {/* Layers List */}
          <div className="space-y-1.5 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <Layers className="h-3 w-3" />
                Слои ({draftConfig.blocks.length})
              </Label>
              <button
                type="button"
                onClick={() => void loadBarSlides()}
                className="text-[11px] text-slate-400 hover:text-slate-700 flex items-center gap-1"
                title="Обновить остатки со склада"
              >
                <RefreshCw className="h-3 w-3" />
                Остатки
              </button>
            </div>
            <div className="space-y-1 max-h-44 overflow-y-auto">
              {[...draftConfig.blocks]
                .sort((a, b) => b.zIndex - a.zIndex)
                .map((blk) => (
                  <div
                    key={blk.id}
                    onClick={() => {
                      setSelectedBlockId(blk.id);
                      setIsPreviewMode(false);
                    }}
                    className={cn(
                      "flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs transition",
                      selectedBlockId === blk.id
                        ? "border-blue-500 bg-blue-50 text-blue-900 font-medium"
                        : "border-slate-200 text-slate-700 hover:bg-slate-50",
                    )}
                  >
                    <span className="truncate">
                      {blk.label ||
                        (blk.type === "category_list"
                          ? "Список"
                          : blk.type === "product_price"
                            ? "Цена"
                            : "Текст")}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeBlock(blk.id);
                      }}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>

        {/* Center: Live WYSIWYG Canvas */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-slate-950 overflow-hidden min-h-[540px]">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-xs text-white/60">
            <span>
              {isPreviewMode
                ? "Предпросмотр (как на ТВ)"
                : "Перетаскивайте блоки мышкой, тяните синий угол для размера"}
            </span>
            <span>
              Товаров в каталоге: {catalog.products.length}
            </span>
          </div>
          <div className="flex-1 min-h-[480px] p-3">
            <SignageBarCanvas
              config={draftConfig}
              catalog={catalog}
              interactive={!isPreviewMode}
              selectedBlockId={selectedBlockId}
              onSelectBlock={setSelectedBlockId}
              onUpdateBlock={updateBlock}
              className="h-full w-full rounded-xl"
            />
          </div>
        </div>

        {/* Right Sidebar: Selected Block Inspector */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 max-h-[780px] overflow-y-auto">
          {!selectedBlock ? (
            <div className="flex h-full flex-col items-center justify-center py-16 text-center text-xs text-slate-400">
              <Type className="mb-2 h-6 w-6 text-slate-300" />
              Кликните по блоку на холсте, чтобы настроить шрифт, цвет и привязку
              к складу.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <Input
                  value={selectedBlock.label}
                  onChange={(e) =>
                    updateBlock(selectedBlock.id, { label: e.target.value })
                  }
                  className="h-8 text-xs font-semibold mr-2"
                />
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    title="Выше"
                    onClick={() =>
                      updateBlock(selectedBlock.id, {
                        zIndex: selectedBlock.zIndex + 1,
                      })
                    }
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    title="Ниже"
                    onClick={() =>
                      updateBlock(selectedBlock.id, {
                        zIndex: Math.max(1, selectedBlock.zIndex - 1),
                      })
                    }
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-rose-500 hover:bg-rose-50"
                    title="Удалить блок"
                    onClick={() => removeBlock(selectedBlock.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {/* Data Binding Section */}
              {selectedBlock.type === "text" ? (
                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-slate-700">
                    Текст
                  </Label>
                  <textarea
                    rows={3}
                    value={selectedBlock.text}
                    onChange={(e) =>
                      updateBlock(selectedBlock.id, { text: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 p-2.5 text-xs outline-none focus:border-slate-400"
                  />
                </div>
              ) : (
                <div className="space-y-3 border-b border-slate-100 pb-3">
                  <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Привязка к складу
                  </Label>

                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Склад</Label>
                    <Select
                      value={
                        selectedBlock.warehouseId !== null
                          ? String(selectedBlock.warehouseId)
                          : "all"
                      }
                      onValueChange={(v) =>
                        updateBlock(selectedBlock.id, {
                          warehouseId: v === "all" ? null : Number(v),
                        })
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Все склады (сумма)</SelectItem>
                        {catalog.warehouses.map((w) => (
                          <SelectItem key={w.id} value={String(w.id)}>
                            {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {selectedBlock.type === "category_list" ? (
                    <>
                      <div className="space-y-1">
                        <Label className="text-xs text-slate-600">
                          Категория
                        </Label>
                        <Select
                          value={
                            selectedBlock.categoryId !== null
                              ? String(selectedBlock.categoryId)
                              : "all"
                          }
                          onValueChange={(v) => {
                            const catId = v === "all" ? null : Number(v);
                            const cat = catalog.categories.find(
                              (c) => c.id === catId,
                            );
                            updateBlock(selectedBlock.id, {
                              categoryId: catId,
                              ...(cat ? { headerText: cat.name.toUpperCase() } : {}),
                            });
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">Все категории</SelectItem>
                            {catalog.categories.map((c) => (
                              <SelectItem key={c.id} value={String(c.id)}>
                                {c.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs text-slate-600">
                            Сортировка
                          </Label>
                          <Select
                            value={selectedBlock.sortBy}
                            onValueChange={(v: any) =>
                              updateBlock(selectedBlock.id, { sortBy: v })
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="name">По алфавиту</SelectItem>
                              <SelectItem value="price_asc">
                                Сначала дешевле
                              </SelectItem>
                              <SelectItem value="price_desc">
                                Сначала дороже
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs text-slate-600">
                            Макс. строк
                          </Label>
                          <Input
                            type="number"
                            min={1}
                            max={60}
                            value={selectedBlock.maxItems}
                            onChange={(e) =>
                              updateBlock(selectedBlock.id, {
                                maxItems: Math.max(
                                  1,
                                  Math.min(60, Number(e.target.value) || 1),
                                ),
                              })
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <Label className="text-xs text-slate-600">
                          Заголовок блока
                        </Label>
                        <Switch
                          checked={selectedBlock.showHeader}
                          onCheckedChange={(v) =>
                            updateBlock(selectedBlock.id, { showHeader: v })
                          }
                        />
                      </div>

                      {selectedBlock.showHeader ? (
                        <div className="space-y-2 rounded-xl bg-slate-50 p-2.5">
                          <Input
                            value={selectedBlock.headerText}
                            onChange={(e) =>
                              updateBlock(selectedBlock.id, {
                                headerText: e.target.value,
                              })
                            }
                            placeholder="Заголовок категории"
                            className="h-8 text-xs bg-white"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label className="text-[11px] text-slate-500">
                                Размер (px)
                              </Label>
                              <Input
                                type="number"
                                min={12}
                                max={160}
                                value={selectedBlock.headerFontSize}
                                onChange={(e) =>
                                  updateBlock(selectedBlock.id, {
                                    headerFontSize: Number(e.target.value) || 36,
                                  })
                                }
                                className="h-8 text-xs bg-white"
                              />
                            </div>
                            <div>
                              <Label className="text-[11px] text-slate-500">
                                Цвет заголовка
                              </Label>
                              <ColorHexPicker
                                value={selectedBlock.headerColor}
                                onChange={(hex) =>
                                  updateBlock(selectedBlock.id, {
                                    headerColor: hex,
                                  })
                                }
                                showSwatches={false}
                              />
                            </div>
                          </div>
                        </div>
                      ) : null}

                      <div className="flex items-center justify-between">
                        <Label className="text-xs text-slate-600">
                          Пунктир до цены
                        </Label>
                        <Switch
                          checked={selectedBlock.showDots}
                          onCheckedChange={(v) =>
                            updateBlock(selectedBlock.id, { showDots: v })
                          }
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="space-y-1">
                        <Label className="text-xs text-slate-600">Товар</Label>
                        <Select
                          value={
                            selectedBlock.productId !== null
                              ? String(selectedBlock.productId)
                              : "none"
                          }
                          onValueChange={(v) =>
                            updateBlock(selectedBlock.id, {
                              productId: v === "none" ? null : Number(v),
                            })
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Выберите товар" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Не выбран</SelectItem>
                            {catalog.products.map((p) => (
                              <SelectItem key={p.id} value={String(p.id)}>
                                {p.name} — {p.sellingPrice} ₽ (ост. {p.totalStock})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs text-slate-600">
                          Что показывать
                        </Label>
                        <Select
                          value={selectedBlock.displayMode}
                          onValueChange={(v: any) =>
                            updateBlock(selectedBlock.id, { displayMode: v })
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="price_only">
                              Только цену
                            </SelectItem>
                            <SelectItem value="name_and_price">
                              Название и цену
                            </SelectItem>
                            <SelectItem value="name_only">
                              Только название
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </>
                  )}

                  {/* In-stock rules */}
                  <div className="flex items-center justify-between">
                    <Label className="text-xs text-slate-600">
                      Учитывать остаток
                    </Label>
                    <Switch
                      checked={selectedBlock.onlyInStock}
                      onCheckedChange={(v) =>
                        updateBlock(selectedBlock.id, { onlyInStock: v })
                      }
                    />
                  </div>

                  {selectedBlock.onlyInStock ? (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-slate-500">
                          Мин. остаток
                        </Label>
                        <Input
                          type="number"
                          min={1}
                          value={selectedBlock.minStock}
                          onChange={(e) =>
                            updateBlock(selectedBlock.id, {
                              minStock: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-slate-500">
                          Если закончился
                        </Label>
                        <Select
                          value={selectedBlock.outOfStockMode}
                          onValueChange={(v: any) =>
                            updateBlock(selectedBlock.id, { outOfStockMode: v })
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="hide">Скрывать</SelectItem>
                            <SelectItem value="dim">Приглушать</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  ) : null}

                  {/* Currency */}
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Валюта</Label>
                    <div className="flex flex-wrap gap-1">
                      {BAR_QUICK_CURRENCIES.map((sym) => (
                        <button
                          key={sym}
                          type="button"
                          onClick={() =>
                            updateBlock(selectedBlock.id, { currency: sym })
                          }
                          className={cn(
                            "rounded-md border px-2 py-0.5 text-xs",
                            selectedBlock.currency === sym
                              ? "border-slate-900 bg-slate-900 text-white"
                              : "border-slate-200 text-slate-600 hover:bg-slate-50",
                          )}
                        >
                          {sym}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Typography Section (same UX as PriceTagTemplateTab) */}
              <div className="space-y-3 border-b border-slate-100 pb-3">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Шрифт и текст
                </Label>

                <div className="space-y-1">
                  <Label className="text-xs text-slate-600">Шрифт</Label>
                  <Select
                    value={selectedBlock.fontId}
                    onValueChange={(v) =>
                      updateBlock(selectedBlock.id, { fontId: v })
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {draftConfig.fonts.length > 0 ? (
                        <>
                          {draftConfig.fonts.map((f) => (
                            <SelectItem key={f.id} value={f.id}>
                              ★ {f.name}
                            </SelectItem>
                          ))}
                        </>
                      ) : null}
                      {BAR_BUILTIN_FONTS.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Размер (px)</Label>
                    <Input
                      type="number"
                      min={10}
                      max={240}
                      value={selectedBlock.fontSize}
                      onChange={(e) =>
                        updateBlock(selectedBlock.id, {
                          fontSize: Math.max(10, Number(e.target.value) || 24),
                        })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Жирность</Label>
                    <Select
                      value={selectedBlock.fontWeight}
                      onValueChange={(v) =>
                        updateBlock(selectedBlock.id, { fontWeight: v })
                      }
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BAR_FONT_WEIGHTS.map((w) => (
                          <SelectItem key={w.value} value={w.value}>
                            {w.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-slate-600">Цвет текста</Label>
                  <ColorHexPicker
                    value={selectedBlock.color}
                    onChange={(hex) =>
                      updateBlock(selectedBlock.id, { color: hex })
                    }
                  />
                </div>

                {selectedBlock.type !== "text" ? (
                  <div className="space-y-1">
                    <Label className="text-xs text-slate-600">Цвет цены</Label>
                    <ColorHexPicker
                      value={selectedBlock.priceColor}
                      onChange={(hex) =>
                        updateBlock(selectedBlock.id, { priceColor: hex })
                      }
                    />
                  </div>
                ) : null}

                <div className="flex items-center justify-between gap-2">
                  <div className="flex rounded-lg border border-slate-200 p-0.5">
                    {(
                      [
                        { v: "left", Icon: AlignLeft },
                        { v: "center", Icon: AlignCenter },
                        { v: "right", Icon: AlignRight },
                      ] as const
                    ).map(({ v, Icon }) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          updateBlock(selectedBlock.id, { align: v })
                        }
                        className={cn(
                          "rounded-md p-1.5",
                          selectedBlock.align === v
                            ? "bg-slate-900 text-white"
                            : "text-slate-500 hover:bg-slate-100",
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      updateBlock(selectedBlock.id, {
                        uppercase: !selectedBlock.uppercase,
                      })
                    }
                    className={cn(
                      "rounded-lg border px-2.5 py-1.5 text-xs font-semibold",
                      selectedBlock.uppercase
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 text-slate-600",
                    )}
                  >
                    AA
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateBlock(selectedBlock.id, {
                        textShadow: !selectedBlock.textShadow,
                      })
                    }
                    className={cn(
                      "rounded-lg border px-2.5 py-1.5 text-xs font-medium",
                      selectedBlock.textShadow
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 text-slate-600",
                    )}
                  >
                    Тень
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-500">
                      Интервал строк
                    </Label>
                    <Input
                      type="number"
                      step={0.05}
                      min={0.8}
                      max={3}
                      value={selectedBlock.lineHeight}
                      onChange={(e) =>
                        updateBlock(selectedBlock.id, {
                          lineHeight: Number(e.target.value) || 1.3,
                        })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-500">
                      Отступ строк (px)
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      max={80}
                      value={selectedBlock.rowGap}
                      onChange={(e) =>
                        updateBlock(selectedBlock.id, {
                          rowGap: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Backdrop & Geometry */}
              <div className="space-y-3">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Подложка и позиция
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-500">
                      Прозрачность (%)
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={selectedBlock.backdropOpacity}
                      onChange={(e) =>
                        updateBlock(selectedBlock.id, {
                          backdropOpacity: Math.max(
                            0,
                            Math.min(100, Number(e.target.value) || 0),
                          ),
                        })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-500">
                      Скругление (px)
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      value={selectedBlock.backdropRadius}
                      onChange={(e) =>
                        updateBlock(selectedBlock.id, {
                          backdropRadius: Math.max(
                            0,
                            Number(e.target.value) || 0,
                          ),
                        })
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                {selectedBlock.backdropOpacity > 0 ? (
                  <ColorHexPicker
                    value={selectedBlock.backdropColor || "#0F172A"}
                    onChange={(hex) =>
                      updateBlock(selectedBlock.id, { backdropColor: hex })
                    }
                    showSwatches={false}
                  />
                ) : null}

                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { k: "x", l: "X" },
                      { k: "y", l: "Y" },
                      { k: "w", l: "Ш" },
                      { k: "h", l: "В" },
                    ] as const
                  ).map(({ k, l }) => (
                    <div key={k} className="space-y-0.5">
                      <Label className="text-[10px] text-slate-400">{l}</Label>
                      <Input
                        type="number"
                        value={Math.round(selectedBlock[k])}
                        onChange={(e) =>
                          updateBlock(selectedBlock.id, {
                            [k]: Number(e.target.value) || 0,
                          })
                        }
                        className="h-7 px-1.5 text-[11px]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
