"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  Sparkles,
  Save,
  Loader2,
  Download,
  Upload,
  Image as ImageIcon,
  FileSpreadsheet,
  Send,
  RotateCcw,
  Gamepad2,
  MessageCircleHeart,
  Zap,
  CheckCircle2,
  AlertCircle,
  Database,
  Plus,
  Trash2,
  BookOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { EscalationBotsCard } from "./EscalationBotsCard";
import {
  extractSlangSectionFromKb,
  extractZonesFromKb,
  parseSlangBlock,
  SLANG_SECTION_MARKER,
  upsertSlangBlockInKb,
  type ClubSlangConfig,
} from "@/lib/ai-slang";

type ChannelType = "WHATSAPP" | "TELEGRAM" | "MAX";

interface AiSettings {
  provider: string;
  baseUrl: string;
  apiKey: string;
  hasApiKey?: boolean;
  model: string;
  maxInputTokens?: number;
  maxTokens?: number;
  assistantName: string;
  assistantRole: string;
  companyName: string;
  timezone?: string;
  tone: string;
  replyLength?: string;
  useEmoji?: boolean;
  systemPrompt: string;
  knowledgeBase: string;
  autoReplyEnabled: boolean;
  autoReplyChannels: ChannelType[];
  pauseOnHumanReply: boolean;
  escalationEnabled: boolean;
  escalationTopics: string;
  escalationClientPhrase: string;
  copilotEnabled: boolean;
}

