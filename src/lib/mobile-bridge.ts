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
          eventName: "backButton" | "appStateChange",
          listener: (event: any) => void
        ) => Promise<CapacitorPluginHandle> | CapacitorPluginHandle;
        exitApp?: () => Promise<void> | void;
      };
      BiometricAuth?: {
        isAvailable?: () => Promise<{ available: boolean; status?: number }>;
        authenticate?: (options?: {
          title?: string;
          subtitle?: string;
        }) => Promise<{ verified: boolean; errorCode?: number; errorMessage?: string }>;
      };
      PushNotifications?: {
        checkPermissions?: () => Promise<{ receive: string }>;
        requestPermissions?: () => Promise<{ receive: string }>;
        register?: () => Promise<void>;
        addListener?: (
          eventName: string,
          listener: (payload: any) => void
        ) => Promise<CapacitorPluginHandle> | CapacitorPluginHandle;
      };
    };
  };
};

const REGISTERED_TOKEN_KEY = "dashadmin_native_push_token";
const BIOMETRIC_PREF_KEY = "dashadmin_biometric_enabled";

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

export function getBiometricPreference(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(BIOMETRIC_PREF_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

export function setBiometricPreference(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(BIOMETRIC_PREF_KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
}

export async function isBiometricAvailable(): Promise<boolean> {
  if (!isNativeCapacitor()) return false;
  const plugin = (window as CapacitorWindow).Capacitor?.Plugins?.BiometricAuth;
  if (!plugin?.isAvailable) return false;
  try {
    const res = await plugin.isAvailable();
    return Boolean(res?.available);
  } catch {
    return false;
  }
}

export async function authenticateBiometric(
  title = "Вход в DashAdmin",
  subtitle = "Подтвердите вход отпечатком пальца"
): Promise<boolean> {
  if (!isNativeCapacitor()) return true;
  const plugin = (window as CapacitorWindow).Capacitor?.Plugins?.BiometricAuth;
  if (!plugin?.authenticate) return true;
  try {
    const res = await plugin.authenticate({ title, subtitle });
    return Boolean(res?.verified);
  } catch {
    return false;
  }
}

export async function setupAppResumeListener(
  minBackgroundMs: number,
  onResume: () => void
): Promise<() => void> {
  if (!isNativeCapacitor()) return () => {};
  const appPlugin = (window as CapacitorWindow).Capacitor?.Plugins?.App;
  if (!appPlugin?.addListener) return () => {};

  let wentBackgroundAt: number | null = null;
  const handle = await appPlugin.addListener(
    "appStateChange",
    ({ isActive }: { isActive: boolean }) => {
      if (!isActive) {
        wentBackgroundAt = Date.now();
      } else if (wentBackgroundAt !== null) {
        const elapsed = Date.now() - wentBackgroundAt;
        wentBackgroundAt = null;
        if (elapsed >= minBackgroundMs) {
          onResume();
        }
      }
    }
  );

  return () => {
    void handle?.remove?.();
  };
}

