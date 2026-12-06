import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PromoBoard } from "./PromoBoard";
import {
  createDefaultSignageLayout,
  getActiveSlides,
  normalizeSignageLayout,
} from "./signage-layout";
import type {
  BootstrapPayload,
  DisplayInfo,
  ElectronSignageApi,
  RuntimeConfig,
  SignageLayout,
  SignageSlide,
} from "./types";
import "./styles.css";

const browserBootstrap = (): BootstrapPayload => ({
  deviceId: "browser-preview-device",
  pairingCode: "DEMO-2026",
  deviceToken: null,
  pairedClubId: null,
  pairedClubName: null,
  layoutJson: null,
  currentSlideId: null,
  controlAction: null,
  controlSlideId: null,
  controlUntil: null,
  controlUpdatedAt: null,
  serverUpdatedAt: null,
  fullscreen: false,
  orientation: "landscape",
  selectedDisplayId: "browser-display",
  contentWidth: typeof window !== "undefined" ? window.innerWidth : 1920,
  contentHeight: typeof window !== "undefined" ? window.innerHeight : 1080,
  displays: [
    {
      id: "browser-display",
      label: "Browser Preview",
      bounds: { x: 0, y: 0, width: 1920, height: 1080 },
      workArea: { x: 0, y: 0, width: 1920, height: 1080 },
      scaleFactor: 1,
      rotation: 0,
      internal: false,
      primary: true,
    },
  ],
  version: "browser-preview",
  platform: "browser",
});

const browserConfig: RuntimeConfig = {
  appName: "DashAdmin экран",
  serverUrl: "https://mydashadmin.ru",
  isPackaged: false,
};

function getElectronApi(): ElectronSignageApi | null {
  if (typeof window === "undefined") return null;
  if (window.electronSignage) return window.electronSignage;

  const tauri = window.__TAURI__;
  if (!tauri) return null;

  return {
    getBootstrap: () => tauri.core.invoke<BootstrapPayload>("signage_get_bootstrap"),
    getRuntimeConfig: () => tauri.core.invoke<RuntimeConfig>("signage_get_runtime_config"),
    selectDisplay: (displayId) =>
      tauri.core.invoke<BootstrapPayload>("signage_select_display", { displayId }),
    setFullscreen: (enabled) =>
      tauri.core.invoke<BootstrapPayload>("signage_set_fullscreen", { enabled }),
    reloadWindow: () => tauri.core.invoke<boolean>("signage_reload_window"),
    syncRemote: () => tauri.core.invoke<BootstrapPayload>("signage_sync_remote"),
    reportCurrentSlide: (currentSlideId) =>
      tauri.core.invoke<boolean>("signage_report_current_slide", { currentSlideId }),
    onBootstrapUpdated: (callback) => {
      let unlisten: (() => void) | null = null;
      let cancelled = false;
      void tauri.event
        .listen<BootstrapPayload>("signage:bootstrap-updated", (event) => {
          callback(event.payload);
        })
        .then((fn) => {
          if (cancelled) fn();
          else unlisten = fn;
        });
      return () => {
        cancelled = true;
        unlisten?.();
      };
    },
    createScreen: (displayId) =>
      tauri.core.invoke<string>("signage_create_screen", {
        displayId: displayId ?? null,
      }),
    closeScreen: (screenId) =>
      tauri.core.invoke<boolean>("signage_close_screen", { screenId }),
    focusScreen: (screenId) =>
      tauri.core.invoke<boolean>("signage_focus_screen", { screenId }),
  };
}

