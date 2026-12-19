import { getClient, query } from "@/db";
import { normalizePhone } from "@/lib/phone-utils";
import { calculateTicketsForAmount } from "@/lib/promo-accrual";
import { processPackagePurchase, processPlayerVisit } from "@/lib/promo-packages";
import { getClubLangameSettings } from "@/lib/marketing-db";
import { LangameMcpClient } from "@/lib/langame-mcp";

export interface LangamePromoSyncResult {
  synced: boolean;
  cached?: boolean;
  queued?: boolean;
  processedCount: number;
  skippedCount: number;
  totalTicketsAwarded: number;
  ticketsByPhone: Record<string, number>;
  lastSyncedAt: string;
  message: string;
}

// ponytail: in-memory single-flight + sequential queue assumes a single Next.js server instance.
// Upgrade path if horizontally scaled: move lock/queue state to Postgres advisory locks or Redis.
const COOLDOWN_MS = 30_000;
interface ClubQueueState {
  running: Promise<LangamePromoSyncResult> | null;
  startedAt: number;
  lastFinishedAt: number;
  lastResult: LangamePromoSyncResult | null;
  pendingFollowUp: boolean;
}
const clubQueues = new Map<number, ClubQueueState>();
let globalSyncChain: Promise<unknown> = Promise.resolve();

function formatYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function buildPurchaseKey(row: any, phone: string): string {
  if (row?.purchase_id !== undefined && row?.purchase_id !== null && String(row.purchase_id).trim() !== "") {
    return String(row.purchase_id).trim();
  }
  if (row?.id !== undefined && row?.id !== null && String(row.id).trim() !== "") {
    return String(row.id).trim();
  }
  const dt = String(row?.date_purchase || row?.date_start_session || "").trim();
  const name = String(row?.name || "").trim();
  const bal = String(row?.balance ?? "0");
  const dev = String(row?.device_name || "").trim();
  return `lg_${phone}_${dt}_${name}_${bal}_${dev}`;
}

/**
 * Syncs LANGAME tariff/package purchases into Promo (tickets, visits, loyalty).
 * - Strictly excludes bar/shop (tariff_purchases report contains only gaming tariffs & packages).
 * - Counts ONLY real rubles (`balance`), ignoring bonus balance (`bonus_balance`).
 * - Deduplicates via `promo_history.result_data->>'langame_purchase_id'`.
 */
