"use client";

import { useEffect } from "react";
import {
  isNativeCapacitor,
  registerNativePush,
  setupAndroidBackButton,
} from "@/lib/mobile-bridge";

export function MobileBridge() {
  useEffect(() => {
    if (!isNativeCapacitor()) return;

    document.documentElement.classList.add("is-native-app");

    let removeBackListener: (() => void) | undefined;
    void setupAndroidBackButton().then((cleanup) => {
      removeBackListener = cleanup;
    });

    const syncPushIfAuthenticated = async () => {
      try {
        const res = await fetch("/api/auth/me", { credentials: "include" });
        if (res.ok) {
          await registerNativePush();
        }
      } catch {
        // ignore network errors on mount
      }
    };

    void syncPushIfAuthenticated();

    const onAuthChanged = () => {
      void syncPushIfAuthenticated();
    };
    window.addEventListener("dashadmin:auth-changed", onAuthChanged);

    return () => {
      window.removeEventListener("dashadmin:auth-changed", onAuthChanged);
      removeBackListener?.();
    };
  }, []);

  return null;
}
