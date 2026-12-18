"use client";

import { useState, useRef, useEffect } from "react";
import * as XLSX from "xlsx";
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
  Users,
  Trash2,
  ArrowRight,
  Gamepad2,
  AlertTriangle,
  Send,
  BarChart3,
  RefreshCw,
  Database,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isSummaryReportFile, isPackagesFile } from "./segmentation";
import { SnapshotsManager } from "./SnapshotsManager";
import type { SnapshotFull } from "./types";
import type { ClubAnalytics } from "./segmentation";

interface Props {
  clubId: string;
  analytics: ClubAnalytics | null;
  activeSnapshot: SnapshotFull | null;
  onSelectSnapshot: (snap: SnapshotFull) => void;

  guestRows: Record<string, unknown>[] | null;
  guestFileName: string | null;
  setGuestData: (rows: Record<string, unknown>[] | null, name: string | null) => void;

  summaryRows: Record<string, unknown>[] | null;
  summaryFileName: string | null;
  setSummaryData: (rows: Record<string, unknown>[] | null, name: string | null) => void;

  packageRows: Record<string, unknown>[] | null;
  packageFileName: string | null;
  setPackageData: (rows: Record<string, unknown>[] | null, name: string | null) => void;

  onGoToAnalytics: () => void;
  onGoToBroadcasts?: () => void;
  onGoToAttribution?: () => void;
  onClearAll: () => void;
}

function parseCSVRobust(text: string): Record<string, unknown>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const delim = lines[0].includes(";") ? ";" : ",";

  const parseRow = (rowStr: string): string[] => {
    const fields: string[] = [];
    let cur = "";
    let inQuotes = false;
    let i = 0;
    while (i < rowStr.length) {
      const c = rowStr[i];
      if (c === '"') {
        if (inQuotes && i + 1 < rowStr.length && rowStr[i + 1] === '"') {
          cur += '"';
          i += 2;
          continue;
        }
        inQuotes = !inQuotes;
        i++;
      } else if (c === delim && !inQuotes) {
        fields.push(cur.trim());
        cur = "";
        i++;
      } else {
        cur += c;
        i++;
      }
    }
    fields.push(cur.trim());
    return fields;
  };

  const headerLine = lines[0].replace(/^\uFEFF/, "");
  const headers = parseRow(headerLine).map((h) => h.replace(/^"+|"+$/g, "").trim());

  const rows: Record<string, unknown>[] = [];
  for (let idx = 1; idx < lines.length; idx++) {
    const vals = parseRow(lines[idx]);
    if (vals.length === 1 && !vals[0]) continue;
    const obj: Record<string, unknown> = {};
    for (let j = 0; j < headers.length; j++) {
      if (headers[j]) {
        obj[headers[j]] = vals[j] !== undefined ? vals[j] : "";
      }
    }
    rows.push(obj);
  }
  return rows;
}

function parseXLSX(buffer: ArrayBuffer): Record<string, unknown>[] {
  const wb = XLSX.read(buffer, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const allRows: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1 });
  const headerIdx = allRows.findIndex(
    (row) => Array.isArray(row) && row.filter(Boolean).length >= 4
  );
  if (headerIdx < 0) return [];
  const headers = (allRows[headerIdx] as unknown[]).map((v) => String(v ?? "").trim());
  return allRows.slice(headerIdx + 1).map((row) =>
    Object.fromEntries(headers.map((h, i) => [h, (row as unknown[])[i] ?? ""]))
  );
}

async function readFileRows(file: File): Promise<Record<string, unknown>[]> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "csv") {
    const text = await file.text();
    return parseCSVRobust(text);
  } else if (ext === "xlsx" || ext === "xls") {
    const buf = await file.arrayBuffer();
    return parseXLSX(buf);
  }
  throw new Error("Неподдерживаемый формат: " + file.name);
}

