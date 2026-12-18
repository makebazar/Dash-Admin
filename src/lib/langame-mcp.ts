import { query } from "@/db";
import { dashChatFetch } from "@/lib/dashchat";
import {
  ensureMarketingSnapshotsTable,
  getClubLangameSettings,
  type LangameMarketingSettings,
} from "@/lib/marketing-db";
import {
  buildClubAnalytics,
  normalizePhone,
  parseDate,
  type WorkstationInfo,
} from "@/app/clubs/[clubId]/marketing/_components/segmentation";

const KB_START_MARKER = "--- [LANGAME AUTO-SYNC START] ---";
const KB_END_MARKER = "--- [LANGAME AUTO-SYNC END] ---";

// Cache discovered route -> MCP tool name per server URL (15 min TTL)
const toolMapCache = new Map<string, { fetchedAt: number; map: Map<string, string> }>();

// Short 60s cache for live on-demand bookings per club (protects LANGAME MCP rate limit)
interface CachedLiveBookings {
  fetchedAt: number;
  byPhoneActive: Map<string, { pc: string; dateStart: string; dateStop: string; status: string }>;
  byPhoneNoShow: Map<string, number>;
  upcomingSlots: Array<{ pc: string; devicesCount: number; dateStart: string; dateStop: string; status: string }>;
}
const liveBookingsCache = new Map<number, CachedLiveBookings>();
const LIVE_BOOKINGS_TTL_MS = 60_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function validateLangameMcpUrl(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) {
    throw new Error("Укажите URL MCP-сервера LANGAME");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Некорректный формат URL MCP-сервера");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("MCP URL должен начинаться с https://");
  }
  return parsed.toString();
}

export class LangameMcpClient {
  private url: string;
  private token: string;
  private reqId = 1;

  constructor(mcpUrl: string, bearerToken: string) {
    this.url = validateLangameMcpUrl(mcpUrl);
    this.token = String(bearerToken || "").trim();
    if (!this.token) {
      throw new Error("Укажите Bearer-токен LANGAME MCP");
    }
  }

  private get headers(): Record<string, string> {
    const auth = this.token.toLowerCase().startsWith("bearer ")
      ? this.token
      : `Bearer ${this.token}`;
    return {
      Authorization: auth,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
  }

  private async rpc(method: string, params: Record<string, any> = {}, attempt = 1): Promise<any> {
    const res = await fetch(this.url, {
      method: "POST",
      headers: this.headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: this.reqId++,
        method,
        params,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });

    if ((res.status === 429 || res.status === 503) && attempt <= 4) {
      await sleep(5500);
      return this.rpc(method, params, attempt + 1);
    }

    if (!res.ok) {
      throw new Error(`LANGAME MCP HTTP ${res.status}`);
    }

    const json = await res.json();
    if (json?.error) {
      const msg = String(json.error.message || "MCP RPC error");
      if (/server is busy|retry after/i.test(msg) && attempt <= 4) {
        const secMatch = msg.match(/(\d+)\s*sec/i);
        const waitMs = secMatch ? (Number(secMatch[1]) + 1) * 1000 : 5500;
        await sleep(waitMs);
        return this.rpc(method, params, attempt + 1);
      }
      throw new Error(msg);
    }

    return json.result;
  }

  async discoverTools(forceRefresh = false): Promise<Map<string, string>> {
    const cached = toolMapCache.get(this.url);
    if (!forceRefresh && cached && Date.now() - cached.fetchedAt < 15 * 60_000) {
      return cached.map;
    }

    const map = new Map<string, string>();
    let cursor: string | undefined = undefined;
    let pages = 0;

    while (pages < 20) {
      pages++;
      const res = await this.rpc("tools/list", cursor ? { cursor } : {});
      const tools: Array<{ name: string; description?: string }> = res?.tools || [];
      for (const t of tools) {
        if (!t?.name || !t?.description) continue;
        const m = t.description.match(/\[(GET|POST|PUT|PATCH|DELETE)\s+([^\]]+)\]/);
        if (m) {
          map.set(`${m[1]} ${m[2].trim()}`, t.name);
        }
      }
      cursor = res?.nextCursor;
      if (!cursor) break;
    }

    toolMapCache.set(this.url, { fetchedAt: Date.now(), map });
    return map;
  }

