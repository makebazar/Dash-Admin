import { query } from "@/db";
import { postSystemChatCard } from "@/lib/chat-server";
import { notifyClubManagers } from "@/lib/push-notifications";

export type LowStockAlertState = "low" | "zero" | null;

export interface LowStockTriggeredItem {
  productId: number;
  name: string;
  totalStock: number;
  threshold: number;
  kind: "low" | "zero";
}

declare global {
  var __dashadminLowStockColumnsReady: Promise<void> | undefined;
}

export async function ensureLowStockAlertColumns(db?: {
  query: (sql: string, params?: any[]) => Promise<any>;
}): Promise<void> {
  if (!globalThis.__dashadminLowStockColumnsReady) {
    const runner = db ? db.query.bind(db) : query;
    globalThis.__dashadminLowStockColumnsReady = (async () => {
      await runner(`
        ALTER TABLE warehouse_products
          ADD COLUMN IF NOT EXISTS low_stock_alert_enabled BOOLEAN NOT NULL DEFAULT FALSE,
          ADD COLUMN IF NOT EXISTS low_stock_alert_state VARCHAR(16)
      `);
    })().catch((err) => {
      globalThis.__dashadminLowStockColumnsReady = undefined;
      throw err;
    });
  }
  await globalThis.__dashadminLowStockColumnsReady;
}

/**
 * Computes the next anti-spam alert state for a product based on total club stock.
 * - Fires once ("low") when stock drops into (0, threshold].
 * - Fires once ("zero") when stock hits <= 0.
 * - Resets to null silently once stock is replenished above threshold.
 */
export function computeLowStockTransition(params: {
  totalStock: number;
  threshold: number;
  enabled: boolean;
  prevState: LowStockAlertState;
}): { nextState: LowStockAlertState; notifyKind: "low" | "zero" | null } {
  const { totalStock, threshold, enabled, prevState } = params;

  if (!enabled || !Number.isFinite(threshold) || threshold <= 0) {
    return { nextState: null, notifyKind: null };
  }

  if (totalStock > threshold) {
    return { nextState: null, notifyKind: null };
  }

  if (totalStock <= 0) {
    return {
      nextState: "zero",
      notifyKind: prevState === "zero" ? null : "zero",
    };
  }

  // 0 < totalStock <= threshold
  if (prevState === null) {
    return { nextState: "low", notifyKind: "low" };
  }

  // Already notified ("low") or partially restored from "zero" still below threshold: no spam
  return { nextState: "low", notifyKind: null };
}

export function formatLowStockChatMessage(items: LowStockTriggeredItem[]): string {
  if (items.length === 0) return "";

  if (items.length === 1) {
    const item = items[0];
    if (item.kind === "zero") {
      return `🔴 Закончился товар: «${item.name}» — осталось 0 шт. (порог: ${item.threshold} шт.)`;
    }
    return `⚠️ Заканчивается товар: «${item.name}» — осталось ${item.totalStock} шт. (порог: ${item.threshold} шт.)`;
  }

  const lines = items.map((item) => {
    const icon = item.kind === "zero" ? "🔴" : "⚠️";
    const stockLabel = item.kind === "zero" ? "0 шт. (закончился)" : `${item.totalStock} шт.`;
    return `• ${icon} ${item.name} — ${stockLabel} (порог: ${item.threshold} шт.)`;
  });

  return `⚠️ Низкий остаток товаров (${items.length} поз.):\n${lines.join("\n")}`;
}

export function formatLowStockPushBody(items: LowStockTriggeredItem[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) {
    const item = items[0];
    return item.kind === "zero"
      ? `${item.name} — закончился (0 шт.)`
      : `${item.name} — осталось ${item.totalStock} шт. (порог ${item.threshold})`;
  }
  const preview = items
    .slice(0, 3)
    .map((i) => `${i.name} (${i.totalStock} шт.)`)
    .join(", ");
  const suffix = items.length > 3 ? ` и ещё ${items.length - 3}` : "";
  return `Заканчивается ${items.length} поз.: ${preview}${suffix}`;
}

