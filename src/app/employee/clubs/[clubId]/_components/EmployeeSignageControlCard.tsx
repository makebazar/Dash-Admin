"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ChevronLeft, ChevronRight, Loader2, PauseCircle, PlayCircle } from "lucide-react"

type SignageDeviceListItem = {
  id: number
  name: string | null
  orientation: "landscape" | "portrait"
  screenLabel: string | null
  selectedDisplayId: string | null
  isOnline: boolean
  currentSlideId: string | null
  isStopped: boolean
  stopUntil: string | null
}

type SignageSlideItem = {
  id: string
  title: string
  durationSec: number
  order: number
}

type SignageDeviceDetails = {
  id: number
  name: string | null
  screenLabel: string | null
  selectedDisplayId: string | null
  isOnline: boolean
  currentSlideId: string | null
  isStopped: boolean
  stopUntil: string | null
}

function formatMonitorLabel(device: SignageDeviceListItem | SignageDeviceDetails) {
  return device.name || device.screenLabel || device.selectedDisplayId || `Экран #${device.id}`
}

function formatStopLeft(stopUntil: string | null, now: number) {
  if (!stopUntil) return null
  const diffMs = new Date(stopUntil).getTime() - now
  if (!Number.isFinite(diffMs) || diffMs <= 0) return null
  const totalSeconds = Math.ceil(diffMs / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`
}

export function EmployeeSignageControlCard({
  clubId,
  enabled,
  gridSize,
}: {
  clubId: string
  enabled: boolean
  gridSize?: { w: number; h: number }
}) {
  const [devices, setDevices] = useState<SignageDeviceListItem[]>([])
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("")
  const [device, setDevice] = useState<SignageDeviceDetails | null>(null)
  const [slides, setSlides] = useState<SignageSlideItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isDeviceLoading, setIsDeviceLoading] = useState(false)
  const [isActionLoading, setIsActionLoading] = useState<"next" | "prev" | "stop" | "resume" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const fetchDeviceDetails = useCallback(
    async (deviceId: string) => {
      const res = await fetch(`/api/employee/clubs/${clubId}/signage/devices/${deviceId}/control`, {
        cache: "no-store",
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || "Не удалось загрузить управление экраном")
      }

      return {
        device: (data.device || null) as SignageDeviceDetails | null,
        slides: Array.isArray(data.slides) ? (data.slides as SignageSlideItem[]) : [],
      }
    },
    [clubId]
  )

  const loadDevices = useCallback(
    async (preferredDeviceId?: string) => {
      if (!enabled || !clubId) return []

      const res = await fetch(`/api/employee/clubs/${clubId}/signage/devices`, {
        cache: "no-store",
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || "Не удалось загрузить экраны")
      }

      const nextDevices = Array.isArray(data.devices) ? (data.devices as SignageDeviceListItem[]) : []
      setDevices(nextDevices)

      const requestedId = preferredDeviceId || selectedDeviceId
      const resolvedSelectedId =
        nextDevices.length === 1
          ? String(nextDevices[0].id)
          : requestedId && nextDevices.some((item) => String(item.id) === String(requestedId))
            ? String(requestedId)
            : ""

      if (resolvedSelectedId !== selectedDeviceId) {
        setSelectedDeviceId(resolvedSelectedId)
      }

      return nextDevices
    },
    [clubId, enabled, selectedDeviceId]
  )

  const loadDeviceDetails = useCallback(
    async (deviceId: string, options?: { silent?: boolean }) => {
      if (!enabled || !clubId || !deviceId) return

      const isSilent = options?.silent === true
      if (!isSilent) {
        setIsDeviceLoading(true)
      }
      try {
        const details = await fetchDeviceDetails(deviceId)
        setDevice(details.device)
        setSlides(details.slides)
        setError(null)
        return details
      } catch (nextError: any) {
        setDevice(null)
        setSlides([])
        setError(nextError?.message || "Не удалось загрузить управление экраном")
      } finally {
        if (!isSilent) {
          setIsDeviceLoading(false)
        }
      }
    },
    [clubId, enabled, fetchDeviceDetails]
  )

  useEffect(() => {
    if (!enabled || !clubId) {
      setDevices([])
      setSelectedDeviceId("")
      setDevice(null)
      setSlides([])
      setError(null)
      setIsLoading(false)
      return
    }

    let cancelled = false

    const load = async () => {
      setIsLoading(true)
      try {
        const nextDevices = await loadDevices()
        if (cancelled) return

        const autoSelectedId =
          nextDevices.length === 1 ? String(nextDevices[0].id) : selectedDeviceId

        if (autoSelectedId) {
          await loadDeviceDetails(autoSelectedId)
        } else {
          setDevice(null)
          setSlides([])
          setError(nextDevices.length === 0 ? null : "Выбери монитор для управления")
        }
      } catch (nextError: any) {
        if (cancelled) return
        setError(nextError?.message || "Не удалось загрузить экраны")
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [clubId, enabled, loadDeviceDetails, loadDevices, selectedDeviceId])

  useEffect(() => {
    if (!enabled || !selectedDeviceId) return
    void loadDeviceDetails(selectedDeviceId)
  }, [enabled, loadDeviceDetails, selectedDeviceId])

  useEffect(() => {
    if (!enabled || !clubId) return

    const intervalId = window.setInterval(() => {
      setNow(Date.now())
    }, 1000)

    return () => window.clearInterval(intervalId)
  }, [clubId, enabled])

  useEffect(() => {
    if (!enabled || !clubId) return

    const intervalId = window.setInterval(() => {
      void loadDevices(selectedDeviceId)
    }, 30000)

    return () => window.clearInterval(intervalId)
  }, [clubId, enabled, loadDevices, selectedDeviceId])

  useEffect(() => {
    if (!enabled || !selectedDeviceId) return

    const intervalId = window.setInterval(() => {
      void loadDeviceDetails(selectedDeviceId, { silent: true })
    }, 2000)

    return () => window.clearInterval(intervalId)
  }, [enabled, loadDeviceDetails, selectedDeviceId])

  const currentSlideIndex = useMemo(
    () => slides.findIndex((slide) => slide.id === device?.currentSlideId),
    [device?.currentSlideId, slides]
  )
  const currentSlide =
    slides[currentSlideIndex >= 0 ? currentSlideIndex : 0] ?? null
  const stopLeft = formatStopLeft(device?.stopUntil || null, now)
  const isPaused = Boolean(device?.isStopped && (!device?.stopUntil || stopLeft))

  const handleAction = useCallback(
    async (action: "next" | "prev" | "stop" | "resume") => {
      if (!selectedDeviceId) return

      setIsActionLoading(action)
      try {
        const latestDetails = await fetchDeviceDetails(selectedDeviceId).catch(() => null)
        const latestDevice = latestDetails?.device || device
        const latestSlides = latestDetails?.slides || slides
        const latestCurrentSlideId =
          latestDevice?.currentSlideId ||
          latestSlides.find((slide) => slide.id === device?.currentSlideId)?.id ||
          currentSlide?.id ||
          null

        const res = await fetch(`/api/employee/clubs/${clubId}/signage/devices/${selectedDeviceId}/control`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            currentSlideId: latestCurrentSlideId,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          throw new Error(data.error || "Не удалось отправить команду")
        }

        setDevice(data.device || null)
        setSlides(Array.isArray(data.slides) ? data.slides : [])
        setDevices((current) =>
          current.map((item) =>
            String(item.id) === String(selectedDeviceId)
              ? { ...item, ...(data.device || {}) }
              : item
          )
        )
        setError(null)
      } catch (nextError: any) {
        setError(nextError?.message || "Не удалось отправить команду")
      } finally {
        setIsActionLoading(null)
      }
    },
    [clubId, currentSlide?.id, device, fetchDeviceDetails, selectedDeviceId, slides]
  )

  if (!enabled) return null
  if (!isLoading && devices.length === 0) return null

  const isMini = Boolean(gridSize && (gridSize.h <= 2 || gridSize.w <= 4))

  if (isMini) {
    return (
      <Card className="h-full flex flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-[#111113] shadow-none">
        <CardContent className="h-full flex flex-col justify-between p-3.5 sm:p-4 gap-2 overflow-hidden">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500 truncate">
              Экраны
            </span>
            {device && (
              <span
                className={
                  device.isOnline
                    ? "h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0"
                    : "h-1.5 w-1.5 rounded-full bg-zinc-600 shrink-0"
                }
                title={device.isOnline ? "Онлайн" : "Оффлайн"}
              />
            )}
          </div>

          <div className="truncate text-xs font-bold text-white">
            {currentSlide?.title || (device ? formatMonitorLabel(device) : "Монитор")}
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 rounded-lg border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] text-zinc-200 px-2 text-xs shadow-none"
              disabled={!device?.isOnline || isDeviceLoading || Boolean(isActionLoading) || slides.length === 0}
              onClick={() => void handleAction("prev")}
            >
              ←
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={
                isPaused
                  ? "h-7 flex-1 rounded-lg border-emerald-500/30 bg-emerald-500/10 px-2 text-[11px] font-semibold text-emerald-300 shadow-none"
                  : "h-7 flex-1 rounded-lg border-rose-500/30 bg-rose-500/10 px-2 text-[11px] font-semibold text-rose-300 shadow-none"
              }
              disabled={!device?.isOnline || isDeviceLoading || Boolean(isActionLoading) || slides.length === 0}
              onClick={() => void handleAction(isPaused ? "resume" : "stop")}
            >
              {isPaused ? "Пуск" : "Пауза"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 rounded-lg border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] text-zinc-200 px-2 text-xs shadow-none"
              disabled={!device?.isOnline || isDeviceLoading || Boolean(isActionLoading) || slides.length === 0}
              onClick={() => void handleAction("next")}
            >
              →
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="h-full flex flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-[#111113] shadow-none">
      <CardContent className="h-full flex flex-col justify-between p-5 sm:p-6 gap-3 overflow-hidden">
        <div className="flex items-center justify-between gap-2 shrink-0">
          <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            Экраны и слайды
          </span>
          {selectedDeviceId && device && (
            <span
              className={
                device.isOnline
                  ? "text-[11px] font-semibold text-emerald-400"
                  : "text-[11px] font-medium text-zinc-500"
              }
            >
              {device.isOnline ? "Онлайн" : "Оффлайн"}
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="flex h-20 items-center justify-center rounded-xl border border-dashed border-white/[0.08] bg-white/[0.02]">
            <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
          </div>
        ) : (
          <>
            {devices.length > 1 && (
              <Select value={selectedDeviceId} onValueChange={setSelectedDeviceId}>
                <SelectTrigger className="h-9 rounded-xl border-white/[0.08] bg-white/[0.03] text-white text-xs shrink-0">
                  <SelectValue placeholder="Выберите монитор" />
                </SelectTrigger>
                <SelectContent>
                  {devices.map((item) => (
                    <SelectItem key={item.id} value={String(item.id)}>
                      {formatMonitorLabel(item)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {selectedDeviceId && (
              <div className="flex-1 min-h-0 flex flex-col justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs text-zinc-400 truncate">
                    {device ? formatMonitorLabel(device) : "Монитор"}
                    <span className="mx-1.5 text-zinc-700">·</span>
                    <span className="tabular-nums">
                      {currentSlide
                        ? `Слайд ${Math.max(currentSlideIndex, 0) + 1} из ${slides.length}`
                        : "Нет активных слайдов"}
                    </span>
                  </div>
                  <div className="truncate text-base font-bold text-white">
                    {currentSlide?.title || "Без названия"}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/[0.06] shrink-0">
                  {isPaused && stopLeft && (
                    <Badge
                      variant="outline"
                      className="h-9 rounded-xl border-rose-500/30 bg-rose-500/10 px-3 text-rose-300 tabular-nums"
                    >
                      Пауза {stopLeft}
                    </Badge>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 rounded-xl border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] text-zinc-200 hover:text-white px-3 text-xs shadow-none"
                    disabled={!device?.isOnline || isDeviceLoading || Boolean(isActionLoading) || slides.length === 0}
                    onClick={() => void handleAction("prev")}
                  >
                    {isActionLoading === "prev" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      "← Пред."
                    )}
                  </Button>
                  {isPaused ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-9 flex-1 sm:flex-none rounded-xl border-emerald-500/30 bg-emerald-500/10 px-4 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200 shadow-none"
                      disabled={!device?.isOnline || isDeviceLoading || Boolean(isActionLoading) || slides.length === 0}
                      onClick={() => void handleAction("resume")}
                    >
                      {isActionLoading === "resume" ? "Запуск..." : "Снять с паузы"}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-9 flex-1 sm:flex-none rounded-xl border-rose-500/30 bg-rose-500/10 px-4 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 shadow-none"
                      disabled={!device?.isOnline || isDeviceLoading || Boolean(isActionLoading) || slides.length === 0}
                      onClick={() => void handleAction("stop")}
                    >
                      {isActionLoading === "stop" ? "Пауза..." : "Пауза"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 rounded-xl border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] text-zinc-200 hover:text-white px-3 text-xs shadow-none"
                    disabled={!device?.isOnline || isDeviceLoading || Boolean(isActionLoading) || slides.length === 0}
                    onClick={() => void handleAction("next")}
                  >
                    {isActionLoading === "next" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      "След. →"
                    )}
                  </Button>
                </div>

                {error && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300 truncate">
                    {error}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