  async callRoute(routeKey: string, args: Record<string, any> = {}): Promise<any> {
    const map = await this.discoverTools();
    const toolName = map.get(routeKey);
    if (!toolName) {
      return null;
    }

    const res = await this.rpc("tools/call", { name: toolName, arguments: args });
    if (res?.isError) {
      const errText = res?.content?.[0]?.text || "Tool call failed";
      throw new Error(`${routeKey}: ${errText}`);
    }

    const text = res?.content?.[0]?.text;
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  async testConnection(): Promise<{
    clubs: Array<{ id: number; name: string; is_active?: boolean }>;
    toolsCount: number;
  }> {
    const map = await this.discoverTools(true);
    const active = await this.callRoute("GET /clubs/active", {});
    const clubs = Array.isArray(active?.items)
      ? active.items.map((c: any) => ({
          id: Number(c.id),
          name: String(c.name || `Клуб #${c.id}`),
          is_active: Boolean(c.is_active),
        }))
      : [];
    return { clubs, toolsCount: map.size };
  }
}

function formatYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatRuDateTime(d: Date): string {
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${dd}.${mm}.${yyyy} ${hh}:${mi}`;
}

export function mergeLangameAutoSyncBlock(existingKb: string, autoBlock: string): string {
  const wrapped = `${KB_START_MARKER}\n${autoBlock.trim()}\n${KB_END_MARKER}`;
  const current = String(existingKb || "");
  const startIdx = current.indexOf(KB_START_MARKER);
  const endIdx = current.indexOf(KB_END_MARKER);

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = current.slice(0, startIdx).trimEnd();
    const after = current.slice(endIdx + KB_END_MARKER.length).trimStart();
    return [before, wrapped, after].filter(Boolean).join("\n\n");
  }

  return current.trim() ? `${current.trim()}\n\n${wrapped}` : wrapped;
}

function parseLangameDevices(raw: any): WorkstationInfo[] {
  const items: any[] = Array.isArray(raw?.items)
    ? raw.items
    : Array.isArray(raw?.data)
      ? raw.data
      : Array.isArray(raw)
        ? raw
        : [];
  const out: WorkstationInfo[] = [];
  for (const item of items) {
    const name = String(
      item?.name || item?.pc_name || item?.device_name || item?.title || ""
    ).trim();
    const zone = String(
      item?.zone_name || item?.zone?.name || item?.group_name || item?.pc_type_name || item?.zone || ""
    ).trim();
    if (name && zone) {
      out.push({ name, zone });
    }
  }
  return out;
}

export interface LangameSyncResult {
  ok: boolean;
  snapshotId?: string;
  snapshotName?: string;
  guestsSynced: number;
  packagesSynced: number;
  bookingsSynced: number;
  activeBookingsCount: number;
  blacklistAdded: number;
  aiKnowledgeUpdated: boolean;
  warnings: string[];
  durationMs: number;
}

export async function syncClubFromLangame(
  clubId: string | number,
  opts?: { force?: boolean; trigger?: "manual" | "cron" }
): Promise<LangameSyncResult> {
  const startedAt = Date.now();
  const clubIdNum = Number(clubId);
  await ensureMarketingSnapshotsTable();

  const settings: LangameMarketingSettings = await getClubLangameSettings(clubIdNum);
  if (!settings.mcpUrl || !settings.bearerToken) {
    throw new Error("Не настроены MCP URL или Bearer-токен LANGAME");
  }

  // Prevent overlapping syncs for the same club (stale lock expires after 15 min)
  if (!opts?.force && settings.lastSyncStatus === "running" && settings.lastSyncAt) {
    const ageMs = Date.now() - new Date(settings.lastSyncAt).getTime();
    if (ageMs < 15 * 60_000) {
      throw new Error("Синхронизация уже выполняется, подождите завершения");
    }
  }

  await query(
    `UPDATE marketing_langame_settings
     SET last_sync_status = 'running', last_sync_error = NULL, updated_at = NOW()
     WHERE club_id = $1`,
    [clubIdNum]
  );

  const warnings: string[] = [];
  let guestsSynced = 0;
  let packagesSynced = 0;
  let bookingsSynced = 0;
  let activeBookingsCount = 0;
  let blacklistAdded = 0;
  let aiKnowledgeUpdated = false;
  let snapshotId: string | undefined;
  let snapshotName: string | undefined;

  try {
    const client = new LangameMcpClient(settings.mcpUrl, settings.bearerToken);
    const lgClubId = settings.langameClubId || 1;
    const now = new Date();
    const periodStartDate = new Date(now.getTime() - settings.lookbackDays * 86_400_000);
    const dateFromStr = formatYmd(periodStartDate);
    const dateToStr = formatYmd(now);

    // 1. Load local workstations + LANGAME devices for accurate PC -> Zone mapping
    const wsRes = await query(
      `SELECT name, zone FROM workstations WHERE club_id = $1`,
      [clubIdNum]
    ).catch(() => ({ rows: [] }));
    const workstations: WorkstationInfo[] = (wsRes.rows || []).map((w: any) => ({
      name: String(w.name || ""),
      zone: w.zone ? String(w.zone) : null,
    }));

    try {
      const lgDevicesRaw = await client.callRoute(
        "GET /clients/all_clubs_pc/clubs/{club}/devices",
        { path: { club: String(lgClubId) } }
      );
      const lgDevices = parseLangameDevices(lgDevicesRaw);
      const existingNames = new Set(workstations.map((w) => w.name.toLowerCase()));
      for (const d of lgDevices) {
        if (!existingNames.has(d.name.toLowerCase())) {
          workstations.push(d);
        }
      }
    } catch (e: any) {
      warnings.push(`Устройства LANGAME: ${e?.message || "не удалось загрузить"}`);
    }

    // 2. Fetch recent bookings (needed for both snapshot profiles and AI KB)
    type BookingInfo = {
      pc: string;
      zone?: string;
      dateStart: string;
      dateStop: string;
      status: string;
    };
    const activeBookingByPhone = new Map<string, BookingInfo>();
    const lastBookingStatusByPhone = new Map<string, string>();
    const noShowCountByPhone = new Map<string, number>();
    const upcomingSlotsForAi: Array<{ pc: string; dateStart: string; dateStop: string; devicesCount: number }> = [];

    if (settings.syncBookings) {
      try {
        const bRes = await client.callRoute("GET /booking/analytics/list", {
          query: { page: 1, onpage: 150 },
        });
        const items: any[] = Array.isArray(bRes?.items) ? bRes.items : [];
        bookingsSynced = items.length;
        const tomorrowEnd = new Date(now.getTime() + 36 * 3600_000);

        for (const b of items) {
          const phone = normalizePhone(b?.phone);
          const status = String(b?.status || "").toLowerCase();
          const statusName = String(b?.status_name || status);
          const dStart = parseDate(b?.date_start);
          const dStop = parseDate(b?.date_stop);
          const pcName = String(b?.pc_name || "").trim();

          const isCancelledOrNoShow =
            status.includes("cancel") ||
            status.includes("no_show") ||
            statusName.toLowerCase().includes("отмен") ||
            statusName.toLowerCase().includes("не приш");

          if (phone.length === 10) {
            if (!lastBookingStatusByPhone.has(phone)) {
              lastBookingStatusByPhone.set(phone, isCancelledOrNoShow ? "no_show" : status || statusName);
            }
            if (isCancelledOrNoShow) {
              noShowCountByPhone.set(phone, (noShowCountByPhone.get(phone) || 0) + 1);
            }
            // Active or upcoming booking
            if (!isCancelledOrNoShow && dStop && dStop.getTime() > now.getTime()) {
              if (!activeBookingByPhone.has(phone)) {
                activeBookingByPhone.set(phone, {
                  pc: pcName,
                  dateStart: String(b?.date_start || ""),
                  dateStop: String(b?.date_stop || ""),
                  status: statusName,
                });
              }
            }
          }

          // Collect PII-free occupied slots for next 36h for AI Knowledge Base
          if (!isCancelledOrNoShow && dStart && dStop && dStop > now && dStart < tomorrowEnd) {
            upcomingSlotsForAi.push({
              pc: pcName || "ПК",
              dateStart: String(b?.date_start || ""),
              dateStop: String(b?.date_stop || ""),
              devicesCount: Number(b?.devices_count || 1),
            });
          }
        }
        activeBookingsCount = activeBookingByPhone.size;
      } catch (e: any) {
        warnings.push(`Брони: ${e?.message || "не удалось загрузить"}`);
      }
    }

    // 3. Sync guests + tariff purchases -> buildClubAnalytics -> save marketing_snapshots
    if (settings.syncGuests) {
      const guestRows: Record<string, unknown>[] = [];
      const packageRows: Record<string, unknown>[] = [];
      const summaryAgg = new Map<
        string,
        {
          visits: number;
          playedMinutes: number;
          spentSessions: number;
          bonusSpent: number;
          lastVisit: Date | null;
        }
      >();

      // ponytail: capped at 25 pages (5,000 most recently visited guests) and 30 pages (15,000 tariff purchases)
      // to stay within serverless route limits and LANGAME MCP rate limit; upgrade to incremental cursor sync if club exceeds this.
      const guestCutoff = new Date(now.getTime() - (settings.lookbackDays + 60) * 86_400_000);
      const MAX_GUEST_PAGES = 25;
      for (let page = 1; page <= MAX_GUEST_PAGES; page++) {
        const res = await client.callRoute("GET /guests/search/list", {
          query: {
            page,
            onpage: 200,
            order_by: "last_visit",
            order_dir: "desc",
          },
        });
        const items: any[] = Array.isArray(res?.items) ? res.items : [];
        if (items.length === 0) break;

        let oldestOnPage: Date | null = null;
        for (const g of items) {
          const lv = parseDate(g?.last_visit);
          if (lv && (!oldestOnPage || lv < oldestOnPage)) oldestOnPage = lv;
          guestRows.push({
            "ФИО": g?.fio || "Гость",
            "Телефон": g?.phone || "",
            "Почта": g?.email || "",
            "Баланс": g?.balance ?? 0,
            "Бонусный баланс": g?.bonus_balance ?? 0,
            "Последний визит": g?.last_visit || "",
            "Дата регистрации": g?.registered_at || "",
            "Возраст": g?.age ?? "",
            "Пол": g?.gender || "",
            "Группа": g?.guest_group || g?.guest_hand_group || "Стандарт",
          });
        }

        const lastPage = Number(res?.pagination?.last_page || page);
        if (page >= lastPage) break;
        if (oldestOnPage && oldestOnPage < guestCutoff) break;
      }
      guestsSynced = guestRows.length;

      // Tariff & package purchases for lookbackDays
      const PAGE_LEN = 500;
      const MAX_PURCHASE_PAGES = 30;
      for (let p = 0; p < MAX_PURCHASE_PAGES; p++) {
        const start = p * PAGE_LEN;
        const res = await client.callRoute("GET /management/reports/tariff_purchases", {
          query: {
            club_id: lgClubId,
            date_from: dateFromStr,
            date_to: dateToStr,
            length: PAGE_LEN,
            start,
            export: false,
          },
        });
        const rows: any[] = Array.isArray(res?.data) ? res.data : [];
        if (rows.length === 0) break;

        for (const r of rows) {
          const phone = normalizePhone(r?.phone);
          const rub = Number(r?.balance || 0);
          const bonus = Number(r?.bonus_balance || 0);
          const dStart = parseDate(r?.date_start_session);
          const dStop = parseDate(r?.date_stop_session);
          const dPurch = parseDate(r?.date_purchase) || dStart;

          packageRows.push({
            "Название тарифа": r?.name || "Базовый тариф",
            "Тип тарифа": r?.type_name || r?.type || "Пакет",
            "Номер телефона гостя": r?.phone || "",
            "ПК": r?.device_name || "",
            "Списано рублей": rub,
            "Списано бонусов": bonus,
            "Дата покупки тарифа": r?.date_purchase || r?.date_start_session || "",
          });

          if (phone.length === 10) {
            const agg = summaryAgg.get(phone) || {
              visits: 0,
              playedMinutes: 0,
              spentSessions: 0,
              bonusSpent: 0,
              lastVisit: null,
            };
            agg.visits += 1;
            agg.spentSessions += rub;
            agg.bonusSpent += bonus;
            if (dStart && dStop && dStop > dStart) {
              const mins = Math.min(24 * 60, Math.round((dStop.getTime() - dStart.getTime()) / 60_000));
              if (mins > 0) agg.playedMinutes += mins;
            }
            if (dPurch && (!agg.lastVisit || dPurch > agg.lastVisit)) {
              agg.lastVisit = dPurch;
            }
            summaryAgg.set(phone, agg);
          }
        }

        const total = Number(res?.recordsFiltered ?? res?.recordsTotal ?? 0);
        if (rows.length < PAGE_LEN || (total > 0 && start + rows.length >= total)) break;
      }
      packagesSynced = packageRows.length;

      // Convert aggregated sessions into summaryRows compatible with buildClubAnalytics
      const summaryRows: Record<string, unknown>[] = [];
      for (const [phone, agg] of summaryAgg.entries()) {
        summaryRows.push({
          "Телефон": phone,
          "Пополнение через админку": agg.spentSessions,
          "Пополнение через ЛК": 0,
          "Пополнение через моб. приложение": 0,
          "Пополнение через бонусную кассу": 0,
          "Сумма списаний через бонусную кассу": agg.bonusSpent,
          "Сумма списаний от сессий": agg.spentSessions,
          "Сумма списаний через магазин": 0,
          "Посещения": agg.visits,
          "Отсиженные минуты": agg.playedMinutes,
          "Дата последнего посещения": agg.lastVisit ? formatRuDateTime(agg.lastVisit) : "",
        });
      }

      const analytics = buildClubAnalytics(
        guestRows,
        [],
        summaryRows,
        packageRows,
        workstations
      );

      // Enrich profiles with live LANGAME bookings
      for (const profile of analytics.profiles) {
        const p10 = normalizePhone(profile.phone);
        if (p10.length !== 10) continue;
        const activeB = activeBookingByPhone.get(p10);
        if (activeB) {
          profile.activeBooking = activeB;
        }
        const lastBStatus = lastBookingStatusByPhone.get(p10);
        if (lastBStatus) {
          profile.lastBookingStatus = lastBStatus;
        }
        const ns = noShowCountByPhone.get(p10);
        if (ns && ns > 0) {
          profile.noShowCount = ns;
        }
      }

      snapshotName = `LANGAME Автосинк (${formatRuDateTime(now)})`;
      const summaryMetrics = {
        totalRevenueInLog: analytics.totalRevenueInLog,
        totalGuests: analytics.totalGuests,
        totalHoursPlayed: analytics.totalHoursPlayed,
        avgHourlyYield: analytics.avgHourlyYield,
        totalVisits: analytics.totalVisits,
        activeCount: analytics.activeCount,
        churnedCount: analytics.churnedCount,
        totalPackageRub: analytics.totalPackageRub,
        source: "langame_mcp",
        activeBookingsCount,
      };

      const insertRes = await query(
        `INSERT INTO marketing_snapshots (
           club_id, name, period_start, period_end, file_names,
           summary_metrics, guests_data, pc_data
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          clubIdNum,
          snapshotName,
          dateFromStr,
          dateToStr,
          ["langame:guests", "langame:tariff_purchases", "langame:bookings"],
          JSON.stringify(summaryMetrics),
          JSON.stringify(analytics.profiles),
          JSON.stringify(analytics.clubPcStats || []),
        ]
      );
      snapshotId = insertRes.rows[0]?.id;
    }

    // 4. Sync Blacklist -> marketing_excluded_phones (additive, never deletes manual entries)
    if (settings.syncBlacklist) {
      try {
        const blRes = await client.callRoute("GET /black_list_phone/list", {
          query: { page: 1, onpage: 200 },
        });
        const blItems: any[] = Array.isArray(blRes?.items)
          ? blRes.items
          : Array.isArray(blRes?.data)
            ? blRes.data
            : [];
        for (const item of blItems) {
          const phone = normalizePhone(item?.phone || item?.number || item);
          if (phone.length !== 10) continue;
          const comment = String(item?.comment || item?.reason || "LANGAME ЧС").slice(0, 250);
          const ins = await query(
            `INSERT INTO marketing_excluded_phones (club_id, phone, comment)
             VALUES ($1, $2, $3)
             ON CONFLICT (club_id, phone) DO NOTHING
             RETURNING phone`,
            [clubIdNum, phone, comment]
          );
          if (ins.rows.length > 0) blacklistAdded++;
        }
      } catch (e: any) {
        warnings.push(`Чёрный список: ${e?.message || "не удалось загрузить"}`);
      }
    }

    // 5. Sync Price list, Bar/Shop, Combos, Games, Upcoming bookings -> DashChat AI Knowledge Base
    if (settings.syncAiKnowledge) {
      try {
        const kbSections: string[] = [];
        kbSections.push(`Актуальные данные из LANGAME (обновлено ${formatRuDateTime(now)}):`);

        // 5a. Club info
        try {
          const infoRes = await client.callRoute("GET /clubs/{club}/info", {
            path: { club: String(lgClubId) },
          });
          const info = infoRes?.data || infoRes?.item || infoRes;
          if (info && typeof info === "object") {
            const clubBits = [
              info.name ? `Клуб: ${info.name}` : "",
              info.address ? `Адрес: ${info.address}` : "",
              info.phone ? `Телефон: ${info.phone}` : "",
              info.work_time ? `Режим работы: ${info.work_time}` : "",
            ].filter(Boolean);
            if (clubBits.length > 0) {
              kbSections.push(`## О клубе\n${clubBits.join("\n")}`);
            }
          }
        } catch {
          // optional
        }

        // 5b. Tariffs & Packages price list
        try {
          const tRes = await client.callRoute("GET /tariffs/type-groups/list", {
            query: { page: 1, onpage: 50 },
          });
          const tariffs: any[] = (Array.isArray(tRes?.items) ? tRes.items : []).filter(
            (t: any) => !t?.is_deleted
          );
          if (tariffs.length > 0) {
            const lines: string[] = [];
            for (const t of tariffs.slice(0, 25)) {
              const parts = [t.name];
              if (t.duration && Number(t.duration) > 0) {
                const hrs = Math.round((Number(t.duration) / 60) * 10) / 10;
                parts.push(`${hrs} ч`);
              }
              if (t.stop_time) parts.push(`до ${t.stop_time}`);
              if (t.min_price !== undefined && t.min_price !== null) {
                parts.push(`от ${t.min_price} ₽`);
              }
              if (t.use_bonuses) parts.push("можно бонусами");
              lines.push(`- ${parts.join(" | ")}`);
            }
            kbSections.push(`## Тарифы и пакеты\n${lines.join("\n")}`);
          }
        } catch (e: any) {
          warnings.push(`Тарифы: ${e?.message || "не удалось загрузить"}`);
        }

        // 5c. Bar / Shop products
        try {
          const pRes = await client.callRoute("GET /products/configuration/club/{club}", {
            path: { club: String(lgClubId) },
          });
          const products: any[] = (Array.isArray(pRes?.items) ? pRes.items : []).filter(
            (p: any) => p?.active !== false && Number(p?.price_sale || 0) > 0
          );
          if (products.length > 0) {
            const inStock = products.filter((p: any) => Number(p?.remaining_stock ?? 1) > 0);
            const listToUse = inStock.length > 0 ? inStock : products;
            const lines = listToUse
              .slice(0, 80)
              .map((p: any) => `- ${p.product_name}: ${Math.round(Number(p.price_sale))} ₽`);
            kbSections.push(`## Бар и магазин\n${lines.join("\n")}`);
          }
        } catch (e: any) {
          warnings.push(`Товары бара: ${e?.message || "не удалось загрузить"}`);
        }

        // 5d. Combos
        try {
          const cRes = await client.callRoute("GET /products/combo/club/{club}", {
            path: { club: String(lgClubId) },
            query: { start: "0", length: "30" },
          });
          const combos: any[] = Array.isArray(cRes?.items)
            ? cRes.items
            : Array.isArray(cRes?.data)
              ? cRes.data
              : [];
          if (combos.length > 0) {
            const lines = combos
              .filter((c: any) => c?.active !== false && c?.name)
              .slice(0, 20)
              .map((c: any) => {
                const price = c?.price || c?.price_sale;
                return `- ${c.name}${price ? `: ${Math.round(Number(price))} ₽` : ""}`;
              });
            if (lines.length > 0) {
              kbSections.push(`## Комбо-наборы\n${lines.join("\n")}`);
            }
          }
        } catch {
          // optional
        }

        // 5e. Installed games catalog
        try {
          const gRes = await client.callRoute("GET /games/list", {});
          const games: any[] = Array.isArray(gRes?.items)
            ? gRes.items
            : Array.isArray(gRes?.data)
              ? gRes.data
              : Array.isArray(gRes)
                ? gRes
                : [];
          const gameNames = games
            .map((g: any) => String(g?.name || g?.title || "").trim())
            .filter(Boolean)
            .slice(0, 80);
          if (gameNames.length > 0) {
            kbSections.push(`## Установленные игры\n${gameNames.join(", ")}`);
          }
        } catch {
          // optional
        }

        // 5f. Upcoming bookings (PII-free)
        if (upcomingSlotsForAi.length > 0) {
          const lines = upcomingSlotsForAi
            .slice(0, 30)
            .map(
              (s) =>
                `- ${s.pc}${s.devicesCount > 1 ? ` (${s.devicesCount} мест)` : ""}: ${s.dateStart} – ${s.dateStop}`
            );
          kbSections.push(
            `## Ближайшие занятые брони (на ближайшие 36ч, без данных гостей)\n${lines.join("\n")}`
          );
        }

        if (kbSections.length > 1) {
          const currentAi = await dashChatFetch(clubIdNum, "/api/ai/settings", { method: "GET" });
          const existingKb = String(currentAi?.knowledgeBase || "");
          const mergedKb = mergeLangameAutoSyncBlock(existingKb, kbSections.join("\n\n"));
          await dashChatFetch(clubIdNum, "/api/ai/settings", {
            method: "PUT",
            body: { ...currentAi, knowledgeBase: mergedKb },
          });
          aiKnowledgeUpdated = true;
        }
      } catch (e: any) {
        warnings.push(`База знаний ИИ: ${e?.message || "не удалось обновить"}`);
      }
    }

    const durationMs = Date.now() - startedAt;
    const summary: LangameSyncResult = {
      ok: true,
      snapshotId,
      snapshotName,
      guestsSynced,
      packagesSynced,
      bookingsSynced,
      activeBookingsCount,
      blacklistAdded,
      aiKnowledgeUpdated,
      warnings,
      durationMs,
    };

    await query(
      `UPDATE marketing_langame_settings
       SET last_sync_at = NOW(),
           last_sync_status = 'ok',
           last_sync_summary = $2,
           last_sync_error = NULL,
           updated_at = NOW()
       WHERE club_id = $1`,
      [clubIdNum, JSON.stringify(summary)]
    );

    return summary;
  } catch (err: any) {
    const errMsg = String(err?.message || "Ошибка синхронизации LANGAME");
    await query(
      `UPDATE marketing_langame_settings
       SET last_sync_status = 'error',
           last_sync_error = $2,
           updated_at = NOW()
       WHERE club_id = $1`,
      [clubIdNum, errMsg.slice(0, 1000)]
    );
    throw err;
  }
}