/**
 * Checks total club stock for given products (or all alert-enabled products in the club),
 * updates anti-spam alert state atomically, and posts a single consolidated alert
 * to the club's "bar" chat topic + manager push notification.
 * Never throws so callers' stock operations are never blocked.
 */
export async function checkLowStockAlerts(
  clubId: number | string,
  productIds?: number[],
): Promise<void> {
  try {
    const numericClubId = Number(clubId);
    if (!Number.isInteger(numericClubId) || numericClubId <= 0) return;

    await ensureLowStockAlertColumns();

    const uniqueIds = Array.isArray(productIds)
      ? Array.from(new Set(productIds.map(Number).filter((id) => Number.isInteger(id) && id > 0)))
      : null;

    if (uniqueIds && uniqueIds.length === 0) return;

    const params: any[] = [numericClubId];
    const idFilter = uniqueIds ? `AND p.id = ANY($2::int[])` : "";
    if (uniqueIds) params.push(uniqueIds);

    const res = await query(
      `SELECT
         p.id,
         p.name,
         COALESCE(p.min_stock_level, 0)::int AS min_stock_level,
         COALESCE(p.low_stock_alert_enabled, FALSE) AS low_stock_alert_enabled,
         p.low_stock_alert_state,
         COALESCE(
           (SELECT SUM(ws.quantity)
            FROM warehouse_stock ws
            JOIN warehouses w ON w.id = ws.warehouse_id
            WHERE ws.product_id = p.id AND w.club_id = p.club_id),
           p.current_stock,
           0
         )::int AS total_stock
       FROM warehouse_products p
       WHERE p.club_id = $1
         AND p.deleted_at IS NULL
         AND p.is_active = TRUE
         AND (COALESCE(p.low_stock_alert_enabled, FALSE) = TRUE OR p.low_stock_alert_state IS NOT NULL)
         ${idFilter}`,
      params,
    );

    if (res.rows.length === 0) return;

    const triggered: LowStockTriggeredItem[] = [];

    for (const row of res.rows) {
      const prevState: LowStockAlertState =
        row.low_stock_alert_state === "low" || row.low_stock_alert_state === "zero"
          ? row.low_stock_alert_state
          : null;
      const totalStock = Number(row.total_stock || 0);
      const threshold = Number(row.min_stock_level || 0);
      const enabled = Boolean(row.low_stock_alert_enabled);

      const { nextState, notifyKind } = computeLowStockTransition({
        totalStock,
        threshold,
        enabled,
        prevState,
      });

      if (nextState === prevState) continue;

      // Atomic compare-and-swap so concurrent receipts never send duplicate alerts
      const updateRes = await query(
        `UPDATE warehouse_products
         SET low_stock_alert_state = $1
         WHERE id = $2
           AND club_id = $3
           AND low_stock_alert_state IS NOT DISTINCT FROM $4
         RETURNING id`,
        [nextState, row.id, numericClubId, prevState],
      );

      if ((updateRes.rowCount || 0) > 0 && notifyKind) {
        triggered.push({
          productId: Number(row.id),
          name: String(row.name || "Товар"),
          totalStock: Math.max(0, totalStock),
          threshold,
          kind: notifyKind,
        });
      }
    }

    if (triggered.length === 0) return;

    // Sort zero-stock items first for readability
    triggered.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, "ru") : a.kind === "zero" ? -1 : 1));

    const chatBody = formatLowStockChatMessage(triggered);
    await postSystemChatCard(numericClubId, "bar", {
      messageType: "system",
      body: chatBody,
    });

    const clubRes = await query(`SELECT name FROM clubs WHERE id = $1`, [numericClubId]);
    const clubName = clubRes.rows[0]?.name || "Клуб";

    await notifyClubManagers({
      clubId: numericClubId,
      eventKey: "low_stock",
      title: `${clubName} · Остатки склада`,
      body: formatLowStockPushBody(triggered),
      url:
        triggered.length === 1
          ? `/clubs/${numericClubId}/inventory/products/${triggered[0].productId}`
          : `/clubs/${numericClubId}/inventory`,
      tag: `low-stock-${numericClubId}`,
      channelId: "dashadmin_alerts",
    });
  } catch (err) {
    console.error("[checkLowStockAlerts] Error:", err);
  }
}