export async function syncLangamePaymentsForPromo(
  clubId: number,
  lookbackHours = 48
): Promise<LangamePromoSyncResult> {
  const settings = await getClubLangameSettings(clubId);
  if (!settings.enabled || !settings.promoEnabled || !settings.mcpUrl || !settings.bearerToken) {
    return {
      synced: false,
      processedCount: 0,
      skippedCount: 0,
      totalTicketsAwarded: 0,
      ticketsByPhone: {},
      lastSyncedAt: new Date().toISOString(),
      message: "Интеграция LANGAME для Промо не включена в Общих настройках клуба",
    };
  }

  const client = new LangameMcpClient(settings.mcpUrl, settings.bearerToken);
  const lgClubId = settings.langameClubId || 1;

  const now = new Date();
  const fromDate = new Date(now.getTime() - Math.max(1, lookbackHours) * 3600_000);
  const dateFromStr = formatYmd(fromDate);
  const dateToStr = formatYmd(now);

  // Fetch tariff/package purchases (bar is NOT included in this report)
  const allRows: any[] = [];
  const PAGE_LEN = 100;
  const MAX_PAGES = 10;

  for (let p = 0; p < MAX_PAGES; p++) {
    const res = await client.callRoute("GET /management/reports/tariff_purchases", {
      query: {
        club_id: lgClubId,
        date_from: dateFromStr,
        date_to: dateToStr,
        length: PAGE_LEN,
        start: p * PAGE_LEN,
        export: false,
      },
    });
    const rows: any[] = Array.isArray(res?.data) ? res.data : [];
    if (rows.length === 0) break;
    allRows.push(...rows);
    if (rows.length < PAGE_LEN) break;
  }

  const clubRes = await query(`SELECT promo_settings FROM clubs WHERE id = $1`, [clubId]);
  const promoSettings = clubRes.rows[0]?.promo_settings || {};
  const tariffTicketRules: Record<string, number> = promoSettings.tariff_ticket_rules || {};

  let processedCount = 0;
  let skippedCount = 0;
  let totalTicketsAwarded = 0;
  const ticketsByPhone: Record<string, number> = {};

  if (allRows.length > 0) {
    const dbClient = await getClient();
    try {
      for (const row of allRows) {
        const rawPhone = String(row?.phone || "").trim();
        const phone = normalizePhone(rawPhone);
        if (!phone) {
          skippedCount++;
          continue;
        }

        // Ignore internal admin/test tariffs
        const tariffName = String(row?.name || "").trim();
        if (/админ|тест|служеб|техн/i.test(tariffName)) {
          skippedCount++;
          continue;
        }

        // Real rubles ONLY — explicitly ignore bonus_balance
        const realRubles = Math.max(0, Number(row?.balance || 0));
        const bonusSpent = Math.max(0, Number(row?.bonus_balance || 0));
        const purchaseKey = buildPurchaseKey(row, phone);

        // Deduplication check
        const dupCheck = await dbClient.query(
          `SELECT id FROM promo_history
           WHERE club_id = $1 AND result_data->>'langame_purchase_id' = $2
           LIMIT 1`,
          [clubId, purchaseKey]
        );
        if (dupCheck.rows.length > 0) {
          skippedCount++;
          continue;
        }

        // Resolve package rule match (by langame tariff id or name)
        const rawTariffId = row?.tariff_id ?? row?.type_id ?? null;
        const candidateKeys = [
          rawTariffId ? `langame:${rawTariffId}` : "",
          rawTariffId ? String(rawTariffId) : "",
          tariffName,
        ].filter(Boolean);

        let matchedRuleKey: string | null = null;
        let packageTickets = 0;
        for (const k of candidateKeys) {
          const tVal = Number(tariffTicketRules[k] || 0);
          if (tVal > 0) {
            matchedRuleKey = k;
            packageTickets = Math.floor(tVal);
            break;
          }
        }

        // Skip pure bonus purchases with 0 real rubles and no explicit package rule
        if (realRubles <= 0 && packageTickets <= 0) {
          skippedCount++;
          continue;
        }

        try {
          await dbClient.query("BEGIN");

          // Find or create player
          let playerId: string;
          const playerRes = await dbClient.query(
            `SELECT id FROM promo_players WHERE phone_number = $1 LIMIT 1`,
            [phone]
          );
          if (playerRes.rows.length === 0) {
            const guestName = String(row?.guest_name || row?.client_name || "").trim() || "Гость LANGAME";
            const newP = await dbClient.query(
              `INSERT INTO promo_players (phone_number, full_name, pin_hash)
               VALUES ($1, $2, 'PENDING')
               RETURNING id`,
              [phone, guestName]
            );
            playerId = newP.rows[0].id;
          } else {
            playerId = playerRes.rows[0].id;
          }

          // Ensure club balance row & fetch limit_group_id + active_boost_percent
          const balRes = await dbClient.query(
            `INSERT INTO promo_player_balances (player_id, club_id)
             VALUES ($1::uuid, $2::int)
             ON CONFLICT (player_id, club_id) DO UPDATE SET updated_at = NOW()
             RETURNING limit_group_id, active_boost_percent`,
            [playerId, clubId]
          );
          const limitGroupId = balRes.rows[0]?.limit_group_id || null;
          const activeBoostPercent = parseInt(balRes.rows[0]?.active_boost_percent || 0, 10);

          if (realRubles > 0 && activeBoostPercent > 0) {
            const extraLimit = (realRubles * activeBoostPercent) / 100;
            await dbClient.query(
              `UPDATE promo_player_balances
               SET extra_withdraw_limit = COALESCE(extra_withdraw_limit, 0) + $1,
                   active_boost_percent = 0,
                   updated_at = NOW()
               WHERE player_id = $2::uuid AND club_id = $3::int`,
              [extraLimit, playerId, clubId]
            );
          }

          const topupTickets =
            realRubles > 0 && promoSettings.topup_accrual_enabled !== false
              ? calculateTicketsForAmount(realRubles, promoSettings)
              : 0;

          const totalForPurchase = Math.floor(topupTickets) + Math.floor(packageTickets);

          const histRes = await dbClient.query(
            `INSERT INTO promo_history (player_id, club_id, game_type, prize_id, result_data)
             VALUES ($1::uuid, $2::int, 'langame_topup', NULL, $3)
             RETURNING id`,
            [
              playerId,
              clubId,
              JSON.stringify({
                langame_purchase_id: purchaseKey,
                amount: realRubles,
                bonus_spent: bonusSpent > 0 ? bonusSpent : undefined,
                tariff_name: tariffName || undefined,
                tariff_id: rawTariffId || undefined,
                device_name: row?.device_name || undefined,
                tickets_awarded: totalForPurchase,
                tariff_tickets_awarded: packageTickets > 0 ? packageTickets : undefined,
                created_at: row?.date_purchase || row?.date_start_session || new Date().toISOString(),
              }),
            ]
          );
          const historyId = histRes.rows[0].id;

          if (topupTickets > 0) {
            await dbClient.query(
              `INSERT INTO promo_tickets (player_id, club_id, status, source, expires_at, history_id)
               SELECT $1::uuid, $2::int, 'available', 'langame_topup', NULL, $3::uuid
               FROM generate_series(1, $4)`,
              [playerId, clubId, historyId, Math.floor(topupTickets)]
            );
          }

          if (packageTickets > 0) {
            await dbClient.query(
              `INSERT INTO promo_tickets (player_id, club_id, status, source, expires_at, history_id)
               SELECT $1::uuid, $2::int, 'available', 'langame_tariff', NULL, $3::uuid
               FROM generate_series(1, $4)`,
              [playerId, clubId, historyId, Math.floor(packageTickets)]
            );
          }

          // Advance package loyalty & visit quests
          if (matchedRuleKey || rawTariffId) {
            try {
              await processPackagePurchase(dbClient, clubId, playerId, [
                { service_id: matchedRuleKey || `langame:${rawTariffId}`, quantity: 1 },
              ]);
            } catch (e) {
              console.warn("[LANGAME Promo Sync] package loyalty error:", e);
            }
          }

          if (realRubles > 0) {
            try {
              await processPlayerVisit(dbClient, clubId, playerId);
            } catch (e) {
              console.warn("[LANGAME Promo Sync] visit quest error:", e);
            }
          }

          await dbClient.query("COMMIT");

          processedCount++;
          totalTicketsAwarded += totalForPurchase;
          if (totalForPurchase > 0) {
            ticketsByPhone[phone] = (ticketsByPhone[phone] || 0) + totalForPurchase;
          }
        } catch (rowErr) {
          await dbClient.query("ROLLBACK").catch(() => {});
          console.warn("[LANGAME Promo Sync] row failed:", rowErr);
          skippedCount++;
        }
      }
    } finally {
      dbClient.release();
    }
  }

  const finishedAt = new Date().toISOString();
  await query(
    `UPDATE marketing_langame_settings
     SET last_promo_sync_at = NOW(), updated_at = NOW()
     WHERE club_id = $1`,
    [clubId]
  ).catch(() => {});

  return {
    synced: true,
    processedCount,
    skippedCount,
    totalTicketsAwarded,
    ticketsByPhone,
    lastSyncedAt: finishedAt,
    message:
      totalTicketsAwarded > 0
        ? `Синхронизировано покупок: ${processedCount}, начислено билетов: ${totalTicketsAwarded}`
        : processedCount > 0
          ? `Проверено покупок: ${processedCount}, новых билетов нет`
          : "Новых покупок в LANGAME не найдено",
  };
}