export interface LiveBookingsResponse {
  configured: boolean;
  fetchedAt: string;
  cached: boolean;
  guestBooking: { pc: string; dateStart: string; dateStop: string; status: string } | null;
  guestNoShowCount: number;
  upcomingBookings: Array<{
    pc: string;
    devicesCount: number;
    dateStart: string;
    dateStop: string;
    status: string;
  }>;
  formattedContext: string;
}

/**
 * Fetches live bookings on demand from LANGAME MCP (1 fast call, 60s per-club cache).
 * Used by Guest Chat sidebar and DashChat AI agent right when a guest asks about bookings.
 */
export async function fetchLiveBookingsForClub(
  clubId: string | number,
  rawPhone?: string | null,
  forceRefresh = false
): Promise<LiveBookingsResponse> {
  const clubIdNum = Number(clubId);
  const phone10 = normalizePhone(rawPhone || "");

  const settings = await getClubLangameSettings(clubIdNum);
  if (!settings.mcpUrl || !settings.bearerToken || !settings.syncBookings) {
    return {
      configured: false,
      fetchedAt: new Date().toISOString(),
      cached: false,
      guestBooking: null,
      guestNoShowCount: 0,
      upcomingBookings: [],
      formattedContext: "",
    };
  }

  let entry = liveBookingsCache.get(clubIdNum);
  let wasCached = false;

  if (!forceRefresh && entry && Date.now() - entry.fetchedAt < LIVE_BOOKINGS_TTL_MS) {
    wasCached = true;
  } else {
    const client = new LangameMcpClient(settings.mcpUrl, settings.bearerToken);
    const bRes = await client.callRoute("GET /booking/analytics/list", {
      query: { page: 1, onpage: 100 },
    });
    const items: any[] = Array.isArray(bRes?.items) ? bRes.items : [];
    const now = new Date();
    const horizon = new Date(now.getTime() + 36 * 3600_000);

    const byPhoneActive = new Map<string, { pc: string; dateStart: string; dateStop: string; status: string }>();
    const byPhoneNoShow = new Map<string, number>();
    const upcomingSlots: CachedLiveBookings["upcomingSlots"] = [];

    for (const b of items) {
      const p10 = normalizePhone(b?.phone);
      const status = String(b?.status || "").toLowerCase();
      const statusName = String(b?.status_name || status);
      const dStart = parseDate(b?.date_start);
      const dStop = parseDate(b?.date_stop);
      const pcName = String(b?.pc_name || "").trim() || "ПК";

      const isCancelledOrNoShow =
        status.includes("cancel") ||
        status.includes("no_show") ||
        statusName.toLowerCase().includes("отмен") ||
        statusName.toLowerCase().includes("не приш");

      if (p10.length === 10) {
        if (isCancelledOrNoShow) {
          byPhoneNoShow.set(p10, (byPhoneNoShow.get(p10) || 0) + 1);
        } else if (dStop && dStop.getTime() > now.getTime() && !byPhoneActive.has(p10)) {
          byPhoneActive.set(p10, {
            pc: pcName,
            dateStart: String(b?.date_start || ""),
            dateStop: String(b?.date_stop || ""),
            status: statusName,
          });
        }
      }

      if (!isCancelledOrNoShow && dStart && dStop && dStop > now && dStart < horizon) {
        upcomingSlots.push({
          pc: pcName,
          devicesCount: Number(b?.devices_count || 1),
          dateStart: String(b?.date_start || ""),
          dateStop: String(b?.date_stop || ""),
          status: statusName,
        });
      }
    }

    entry = {
      fetchedAt: Date.now(),
      byPhoneActive,
      byPhoneNoShow,
      upcomingSlots,
    };
    liveBookingsCache.set(clubIdNum, entry);
  }

  const guestBooking = phone10.length === 10 ? entry.byPhoneActive.get(phone10) || null : null;
  const guestNoShowCount = phone10.length === 10 ? entry.byPhoneNoShow.get(phone10) || 0 : 0;

  const lines: string[] = [];
  if (guestBooking) {
    lines.push(
      `АКТИВНАЯ БРОНЬ ЭТОГО ГОСТЯ СЕЙЧАС: ${guestBooking.pc}, ${guestBooking.dateStart} – ${guestBooking.dateStop} (статус: ${guestBooking.status}).`
    );
  } else if (phone10.length === 10) {
    lines.push(`У этого гостя сейчас нет активных/предстоящих броней в системе.`);
  }

  if (entry.upcomingSlots.length > 0) {
    const slotLines = entry.upcomingSlots
      .slice(0, 25)
      .map(
        (s) =>
          `- ${s.pc}${s.devicesCount > 1 ? ` (${s.devicesCount} мест)` : ""}: ${s.dateStart} – ${s.dateStop}`
      );
    lines.push(
      `ЗАНЯТЫЕ БРОНИ В КЛУБЕ НА БЛИЖАЙШИЕ 36Ч (данные в реальном времени из LANGAME):\n${slotLines.join("\n")}`
    );
  } else {
    lines.push(`На ближайшие 36 часов активных броней в LANGAME нет.`);
  }

  return {
    configured: true,
    fetchedAt: new Date(entry.fetchedAt).toISOString(),
    cached: wasCached,
    guestBooking,
    guestNoShowCount,
    upcomingBookings: entry.upcomingSlots,
    formattedContext: lines.join("\n"),
  };
}

