import { describe, expect, it, beforeEach } from "vitest";
import { getMobileAppMode, isNativeCapacitor } from "../mobile-bridge";

describe("mobile-bridge", () => {
  beforeEach(() => {
    Object.defineProperty(window.navigator, "userAgent", {
      value: "Mozilla/5.0",
      configurable: true,
    });
    window.history.replaceState({}, "", "/login");
    delete (window as any).Capacitor;
  });

  it("detects owner and employee modes from User-Agent", () => {
    Object.defineProperty(window.navigator, "userAgent", {
      value: "Mozilla/5.0 DashAdminApp/owner",
      configurable: true,
    });
    expect(getMobileAppMode()).toBe("owner");

    Object.defineProperty(window.navigator, "userAgent", {
      value: "Mozilla/5.0 DashAdminApp/employee",
      configurable: true,
    });
    expect(getMobileAppMode()).toBe("employee");
  });

  it("falls back to ?app query param and returns null in regular browser", () => {
    expect(getMobileAppMode()).toBeNull();

    window.history.replaceState({}, "", "/login?app=employee");
    expect(getMobileAppMode()).toBe("employee");

    window.history.replaceState({}, "", "/login?app=unknown");
    expect(getMobileAppMode()).toBeNull();
  });

  it("detects Capacitor native runtime", () => {
    expect(isNativeCapacitor()).toBe(false);
    (window as any).Capacitor = { isNativePlatform: () => true };
    expect(isNativeCapacitor()).toBe(true);
  });
});