function getOrCreateClubQueue(clubId: number): ClubQueueState {
  let state = clubQueues.get(clubId);
  if (!state) {
    state = {
      running: null,
      startedAt: 0,
      lastFinishedAt: 0,
      lastResult: null,
      pendingFollowUp: false,
    };
    clubQueues.set(clubId, state);
  }
  return state;
}

/**
 * Coalesced background queue for LANGAME Promo sync.
 * If 30 players click "Проверить начисления" at once:
 * - They share ONE in-flight MCP request instead of 30 parallel requests.
 * - Requests arriving within 30s of the last finished sync return immediately from cache (unless `force`).
 * - Multiple clubs are serialized via `globalSyncChain` to respect LANGAME MCP's sequential rate limit.
 */
export async function enqueueLangamePromoSync(
  clubId: number,
  options?: { force?: boolean; lookbackHours?: number }
): Promise<LangamePromoSyncResult> {
  const state = getOrCreateClubQueue(clubId);
  const now = Date.now();

  // 1. Fresh cache hit (no MCP call needed)
  if (!options?.force && !state.running && state.lastResult && now - state.lastFinishedAt < COOLDOWN_MS) {
    return {
      ...state.lastResult,
      cached: true,
      message: "Данные только что проверялись",
    };
  }

  // 2. Join existing in-flight sync for this club
  if (state.running) {
    if (now - state.startedAt > 10_000) {
      state.pendingFollowUp = true;
    }
    const res = await state.running;
    return { ...res, queued: true };
  }

  // 3. Schedule on the global sequential chain
  const runTask = (): Promise<LangamePromoSyncResult> => {
    state.startedAt = Date.now();
    const p = globalSyncChain
      .catch(() => {})
      .then(() => syncLangamePaymentsForPromo(clubId, options?.lookbackHours ?? 48))
      .then((res) => {
        state.lastResult = res;
        state.lastFinishedAt = Date.now();
        return res;
      })
      .finally(() => {
        state.running = null;
        // If new players clicked while we were mid-flight, trigger 1 background follow-up
        if (state.pendingFollowUp) {
          state.pendingFollowUp = false;
          setTimeout(() => {
            enqueueLangamePromoSync(clubId, { force: true, lookbackHours: 24 }).catch(() => {});
          }, 2000);
        }
      });

    globalSyncChain = p.catch(() => {});
    state.running = p;
    return p;
  };

  return runTask();
}