const PROVIDER_PRESETS: Record<string, { label: string; baseUrl: string; model: string }> = {
  POLZA_AI: {
    label: "Polza.AI (рекомендуется)",
    baseUrl: "https://polza.ai/api/v1",
    model: "deepseek/deepseek-v4.1-flash-1214",
  },
  OPENROUTER: {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "openai/gpt-4o-mini",
  },
  OPENAI: {
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
  },
  DEEPSEEK: {
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
  CUSTOM: {
    label: "Свой OpenAI-совместимый API",
    baseUrl: "",
    model: "",
  },
};

const CLUB_STYLE_PRESETS = [
  {
    id: "gamer",
    title: "Геймерский (на «ты»)",
    desc: "Свой парень, живой язык админа ПК-клуба, лёгкий сленг, без официоза",
    icon: Gamepad2,
    tone: "friendly",
    replyLength: "short",
    useEmoji: true,
    systemPrompt:
      "Ты живой админ компьютерного клуба. Общайся с гостями на «ты», просто и естественно, как реальный администратор в мессенджере (1–2 коротких предложения). Не используй длинное тире «—», шаблонные менеджерские концовки и обращение по имени в каждом сообщении (максимум один раз в начале). Если имя гостя неизвестно или это ник, при брони естественно спроси как его зовут; если гость пишет из Telegram без номера телефона и просит бронь или баланс, один раз попроси номер телефона от аккаунта в клубе. Цены и зоны бери строго из базы знаний.",
  },
  {
    id: "friendly_vy",
    title: "Дружелюбный (на «Вы»)",
    desc: "Вежливый, тёплый сервис — подходит и для геймеров, и для родителей",
    icon: MessageCircleHeart,
    tone: "formal",
    replyLength: "short",
    useEmoji: true,
    systemPrompt:
      "Ты живой и доброжелательный администратор компьютерного клуба. Общайся с гостями на «вы», тепло, но просто и коротко (1–2 предложения), без официоза колл-центра и отчеств. Не используй длинное тире «—», шаблонные концовки и обращение по имени в каждом сообщении. Если имя гостя неизвестно или это ник, при брони вежливо спросите как к нему обращаться; если гость пишет из Telegram без номера телефона и просит бронь или баланс, один раз попросите номер телефона от аккаунта в клубе. Цены и зоны бери строго из базы знаний.",
  },
  {
    id: "concise",
    title: "Чётко и кратко",
    desc: "Только цены, зоны, время и бронь — максимум конкретики без лишней воды",
    icon: Zap,
    tone: "concise",
    replyLength: "short",
    useEmoji: false,
    systemPrompt:
      "Ты — администратор компьютерного клуба. Отвечай максимально кратко, чётко и по делу (1–3 предложения), без лишних приветствий и воды. Давай точные цифры из прайса и базы знаний. Если нужно проверить свободные ПК или подтвердить бронь — передавай вопрос на уточнение админу на смене.",
  },
] as const;

const CLUB_DEFAULT_ESCALATION_TOPICS =
  "свободные ПК и места прямо сейчас, бронь VIP/буткемпа на конкретное время, забытые вещи, технические вопросы или то, чего нет в базе знаний";

const LEGACY_GENERIC_TOPICS = "свободное время записи, индивидуальная скидка, нестандартные работы";

// Structured KB serialization/deserialization
interface KbSections {
  about: string;
  price: string;
  zones: string;
  extra: string;
}

const MARKERS = {
  about: "=== О КЛУБЕ ===",
  price: "=== ПРАЙС И ТАРИФЫ ===",
  zones: "=== ЗОНЫ, ПК И ЖЕЛЕЗО ===",
  extra: "=== ТУРНИРЫ И АКЦИИ ===",
} as const;

function parseKbSections(raw: string): KbSections {
  const withoutSlang = upsertSlangBlockInKb(raw || "", { mappings: [], rules: [] });
  const text = withoutSlang.trim();
  if (!text) return { about: "", price: "", zones: "", extra: "" };

  const hasMarkers = Object.values(MARKERS).some((m) => text.includes(m));
  if (!hasMarkers) {
    // Legacy unstructured KB: place in "about" so nothing is lost
    return { about: text, price: "", zones: "", extra: "" };
  }

  const extract = (marker: string): string => {
    const idx = text.indexOf(marker);
    if (idx === -1) return "";
    const after = text.slice(idx + marker.length);
    let nextIdx = after.length;
    for (const m of [...Object.values(MARKERS), SLANG_SECTION_MARKER]) {
      if (m === marker) continue;
      const pos = after.indexOf(m);
      if (pos !== -1 && pos < nextIdx) nextIdx = pos;
    }
    return after.slice(0, nextIdx).trim();
  };

  return {
    about: extract(MARKERS.about),
    price: extract(MARKERS.price),
    zones: extract(MARKERS.zones),
    extra: extract(MARKERS.extra),
  };
}

function serializeKbSections(s: KbSections): string {
  const parts: string[] = [];
  if (s.about.trim()) parts.push(`${MARKERS.about}\n${s.about.trim()}`);
  if (s.price.trim()) parts.push(`${MARKERS.price}\n${s.price.trim()}`);
  if (s.zones.trim()) parts.push(`${MARKERS.zones}\n${s.zones.trim()}`);
  if (s.extra.trim()) parts.push(`${MARKERS.extra}\n${s.extra.trim()}`);
  return parts.join("\n\n");
}

function detectStyleId(ai: AiSettings): string {
  if (ai.tone === "concise") return "concise";
  if (ai.tone === "formal") return "friendly_vy";
  return "gamer";
}

export function AiClubSettingsSection({ clubId }: { clubId: string }) {
  const [ai, setAi] = useState<AiSettings | null>(null);
  const [kb, setKb] = useState<KbSections>({ about: "", price: "", zones: "", extra: "" });
  const [slangCfg, setSlangCfg] = useState<ClubSlangConfig>({ mappings: [], rules: [] });
  const [knownZones, setKnownZones] = useState<string[]>([]);
  const [generatingSlang, setGeneratingSlang] = useState(false);
  const [slangNotice, setSlangNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [testing, setTesting] = useState(false);
  const [testRes, setTestRes] = useState<{ ok: boolean; text: string } | null>(null);

  // Autofill from DashAdmin
  const [autofilling, setAutofilling] = useState(false);
  const [autofillMsg, setAutofillMsg] = useState<string | null>(null);

  // AI Price Parser state
  const [parsingPrice, setParsingPrice] = useState(false);
  const [priceParseMsg, setPriceParseMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [rawPriceInput, setRawPriceInput] = useState("");
  const [showRawPriceBox, setShowRawPriceBox] = useState(false);
  const priceImgInputRef = useRef<HTMLInputElement>(null);
  const priceFileInputRef = useRef<HTMLInputElement>(null);

  // Mini-Sandbox state
  const [sandboxMsgs, setSandboxMsgs] = useState<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const [sandboxInput, setSandboxInput] = useState("");
  const [sandboxLoading, setSandboxLoading] = useState(false);

  const loadAi = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/settings`, { cache: "no-store" });
      if (res.ok) {
        const data: AiSettings = await res.json();
        // Replace old auto-service/salon default escalation topics with PC-club default
        if (!data.escalationTopics || data.escalationTopics.includes(LEGACY_GENERIC_TOPICS)) {
          data.escalationTopics = CLUB_DEFAULT_ESCALATION_TOPICS;
        }
        setAi(data);
        const rawKb = data.knowledgeBase || "";
        setKb(parseKbSections(rawKb));
        setSlangCfg(parseSlangBlock(extractSlangSectionFromKb(rawKb)));
        setKnownZones(extractZonesFromKb(rawKb));
      }
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    loadAi();
  }, [loadAi]);

  const handleSave = async () => {
    if (!ai || saving) return;
    setSaving(true);
    setSavedMsg("");
    try {
      const baseKb = serializeKbSections(kb);
      const mergedKb = upsertSlangBlockInKb(baseKb, slangCfg);
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...ai,
          knowledgeBase: mergedKb,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Ошибка сохранения настроек AI");
      setAi(data);
      const savedKb = data.knowledgeBase || "";
      setKb(parseKbSections(savedKb));
      setSlangCfg(parseSlangBlock(extractSlangSectionFromKb(savedKb)));
      setSavedMsg("Настройки AI сохранены!");
      setTimeout(() => setSavedMsg(""), 3000);
    } catch (err: any) {
      alert(err?.message || "Ошибка сохранения AI");
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateSlang = async () => {
    if (generatingSlang) return;
    setGeneratingSlang(true);
    setSlangNotice(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/generate-slang`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось подобрать сленг");
      if (Array.isArray(data?.zones) && data.zones.length > 0) {
        setKnownZones(data.zones);
      }
      const suggestions = Array.isArray(data?.suggestions) ? data.suggestions : [];
      if (suggestions.length === 0) {
        setSlangNotice("Зоны не найдены — добавьте строки вручную ниже.");
        return;
      }
      setSlangCfg((prev) => {
        const existingTargets = new Set(prev.mappings.map((m) => m.target.toLowerCase()));
        const added = suggestions.filter(
          (s: any) => s?.target && !existingTargets.has(String(s.target).toLowerCase())
        );
        return {
          ...prev,
          mappings: [...prev.mappings, ...added],
        };
      });
      setSlangNotice(
        `Подобрано вариантов: ${suggestions.length}. Проверьте и нажмите «Сохранить AI».`
      );
    } catch (err: any) {
      setSlangNotice(err?.message || "Ошибка подбора сленга");
    } finally {
      setGeneratingSlang(false);
    }
  };

  const handleTest = async () => {
    if (!ai || testing) return;
    setTesting(true);
    setTestRes(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/test-connection`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: ai.baseUrl, apiKey: ai.apiKey, model: ai.model }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        setTestRes({
          ok: true,
          text: `Подключено! Ответ: «${data.reply}» · ${data.model} · ${data.latencyMs} мс`,
        });
      } else {
        setTestRes({ ok: false, text: data.error || "Ошибка подключения к LLM" });
      }
    } catch (err: any) {
      setTestRes({ ok: false, text: err?.message || "Ошибка теста" });
    } finally {
      setTesting(false);
    }
  };

  const handleAutofill = async () => {
    if (autofilling) return;
    setAutofilling(true);
    setAutofillMsg(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/club-autofill`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Не удалось подтянуть данные клуба");

      if (data.clubName && ai) {
        setAi((prev) => (prev ? { ...prev, companyName: data.clubName } : prev));
      }
      setKb((prev) => ({
        ...prev,
        about: data.aboutText
          ? prev.about.trim()
            ? prev.about
            : data.aboutText
          : prev.about,
        zones: data.zonesText || prev.zones,
        extra: data.tournamentsText
          ? prev.extra.trim()
            ? `${prev.extra.trim()}\n\nТурниры:\n${data.tournamentsText}`
            : `Ближайшие турниры:\n${data.tournamentsText}`
          : prev.extra,
      }));
      setAutofillMsg(
        "Данные клуба (название, адрес, зоны/ПК из Оборудования и турниры) подтянуты! Нажмите «Сохранить AI»."
      );
    } catch (err: any) {
      alert(err?.message || "Ошибка автозаполнения");
    } finally {
      setAutofilling(false);
    }
  };

  const runPriceParser = async (payload: {
    rawText?: string;
    imageDataUrl?: string;
    fileName?: string;
  }) => {
    setParsingPrice(true);
    setPriceParseMsg(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/parse-price`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.parsedPrice) {
        throw new Error(data?.error || "Не удалось распознать прайс");
      }
      setKb((prev) => ({ ...prev, price: data.parsedPrice }));
      setShowRawPriceBox(false);
      setRawPriceInput("");
      setPriceParseMsg({
        ok: true,
        text: `Прайс распознан и структурирован (${data.model || "LLM"})! Проверьте цифры и нажмите «Сохранить AI».`,
      });
    } catch (err: any) {
      setPriceParseMsg({
        ok: false,
        text: err?.message || "Ошибка распознавания прайса (проверьте, что API-ключ сохранён)",
      });
    } finally {
      setParsingPrice(false);
    }
  };

  const handlePriceImageUpload = async (file: File) => {
    if (file.size > 8 * 1024 * 1024) {
      setPriceParseMsg({ ok: false, text: "Файл слишком большой (максимум 8 МБ)" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      if (dataUrl) {
        runPriceParser({ imageDataUrl: dataUrl, fileName: file.name });
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePriceFileUpload = async (file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase();
    try {
      let text = "";
      if (ext === "xlsx" || ext === "xls") {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const parts: string[] = [];
        for (const sheetName of wb.SheetNames) {
          const csv = XLSX.utils.sheet_to_csv(wb.Sheets[sheetName]);
          if (csv.trim()) parts.push(`--- Лист: ${sheetName} ---\n${csv}`);
        }
        text = parts.join("\n\n");
      } else {
        text = await file.text();
      }
      if (!text.trim()) throw new Error("Файл пуст");
      await runPriceParser({ rawText: text, fileName: file.name });
    } catch (err: any) {
      setPriceParseMsg({ ok: false, text: err?.message || "Не удалось прочитать файл прайса" });
    }
  };

  const handleImportPriceFromLangame = async () => {
    setParsingPrice(true);
    setPriceParseMsg(null);
    try {
      const res = await fetch(`/api/clubs/${clubId}/marketing/langame-price`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok || !data?.rawText) {
        throw new Error(data?.error || "Не удалось загрузить прайс из LANGAME");
      }
      await runPriceParser({ rawText: data.rawText, fileName: "LANGAME MCP" });
    } catch (err: any) {
      setPriceParseMsg({
        ok: false,
        text: err?.message || "Ошибка загрузки прайса из LANGAME",
      });
      setParsingPrice(false);
    }
  };

  const sendSandboxQuestion = async (question: string) => {
    const q = question.trim();
    if (!q || sandboxLoading) return;
    const next = [...sandboxMsgs, { role: "user" as const, content: q }];
    setSandboxMsgs(next);
    setSandboxInput("");
    setSandboxLoading(true);
    try {
      const res = await fetch(`/api/clubs/${clubId}/messenger/ai/sandbox`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next, contactName: "Тестовый гость" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Ошибка ответа AI");
      setSandboxMsgs((prev) => [...prev, { role: "assistant", content: data.reply || "" }]);
    } catch (err: any) {
      setSandboxMsgs((prev) => [
        ...prev,
        { role: "assistant", content: `⚠️ ${err?.message || "Ошибка ответа AI"}` },
      ]);
    } finally {
      setSandboxLoading(false);
    }
  };

  if (loading || !ai) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-12 text-xs text-slate-500 gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Загрузка настроек AI-администратора...
      </div>
    );
  }

  const activeStyleId = detectStyleId(ai);

  return (
    <div className="space-y-5">
      {/* Main Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">AI-администратор ПК-клуба</h3>
            <p className="text-xs text-slate-500">
              Отвечает гостям 24/7 по вашему прайсу и зонам, а вопросы про свободные ПК передаёт админу на смене
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {savedMsg && <span className="text-xs font-semibold text-emerald-600">{savedMsg}</span>}
            <button
              type="button"
              onClick={handleAutofill}
              disabled={autofilling}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
            >
              {autofilling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Подтянуть из DashAdmin
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Сохранить AI
            </button>
          </div>
        </div>

        {autofillMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{autofillMsg}</span>
          </div>
        )}

        {/* LLM Connection */}
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Провайдер LLM</label>
            <select
              value={ai.provider}
              onChange={(e) => {
                const p = PROVIDER_PRESETS[e.target.value];
                setAi({
                  ...ai,
                  provider: e.target.value,
                  baseUrl: p?.baseUrl || ai.baseUrl,
                  model: p?.model || ai.model,
                });
              }}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            >
              {Object.entries(PROVIDER_PRESETS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              API-ключ {ai.hasApiKey ? "(сохранён)" : "(обязательно)"}
            </label>
            <input
              type="password"
              value={ai.apiKey || ""}
              onChange={(e) => setAi({ ...ai, apiKey: e.target.value })}
              placeholder="pza_... / sk-..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Модель</label>
            <div className="flex gap-2">
              <input
                value={ai.model}
                onChange={(e) => setAi({ ...ai, model: e.target.value })}
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={handleTest}
                disabled={testing}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {testing ? "..." : "Тест"}
              </button>
            </div>
          </div>
        </div>

        {/* Context Window: Input & Output up to 1M */}
        <div className="grid gap-4 md:grid-cols-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">
                Контекст на вход (токенов)
              </label>
              <div className="flex items-center gap-1">
                {(
                  [
                    [16000, "16K"],
                    [128000, "128K"],
                    [1000000, "1M"],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAi({ ...ai, maxInputTokens: val })}
                    className={cn(
                      "rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition",
                      (ai.maxInputTokens ?? 128000) === val
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="number"
              min={1000}
              max={1000000}
              step={1000}
              value={ai.maxInputTokens ?? 128000}
              onChange={(e) =>
                setAi({
                  ...ai,
                  maxInputTokens: Math.max(1000, Math.min(1000000, Number(e.target.value) || 128000)),
                })
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
            <p className="mt-1 text-[10px] text-slate-500">
              До 1 000 000 токенов (1M) — сколько истории, прайса и базы знаний уходит в модель
            </p>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">
                Макс. токенов на выход (ответ)
              </label>
              <div className="flex items-center gap-1">
                {(
                  [
                    [1000, "1K"],
                    [4096, "4K"],
                    [32000, "32K"],
                    [1000000, "1M"],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAi({ ...ai, maxTokens: val })}
                    className={cn(
                      "rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition",
                      (ai.maxTokens ?? 500) === val
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="number"
              min={50}
              max={1000000}
              step={100}
              value={ai.maxTokens ?? 500}
              onChange={(e) =>
                setAi({
                  ...ai,
                  maxTokens: Math.max(50, Math.min(1000000, Number(e.target.value) || 500)),
                })
              }
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
            <p className="mt-1 text-[10px] text-slate-500">
              До 1 000 000 токенов (1M) — максимальный размер ответа модели
            </p>
          </div>
        </div>

        {testRes && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs ${
              testRes.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {testRes.text}
          </div>
        )}

        {/* Identity */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Имя ассистента</label>
            <input
              value={ai.assistantName}
              onChange={(e) => setAi({ ...ai, assistantName: e.target.value })}
              placeholder="Админ клуба"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Роль</label>
            <input
              value={ai.assistantRole}
              onChange={(e) => setAi({ ...ai, assistantRole: e.target.value })}
              placeholder="Администратор компьютерного клуба"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Название клуба</label>
            <input
              value={ai.companyName}
              onChange={(e) => setAi({ ...ai, companyName: e.target.value })}
              placeholder="Название вашего клуба"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Часовой пояс клуба</label>
            <select
              value={ai.timezone || "Europe/Moscow"}
              onChange={(e) => setAi({ ...ai, timezone: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="Europe/Kaliningrad">Калининград (UTC+2)</option>
              <option value="Europe/Moscow">Москва / Питер (UTC+3)</option>
              <option value="Europe/Samara">Самара / Астрахань (UTC+4)</option>
              <option value="Asia/Yekaterinburg">Екатеринбург / Уфа (UTC+5)</option>
              <option value="Asia/Omsk">Омск (UTC+6)</option>
              <option value="Asia/Novosibirsk">Новосибирск / Красноярск (UTC+7)</option>
              <option value="Asia/Irkutsk">Иркутск (UTC+8)</option>
              <option value="Asia/Yakutsk">Якутск (UTC+9)</option>
              <option value="Asia/Vladivostok">Владивосток (UTC+10)</option>
            </select>
          </div>
        </div>

        {/* Communication Styles (PC Club Presets) */}
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-800">
            Стиль общения с гостями клуба
          </label>
          <div className="grid gap-3 md:grid-cols-3">
            {CLUB_STYLE_PRESETS.map((preset) => {
              const Icon = preset.icon;
              const active = activeStyleId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    setAi({
                      ...ai,
                      tone: preset.tone,
                      replyLength: preset.replyLength,
                      useEmoji: preset.useEmoji,
                      systemPrompt: preset.systemPrompt,
                    })
                  }
                  className={cn(
                    "rounded-xl border p-3.5 text-left transition-all space-y-1",
                    active
                      ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                      : "border-slate-200 bg-slate-50/70 text-slate-800 hover:bg-slate-100"
                  )}
                >
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <Icon className="h-4 w-4 shrink-0" />
                    {preset.title}
                  </div>
                  <div className={cn("text-[11px] leading-snug", active ? "text-slate-300" : "text-slate-500")}>
                    {preset.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Modes */}
        <div className="grid gap-3 md:grid-cols-2">
          <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={ai.autoReplyEnabled}
              onChange={(e) => setAi({ ...ai, autoReplyEnabled: e.target.checked })}
              className="h-4 w-4 accent-slate-900"
            />
            <div>
              <div className="font-semibold text-slate-900">AI-автоответчик 24/7</div>
              <div className="text-[11px] text-slate-500">Сам отвечает на входящие сообщения гостей</div>
            </div>
          </label>

          <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={ai.escalationEnabled}
              onChange={(e) => setAi({ ...ai, escalationEnabled: e.target.checked })}
              className="h-4 w-4 accent-slate-900"
            />
            <div>
              <div className="font-semibold text-slate-900">Уточнения у админа на смене</div>
              <div className="text-[11px] text-slate-500">
                Вопросы про свободные ПК/брони падают в «Чат → Уточнения AI»
              </div>
            </div>
          </label>
        </div>

        {/* Escalation Notification Bots (Telegram & MAX) */}
        <EscalationBotsCard clubId={clubId} />

        {/* DEDICATED PRICE WINDOW WITH AI PARSER */}
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/30 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                Прайс и тарифы клуба (с распознаванием через AI)
              </div>
              <p className="text-[11px] text-slate-500">
                Загрузите фото/скриншот прайса, Excel/CSV или вставьте сырой текст — нейронка сама разложит все зоны, пакеты и будни/выходные.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={priceImgInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handlePriceImageUpload(f);
                  e.target.value = "";
                }}
              />
              <input
                ref={priceFileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handlePriceFileUpload(f);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                disabled={parsingPrice}
                onClick={() => priceImgInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {parsingPrice ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageIcon className="h-3.5 w-3.5" />}
                Фото прайса
              </button>
              <button
                type="button"
                disabled={parsingPrice}
                onClick={() => priceFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Excel / CSV
              </button>
              <button
                type="button"
                disabled={parsingPrice}
                onClick={handleImportPriceFromLangame}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-50"
              >
                {parsingPrice ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Database className="h-3.5 w-3.5" />}
                Из LANGAME
              </button>
              <button
                type="button"
                disabled={parsingPrice}
                onClick={() => setShowRawPriceBox((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Upload className="h-3.5 w-3.5" />
                Из текста
              </button>
            </div>
          </div>

          {showRawPriceBox && (
            <div className="space-y-2 rounded-xl border border-indigo-200 bg-white p-3">
              <textarea
                rows={4}
                value={rawPriceInput}
                onChange={(e) => setRawPriceInput(e.target.value)}
                placeholder="Вставьте сюда любой сырой прайс (из Langame, ВК, заметок) — AI сама приведёт его в идеальный вид..."
                className="w-full rounded-lg border border-slate-200 p-2.5 text-xs outline-none focus:border-indigo-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRawPriceBox(false)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  disabled={parsingPrice || !rawPriceInput.trim()}
                  onClick={() => runPriceParser({ rawText: rawPriceInput })}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {parsingPrice ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  Структурировать через AI
                </button>
              </div>
            </div>
          )}

          {priceParseMsg && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                priceParseMsg.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              {priceParseMsg.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{priceParseMsg.text}</span>
            </div>
          )}

          <textarea
            rows={7}
            value={kb.price}
            onChange={(e) => setKb((p) => ({ ...p, price: e.target.value }))}
            placeholder="Здесь появится структурированный прайс после распознавания (или напишите вручную)..."
            className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-mono leading-relaxed text-slate-800 outline-none focus:border-indigo-500"
          />
        </div>

        {/* Structured Club KB Blocks (NO Rules/FAQ as requested) */}
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              О клубе (адрес, вход/ориентир, режим работы, телефон)
            </label>
            <textarea
              rows={4}
              value={kb.about}
              onChange={(e) => setKb((p) => ({ ...p, about: e.target.value }))}
              placeholder="Адрес, этаж/вход, режим работы (напр. 24/7), телефон, парковка..."
              className="w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Зоны, ПК и железо (подтягивается из Оборудования DashAdmin)
            </label>
            <textarea
              rows={4}
              value={kb.zones}
              onChange={(e) => setKb((p) => ({ ...p, zones: e.target.value }))}
              placeholder="Количество мест по зонам, видеокарты, мониторы (Гц), периферия, консоли PS5..."
              className="w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-slate-900"
            />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Турниры и доп. предложения (турниры подтягиваются из DashAdmin)
            </label>
            <textarea
              rows={3}
              value={kb.extra}
              onChange={(e) => setKb((p) => ({ ...p, extra: e.target.value }))}
              placeholder="Ближайшие турниры, бар/напитки, доп. услуги..."
              className="w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-slate-900"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              По каким темам AI должна уточнять у админа на смене
            </label>
            <textarea
              rows={3}
              value={ai.escalationTopics}
              onChange={(e) => setAi({ ...ai, escalationTopics: e.target.value })}
              className="w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-slate-900"
            />
          </div>
        </div>
      </div>

      {/* Slang Dictionary & Local Nuances (protected from LANGAME auto-sync) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-violet-600" />
              Словарь сленга, зон и нюансов клуба
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Объясните ИИ, как гости называют ваши зоны, ПК и тарифы (например: <b>VIP TV 3 → випка, 3 випка, плойка</b>). Этот блок не затирается автосинком LANGAME.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGenerateSlang}
              disabled={generatingSlang}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50"
            >
              {generatingSlang ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Подобрать сленг через ИИ
            </button>
            <button
              type="button"
              onClick={() =>
                setSlangCfg((prev) => ({
                  ...prev,
                  mappings: [...prev.mappings, { target: "", synonyms: "", note: "" }],
                }))
              }
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Добавить зону
            </button>
          </div>
        </div>

        {slangNotice && (
          <div className="rounded-xl border border-violet-200 bg-violet-50/70 px-3 py-2 text-xs text-violet-800">
            {slangNotice}
          </div>
        )}

        <datalist id={`club-zones-list-${clubId}`}>
          {knownZones.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>

        {/* Zone / Object Slang Table */}
        <div className="space-y-2">
          {slangCfg.mappings.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-center text-xs text-slate-500">
              Словарь пока пуст — нажмите <b>«Подобрать сленг через ИИ»</b> или <b>«Добавить зону»</b>, чтобы указать синонимы (например, <i>VIP TV 3 → випка, 3 випка, плойка</i>).
            </div>
          ) : (
            <div className="space-y-2">
              <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-1 text-[11px] font-semibold text-slate-500">
                <div className="col-span-3">Зона / ПК / Тариф</div>
                <div className="col-span-5">Как называют гости (через запятую)</div>
                <div className="col-span-4">Нюанс для ИИ (необязательно)</div>
              </div>
              {slangCfg.mappings.map((row, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    list={`club-zones-list-${clubId}`}
                    value={row.target}
                    onChange={(e) =>
                      setSlangCfg((prev) => ({
                        ...prev,
                        mappings: prev.mappings.map((m, i) =>
                          i === idx ? { ...m, target: e.target.value } : m
                        ),
                      }))
                    }
                    placeholder="Напр.: VIP TV 3"
                    className="sm:col-span-3 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium outline-none focus:border-slate-900"
                  />
                  <input
                    value={row.synonyms}
                    onChange={(e) =>
                      setSlangCfg((prev) => ({
                        ...prev,
                        mappings: prev.mappings.map((m, i) =>
                          i === idx ? { ...m, synonyms: e.target.value } : m
                        ),
                      }))
                    }
                    placeholder="випка, 3 випка, плойка вип, большая приставка"
                    className="sm:col-span-5 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-slate-900"
                  />
                  <div className="sm:col-span-4 flex items-center gap-1.5">
                    <input
                      value={row.note}
                      onChange={(e) =>
                        setSlangCfg((prev) => ({
                          ...prev,
                          mappings: prev.mappings.map((m, i) =>
                            i === idx ? { ...m, note: e.target.value } : m
                          ),
                        }))
                      }
                      placeholder="ТВ 75&quot;, до 6 чел., PS5"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-slate-900"
                    />
                    <button
                      type="button"
                      title="Удалить строку"
                      onClick={() =>
                        setSlangCfg((prev) => ({
                          ...prev,
                          mappings: prev.mappings.filter((_, i) => i !== idx),
                        }))
                      }
                      className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Local Rules & Nuances */}
        <div className="border-t border-slate-100 pt-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-slate-800">
              Локальные правила и частые нюансы клуба
            </div>
            <button
              type="button"
              onClick={() =>
                setSlangCfg((prev) => ({ ...prev, rules: [...prev.rules, ""] }))
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3 w-3" />
              Добавить нюанс
            </button>
          </div>
          {slangCfg.rules.length > 0 && (
            <div className="space-y-1.5">
              {slangCfg.rules.map((rule, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <input
                    value={rule}
                    onChange={(e) =>
                      setSlangCfg((prev) => ({
                        ...prev,
                        rules: prev.rules.map((r, i) => (i === idx ? e.target.value : r)),
                      }))
                    }
                    placeholder="Напр.: Если гость говорит «3-я комната» — это BootCamp Ultra (ПК 29–33), а не VIP TV 3"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-slate-900"
                  />
                  <button
                    type="button"
                    title="Удалить правило"
                    onClick={() =>
                      setSlangCfg((prev) => ({
                        ...prev,
                        rules: prev.rules.filter((_, i) => i !== idx),
                      }))
                    }
                    className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mini-Sandbox: Test Bot right here */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Проверка ответов AI (Песочница)</h4>
            <p className="text-[11px] text-slate-500">
              Сначала нажмите «Сохранить AI», затем проверьте, как бот отвечает гостям по прайсу и зонам
            </p>
          </div>
          {sandboxMsgs.length > 0 && (
            <button
              type="button"
              onClick={() => setSandboxMsgs([])}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3 w-3" /> Очистить
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            "Сколько стоит ночь в VIP?",
            "Какие компы и зоны у вас есть?",
            "Есть свободный буткемп сегодня в 20:00?",
          ].map((q) => (
            <button
              key={q}
              type="button"
              disabled={sandboxLoading}
              onClick={() => sendSandboxQuestion(q)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              {q}
            </button>
          ))}
        </div>

        {sandboxMsgs.length > 0 && (
          <div className="max-h-60 overflow-y-auto space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-3">
            {sandboxMsgs.map((m, idx) => (
              <div
                key={idx}
                className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}
              >
                <div
                  className={cn(
                    "max-w-[80%] rounded-xl px-3 py-2 text-xs whitespace-pre-wrap",
                    m.role === "user"
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-200 text-slate-800"
                  )}
                >
                  {m.content}
                </div>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendSandboxQuestion(sandboxInput);
          }}
          className="flex gap-2"
        >
          <input
            value={sandboxInput}
            onChange={(e) => setSandboxInput(e.target.value)}
            placeholder="Напишите тестовый вопрос от имени гостя..."
            className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-slate-900"
          />
          <button
            type="submit"
            disabled={sandboxLoading || !sandboxInput.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {sandboxLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Спросить
          </button>
        </form>
      </div>
    </div>
  );
}
