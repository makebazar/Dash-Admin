"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Loader2, RefreshCw, Settings2 } from "lucide-react";

interface CampaignRecipientRow {
  id: string;
  status: "PENDING" | "SENT" | "FAILED" | "SKIPPED" | "REPLIED";
  usedChannel: string | null;
  error: string | null;
  sentAt: string | null;
  contact: {
    id: string;
    name: string | null;
    phone: string;
  };
}

interface Props {
  clubId: string;
  dashchatCampaignId: string;
  failedCount: number;
  onGoToSettings: () => void;
}

function humanizeCampaignError(raw: string | null | undefined, channel?: string | null): {
  category: string;
  detail: string;
  isLimitError: boolean;
} {
  const txt = (raw || "").trim();
  const low = txt.toLowerCase();

  if (low.includes("лимит прогрева")) {
    return {
      category: "Достигнут лимит прогрева нового аккаунта",
      detail: txt,
      isLimitError: true,
    };
  }
  if (low.includes("no available channel") || low.includes("reached daily limit") || low.includes("дневной лимит")) {
    return {
      category: "Достигнут дневной лимит аккаунта (или прогрев 15/35)",
      detail:
        txt.startsWith("No available")
          ? "Аккаунты выбрали дневной лимит отправки (у новых аккаунтов действует прогрев 15/35 в день). Отключите прогрев или увеличьте лимит в Настройках → Аккаунты."
          : txt,
      isLimitError: true,
    };
  }
  if (low.includes("cannot found contact by phone") || low.includes("[not.found]") || low.includes("не найдено")) {
    return {
      category: `Номер не зарегистрирован в ${channel || "мессенджере"}`,
      detail: `Гость с этим номером не найден в ${channel || "выбранном канале"}`,
      isLimitError: false,
    };
  }
  if (low.includes("скрыт настройками приватности") || low.includes("не найден в telegram")) {
    return {
      category: "Номер скрыт или нет в Telegram",
      detail: txt,
      isLimitError: false,
    };
  }
  if (low.includes("not registered") || low.includes("is not on whatsapp") || low.includes("нет whatsapp")) {
    return {
      category: "Нет аккаунта в WhatsApp",
      detail: txt,
      isLimitError: false,
    };
  }
  if (low.includes("карантин") || low.includes("quarantine")) {
    return {
      category: "Аккаунт на временной антибан-паузе",
      detail: txt,
      isLimitError: false,
    };
  }
  if (low.includes("нет подключённого аккаунта")) {
    return {
      category: "Нет подключённого аккаунта",
      detail: txt,
      isLimitError: true,
    };
  }

  return {
    category: txt || "Неизвестная ошибка отправки",
    detail: txt || "Не удалось доставить сообщение",
    isLimitError: false,
  };
}

export function CampaignErrorsCard({ clubId, dashchatCampaignId, failedCount, onGoToSettings }: Props) {
  const [recipients, setRecipients] = useState<CampaignRecipientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);

  const loadDetails = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/clubs/${clubId}/messenger/campaigns/${encodeURIComponent(dashchatCampaignId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = await res.json();
        setRecipients(Array.isArray(json?.recipients) ? json.recipients : []);
      }
    } finally {
      setLoading(false);
    }
  }, [clubId, dashchatCampaignId]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  const problemRows = useMemo(
    () => recipients.filter((r) => r.status === "FAILED" || r.status === "SKIPPED"),
    [recipients]
  );

  const grouped = useMemo(() => {
    const map = new Map<string, { category: string; count: number; isLimitError: boolean }>();
    for (const r of problemRows) {
      const h = humanizeCampaignError(r.error, r.usedChannel);
      const prev = map.get(h.category);
      if (prev) {
        prev.count++;
      } else {
        map.set(h.category, { category: h.category, count: 1, isLimitError: h.isLimitError });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [problemRows]);

  const hasLimitIssue = grouped.some((g) => g.isLimitError);

  if (!loading && problemRows.length === 0 && failedCount === 0) {
    return null;
  }

  return (
    <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
          <div className="text-xs sm:text-sm font-bold text-rose-950">
            Причины ошибок и пропусков ({problemRows.length || failedCount})
          </div>
        </div>
        <div className="flex items-center gap-2">
          {hasLimitIssue && (
            <button
              type="button"
              onClick={onGoToSettings}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Настройки лимитов и прогрева →
            </button>
          )}
          <button
            type="button"
            onClick={loadDetails}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            Обновить
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-rose-700 py-1">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Загружаем причины ошибок...
        </div>
      ) : grouped.length > 0 ? (
        <>
          <div className="flex flex-wrap gap-2">
            {grouped.map((g) => (
              <div
                key={g.category}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs text-rose-900"
              >
                <span className="font-medium">{g.category}</span>
                <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[11px] font-bold text-rose-700">
                  {g.count}
                </span>
              </div>
            ))}
          </div>

          <div>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-800 hover:underline"
            >
              {expanded ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" /> Скрыть список получателей
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" /> Показать список по каждому гостю ({problemRows.length})
                </>
              )}
            </button>

            {expanded && (
              <div className="mt-2 max-h-72 overflow-auto rounded-xl border border-rose-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-rose-50/90 text-[11px] text-rose-900 border-b border-rose-100">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Гость</th>
                      <th className="px-3 py-2 font-semibold">Канал</th>
                      <th className="px-3 py-2 font-semibold">Статус</th>
                      <th className="px-3 py-2 font-semibold">Причина</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {problemRows.map((r) => {
                      const h = humanizeCampaignError(r.error, r.usedChannel);
                      return (
                        <tr key={r.id} className="align-top">
                          <td className="px-3 py-2 whitespace-nowrap">
                            <div className="font-medium text-slate-900">{r.contact.name || "Гость"}</div>
                            <div className="text-[11px] font-mono text-slate-400">{r.contact.phone}</div>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap text-slate-600">
                            {r.usedChannel || "—"}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span className="rounded-md bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                              {r.status === "SKIPPED" ? "Пропущен" : "Ошибка"}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-700 max-w-md">{h.detail}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="text-xs text-rose-800">
          Детали по получателям не найдены.
        </div>
      )}
    </div>
  );
}
