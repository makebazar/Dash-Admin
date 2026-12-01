"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Fingerprint, LogOut, Zap } from "lucide-react";
import {
  authenticateBiometric,
  getBiometricPreference,
  getMobileAppMode,
  isBiometricAvailable,
  isNativeCapacitor,
  registerNativePush,
  setupAndroidBackButton,
  setupAppResumeListener,
  unregisterNativePush,
} from "@/lib/mobile-bridge";

const SESSION_UNLOCKED_KEY = "dashadmin_biometric_unlocked";
const RESUME_LOCK_DELAY_MS = 30_000;

export function MobileBridge() {
  const [isLocked, setIsLocked] = useState(false);
  const [isPrompting, setIsPrompting] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const isAuthenticatedRef = useRef(false);

  const runBiometricUnlock = useCallback(async () => {
    setIsPrompting(true);
    setLockError(null);
    const mode = getMobileAppMode();
    const title = mode === "employee" ? "DashAdmin Сотрудник" : "DashAdmin Владелец";
    const ok = await authenticateBiometric(title, "Подтвердите вход отпечатком пальца");
    setIsPrompting(false);

    if (ok) {
      try {
        sessionStorage.setItem(SESSION_UNLOCKED_KEY, "1");
      } catch {
        // ignore
      }
      setIsLocked(false);
    } else {
      setLockError("Не удалось подтвердить отпечаток. Попробуйте снова.");
    }
  }, []);

  useEffect(() => {
    if (!isNativeCapacitor()) return;

    document.documentElement.classList.add("is-native-app");

    let removeBackListener: (() => void) | undefined;
    let removeResumeListener: (() => void) | undefined;

    void setupAndroidBackButton().then((cleanup) => {
      removeBackListener = cleanup;
    });

    const lockIfNeeded = async () => {
      if (!isAuthenticatedRef.current) return;
      if (!getBiometricPreference()) return;
      if (!(await isBiometricAvailable())) return;

      setIsLocked(true);
      void runBiometricUnlock();
    };

    void setupAppResumeListener(RESUME_LOCK_DELAY_MS, () => {
      try {
        sessionStorage.removeItem(SESSION_UNLOCKED_KEY);
      } catch {
        // ignore
      }
      void lockIfNeeded();
    }).then((cleanup) => {
      removeResumeListener = cleanup;
    });

    const syncNativeSession = async (justLoggedIn = false) => {
      try {
        const res = await fetch("/api/auth/me", { credentials: "include" });
        if (!res.ok) {
          isAuthenticatedRef.current = false;
          setIsLocked(false);
          return;
        }

        isAuthenticatedRef.current = true;
        void registerNativePush();

        if (justLoggedIn) {
          try {
            sessionStorage.setItem(SESSION_UNLOCKED_KEY, "1");
          } catch {
            // ignore
          }
          setIsLocked(false);
          return;
        }

        let alreadyUnlocked = false;
        try {
          alreadyUnlocked = sessionStorage.getItem(SESSION_UNLOCKED_KEY) === "1";
        } catch {
          alreadyUnlocked = false;
        }

        if (!alreadyUnlocked) {
          await lockIfNeeded();
        }
      } catch {
        // ignore network errors on mount
      }
    };

    void syncNativeSession(false);

    const onAuthChanged = () => {
      void syncNativeSession(true);
    };
    window.addEventListener("dashadmin:auth-changed", onAuthChanged);

    return () => {
      window.removeEventListener("dashadmin:auth-changed", onAuthChanged);
      removeBackListener?.();
      removeResumeListener?.();
    };
  }, [runBiometricUnlock]);

  const handleFallbackLogout = async () => {
    await unregisterNativePush();
    try {
      sessionStorage.removeItem(SESSION_UNLOCKED_KEY);
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    setIsLocked(false);
    window.location.href = "/login";
  };

  return (
    <AnimatePresence>
      {isLocked && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[9999] flex flex-col items-center justify-between bg-[#050816] px-6 py-12 text-white select-none"
        >
          <div className="flex flex-col items-center pt-10">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/5">
              <Zap className="h-7 w-7 fill-current text-white" />
            </div>
            <h1 className="mt-4 text-[18px] font-semibold tracking-tight">DashAdmin</h1>
            <p className="mt-1 text-[13px] text-white/60">
              Доступ защищён отпечатком пальца
            </p>
          </div>

          <div className="flex w-full max-w-xs flex-col items-center gap-3">
            {lockError && (
              <p className="text-center text-[12.5px] text-rose-400">{lockError}</p>
            )}
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              disabled={isPrompting}
              onClick={() => void runBiometricUnlock()}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-white px-4 py-3 text-[14px] font-semibold text-[#050816] transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              <Fingerprint className="h-5 w-5" />
              <span>{isPrompting ? "Ожидание..." : "Войти по отпечатку"}</span>
            </motion.button>

            <button
              type="button"
              onClick={() => void handleFallbackLogout()}
              className="flex items-center gap-1.5 py-2 text-[12.5px] text-white/55 hover:text-white transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Войти по паролю</span>
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