export default function App() {
  const electronApi = useMemo(() => getElectronApi(), []);
  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  const [runtimeConfig, setRuntimeConfig] =
    useState<RuntimeConfig>(browserConfig);
  const [pendingDisplayId, setPendingDisplayId] = useState<string | null>(null);
  const [isReloading, setIsReloading] = useState(false);
  const [isSetupVisible, setIsSetupVisible] = useState(false);
  const lastReportedSlideIdRef = useRef<string | null>(null);
  const selectedDisplay =
    bootstrap?.displays.find(
      (display) => display.id === bootstrap.selectedDisplayId,
    ) ?? null;
  const isPortrait = bootstrap?.orientation === "portrait";
  const canRenderContent =
    Boolean(bootstrap?.pairedClubId) && Boolean(bootstrap?.fullscreen);
  const shouldRenderContent = canRenderContent && !isSetupVisible;
  const [isOverlayVisible, setIsOverlayVisible] = useState(true);
  const overlayTimerRef = useRef<number | null>(null);

  const resetOverlayTimer = useCallback(() => {
    setIsOverlayVisible(true);
    if (overlayTimerRef.current !== null) {
      window.clearTimeout(overlayTimerRef.current);
    }
    overlayTimerRef.current = window.setTimeout(() => {
      setIsOverlayVisible(false);
    }, 5000);
  }, []);

  useEffect(() => {
    if (!shouldRenderContent) return;

    resetOverlayTimer();

    return () => {
      if (overlayTimerRef.current !== null) {
        window.clearTimeout(overlayTimerRef.current);
      }
    };
  }, [shouldRenderContent, resetOverlayTimer]);

  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;

    async function load() {
      if (!electronApi) {
        setBootstrap(browserBootstrap());
        return;
      }

      try {
        const [config, payload] = await Promise.all([
          electronApi.getRuntimeConfig(),
          electronApi.getBootstrap(),
        ]);

        if (disposed) return;

        setRuntimeConfig(config);
        setBootstrap({
          ...payload,
          layoutJson: payload.layoutJson
            ? normalizeSignageLayout(payload.layoutJson)
            : null,
        });

        unsubscribe = electronApi.onBootstrapUpdated((nextPayload) => {
          if (disposed) return;
          if (
            nextPayload.screenId &&
            payload.screenId &&
            nextPayload.screenId !== payload.screenId
          ) {
            return;
          }
          setBootstrap({
            ...nextPayload,
            layoutJson: nextPayload.layoutJson
              ? normalizeSignageLayout(nextPayload.layoutJson)
              : null,
          });
        });

        await electronApi.syncRemote();
      } catch (err) {
        console.error("Failed to load signage bootstrap:", err);
      }
    }

    void load();

    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, [electronApi]);

  useEffect(() => {
    if (!shouldRenderContent) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "F10") {
        event.preventDefault();
        void openSetup();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [shouldRenderContent]);

  async function handleDisplaySelect(displayId: string) {
    if (!electronApi) return;

    try {
      setPendingDisplayId(displayId);
      const payload = await electronApi.selectDisplay(displayId);
      setBootstrap({
        ...payload,
        layoutJson: payload.layoutJson
          ? normalizeSignageLayout(payload.layoutJson)
          : null,
      });
    } finally {
      setPendingDisplayId(null);
    }
  }

  async function handleFullscreen(enabled: boolean) {
    if (!electronApi) return;
    const payload = await electronApi.setFullscreen(enabled);
    setBootstrap({
      ...payload,
      layoutJson: payload.layoutJson
        ? normalizeSignageLayout(payload.layoutJson)
        : null,
    });
  }

  async function openSetup() {
    if (bootstrap?.fullscreen && electronApi) {
      const payload = await electronApi.setFullscreen(false);
      setBootstrap({
        ...payload,
        layoutJson: payload.layoutJson
          ? normalizeSignageLayout(payload.layoutJson)
          : null,
      });
    }

    setIsSetupVisible(true);
  }

  async function handleReload() {
    if (!electronApi) return;

    try {
      setIsReloading(true);
      await electronApi.reloadWindow();
    } finally {
      setIsReloading(false);
    }
  }

  const handleCurrentSlideChange = useCallback(
    async (slideId: string | null) => {
      if (!electronApi) return;
      if (lastReportedSlideIdRef.current === slideId) return;

      lastReportedSlideIdRef.current = slideId;
      await electronApi.reportCurrentSlide(slideId);
    },
    [electronApi],
  );

  if (!bootstrap) {
    return (
      <main className="shell shell-loading">
        <div className="loading-copy">Загрузка проигрывателя...</div>
      </main>
    );
  }

  if (shouldRenderContent) {
    return (
      <main
        className="shell shell-player"
        onDoubleClick={() => void openSetup()}
        onMouseMove={resetOverlayTimer}
      >
        <div
          className={`player-stage-frame ${isPortrait ? "is-portrait" : ""}`}
        >
          <SignageStage
            layout={bootstrap.layoutJson || createDefaultSignageLayout()}
            orientation={bootstrap.orientation}
            clubId={bootstrap.pairedClubId || ""}
            serverUrl={runtimeConfig.serverUrl}
            forcedSlideId={
              bootstrap.controlAction === "pause"
                ? bootstrap.controlSlideId
                : null
            }
            forcedUntil={
              bootstrap.controlAction === "pause"
                ? bootstrap.controlUntil
                : null
            }
            jumpSlideId={
              bootstrap.controlAction === "jump"
                ? bootstrap.controlSlideId
                : null
            }
            jumpRequestKey={
              bootstrap.controlAction === "jump"
                ? bootstrap.controlUpdatedAt
                : null
            }
            onCurrentSlideChangeAction={handleCurrentSlideChange}
          />
        </div>
        <div
          className={`player-overlay ${isOverlayVisible ? "is-visible" : ""}`}
        >
          <button
            type="button"
            className="player-overlay-button"
            onClick={() => void openSetup()}
          >
            Выйти из полного экрана
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="shell shell-setup">
      <div className={`setup-frame ${isPortrait ? "is-portrait" : ""}`}>
        <div className="setup-header">
          <div>
            <div className="chip">
              {runtimeConfig.appName}
              {bootstrap.screenId ? ` · ${bootstrap.screenId}` : ""}
            </div>
            <div className="eyebrow">Сервер</div>
            <div className="server-url">{runtimeConfig.serverUrl}</div>
          </div>

          <div className="header-actions">
            {canRenderContent ? (
              <button
                className="action-button action-button-primary"
                onClick={() => setIsSetupVisible(false)}
              >
                Вернуться к просмотру
              </button>
            ) : null}
            {electronApi?.createScreen ? (
              <button
                className="action-button"
                onClick={() => {
                  const usedIds = new Set(
                    (bootstrap.screens ?? []).map((s) => s.selectedDisplayId),
                  );
                  const freeDisplay = bootstrap.displays.find(
                    (d) => !usedIds.has(d.id),
                  );
                  void electronApi.createScreen?.(freeDisplay?.id ?? null);
                }}
              >
                + Добавить экран
              </button>
            ) : null}
            <button
              className="action-button"
              onClick={() => void handleFullscreen(!bootstrap.fullscreen)}
            >
              {bootstrap.fullscreen
                ? "Выйти из полного экрана"
                : "Полный экран"}
            </button>
            <button
              className="action-button"
              onClick={handleReload}
              disabled={!electronApi || isReloading}
            >
              {isReloading ? "Обновление..." : "Обновить"}
            </button>
          </div>
        </div>

        <section className="setup-main">
          <div className="pairing-copy">
            <div className="eyebrow">Код подключения</div>
            <div className="pairing-code">{bootstrap.pairingCode}</div>
            <div className="muted-copy">
              Введи этот код на сайте, чтобы привязать устройство к клубу.
            </div>
            <div className="muted-copy">
              {bootstrap.pairedClubName
                ? `Устройство привязано к клубу: ${bootstrap.pairedClubName}`
                : "Устройство еще не привязано к клубу"}
            </div>
          </div>

          <div className="display-panel">
            <div className="eyebrow">Выбор монитора для этого окна</div>
            <div className="display-list">
              {bootstrap.displays.map((display, index) => (
                <DisplayButton
                  key={display.id}
                  display={display}
                  index={index}
                  selected={display.id === bootstrap.selectedDisplayId}
                  disabled={!electronApi || pendingDisplayId === display.id}
                  onSelect={handleDisplaySelect}
                />
              ))}
            </div>

            {bootstrap.screens && bootstrap.screens.length > 0 ? (
              <div className="screens-section">
                <div className="eyebrow">
                  Независимые экраны ({bootstrap.screens.length})
                </div>
                <div className="screens-list">
                  {bootstrap.screens.map((screen) => {
                    const isCurrent = screen.screenId === bootstrap.screenId;
                    return (
                      <div
                        key={screen.screenId}
                        className={`screen-row ${isCurrent ? "is-current" : ""}`}
                      >
                        <button
                          type="button"
                          className="screen-row-main"
                          onClick={() =>
                            void electronApi?.focusScreen?.(screen.screenId)
                          }
                        >
                          <span className="screen-row-id">
                            {screen.screenId}
                            {isCurrent ? " (текущий)" : ""}
                          </span>
                          <span className="screen-row-meta">
                            {screen.pairingCode} ·{" "}
                            {screen.pairedClubName || "не привязан"}
                          </span>
                        </button>
                        {bootstrap.screens!.length > 1 &&
                        electronApi?.closeScreen ? (
                          <button
                            type="button"
                            className="screen-row-close"
                            title="Закрыть экран"
                            onClick={() =>
                              void electronApi.closeScreen?.(screen.screenId)
                            }
                          >
                            ✕
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        <div className="setup-footer">
          <span>{selectedDisplay?.label ?? "Экран не выбран"}</span>
          <span>
            {bootstrap.contentWidth}x{bootstrap.contentHeight}
          </span>
          <span>
            {bootstrap.orientation === "portrait"
              ? "Вертикальная ориентация"
              : "Горизонтальная ориентация"}
          </span>
        </div>
      </div>
    </main>
  );
}

function DisplayButton({
  display,
  index,
  selected,
  disabled,
  onSelect,
}: {
  display: DisplayInfo;
  index: number;
  selected: boolean;
  disabled: boolean;
  onSelect: (displayId: string) => void;
}) {
  return (
    <button
      type="button"
      className={`display-button ${selected ? "is-selected" : ""}`}
      onClick={() => onSelect(display.id)}
      disabled={disabled}
    >
      <div>
        <div className="display-title">
          {display.label || `Экран ${index + 1}`}
          {display.primary ? (
            <span className="display-primary">основной</span>
          ) : null}
        </div>
        <div className="display-meta">
          {display.bounds.width}x{display.bounds.height} · x:{display.bounds.x}{" "}
          · y:{display.bounds.y}
        </div>
      </div>
      <div className={`display-check ${selected ? "is-selected" : ""}`}>✓</div>
    </button>
  );
}

function SignageStage({
  layout,
  orientation,
  clubId,
  serverUrl,
  forcedSlideId = null,
  forcedUntil = null,
  jumpSlideId = null,
  jumpRequestKey = null,
  onCurrentSlideChangeAction,
}: {
  layout: SignageLayout;
  orientation: "landscape" | "portrait";
  clubId: number | string;
  serverUrl: string;
  forcedSlideId?: string | null;
  forcedUntil?: string | null;
  jumpSlideId?: string | null;
  jumpRequestKey?: string | null;
  onCurrentSlideChangeAction?: (slideId: string | null) => void;
}) {
  const [scheduleNow, setScheduleNow] = useState(() => Date.now());
  const activeSlides = useMemo(
    () => getActiveSlides(layout, new Date(scheduleNow)),
    [layout, scheduleNow],
  );
  const [index, setIndex] = useState(0);
  const [hasMediaError, setHasMediaError] = useState(false);
  const [controlNow, setControlNow] = useState(() => Date.now());
  const [visibleSlide, setVisibleSlide] = useState<SignageSlide | null>(null);
  const [pendingSlide, setPendingSlide] = useState<SignageSlide | null>(null);
  const [pendingReady, setPendingReady] = useState(false);
  const lastHandledJumpKeyRef = useRef<string | null>(null);
  const forcedUntilTimestamp = useMemo(() => {
    if (!forcedUntil) return null;
    const parsed = new Date(forcedUntil).getTime();
    return Number.isNaN(parsed) ? null : parsed;
  }, [forcedUntil]);
  const forcedSlide = useMemo(
    () =>
      forcedSlideId
        ? (activeSlides.find((item) => item.id === forcedSlideId) ?? null)
        : null,
    [activeSlides, forcedSlideId],
  );
  const isForced =
    Boolean(forcedSlide) &&
    (forcedUntilTimestamp === null || forcedUntilTimestamp > controlNow);
  const targetSlide =
    (isForced ? forcedSlide : null) ?? activeSlides[index] ?? null;
  const hasMultipleSlides = activeSlides.length > 1;
  const activeSlideIdsKey = useMemo(
    () => activeSlides.map((s) => s.id).join("|"),
    [activeSlides],
  );

  useEffect(() => {
    if (activeSlides.length === 0) {
      setIndex(0);
      return;
    }

    setIndex((current) => {
      if (current < activeSlides.length) return current;
      return activeSlides.length - 1;
    });
  }, [activeSlideIdsKey, activeSlides.length]);

  useEffect(() => {
    setHasMediaError(false);
  }, [targetSlide?.id]);

  useEffect(() => {
    onCurrentSlideChangeAction?.(visibleSlide?.id || null);
  }, [onCurrentSlideChangeAction, visibleSlide?.id]);

  useEffect(() => {
    setControlNow(Date.now());
    if (!forcedUntilTimestamp || forcedUntilTimestamp <= Date.now()) {
      return;
    }

    const timeoutId = window.setTimeout(
      () => {
        setControlNow(Date.now());
      },
      Math.max(0, forcedUntilTimestamp - Date.now()) + 25,
    );

    return () => window.clearTimeout(timeoutId);
  }, [forcedSlideId, forcedUntilTimestamp]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setScheduleNow(Date.now());
    }, 30000);

    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (!isForced || !forcedSlide) return;

    const nextIndex = activeSlides.findIndex(
      (item) => item.id === forcedSlide.id,
    );
    if (nextIndex === -1) return;
    setIndex(nextIndex);
  }, [activeSlideIdsKey, forcedSlide, isForced]);

  useEffect(() => {
    if (!jumpRequestKey || !jumpSlideId || isForced) return;
    if (lastHandledJumpKeyRef.current === jumpRequestKey) return;

    const nextIndex = activeSlides.findIndex((item) => item.id === jumpSlideId);
    if (nextIndex === -1) return;
    lastHandledJumpKeyRef.current = jumpRequestKey;
    setIndex(nextIndex);
  }, [activeSlides, isForced, jumpRequestKey, jumpSlideId]);

  useEffect(() => {
    if (!targetSlide) {
      setVisibleSlide(null);
      setPendingSlide(null);
      setPendingReady(false);
      return;
    }

    setVisibleSlide((current) => {
      if (!current) return targetSlide;
      return current.id === targetSlide.id ? targetSlide : current;
    });

    setPendingSlide((current) => {
      if (!visibleSlide || visibleSlide.id === targetSlide.id) return null;
      if (current?.id === targetSlide.id) return current;
      return targetSlide;
    });
  }, [targetSlide, visibleSlide?.id]);

  useEffect(() => {
    setPendingReady(false);
  }, [pendingSlide?.id]);

  const advanceSlide = useCallback(() => {
    if (isForced || !hasMultipleSlides) return;
    setIndex((current) => (current + 1) % activeSlides.length);
  }, [activeSlides.length, hasMultipleSlides, isForced]);

  const handleMediaError = useCallback(() => {
    if (isForced) {
      setHasMediaError(true);
      return;
    }

    if (hasMultipleSlides) {
      advanceSlide();
      return;
    }

    setHasMediaError(true);
  }, [advanceSlide, hasMultipleSlides, isForced]);

  const handlePendingReady = useCallback(() => {
    setPendingReady(true);
  }, []);

  useEffect(() => {
    if (!pendingSlide || !pendingReady) return;

    const timeoutId = window.setTimeout(() => {
      setVisibleSlide(pendingSlide);
      setPendingSlide(null);
      setPendingReady(false);
    }, 220);

    return () => window.clearTimeout(timeoutId);
  }, [pendingReady, pendingSlide]);

  const visibleSlideId = visibleSlide?.id ?? null;
  const visibleSlideMediaType = visibleSlide?.mediaType ?? null;
  const visibleSlideDurationSec = visibleSlide?.durationSec ?? 8;
  const pendingSlideId = pendingSlide?.id ?? null;

  useEffect(() => {
    if (
      isForced ||
      pendingSlideId ||
      !visibleSlideId ||
      visibleSlideMediaType === "video" ||
      !hasMultipleSlides
    )
      return;
    const timeoutId = window.setTimeout(
      () => {
        advanceSlide();
      },
      Math.max(3, visibleSlideDurationSec) * 1000,
    );
    return () => window.clearTimeout(timeoutId);
  }, [
    advanceSlide,
    hasMultipleSlides,
    isForced,
    pendingSlideId,
    visibleSlideDurationSec,
    visibleSlideId,
    visibleSlideMediaType,
  ]);

  if (!visibleSlide || hasMediaError) {
    const hasAnySlides = layout.slides.length > 0;
    return (
      <div className="empty-stage">
        <div
          className={`empty-card ${orientation === "portrait" ? "is-portrait" : ""}`}
        >
          <div className="empty-title">
            {hasMediaError
              ? "Не удалось загрузить контент"
              : hasAnySlides
                ? "Сейчас нет активного контента"
                : "Контента нет"}
          </div>
          <div className="empty-text">
            {hasMediaError
              ? "Открой настройки двойным кликом, `Esc` или кнопкой в правом верхнем углу и проверь URL файла или формат видео."
              : hasAnySlides
                ? "Проверь часовой период у загруженных медиафайлов."
                : "Добавь фото или видео и настрой расписание показа на сайте DashAdmin."}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="slide-stage" style={{ background: layout.background }}>
      <SlideFrame
        key={visibleSlide.id}
        slide={visibleSlide}
        loop={isForced || !hasMultipleSlides}
        onEnded={advanceSlide}
        onError={handleMediaError}
        clubId={clubId}
        serverUrl={serverUrl}
        orientation={orientation}
      />
      {pendingSlide && pendingSlide.id !== visibleSlide.id ? (
        <SlideFrame
          key={`pending:${pendingSlide.id}`}
          slide={pendingSlide}
          loop={isForced || !hasMultipleSlides}
          onEnded={() => {}}
          onError={handleMediaError}
          onReady={handlePendingReady}
          overlay
          revealed={pendingReady}
          clubId={clubId}
          serverUrl={serverUrl}
          orientation={orientation}
        />
      ) : null}
    </div>
  );
}

function SlideFrame({
  slide,
  loop,
  onEnded,
  onError,
  onReady,
  overlay = false,
  revealed = true,
  clubId,
  serverUrl,
  orientation,
}: {
  slide: SignageSlide;
  loop: boolean;
  onEnded: () => void;
  onError: () => void;
  onReady?: () => void;
  overlay?: boolean;
  revealed?: boolean;
  clubId: number | string;
  serverUrl: string;
  orientation: "landscape" | "portrait";
}) {
  const className = [
    slide.mediaType === "video" ? "slide-video" : "slide-image",
    `transition-${slide.transition}`,
    "slide-layer",
    overlay ? "is-overlay" : "",
    revealed ? "" : "is-hidden",
  ]
    .filter(Boolean)
    .join(" ");

  if (slide.mediaType === "video") {
    return (
      <video
        className={className}
        src={slide.imageUrl}
        autoPlay
        muted
        playsInline
        preload="auto"
        loop={loop}
        onEnded={onEnded}
        onError={onError}
        onLoadedData={onReady}
        onCanPlay={onReady}
      />
    );
  }

  if (slide.mediaType === "website") {
    // Internal Promo Board check
    if (slide.imageUrl.includes("/promo/board")) {
      // Small timeout to simulate loading and trigger onReady
      setTimeout(() => onReady?.(), 100);
      return (
        <div className={className}>
          <PromoBoard
            clubId={clubId}
            serverUrl={serverUrl}
            isPortrait={orientation === "portrait"}
          />
        </div>
      );
    }

    const isElectron =
      typeof window !== "undefined" && !!(window as any).electronSignage;

    if (!isElectron) {
      return (
        <iframe
          className={className}
          src={slide.imageUrl}
          onLoad={onReady}
          onError={onError}
          sandbox="allow-scripts allow-same-origin allow-forms"
          style={{ border: "none" }}
        />
      );
    }

    const Webview = "webview" as any;
    return (
      <Webview
        className={className}
        src={slide.imageUrl}
        disablewebsecurity="true"
        allowpopups="true"
        onLoad={() => onReady?.()}
        ref={(el: any) => {
          if (el) {
            el.addEventListener?.("dom-ready", () => onReady?.());
            setTimeout(() => onReady?.(), 3000);
          }
        }}
      />
    );
  }

  return (
    <img
      className={className}
      src={slide.imageUrl}
      alt={slide.title || ""}
      onError={onError}
      onLoad={onReady}
    />
  );
}
