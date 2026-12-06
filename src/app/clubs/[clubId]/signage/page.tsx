"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SignageStage } from "@/components/signage/SignageStage";
import { EmptyState, PageHeader, PageShell, PageSkeleton, StatCard } from "@/components/layout/PageShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  normalizeSignageLayout,
  type SignageLayout,
} from "@/lib/signage-layout";
import { cn } from "@/lib/utils";
import {
  Download,
  LayoutGrid,
  Loader2,
  Monitor,
  MoreVertical,
  PencilLine,
  Plus,
  RefreshCw,
  Sparkles,
  Unplug,
  UtensilsCrossed,
} from "lucide-react";
import { SignageBarEditor } from "./_components/SignageBarEditor";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type SignageDevice = {
  id: number;
  club_id: number | null;
  device_id: string;
  pairing_code: string;
  name: string | null;
  status: "pending" | "paired" | "offline";
  orientation: "landscape" | "portrait";
  selected_display_id: string | null;
  screen_label: string | null;
  display_info: unknown;
  last_seen_at: string | null;
  paired_at: string | null;
  created_at: string;
  updated_at: string;
  is_online: boolean;
};

export default function ClubSignagePage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const [clubId, setClubId] = useState("");
  const [devices, setDevices] = useState<SignageDevice[]>([]);
  const [pairingCode, setPairingCode] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [renameDevice, setRenameDevice] = useState<SignageDevice | null>(null);
  const [previewDevice, setPreviewDevice] = useState<SignageDevice | null>(
    null,
  );
  const [previewLayout, setPreviewLayout] = useState<SignageLayout | null>(
    null,
  );
  const [renameValue, setRenameValue] = useState("");
  const [unpairDevice, setUnpairDevice] = useState<SignageDevice | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [unpairingDeviceId, setUnpairingDeviceId] = useState<number | null>(
    null,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPairing, setIsPairing] = useState(false);
  const [activeTab, setActiveTab] = useState<"devices" | "editor">("devices");

  useEffect(() => {
    let intervalId: NodeJS.Timeout;
    let isMounted = true;

    const init = async () => {
      const { clubId: nextClubId } = await params;
      if (!isMounted) return;

      setClubId(nextClubId);
      void fetchDevices(nextClubId);

      intervalId = setInterval(() => {
        if (isMounted) {
          void fetchDevices(nextClubId);
        }
      }, 30000);
    };

    void init();

    return () => {
      isMounted = false;
      if (intervalId) clearInterval(intervalId);
    };
  }, [params]);

  async function fetchDevices(targetClubId = clubId) {
    if (!targetClubId) return;

    const initialLoad = devices.length === 0 && !isRefreshing;
    if (initialLoad) setIsLoading(true);
    else setIsRefreshing(true);

    try {
      const res = await fetch(`/api/clubs/${targetClubId}/signage/devices`, {
        cache: "no-store",
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Не удалось загрузить устройства");
      }

      setDevices(Array.isArray(data.devices) ? data.devices : []);
    } catch (error) {
      console.error(error);
      alert("Не удалось загрузить экраны");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }

  async function handlePairDevice() {
    if (!clubId) return;
    const normalizedCode = pairingCode.trim().toUpperCase();

    if (!normalizedCode) {
      alert("Укажи код привязки");
      return;
    }

    setIsPairing(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/signage/pair`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pairingCode: normalizedCode,
          name: deviceName.trim() || undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Не удалось привязать устройство");
      }

      setPairingCode("");
      setDeviceName("");
      await fetchDevices(clubId);
      alert("Устройство привязано");
    } catch (error: any) {
      console.error(error);
      alert(error?.message || "Не удалось привязать устройство");
    } finally {
      setIsPairing(false);
    }
  }

  async function handleOpenPreview(device: SignageDevice) {
    if (!clubId) return;

    setPreviewDevice(device);
    setPreviewLayout(null);
    setIsPreviewLoading(true);

    try {
      const res = await fetch(
        `/api/clubs/${clubId}/signage/devices/${device.id}/layout`,
        {
          cache: "no-store",
        },
      );
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Не удалось загрузить превью");
      }

      setPreviewLayout(normalizeSignageLayout(data.layout, data.orientation));
    } catch (error: any) {
      console.error(error);
      alert(error?.message || "Не удалось загрузить превью");
      setPreviewDevice(null);
    } finally {
      setIsPreviewLoading(false);
    }
  }

  async function handleRenameDevice() {
    if (!clubId || !renameDevice) return;
    const nextName = renameValue.trim();

    if (!nextName) {
      alert("Укажи новое название экрана");
      return;
    }

    setIsRenaming(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/signage/devices/${renameDevice.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: nextName }),
        },
      );

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Не удалось переименовать экран");
      }

      setRenameDevice(null);
      setRenameValue("");
      await fetchDevices(clubId);
    } catch (error: any) {
      console.error(error);
      alert(error?.message || "Не удалось переименовать экран");
    } finally {
      setIsRenaming(false);
    }
  }

  async function handleUnpairDevice() {
    if (!clubId || !unpairDevice) return;

    setUnpairingDeviceId(unpairDevice.id);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/signage/devices/${unpairDevice.id}`,
        {
          method: "DELETE",
        },
      );

      if (!res.ok) {
        let errorMessage = "Не удалось отвязать экран";
        try {
          const data = await res.json();
          if (data.error) errorMessage = data.error;
        } catch {
          // ignore json parse error
        }
        throw new Error(errorMessage);
      }

      setUnpairDevice(null);
      await fetchDevices(clubId);
    } catch (error: any) {
      console.error(error);
      alert(error?.message || "Не удалось отвязать экран");
    } finally {
      setUnpairingDeviceId(null);
    }
  }

  return (
    <PageShell maxWidth={activeTab === "editor" ? "full" : "6xl"}>
      <PageHeader
        title="Экраны"
        description="Управление устройствами трансляции и редактор слайдов"
        hideMobileBar
      >
        <Button
          asChild
          variant="outline"
          className="h-10 rounded-xl px-3 gap-2 border-slate-200 text-slate-600 hover:bg-slate-50"
        >
          <a href="/api/signage/download" download>
            <Download className="h-4 w-4" />
            Скачать приложение
          </a>
        </Button>
        <Button
          variant="outline"
          onClick={() => void fetchDevices(clubId)}
          disabled={isRefreshing || isLoading}
          className="h-10 rounded-xl px-3 border-slate-200 text-slate-600 hover:bg-slate-50"
          title="Обновить список"
        >
          <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
        </Button>
      </PageHeader>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setActiveTab("devices")}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition",
              activeTab === "devices"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            <Monitor className="h-4 w-4" />
            Экраны ({devices.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("editor")}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition",
              activeTab === "editor"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            <Sparkles className="h-4 w-4" />
            Редактор слайдов
          </button>
        </div>

        {activeTab === "editor" ? (
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs font-semibold text-amber-800">
            <UtensilsCrossed className="h-3.5 w-3.5" />
            Шаблон: Бар (живые остатки со склада)
          </div>
        ) : null}
      </div>

      {activeTab === "editor" ? (
        <SignageBarEditor
          clubId={clubId}
          devices={devices.map((d) => ({
            id: d.id,
            name: d.name,
            screen_label: d.screen_label,
            orientation: d.orientation,
          }))}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <StatCard label="Всего экранов" value={devices.length} />
            <StatCard
              label="В сети"
              value={devices.filter((d) => d.is_online).length}
              tone="success"
            />
          </div>

          {isLoading ? (
            <PageSkeleton embedded variant="grid" rowsCount={4} />
          ) : devices.length === 0 ? (
        <EmptyState
          title="Нет подключенных экранов"
          description="Откройте приложение плеера на устройстве и введите код привязки ниже, чтобы добавить первый экран."
          action={
            <Button
              variant="outline"
              className="rounded-xl border-slate-200"
              onClick={() =>
                document
                  .getElementById("pairing-section")
                  ?.scrollIntoView({ behavior: "smooth" })
              }
            >
              Перейти к привязке
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {devices.map((device) => (
            <div
              key={device.id}
              className="group relative flex flex-col rounded-2xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
            >
              {/* Header: Status & Actions */}
              <div className="mb-4 flex items-start justify-between">
                <div className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1">
                  <div
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      device.is_online ? "bg-emerald-500" : "bg-slate-300",
                    )}
                  />
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-600">
                    {device.is_online ? "Online" : "Offline"}
                  </span>
                </div>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-slate-400 hover:text-slate-900"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="w-50 rounded-xl p-2"
                  >
                    <DropdownMenuItem
                      asChild
                      className="gap-3 cursor-pointer rounded-lg px-3 py-2 text-sm"
                    >
                      <Link href={`/clubs/${clubId}/signage/${device.id}`}>
                        <LayoutGrid
                          className="h-4 w-4 text-slate-500"
                          strokeWidth={1.5}
                        />
                        Настройка
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator className="my-1.5" />
                    <DropdownMenuItem
                      onClick={() => {
                        setRenameDevice(device);
                        setRenameValue(
                          device.name || device.screen_label || "",
                        );
                      }}
                      className="gap-3 cursor-pointer rounded-lg px-3 py-2 text-sm"
                    >
                      <PencilLine
                        className="h-4 w-4 text-slate-500"
                        strokeWidth={1.5}
                      />
                      Переименовать
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setUnpairDevice(device)}
                      className="gap-3 cursor-pointer rounded-lg px-3 py-2 text-sm text-rose-600 focus:bg-rose-50 focus:text-rose-600"
                      disabled={unpairingDeviceId === device.id}
                    >
                      <Unplug className="h-4 w-4" strokeWidth={1.5} />
                      <span>Отвязать устройство</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Title & IDs */}
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-slate-900 leading-tight">
                  {device.name || device.screen_label || "Без названия"}
                </h3>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                    {device.pairing_code}
                  </span>
                  <span className="text-slate-300">•</span>
                  <span className="truncate">
                    {device.screen_label || "Монитор не выбран"}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 3. Secondary Section: Pairing */}
      <div
        id="pairing-section"
        className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8"
      >
        <div className="mx-auto max-w-2xl text-center space-y-6">
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-slate-900">
              Привязать новое устройство
            </h2>
            <p className="text-slate-500 text-sm">
              Запустите приложение Signage Player на целевом устройстве. На
              экране появится уникальный код — введите его ниже.
            </p>
          </div>

          <div className="mx-auto flex max-w-md flex-col gap-3 sm:flex-row">
            <div className="flex-1 text-left">
              <Input
                id="pairingCode"
                value={pairingCode}
                onChange={(event) =>
                  setPairingCode(event.target.value.toUpperCase())
                }
                placeholder="Код: ABCD-1234"
                className="h-11 rounded-xl border-slate-200 bg-slate-50/50 font-mono text-base placeholder:text-slate-400 focus-visible:ring-slate-200"
              />
            </div>
            <div className="flex-1 text-left">
              <Input
                id="deviceName"
                value={deviceName}
                onChange={(event) => setDeviceName(event.target.value)}
                placeholder="Имя: ТВ у бара"
                className="h-11 rounded-xl border-slate-200 bg-slate-50/50 text-base placeholder:text-slate-400 focus-visible:ring-slate-200"
              />
            </div>
          </div>

          <Button
            size="lg"
            className="h-11 rounded-xl bg-slate-900 text-white hover:bg-slate-800 px-6 font-medium"
            onClick={handlePairDevice}
            disabled={isPairing || !pairingCode.trim()}
          >
            {isPairing ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <Plus className="mr-2 h-4 w-4" />
            )}
            Добавить в систему
          </Button>
        </div>
      </div>

      <Dialog
        open={Boolean(renameDevice)}
        onOpenChange={(open) => !open && setRenameDevice(null)}
      >
        <DialogContent className="sm:max-w-md rounded-2xl border border-slate-200 bg-white shadow-none p-6">
          <DialogHeader className="space-y-1.5">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Переименовать экран
            </DialogTitle>
            <DialogDescription className="text-sm text-slate-500">
              Задайте понятное название для удобного поиска в списке
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label
                htmlFor="rename-device"
                className="text-[10px] font-bold uppercase tracking-wider text-slate-500"
              >
                Название экрана
              </Label>
              <Input
                id="rename-device"
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                placeholder="Например: ТВ у входа"
                className="bg-slate-50/50 border-slate-200 focus:border-slate-400 h-11 text-base rounded-xl"
              />
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button
              className="w-full bg-slate-900 hover:bg-slate-800 text-white rounded-xl h-11 font-medium"
              onClick={handleRenameDevice}
              disabled={isRenaming}
            >
              {isRenaming ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Сохранение...
                </>
              ) : (
                "Сохранить изменения"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(previewDevice)}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewDevice(null);
            setPreviewLayout(null);
          }
        }}
      >
        <DialogContent className="max-w-4xl rounded-2xl border border-slate-200 bg-white shadow-none p-0 overflow-hidden">
          <div className="p-5 pb-4 border-b border-slate-100">
            <DialogHeader className="space-y-1">
              <DialogTitle className="text-lg font-bold text-slate-900">
                Превью:{" "}
                {previewDevice?.name ||
                  previewDevice?.screen_label ||
                  "Экран"}
              </DialogTitle>
              <DialogDescription className="text-sm text-slate-500">
                Предварительный просмотр текущей сетки вещания
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="bg-slate-50/50 p-5 sm:p-8">
            {isPreviewLoading || !previewDevice || !previewLayout ? (
              <div className="flex h-72 items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
              </div>
            ) : (
              <div className="rounded-2xl bg-[#0b0f14] p-4 border border-slate-900/10">
                <div className="mx-auto max-w-180">
                  <div
                    className={cn(
                      "mx-auto overflow-hidden rounded-lg",
                      previewDevice.orientation === "portrait"
                        ? "w-60"
                        : "w-full",
                    )}
                  >
                    <div
                      className={cn(
                        "mx-auto",
                        previewDevice.orientation === "portrait"
                          ? "aspect-9/16"
                          : "aspect-video",
                      )}
                    >
                      <SignageStage
                        layout={previewLayout}
                        orientation={previewDevice.orientation}
                        preview
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(unpairDevice)}
        onOpenChange={(open) => !open && setUnpairDevice(null)}
      >
        <DialogContent className="sm:max-w-md rounded-2xl border border-slate-200 bg-white shadow-none p-6">
          <DialogHeader className="space-y-1.5">
            <DialogTitle className="text-lg font-bold text-slate-900">
              Отвязать устройство
            </DialogTitle>
            <DialogDescription className="text-sm text-slate-500">
              Вы собираетесь отвязать экран{" "}
              <strong>
                {unpairDevice?.name ||
                  unpairDevice?.screen_label ||
                  "Без названия"}
              </strong>{" "}
              от клуба
            </DialogDescription>
          </DialogHeader>

          <div className="py-2">
            <div className="bg-rose-50 border border-rose-200 p-3.5 rounded-xl">
              <p className="text-xs text-rose-700 leading-relaxed">
                После отвязки этот экран перестанет получать расписание
                трансляций и перейдет в режим ожидания привязки.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              variant="outline"
              onClick={() => setUnpairDevice(null)}
              disabled={unpairingDeviceId !== null}
              className="flex-1 rounded-xl h-10 border-slate-200"
            >
              Отмена
            </Button>
            <Button
              variant="destructive"
              onClick={handleUnpairDevice}
              disabled={unpairingDeviceId !== null}
              className="flex-1 rounded-xl h-10"
            >
              {unpairingDeviceId !== null ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Подтвердить"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </>
      )}
    </PageShell>
  );
}

function formatLastSeen(value: string | null) {
  if (!value) return "Еще не выходил на связь";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Нет данных";

  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
