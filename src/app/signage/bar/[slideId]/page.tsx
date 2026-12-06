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
    } catch {
      // Keep last known good data on transient network error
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
