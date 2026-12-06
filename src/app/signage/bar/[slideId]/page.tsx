"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { SignageBarCanvas } from "@/components/signage/SignageBarCanvas";
import type { SignageBarCatalog, SignageBarConfig } from "@/lib/signage-bar";

type PublicBarResponse = {
  slide?: {
    id: string;
    clubId: number;
    name: string;
    config: SignageBarConfig;
    updatedAt: string;
  };
  catalog?: SignageBarCatalog;
  error?: string;
};

export default function PublicSignageBarPage() {
  const params = useParams<{ slideId: string }>();
  const slideId = params?.slideId || "";
  const [config, setConfig] = useState<SignageBarConfig | null>(null);
  const [catalog, setCatalog] = useState<SignageBarCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slideId) return;
    try {
      const raw = window.localStorage.getItem(`dashadmin:signage-bar:${slideId}`);
      if (!raw) return;
      const cached = JSON.parse(raw) as {
        config?: SignageBarConfig;
        catalog?: SignageBarCatalog;
      };
      if (cached?.config && cached?.catalog) {
        setConfig(cached.config);
        setCatalog(cached.catalog);
      }
    } catch {
      // Ignore storage errors
    }
  }, [slideId]);

  const loadData = useCallback(async () => {
    if (!slideId) return;
    try {
      const res = await fetch(`/api/signage/bar/${slideId}`, {
        cache: "no-store",
      });
      const data = (await res.json().catch(() => ({}))) as PublicBarResponse;
      if (!res.ok || !data.slide || !data.catalog) {
        setError(data.error || "Слайд не найден");
        return;
      }
      setConfig(data.slide.config);
      setCatalog(data.catalog);
      setError(null);
      try {
        window.localStorage.setItem(
          `dashadmin:signage-bar:${slideId}`,
          JSON.stringify({ config: data.slide.config, catalog: data.catalog }),
        );
      } catch {
        // Ignore quota/storage errors
      }
    } catch {
      // Keep cached/last known good data on transient network error
    }
  }, [slideId]);

  useEffect(() => {
    void loadData();
    const interval = window.setInterval(() => {
      void loadData();
    }, 30000);
    return () => window.clearInterval(interval);
  }, [loadData]);

  if (error && !config) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-black text-white/70 text-lg">
        {error}
      </div>
    );
  }

  if (!config || !catalog) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-black text-white/40 text-sm">
        Загрузка меню бара...
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-black">
      <SignageBarCanvas
        config={config}
        catalog={catalog}
        interactive={false}
        className="h-full w-full"
      />
    </div>
  );
}
