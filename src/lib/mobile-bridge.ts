export type MobileAppMode = "owner" | "employee";

type CapacitorPluginHandle = {
  remove?: () => Promise<void> | void;
};

type CapacitorWindow = Window & {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      App?: {
        addListener?: (
          eventName: "backButton",
          listener: (event: { canGoBack: boolean }) => void
        ) => Promise<CapacitorPluginHandle> | CapacitorPluginHandle;
        exitApp?: () => Promise<void> | void;
      };
      PushNotifications?: {
        checkPermissions?: () => Promise<{ receive: string }>;
        requestPermissions?: () => Promise<{ receive: string }>;
        register?: () => Promise<void>;
        createChannel?: (channel: {
          id: string;
          name: string;
          description?: string;
          importance?: number;
          visibility?: number;
          sound?: string;
          vibration?: boolean;
        }) => Promise<void>;
        addListener?: (
          eventName: string,
          listener: (payload: any) => void
        ) => Promise<CapacitorPluginHandle> | CapacitorPluginHandle;
      };
    };
  };
};

const REGISTERED_TOKEN_KEY = "dashadmin_native_push_token";

export function isNativeCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as CapacitorWindow).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function getMobileAppMode(): MobileAppMode | null {
  if (typeof window === "undefined") return null;

  const ua = navigator.userAgent || "";
  if (ua.includes("DashAdminApp/employee")) return "employee";
  if (ua.includes("DashAdminApp/owner")) return "owner";

  const appParam = new URLSearchParams(window.location.search).get("app");
  if (appParam === "employee" || appParam === "owner") {
    return appParam;
  }

  return null;
}

export async function setupAndroidBackButton(): Promise<() => void> {
  if (!isNativeCapacitor()) return () => {};
  const appPlugin = (window as CapacitorWindow).Capacitor?.Plugins?.App;
  if (!appPlugin?.addListener) return () => {};

  const handle = await appPlugin.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack && window.history.length > 1) {
      window.history.back();
    } else {
      appPlugin.exitApp?.();
    }
  });

  return () => {
    void handle?.remove?.();
  };
}

let pushListenersAttached = false;

export async function registerNativePush(): Promise<void> {
  if (!isNativeCapacitor()) return;

  const cap = (window as CapacitorWindow).Capacitor;
  const push = cap?.Plugins?.PushNotifications;
  if (!push?.requestPermissions || !push?.register || !push?.addListener) return;

  const appMode = getMobileAppMode() || "owner";
  const platform = cap?.getPlatform?.() || "android";

  if (!pushListenersAttached) {
    pushListenersAttached = true;

    await push.addListener("registration", async (tokenObj: { value?: string }) => {
      const token = tokenObj?.value;
      if (!token) return;

      try {
        localStorage.setItem(REGISTERED_TOKEN_KEY, token);
      } catch {
        // ignore storage restrictions
      }

      try {
        await fetch("/api/push/register", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, appType: appMode, platform }),
        });
      } catch (err) {
        console.error("[MobileBridge] Failed to register push token:", err);
      }
    });

    await push.addListener("registrationError", (err: unknown) => {
      console.error("[MobileBridge] Push registration error:", err);
    });

    await push.addListener("pushNotificationActionPerformed", (action: any) => {
      const targetUrl = action?.notification?.data?.url;
      if (typeof targetUrl === "string" && targetUrl.startsWith("/")) {
        window.location.href = targetUrl;
      }
    });
  }

  const permStatus = (await push.checkPermissions?.()) ?? { receive: "prompt" };
  const finalStatus =
    permStatus.receive === "granted"
      ? permStatus
      : await push.requestPermissions();

  if (finalStatus.receive !== "granted") return;

  try {
    const channels = [
      {
        id: "dashadmin_chat",
        name: "Рабочий чат",
        description: "Уведомления о новых сообщениях в чате клуба",
      },
      {
        id: "dashadmin_shifts",
        name: "Смены и отчёты",
        description: "Открытие и закрытие смен, отчёты по выручке",
      },
      {
        id: "dashadmin_alerts",
        name: "Поломки, найм и задачи",
        description: "Поломки оборудования, новые кандидаты и задачи",
      },
      {
        id: "dashadmin_work",
        name: "График, задачи и зарплата",
        description: "Изменения графика работы, новые задачи и выплаты",
      },
    ];
    for (const ch of channels) {
      await push.createChannel?.({
        ...ch,
        importance: 4,
        visibility: 1,
        sound: "default",
        vibration: true,
      });
    }
  } catch {
    // ignore on platforms without channels
  }

  await push.register();
}

export async function unregisterNativePush(): Promise<void> {
  if (typeof window === "undefined") return;
  let token: string | null = null;
  try {
    token = localStorage.getItem(REGISTERED_TOKEN_KEY);
    localStorage.removeItem(REGISTERED_TOKEN_KEY);
  } catch {
    return;
  }

  if (!token) return;

  try {
    await fetch("/api/push/register", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
  } catch {
    // ignore logout cleanup error
  }
}

