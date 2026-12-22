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

/** Parses LANGAME balance log dates like "19.12.26 23:11" or "19.12.2026 23:11" */
function parseLangameShortDate(raw: unknown): Date | null {
  const s = String(raw || "").trim();
  const m = s.match(/^(\d{2})\.(\d{2})\.(\d{2,4})(?:\s+(\d{2}):(\d{2}))?/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]) - 1;
  const yr = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
  const hour = Number(m[4] || 0);
  const min = Number(m[5] || 0);
  const d = new Date(yr, month, day, hour, min, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d;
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
 * Anti-abuse: deducts any unpaid ticket debt left from previous refunded topups
 * before issuing new tickets to the player.
 */
async function applyRefundTicketDebt(
  dbClient: any,
  clubId: number,
  playerId: string,
  incomingTickets: number
): Promise<{ netTickets: number; deducted: number }> {
  if (incomingTickets <= 0) return { netTickets: 0, deducted: 0 };
  const debtRes = await dbClient.query(
    `SELECT id, result_data
     FROM promo_history
     WHERE club_id = $1::int
       AND player_id = $2::uuid
       AND game_type = 'langame_refund'
       AND COALESCE((result_data->>'ticket_debt_remaining')::int, 0) > 0
     ORDER BY created_at ASC`,
    [clubId, playerId]
  );
  if (debtRes.rows.length === 0) return { netTickets: incomingTickets, deducted: 0 };

  let remainingIncoming = incomingTickets;
  let totalDeducted = 0;

  for (const row of debtRes.rows) {
    if (remainingIncoming <= 0) break;
    const debt = Number(row.result_data?.ticket_debt_remaining || 0);
    if (debt <= 0) continue;
    const take = Math.min(debt, remainingIncoming);
    remainingIncoming -= take;
    totalDeducted += take;
    const nextDebt = debt - take;
    await dbClient.query(
      `UPDATE promo_history
       SET result_data = jsonb_set(COALESCE(result_data, '{}'::jsonb), '{ticket_debt_remaining}', to_jsonb($2::int), true)
       WHERE id = $1::uuid`,
      [row.id, nextDebt]
    );
  }

  return { netTickets: remainingIncoming, deducted: totalDeducted };
}

/**
 * Syncs LANGAME into Promo:
 * 1) Real-money balance topups from `GET /guests/logs/balance/list` (`is_refill = true`, `balance > 0`, ignores `bonus_balance`).
 * 2) Package purchases from `GET /management/reports/tariff_purchases` (awards package tickets, loyalty & quests; no bar).
 * Strictly respects club accrual_rules, group_amounts, and only syncs already-registered Promo players.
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
  const cutoffMs = now.getTime() - Math.max(1, lookbackHours) * 3600_000;
  const fromDate = new Date(cutoffMs);
  const tomorrow = new Date(now.getTime() + 24 * 3600_000);
  const dateFromStr = formatYmd(fromDate);
  const dateToStr = formatYmd(tomorrow);

  // 1. Fetch recent balance refills (real-money account topups, excludes bar)
  const balanceItems: any[] = [];
  const liveBalanceIds = new Set<string>();
  let minLiveBalanceId: number | null = null;
  let balanceFetchSucceeded = false;

  try {
    const bRes = await client.callRoute("GET /guests/logs/balance/list", {
      query: { page: 1, onpage: 100 },
    });
    const rawItems: any[] = Array.isArray(bRes?.items) ? bRes.items : [];
    balanceFetchSucceeded = rawItems.length > 0;
    for (const it of rawItems) {
      const idNum = Number(it?.id);
      if (Number.isFinite(idNum) && idNum > 0) {
        liveBalanceIds.add(String(idNum));
        if (minLiveBalanceId === null || idNum < minLiveBalanceId) {
          minLiveBalanceId = idNum;
        }
      }
      if (!it?.is_refill) continue;
      if (Number(it?.balance || 0) <= 0) continue; // ignore pure bonus refills
      const d = parseLangameShortDate(it?.date);
      // Allow +6h tolerance for club timezone offset vs UTC server clock
      if (d && d.getTime() < cutoffMs - 6 * 3600_000) continue;
      balanceItems.push(it);
    }
  } catch (e) {
    console.warn("[LANGAME Promo Sync] balance log fetch error:", e);
  }

  // 1b. Fetch online/mobile/LK SBP topups from GET /all_operations_log/table
  // (GET /guests/logs/balance/list only contains cashbox refills, not mobile app / LK QR topups;
  //  all_operations_log/table defaults to yesterday unless explicit date range filters are passed!)
  try {
    for (let page = 1; page <= 10; page++) {
      const opsRes = await client.callRoute("GET /all_operations_log/table", {
        query: {
          page,
          onpage: 100,
          order_by: "date",
          order_dir: "desc",
          filters: [
            { type: "range", field: "date", from: dateFromStr, to: dateToStr },
            { type: "equals", field: "club_id", value: lgClubId },
          ],
        },
      });
      const opsItems: any[] = Array.isArray(opsRes?.items) ? opsRes.items : [];
      for (const it of opsItems) {
        if (String(it?.type || "").trim() !== "Пополнение") continue;
        const src = String(it?.source || "").trim();
        const form = String(it?.form || "").trim();
        if (src.toLowerCase() === "касса") continue; // already handled via balance/list
        if (form.toLowerCase() === "сессия") continue; // session return, not a topup
        const nameStr = String(it?.name || "");
        if (!/пополнение баланса/i.test(nameStr)) continue;

        const sum = Number(it?.sum || 0);
        if (!Number.isFinite(sum) || sum <= 0) continue;

        const phoneMatch = nameStr.match(/\((\+?\d{10,12})\)/);
        const rawPhone = phoneMatch?.[1];
        if (!rawPhone) continue;

        const dateStr = `${String(it?.date || "").trim()} ${String(it?.time || "").trim().slice(0, 5)}`.trim();
        const d = parseLangameShortDate(dateStr);
        if (d && d.getTime() < cutoffMs - 6 * 3600_000) continue;

        // Always use immutable timestamp+phone+sum key (fiscal_number may arrive 1-2 min later)
        const opId = `op_${String(it?.date || "").trim()}_${String(it?.time || "").trim()}_${rawPhone}_${sum}`;
        const legacyFiscalId = it?.fiscal_number
          ? `op_fiscal_${String(it.fiscal_number).trim()}`
          : null;

        balanceItems.push({
          id: opId,
          legacyId: legacyFiscalId,
          phone: rawPhone,
          balance: sum,
          source: form ? `${src || "Онлайн"} (${form})` : src || "Онлайн СБП",
          date: dateStr,
        });
      }
      const lastPage = Number(opsRes?.pagination?.last_page || 1);
      if (page >= lastPage || opsItems.length === 0) break;
    }
  } catch (e) {
    console.warn("[LANGAME Promo Sync] online operations log fetch error:", e);
  }

  // 2. Fetch newest tariff/package purchases (LANGAME returns newest-first)
  const purchaseRows: any[] = [];
  const PAGE_LEN = 100;
  const MAX_ROWS = 300;

  try {
    for (let offset = 0; offset < MAX_ROWS; offset += PAGE_LEN) {
      const pageRes = await client.callRoute("GET /management/reports/tariff_purchases", {
        query: {
          club_id: lgClubId,
          date_from: dateFromStr,
          date_to: dateToStr,
          length: PAGE_LEN,
          start: offset,
          export: false,
        },
      });
      const rows: any[] = Array.isArray(pageRes?.data) ? pageRes.data : [];
      if (rows.length === 0) break;
      purchaseRows.push(...rows);
      const totalRecords = Number(pageRes?.recordsFiltered ?? pageRes?.recordsTotal ?? 0);
      if (rows.length < PAGE_LEN || (totalRecords > 0 && purchaseRows.length >= totalRecords)) {
        break;
      }
    }
  } catch (e) {
    console.warn("[LANGAME Promo Sync] tariff_purchases fetch error:", e);
  }

  // Build lookup maps: tariff name -> langame:<id>, device_name -> langame:<zoneId>
  const tariffNameToKey = new Map<string, string>();
  const zoneNameToKey = new Map<string, string>();
  const deviceNameToZoneKey = new Map<string, string>();
  try {
    const { getCachedPriceMatrixForClub } = await import("@/lib/langame-mcp");
    const { matrix } = await getCachedPriceMatrixForClub(clubId);
    if (matrix) {
      for (const z of matrix.zones) {
        const zKey = `langame:${z.id}`;
        zoneNameToKey.set(z.name.trim().toLowerCase(), zKey);
        for (const t of z.tariffs) {
          const tKey = `langame:${t.id}`;
          tariffNameToKey.set(t.name.trim().toLowerCase(), tKey);
        }
      }
    }
    const wsRes = await query(
      `SELECT name, zone FROM club_workstations WHERE club_id = $1 AND zone IS NOT NULL`,
      [clubId]
    );
    for (const ws of wsRes.rows) {
      const zKey = zoneNameToKey.get(String(ws.zone || "").trim().toLowerCase());
      if (zKey && ws.name) {
        deviceNameToZoneKey.set(String(ws.name).trim().toLowerCase(), zKey);
      }
    }
  } catch {
    // non-fatal
  }

  const clubRes = await query(`SELECT promo_settings FROM clubs WHERE id = $1`, [clubId]);
  const promoSettings = clubRes.rows[0]?.promo_settings || {};
  const tariffTicketRules: Record<string, any> = promoSettings.tariff_ticket_rules || {};

  let processedCount = 0;
  let skippedCount = 0;
  let totalTicketsAwarded = 0;
  const ticketsByPhone: Record<string, number> = {};

  if (balanceItems.length > 0 || purchaseRows.length > 0 || balanceFetchSucceeded) {
    const dbClient = await getClient();
    try {
      // ───────────────────────────────────────────────────────────────────
      // PASS A: Real-money balance topups (GET /guests/logs/balance/list)
      // ───────────────────────────────────────────────────────────────────
      if (promoSettings.topup_accrual_enabled !== false) {
        for (const item of balanceItems) {
          const phone = normalizePhone(String(item?.phone || ""));
          const realRubles = Math.max(0, Number(item?.balance || 0));
          const balanceId = String(item?.id || "").trim();
          if (!phone || realRubles <= 0 || !balanceId) {
            skippedCount++;
            continue;
          }

          // Deduplication check (checks immutable opId and legacy op_fiscal_ id)
          const dedupIds = item?.legacyId ? [balanceId, String(item.legacyId)] : [balanceId];
          const dupCheck = await dbClient.query(
            `SELECT id FROM promo_history
             WHERE club_id = $1 AND result_data->>'langame_balance_id' = ANY($2::text[])
             LIMIT 1`,
            [clubId, dedupIds]
          );
          if (dupCheck.rows.length > 0) {
            skippedCount++;
            continue;
          }

          // Only registered Promo players
          const playerRes = await dbClient.query(
            `SELECT p.id, b.limit_group_id
             FROM promo_players p
             LEFT JOIN promo_player_balances b ON b.player_id = p.id AND b.club_id = $2::int
             WHERE p.phone_number = $1
               AND p.pin_hash IS NOT NULL
               AND p.pin_hash <> 'PENDING'
             LIMIT 1`,
            [phone, clubId]
          );
          if (playerRes.rows.length === 0) {
            skippedCount++;
            continue;
          }

          const playerId: string = playerRes.rows[0].id;
          const limitGroupId: string | null = playerRes.rows[0].limit_group_id || null;

          // Strictly respect accrual_rules & group_amounts — skip topups below threshold
          const topupTickets = Math.floor(
            calculateTicketsForAmount(realRubles, promoSettings, limitGroupId)
          );
          if (topupTickets <= 0) {
            skippedCount++;
            continue;
          }

          try {
            await dbClient.query("BEGIN");

            // Serialize concurrent syncs for the same club + langame_balance_id
            await dbClient.query(
              `SELECT pg_advisory_xact_lock(hashtext($1))`,
              [`langame_topup:${clubId}:${balanceId}`]
            );

            const dupCheckInTx = await dbClient.query(
              `SELECT id FROM promo_history
               WHERE club_id = $1 AND result_data->>'langame_balance_id' = $2
               LIMIT 1`,
              [clubId, balanceId]
            );
            if (dupCheckInTx.rows.length > 0) {
              await dbClient.query("ROLLBACK");
              skippedCount++;
              continue;
            }

            const balRes = await dbClient.query(
              `INSERT INTO promo_player_balances (player_id, club_id)
               VALUES ($1::uuid, $2::int)
               ON CONFLICT (player_id, club_id) DO UPDATE SET updated_at = NOW()
               RETURNING active_boost_percent`,
              [playerId, clubId]
            );
            const activeBoostPercent = parseInt(balRes.rows[0]?.active_boost_percent || 0, 10);

            if (activeBoostPercent > 0) {
              const extraLimit = Math.round(((realRubles * activeBoostPercent) / 100) * 100) / 100;
              await dbClient.query(
                `UPDATE promo_player_balances
                 SET extra_withdraw_limit = COALESCE(extra_withdraw_limit, 0) + $1,
                     active_boost_percent = 0,
                     updated_at = NOW()
                 WHERE player_id = $2::uuid AND club_id = $3::int`,
                [extraLimit, playerId, clubId]
              );
            }

            const { netTickets: finalTopupTickets, deducted: debtDeducted } =
              await applyRefundTicketDebt(dbClient, clubId, playerId, topupTickets);

            const histRes = await dbClient.query(
              `INSERT INTO promo_history (player_id, club_id, game_type, prize_id, result_data)
               VALUES ($1::uuid, $2::int, 'langame_topup', NULL, $3)
               RETURNING id`,
              [
                playerId,
                clubId,
                JSON.stringify({
                  langame_balance_id: balanceId,
                  amount: realRubles,
                  source: item?.source || "касса",
                  tickets_awarded: finalTopupTickets,
                  debt_deducted: debtDeducted > 0 ? debtDeducted : undefined,
                  created_at: item?.date || new Date().toISOString(),
                }),
              ]
            );
            const historyId = histRes.rows[0].id;

            if (finalTopupTickets > 0) {
              await dbClient.query(
                `INSERT INTO promo_tickets (player_id, club_id, status, source, expires_at, history_id)
                 SELECT $1::uuid, $2::int, 'available', 'langame_topup', NULL, $3::uuid
                 FROM generate_series(1, $4)`,
                [playerId, clubId, historyId, finalTopupTickets]
              );
            }

            try {
              await processPlayerVisit(dbClient, clubId, playerId);
            } catch (e) {
              console.warn("[LANGAME Promo Sync] visit loyalty error:", e);
            }

            await dbClient.query("COMMIT");

            processedCount++;
            totalTicketsAwarded += topupTickets;
            ticketsByPhone[phone] = (ticketsByPhone[phone] || 0) + topupTickets;
          } catch (rowErr) {
            await dbClient.query("ROLLBACK").catch(() => {});
            console.warn("[LANGAME Promo Sync] balance row failed:", rowErr);
            skippedCount++;
          }
        }
      }

      // ───────────────────────────────────────────────────────────────────
      // PASS B: Package purchases (GET /management/reports/tariff_purchases)
      // Awards package-specific tickets, loyalty progress & service quests
      // (does NOT double-count topup rubles already handled in Pass A).
      // ───────────────────────────────────────────────────────────────────
      for (const row of purchaseRows) {
        const rawPhone = String(row?.phone || "").trim();
        const phone = normalizePhone(rawPhone);
        if (!phone) {
          skippedCount++;
          continue;
        }

        const tariffName = String(row?.name || "").trim();
        if (/админ|тест|служеб|техн/i.test(tariffName)) {
          skippedCount++;
          continue;
        }

        const isBasicTariff =
          String(row?.type || "").toLowerCase() === "basic" ||
          /базов/i.test(tariffName);
        if (isBasicTariff) {
          skippedCount++;
          continue;
        }

        const realRubles = Math.max(0, Number(row?.balance || 0));
        if (realRubles <= 0) {
          // Purchased purely with bonuses — skip
          skippedCount++;
          continue;
        }

        const purchaseKey = buildPurchaseKey(row, phone);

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

        // Match package rule (tariff_ticket_rules with zone override, or active service_rules)
        const rawTariffId = row?.tariff_id ?? row?.type_id ?? null;
        const resolvedLangameTariffKey =
          (rawTariffId ? `langame:${rawTariffId}` : null) ||
          tariffNameToKey.get(tariffName.toLowerCase()) ||
          null;
        const rawZoneId = row?.zone_id ?? null;
        const deviceKey = String(row?.device_name || "").trim().toLowerCase();
        const lgZoneKey =
          (rawZoneId ? `langame:${rawZoneId}` : null) ||
          (deviceKey ? deviceNameToZoneKey.get(deviceKey) || null : null);

        const candidateKeys = Array.from(
          new Set(
            [
              resolvedLangameTariffKey || "",
              rawTariffId ? String(rawTariffId) : "",
              tariffName,
            ].filter(Boolean)
          )
        );

        let matchedRuleKey: string | null = null;
        let matchedServiceRuleId: string | null = null;
        let packageTickets = 0;

        for (const k of candidateKeys) {
          if (lgZoneKey) {
            const zKey = `${k}_zone_${lgZoneKey}`;
            const zVal = Number(tariffTicketRules[zKey] || 0);
            if (zVal > 0) {
              matchedRuleKey = k;
              packageTickets = Math.floor(zVal);
              break;
            }
          }
          const rawRule: any = tariffTicketRules[k];
          const tVal =
            typeof rawRule === "number"
              ? rawRule
              : typeof rawRule === "object" && rawRule?.base !== undefined
                ? Number(rawRule.base)
                : 0;
          if (tVal > 0) {
            matchedRuleKey = k;
            packageTickets = Math.floor(tVal);
            break;
          }
        }

        if (tariffName) {
          const serviceRules: any[] = Array.isArray(promoSettings.service_rules)
            ? promoSettings.service_rules
            : [];
          const normTariff = tariffName.toLowerCase();
          const matchedSvc = serviceRules.find((r) => {
            if (r?.is_active === false || !r?.name) return false;
            const normRule = String(r.name).trim().toLowerCase();
            if (normTariff === normRule) return true;
            if (normRule.includes("ноч") && normTariff.includes("ноч")) return true;
            return false;
          });
          if (matchedSvc) {
            matchedServiceRuleId = String(matchedSvc.id);
            if (packageTickets <= 0 && Number(matchedSvc.tickets) > 0) {
              packageTickets = Math.floor(Number(matchedSvc.tickets));
            }
          }
        }

        // Only registered Promo players
        const playerRes = await dbClient.query(
          `SELECT p.id
           FROM promo_players p
           WHERE p.phone_number = $1
             AND p.pin_hash IS NOT NULL
             AND p.pin_hash <> 'PENDING'
           LIMIT 1`,
          [phone]
        );
        if (playerRes.rows.length === 0) {
          skippedCount++;
          continue;
        }

        const playerId: string = playerRes.rows[0].id;

        // Even if package gives 0 tickets, still count visit & package loyalty if it's a real-money package!
        const loyaltyServiceIds = Array.from(
          new Set(
            [
              matchedServiceRuleId,
              matchedRuleKey,
              resolvedLangameTariffKey,
            ].filter((x): x is string => Boolean(x))
          )
        );
        if (packageTickets <= 0 && loyaltyServiceIds.length === 0) {
          skippedCount++;
          continue;
        }

        try {
          await dbClient.query("BEGIN");

          await dbClient.query(
            `INSERT INTO promo_player_balances (player_id, club_id)
             VALUES ($1::uuid, $2::int)
             ON CONFLICT (player_id, club_id) DO NOTHING`,
            [playerId, clubId]
          );

          const { netTickets: finalPkgTickets, deducted: pkgDebtDeducted } =
            await applyRefundTicketDebt(dbClient, clubId, playerId, packageTickets);

          const histRes = await dbClient.query(
            `INSERT INTO promo_history (player_id, club_id, game_type, prize_id, result_data)
             VALUES ($1::uuid, $2::int, 'langame_package', NULL, $3)
             RETURNING id`,
            [
              playerId,
              clubId,
              JSON.stringify({
                langame_purchase_id: purchaseKey,
                tariff_name: tariffName || undefined,
                tariff_id: resolvedLangameTariffKey || rawTariffId || undefined,
                service_rule_id: matchedServiceRuleId || undefined,
                device_name: row?.device_name || undefined,
                tickets_awarded: finalPkgTickets,
                tariff_tickets_awarded: finalPkgTickets,
                debt_deducted: pkgDebtDeducted > 0 ? pkgDebtDeducted : undefined,
                created_at: row?.date_purchase || row?.date_start_session || new Date().toISOString(),
              }),
            ]
          );
          const historyId = histRes.rows[0].id;

          if (finalPkgTickets > 0) {
            await dbClient.query(
              `INSERT INTO promo_tickets (player_id, club_id, status, source, expires_at, history_id)
               SELECT $1::uuid, $2::int, 'available', 'langame_tariff', NULL, $3::uuid
               FROM generate_series(1, $4)`,
              [playerId, clubId, historyId, finalPkgTickets]
            );
          }

          if (loyaltyServiceIds.length > 0) {
            try {
              await processPackagePurchase(
                dbClient,
                clubId,
                playerId,
                loyaltyServiceIds.map((service_id) => ({ service_id, quantity: 1 })),
                lgZoneKey || undefined
              );
            } catch (e) {
              console.warn("[LANGAME Promo Sync] package loyalty error:", e);
            }
          }

          // Count real-money package/session play as a club visit (deduplicated 1x/day)
          try {
            await processPlayerVisit(dbClient, clubId, playerId, lgZoneKey || undefined);
          } catch (e) {
            console.warn("[LANGAME Promo Sync] visit loyalty error:", e);
          }

          await dbClient.query("COMMIT");

          processedCount++;
          totalTicketsAwarded += finalPkgTickets;
          if (finalPkgTickets > 0) {
            ticketsByPhone[phone] = (ticketsByPhone[phone] || 0) + finalPkgTickets;
          }
        } catch (rowErr) {
          await dbClient.query("ROLLBACK").catch(() => {});
          console.warn("[LANGAME Promo Sync] package row failed:", rowErr);
          skippedCount++;
        }
      }

      // ───────────────────────────────────────────────────────────────────
      // PASS C: Refund Reconciliation & Anti-Abuse Clawback
      // When a topup is refunded in LANGAME, its ID disappears from
      // GET /guests/logs/balance/list. Any synced topup within the live ID
      // window [minLiveBalanceId, ...] that is no longer present is rolled back:
      // 1) Delete available tickets from that history_id
      // 2) Claw back remaining tickets from player's other available tickets
      // 3) If player already spent tickets, record ticket_debt_remaining to
      //    deduct from future accruals (prevents topup->play->refund abuse)
      // 4) Zero out amount so monthly withdraw limit is not inflated
      // 5) Roll back visit count if player had no other qualifying event that day
      // ───────────────────────────────────────────────────────────────────
      if (balanceFetchSucceeded && minLiveBalanceId !== null) {
        const recentSyncedRes = await dbClient.query(
          `SELECT id, player_id, result_data, created_at
           FROM promo_history
           WHERE club_id = $1::int
             AND game_type = 'langame_topup'
             AND created_at >= NOW() - interval '72 hours'
             AND COALESCE((result_data->>'refunded')::boolean, false) = false
             AND (result_data->>'langame_balance_id') ~ '^[0-9]+$'`,
          [clubId]
        );

        const visitProgramIds: string[] = Array.isArray(promoSettings.loyalty_programs)
          ? promoSettings.loyalty_programs
              .filter((p: any) => p?.type === "visit_accumulation" || p?.type === "visit_streak")
              .map((p: any) => String(p.id))
          : [];

        for (const hRow of recentSyncedRes.rows) {
          const bIdStr = String(hRow.result_data?.langame_balance_id || "");
          const bIdNum = Number(bIdStr);
          if (!Number.isFinite(bIdNum) || bIdNum < minLiveBalanceId) continue;
          if (liveBalanceIds.has(bIdStr)) continue; // still present -> not refunded

          const awarded = Math.max(0, Number(hRow.result_data?.tickets_awarded || 0));
          const oldAmount = Number(hRow.result_data?.amount || 0);

          try {
            await dbClient.query("BEGIN");

            // 1. Delete available tickets directly issued by this refunded topup
            const directDel = await dbClient.query(
              `DELETE FROM promo_tickets
               WHERE history_id = $1::uuid AND status = 'available'`,
              [hRow.id]
            );
            const deletedDirect = directDel.rowCount || 0;
            let shortfall = Math.max(0, awarded - deletedDirect);

            // 2. Claw back from player's other available tickets if they already spent some
            let clawbackDeleted = 0;
            if (shortfall > 0) {
              const extraDel = await dbClient.query(
                `DELETE FROM promo_tickets
                 WHERE id IN (
                   SELECT id FROM promo_tickets
                   WHERE player_id = $1::uuid AND club_id = $2::int AND status = 'available'
                   ORDER BY created_at DESC
                   LIMIT $3
                 )`,
                [hRow.player_id, clubId, shortfall]
              );
              clawbackDeleted = extraDel.rowCount || 0;
              shortfall = Math.max(0, shortfall - clawbackDeleted);
            }

            // 3. Mark original topup as refunded & zero out amount for withdraw limits
            const updatedData = {
              ...(hRow.result_data || {}),
              refunded: true,
              refunded_at: new Date().toISOString(),
              original_amount: oldAmount,
              amount: 0,
              tickets_revoked: deletedDirect + clawbackDeleted,
            };
            await dbClient.query(
              `UPDATE promo_history SET result_data = $2::jsonb WHERE id = $1::uuid`,
              [hRow.id, JSON.stringify(updatedData)]
            );

            // 4. Record anti-abuse debt if player already spent tickets we couldn't claw back
            if (shortfall > 0) {
              await dbClient.query(
                `INSERT INTO promo_history (player_id, club_id, game_type, prize_id, result_data)
                 VALUES ($1::uuid, $2::int, 'langame_refund', NULL, $3::jsonb)`,
                [
                  hRow.player_id,
                  clubId,
                  JSON.stringify({
                    refunded_balance_id: bIdStr,
                    original_history_id: hRow.id,
                    ticket_debt_initial: shortfall,
                    ticket_debt_remaining: shortfall,
                  }),
                ]
              );
            }

            // 5. Roll back visit count if no other non-refunded topup/package exists for that day
            if (visitProgramIds.length > 0) {
              const otherRes = await dbClient.query(
                `SELECT 1 FROM promo_history
                 WHERE player_id = $1::uuid AND club_id = $2::int
                   AND id <> $3::uuid
                   AND game_type IN ('langame_topup', 'langame_package')
                   AND COALESCE((result_data->>'refunded')::boolean, false) = false
                   AND created_at::date = $4::date
                 LIMIT 1`,
                [hRow.player_id, clubId, hRow.id, hRow.created_at]
              );
              if (otherRes.rows.length === 0) {
                await dbClient.query(
                  `UPDATE promo_package_progress
                   SET current_count = GREATEST(0, current_count - 1),
                       last_event_date = NULL,
                       updated_at = NOW()
                   WHERE player_id = $1::uuid AND club_id = $2::int
                     AND program_id = ANY($3::text[])
                     AND last_event_date = $4::date`,
                  [hRow.player_id, clubId, visitProgramIds, hRow.created_at]
                );
              }
            }

            await dbClient.query("COMMIT");
            console.log(
              `[LANGAME Promo Sync] Refund rollback for balance_id=${bIdStr}: revoked=${deletedDirect + clawbackDeleted}, debt=${shortfall}`
            );
          } catch (refErr) {
            await dbClient.query("ROLLBACK").catch(() => {});
            console.warn("[LANGAME Promo Sync] refund rollback failed:", refErr);
          }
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