/**
 * Fetches raw tariffs, day types, zones, combos, and bar menu from LANGAME MCP
 * formatted as plain text for the AI price parser (/api/ai/parse-price).
 */
export async function fetchRawPriceTextFromLangame(
  clubId: string | number
): Promise<{ rawText: string; stats: { tariffs: number; combos: number; products: number; zones: number } }> {
  const clubIdNum = Number(clubId);
  const settings = await getClubLangameSettings(clubIdNum);
  if (!settings.mcpUrl || !settings.bearerToken) {
    throw new Error("Сначала настройте подключение LANGAME во вкладке «Настройки → LANGAME (Автосинк)»");
  }

  const client = new LangameMcpClient(settings.mcpUrl, settings.bearerToken);
  const lgClubId = settings.langameClubId || 1;
  const sections: string[] = [];
  let tariffsCount = 0;
  let combosCount = 0;
  let productsCount = 0;
  let zonesCount = 0;

  // 1. Club info & Zones
  try {
    const infoRes = await client.callRoute("GET /clubs/{club}/info", {
      path: { club: String(lgClubId) },
    });
    const info = infoRes?.data || infoRes?.item || infoRes;
    if (info?.name) {
      sections.push(`Клуб: ${info.name}${info.address ? `, ${info.address}` : ""}`);
    }
  } catch {
    // optional
  }

  try {
    const devRaw = await client.callRoute("GET /clients/all_clubs_pc/clubs/{club}/devices", {
      path: { club: String(lgClubId) },
    });
    const devices = parseLangameDevices(devRaw);
    const byZone = new Map<string, number>();
    for (const d of devices) {
      if (d.zone) byZone.set(d.zone, (byZone.get(d.zone) || 0) + 1);
    }
    zonesCount = byZone.size;
    if (byZone.size > 0) {
      const zLines = Array.from(byZone.entries()).map(([z, cnt]) => `- ${z}: ${cnt} мест`);
      sections.push(`ЗОНЫ КЛУБА:\n${zLines.join("\n")}`);
    }
  } catch {
    // optional
  }

  // 2. Day types (weekday / weekend)
  try {
    const dgRes = await client.callRoute("GET /tariffs/day-groups/list", {});
    const dayGroups: any[] = Array.isArray(dgRes?.items)
      ? dgRes.items
      : Array.isArray(dgRes?.data)
        ? dgRes.data
        : [];
    if (dayGroups.length > 0) {
      const dgLines = dayGroups
        .map((d: any) => `- ${d?.name || d?.title || JSON.stringify(d)}`)
        .filter(Boolean);
      if (dgLines.length > 0) {
        sections.push(`ТИПЫ ДНЕЙ:\n${dgLines.join("\n")}`);
      }
    }
  } catch {
    // optional
  }

  // 3. Tariffs & Packages
  const tRes = await client.callRoute("GET /tariffs/type-groups/list", {
    query: { page: 1, onpage: 100 },
  });
  const tariffs: any[] = (Array.isArray(tRes?.items) ? tRes.items : []).filter(
    (t: any) => !t?.is_deleted
  );
  tariffsCount = tariffs.length;
  if (tariffs.length > 0) {
    const lines = tariffs.map((t: any) => {
      const bits: string[] = [String(t.name || "Тариф")];
      if (t.type) bits.push(`тип: ${t.type}`);
      if (t.duration && Number(t.duration) > 0) {
        const hrs = Math.round((Number(t.duration) / 60) * 10) / 10;
        bits.push(`длительность: ${hrs} ч`);
      }
      if (t.stop_time) bits.push(`действует до ${t.stop_time}`);
      if (t.min_price !== undefined && t.min_price !== null) {
        bits.push(`цена от ${t.min_price} ₽`);
      }
      if (t.use_bonuses) bits.push("оплата бонусами: да");
      if (t.cashback_prc) bits.push(`кэшбэк: ${t.cashback_prc}%`);
      if (t.comment) bits.push(`примечание: ${String(t.comment).trim()}`);
      return `- ${bits.join(" | ")}`;
    });
    sections.push(`ТАРИФЫ И ПАКЕТЫ LANGAME:\n${lines.join("\n")}`);
  }

  // 4. Combos
  try {
    const cRes = await client.callRoute("GET /products/combo/club/{club}", {
      path: { club: String(lgClubId) },
      query: { start: "0", length: "40" },
    });
    const combos: any[] = (
      Array.isArray(cRes?.items) ? cRes.items : Array.isArray(cRes?.data) ? cRes.data : []
    ).filter((c: any) => c?.active !== false && c?.name);
    combosCount = combos.length;
    if (combos.length > 0) {
      const lines = combos.map((c: any) => {
        const price = c?.price || c?.price_sale;
        return `- ${c.name}${price ? `: ${Math.round(Number(price))} ₽` : ""}`;
      });
      sections.push(`КОМБО-НАБОРЫ:\n${lines.join("\n")}`);
    }
  } catch {
    // optional
  }

  // 5. Bar / Shop active products
  try {
    const pRes = await client.callRoute("GET /products/configuration/club/{club}", {
      path: { club: String(lgClubId) },
    });
    const products: any[] = (Array.isArray(pRes?.items) ? pRes.items : []).filter(
      (p: any) => p?.active !== false && Number(p?.price_sale || 0) > 0
    );
    const inStock = products.filter((p: any) => Number(p?.remaining_stock ?? 1) > 0);
    const list = (inStock.length > 0 ? inStock : products).slice(0, 80);
    productsCount = list.length;
    if (list.length > 0) {
      const lines = list.map((p: any) => `- ${p.product_name}: ${Math.round(Number(p.price_sale))} ₽`);
      sections.push(`БАР И МАГАЗИН:\n${lines.join("\n")}`);
    }
  } catch {
    // optional
  }

  if (sections.length === 0) {
    throw new Error("Не удалось получить тарифы или товары из LANGAME");
  }

  return {
    rawText: sections.join("\n\n"),
    stats: {
      tariffs: tariffsCount,
      combos: combosCount,
      products: productsCount,
      zones: zonesCount,
    },
  };
}