export function UploadTab({
  clubId,
  analytics,
  activeSnapshot,
  onSelectSnapshot,
  guestRows,
  guestFileName,
  setGuestData,
  summaryRows,
  summaryFileName,
  setSummaryData,
  packageRows,
  packageFileName,
  setPackageData,
  onGoToAnalytics,
  onGoToBroadcasts,
  onGoToAttribution,
  onClearAll,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lgStatus, setLgStatus] = useState<{
    enabled: boolean;
    hasToken: boolean;
    mcpUrl: string;
    lookbackDays: number;
    syncIntervalHours: number;
    lastSyncAt: string | null;
    lastSyncStatus: string | null;
  } | null>(null);
  const [lgSyncing, setLgSyncing] = useState(false);
  const [lgMsg, setLgMsg] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/clubs/${clubId}/marketing/langame-settings`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d) setLgStatus(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [clubId]);

  const handleLangameSyncNow = async () => {
    setLgSyncing(true);
    setLgMsg(null);
    setError(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/marketing/langame-sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "Ошибка синхронизации LANGAME");

      setLgMsg(
        `Обновлено из LANGAME: гостей ${data.guestsSynced}, пакетов ${data.packagesSynced}, броней ${data.bookingsSynced}`
      );
      setLgStatus((prev) =>
        prev ? { ...prev, lastSyncAt: new Date().toISOString(), lastSyncStatus: "ok" } : prev
      );

      if (data.snapshotId) {
        const snapRes = await fetch(`/api/clubs/${clubId}/marketing/snapshots/${data.snapshotId}`);
        if (snapRes.ok) {
          const fullSnap = await snapRes.json();
          onSelectSnapshot(fullSnap);
        }
      }
    } catch (e: any) {
      setError(e?.message || "Ошибка синхронизации LANGAME");
    } finally {
      setLgSyncing(false);
    }
  };

  const guestInputRef = useRef<HTMLInputElement>(null);
  const summaryInputRef = useRef<HTMLInputElement>(null);
  const packageInputRef = useRef<HTMLInputElement>(null);

  const totalLoadedFiles = [guestRows, summaryRows, packageRows].filter(Boolean).length;
  const unmappedPcs = analytics?.unmappedPcs || [];

  const processFiles = async (files: FileList | File[]) => {
    setError(null);
    setLoading(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const rows = await readFileRows(file);

        if (isSummaryReportFile(rows)) {
          setSummaryData(rows, file.name);
        } else if (isPackagesFile(rows)) {
          setPackageData(rows, file.name);
        } else {
          setGuestData(rows, file.name);
        }
      }
    } catch (e: any) {
      setError(e?.message || "Ошибка при чтении файлов");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {lgStatus?.hasToken && lgStatus?.mcpUrl && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-200 bg-violet-50/70 p-4 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900">
                Интеграция LANGAME MCP {lgStatus.enabled ? "активна" : "подключена (автосинк выкл.)"}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                Глубина: {lgStatus.lookbackDays} дн. · Автообновление каждые {lgStatus.syncIntervalHours} ч.
                {lgStatus.lastSyncAt
                  ? ` · Последний синк: ${new Date(lgStatus.lastSyncAt).toLocaleString("ru-RU")}`
                  : " · Ещё не синхронизировалось"}
              </div>
              {lgMsg && <div className="text-[11px] font-medium text-emerald-700 mt-1">{lgMsg}</div>}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLangameSyncNow}
            disabled={lgSyncing}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 shadow-xs"
          >
            {lgSyncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {lgSyncing ? "Синхронизация..." : "Обновить из LANGAME"}
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl p-6 md:p-8 space-y-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Загрузка отчётов Langame
            </h2>
            <p className="text-slate-500 text-xs sm:text-sm mt-1 font-medium">
              Загрузите 1–3 отчёта. Система объединит их по номеру телефона и привяжет ПК к реальным зонам клуба.
            </p>
          </div>

          {totalLoadedFiles > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={onClearAll}
                className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors border border-slate-200 shadow-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Сбросить</span>
              </button>
              <button
                onClick={onGoToAnalytics}
                className="flex items-center gap-2 px-4 py-2 text-xs font-medium bg-black hover:bg-slate-800 text-white rounded-xl shadow-xs transition-all"
              >
                <span>Гости ({totalLoadedFiles}/3)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="flex items-center gap-3 bg-red-50 border border-red-200 rounded-2xl p-4 text-red-700 text-sm">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid md:grid-cols-3 gap-4">
          {/* Слот 1: Анализ посещаемости */}
          <div
            onClick={() => summaryInputRef.current?.click()}
            className={cn(
              "border-2 border-dashed rounded-2xl p-5 flex flex-col items-center justify-between gap-3 cursor-pointer transition-all min-h-[200px] relative group",
              summaryRows
                ? "border-violet-400 bg-violet-50/60"
                : "border-slate-200 hover:border-violet-300 hover:bg-violet-50/30"
            )}
          >
            <input
              ref={summaryInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) processFiles(e.target.files);
              }}
            />
            {summaryRows ? (
              <CheckCircle2 className="w-8 h-8 text-violet-600" />
            ) : (
              <Clock className="w-8 h-8 text-slate-400 group-hover:text-violet-500 transition-colors" />
            )}
            <div className="text-center">
              <span className="font-semibold text-xs text-slate-900 block">
                1. Анализ посещаемости клуба/сети
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">
                Даёт реальные траты (LTV), визиты и часы
              </span>
              {summaryFileName && (
                <span className="text-[10px] text-slate-400 mt-0.5 block truncate max-w-[220px] mx-auto font-mono">
                  {summaryFileName}
                </span>
              )}
            </div>
            {summaryRows ? (
              <span className="text-[11px] font-medium bg-emerald-50 text-emerald-700 px-3 py-1 rounded-full border border-emerald-200">
                ✓ {summaryRows.length.toLocaleString("ru")} строк
              </span>
            ) : (
              <span className="text-[11px] font-medium bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
                Выбрать файл
              </span>
            )}
          </div>

          {/* Слот 2: База гостей и балансы */}
          <div
            onClick={() => guestInputRef.current?.click()}
            className={cn(
              "border-2 border-dashed rounded-2xl p-5 flex flex-col items-center justify-between gap-3 cursor-pointer transition-all min-h-[200px] relative group",
              guestRows
                ? "border-emerald-400 bg-emerald-50/60"
                : "border-slate-200 hover:border-slate-300 hover:bg-slate-50/50"
            )}
          >
            <input
              ref={guestInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) processFiles(e.target.files);
              }}
            />
            {guestRows ? (
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
            ) : (
              <Users className="w-8 h-8 text-slate-400 group-hover:text-slate-600 transition-colors" />
            )}
            <div className="text-center">
              <span className="font-semibold text-xs text-slate-900 block">
                2. Статистика и балансы гостей
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">
                Даёт телефоны, имена, балансы, бонусы и дату визита
              </span>
              {guestFileName && (
                <span className="text-[10px] text-slate-400 mt-0.5 block truncate max-w-[220px] mx-auto font-mono">
                  {guestFileName}
                </span>
              )}
            </div>
            {guestRows ? (
              <span className="text-[11px] font-medium bg-emerald-50 text-emerald-700 px-3 py-1 rounded-full border border-emerald-200">
                ✓ {guestRows.length.toLocaleString("ru")} строк
              </span>
            ) : (
              <span className="text-[11px] font-medium bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
                Выбрать файл
              </span>
            )}
          </div>

          {/* Слот 3: Покупка пакетов */}
          <div
            onClick={() => packageInputRef.current?.click()}
            className={cn(
              "border-2 border-dashed rounded-2xl p-5 flex flex-col items-center justify-between gap-3 cursor-pointer transition-all min-h-[200px] relative group",
              packageRows
                ? "border-emerald-400 bg-emerald-50/60"
                : "border-slate-200 hover:border-slate-300 hover:bg-slate-50/50"
            )}
          >
            <input
              ref={packageInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) processFiles(e.target.files);
              }}
            />
            {packageRows ? (
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
            ) : (
              <Gamepad2 className="w-8 h-8 text-slate-400 group-hover:text-slate-600 transition-colors" />
            )}
            <div className="text-center">
              <span className="font-semibold text-xs text-slate-900 block">
                3. Покупка пакетов
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">
                Определяет любимые ПК, зоны, тарифы, дни и время игры
              </span>
              {packageFileName && (
                <span className="text-[10px] text-slate-400 mt-0.5 block truncate max-w-[220px] mx-auto font-mono">
                  {packageFileName}
                </span>
              )}
            </div>
            {packageRows ? (
              <span className="text-[11px] font-medium bg-emerald-50 text-emerald-700 px-3 py-1 rounded-full border border-emerald-200">
                ✓ {packageRows.length.toLocaleString("ru")} строк
              </span>
            ) : (
              <span className="text-[11px] font-medium bg-slate-100 text-slate-600 px-3 py-1 rounded-full">
                Выбрать файл
              </span>
            )}
          </div>
        </div>

        {/* Drag & drop area */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files?.length) processFiles(e.dataTransfer.files);
          }}
          className="border border-slate-200 bg-slate-50/70 rounded-2xl p-5 text-center text-xs text-slate-600 font-medium space-y-1"
        >
          {loading ? (
            <div className="flex items-center justify-center gap-2 text-violet-600 font-bold py-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Обработка файлов и сопоставление с зонами клуба…</span>
            </div>
          ) : (
            <div>
              <p className="font-bold text-slate-700">
                Можно выделить и перетащить сразу все 3 файла сюда
              </p>
              <p className="text-[11px] text-slate-400">
                После загрузки обязательно сохраните срез ниже — тогда данные появятся в Рассылках, Сквозной аналитике и карточках гостей в Чате.
              </p>
            </div>
          )}
        </div>

        {/* Unmapped PCs honest warning */}
        {unmappedPcs.length > 0 && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="space-y-1">
              <div className="font-semibold">
                {unmappedPcs.length} ПК из отчёта не найдены в разделе «Оборудование» клуба
              </div>
              <div className="text-amber-700">
                Для них зона указана как «Не определена». Проверьте названия этих рабочих мест в «Оборудовании»:{" "}
                <span className="font-mono font-semibold">{unmappedPcs.slice(0, 15).join(", ")}</span>
                {unmappedPcs.length > 15 ? ` и ещё ${unmappedPcs.length - 15}` : ""}.
              </div>
            </div>
          </div>
        )}

        {/* Post-snapshot next actions */}
        {analytics && (
          <div className="grid gap-3 md:grid-cols-3 border-t border-slate-100 pt-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="text-[11px] font-medium text-slate-500">Остывают (15–30 дн.)</div>
                <div className="text-xl font-bold text-amber-600 mt-0.5">
                  {analytics.coolingCount.toLocaleString("ru")} гостей
                </div>
              </div>
              {onGoToBroadcasts && (
                <button
                  onClick={onGoToBroadcasts}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 hover:underline"
                >
                  <Send className="h-3.5 w-3.5" /> Запустить возврат в Рассылках →
                </button>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="text-[11px] font-medium text-slate-500">В оттоке (31+ дн.) с деньгами</div>
                <div className="text-xl font-bold text-rose-600 mt-0.5">
                  {Math.round(analytics.abandonedBalance + analytics.abandonedBonus).toLocaleString("ru")} ₽
                </div>
              </div>
              {onGoToBroadcasts && (
                <button
                  onClick={onGoToBroadcasts}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 hover:underline"
                >
                  <Send className="h-3.5 w-3.5" /> Напомнить о балансе →
                </button>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="text-[11px] font-medium text-slate-500">Сквозная аналитика</div>
                <div className="text-xs text-slate-600 mt-1">
                  Проверьте, сколько гостей вернулось и сколько занесли после прошлых рассылок.
                </div>
              </div>
              {onGoToAttribution && (
                <button
                  onClick={onGoToAttribution}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 hover:underline"
                >
                  <BarChart3 className="h-3.5 w-3.5" /> Открыть Сквозную →
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Snapshots History & Management */}
      <SnapshotsManager
        clubId={clubId}
        analytics={analytics}
        fileNames={[guestFileName, summaryFileName, packageFileName]}
        summaryRows={summaryRows}
        packageRows={packageRows}
        activeSnapshot={activeSnapshot}
        onSelectSnapshot={onSelectSnapshot}
      />
    </div>
  );
}
