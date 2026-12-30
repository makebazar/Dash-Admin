"use server";

import { query, getClient } from "@/db";
import { revalidatePath } from "next/cache";
import { normalizeInventorySettings } from "@/lib/inventory-settings";
import { assertUserCanAccessClub } from "./auth";
import { applyWarehouseStockDelta, getLockedWarehouseStock, logStockMovement } from "./stock";
import { checkReplenishmentNeeds } from "./replenishment";

export interface ExpiringBatchItem {
  batch_id: number;
  product_id: number;
  product_name: string;
  product_barcode: string | null;
  cost_price: number;
  selling_price: number;
  warehouse_id: number;
  warehouse_name: string;
  is_cashbox_warehouse: boolean;
  quantity: number;
  current_warehouse_stock: number;
  expiration_date: string;
  days_until_expiration: number;
  status: "EXPIRED" | "EXPIRING_SOON" | "FRESH";
}

export interface ExpirationSummary {
  expired_count: number;
  expired_items_qty: number;
  expired_total_cost: number;
  expiring_soon_count: number;
  expiring_soon_items_qty: number;
  items: ExpiringBatchItem[];
}

/**
 * Получение списка товаров/партий с истекающим или истекшим сроком годности
 */
export async function getExpiringProducts(
  clubId: string,
  daysThreshold: number = 3
): Promise<ExpirationSummary> {
  const client = await getClient();
  try {
    const clubSettingsRes = await client.query(
      `SELECT inventory_settings, COALESCE(timezone, 'Europe/Moscow') as timezone FROM clubs WHERE id = $1`,
      [clubId]
    );
    const invSettings = normalizeInventorySettings(clubSettingsRes.rows[0]?.inventory_settings);
    const clubTimezone: string = clubSettingsRes.rows[0]?.timezone || "Europe/Moscow";
    const cashboxWarehouseIds: number[] = Array.isArray(invSettings.cashbox_warehouse_ids)
      ? invSettings.cashbox_warehouse_ids
      : (invSettings.cashbox_warehouse_id ? [invSettings.cashbox_warehouse_id] : []);

    const res = await client.query(
      `
      SELECT 
        b.id as batch_id,
        b.product_id,
        p.name as product_name,
        p.barcode as product_barcode,
        COALESCE(p.cost_price, 0) as cost_price,
        COALESCE(p.selling_price, 0) as selling_price,
        b.warehouse_id,
        w.name as warehouse_name,
        b.quantity,
        COALESCE(ws.quantity, 0) as current_warehouse_stock,
        b.expiration_date::text as expiration_date,
        (b.expiration_date - (NOW() AT TIME ZONE $2)::date) as days_until_expiration
      FROM warehouse_product_batches b
      JOIN warehouse_products p ON b.product_id = p.id
      JOIN warehouses w ON b.warehouse_id = w.id
      LEFT JOIN warehouse_stock ws ON ws.product_id = b.product_id AND ws.warehouse_id = b.warehouse_id
      WHERE b.club_id = $1
        AND b.quantity > 0
        AND p.is_active = true
        AND p.track_expiration = true
        AND COALESCE(w.is_active, true) = true
        AND COALESCE(ws.quantity, 0) > 0
        AND COALESCE(p.current_stock, 0) > 0
      ORDER BY b.expiration_date ASC, b.id ASC, p.name ASC
      `,
      [clubId, clubTimezone]
    );

    // Reconcile stale batches per (product_id, warehouse_id) via FIFO:
    // if total batch quantity exceeds actual warehouse stock, the excess
    // was already sold/consumed from the oldest batches first.
    const totalBatchByKey = new Map<string, number>();
    for (const row of res.rows) {
      const key = `${row.product_id}:${row.warehouse_id}`;
      totalBatchByKey.set(key, (totalBatchByKey.get(key) || 0) + Number(row.quantity || 0));
    }
    const excessToSkipByKey = new Map<string, number>();
    for (const row of res.rows) {
      const key = `${row.product_id}:${row.warehouse_id}`;
      if (!excessToSkipByKey.has(key)) {
        const totalBatch = totalBatchByKey.get(key) || 0;
        const actualStock = Math.max(0, Number(row.current_warehouse_stock || 0));
        excessToSkipByKey.set(key, Math.max(0, totalBatch - actualStock));
      }
    }

    let expiredCount = 0;
    let expiredItemsQty = 0;
    let expiredTotalCost = 0;
    let expiringSoonCount = 0;
    let expiringSoonItemsQty = 0;

    const items: ExpiringBatchItem[] = [];
    for (const row of res.rows) {
      const key = `${row.product_id}:${row.warehouse_id}`;
      const rawQty = Number(row.quantity || 0);
      const excess = excessToSkipByKey.get(key) || 0;
      const skip = Math.min(rawQty, excess);
      if (skip > 0) {
        excessToSkipByKey.set(key, excess - skip);
      }

      const days = Number(row.days_until_expiration);
      const currentWhStock = Number(row.current_warehouse_stock || 0);
      const qty = Math.min(rawQty - skip, currentWhStock);
      if (qty <= 0) continue;

      const cost = Number(row.cost_price);
      const isCashbox = cashboxWarehouseIds.length === 0 || cashboxWarehouseIds.includes(Number(row.warehouse_id));

      let status: "EXPIRED" | "EXPIRING_SOON" | "FRESH" = "FRESH";
      if (days < 0) {
        status = "EXPIRED";
        expiredCount += 1;
        expiredItemsQty += qty;
        expiredTotalCost += cost * qty;
      } else if (days <= daysThreshold) {
        status = "EXPIRING_SOON";
        expiringSoonCount += 1;
        expiringSoonItemsQty += qty;
      }

      items.push({
        batch_id: row.batch_id,
        product_id: row.product_id,
        product_name: row.product_name,
        product_barcode: row.product_barcode,
        cost_price: cost,
        selling_price: Number(row.selling_price),
        warehouse_id: row.warehouse_id,
        warehouse_name: row.warehouse_name,
        is_cashbox_warehouse: isCashbox,
        quantity: qty,
        current_warehouse_stock: currentWhStock,
        expiration_date: row.expiration_date,
        days_until_expiration: days,
        status,
      });
    }

    return {
      expired_count: expiredCount,
      expired_items_qty: expiredItemsQty,
      expired_total_cost: Math.round(expiredTotalCost * 100) / 100,
      expiring_soon_count: expiringSoonCount,
      expiring_soon_items_qty: expiringSoonItemsQty,
      items,
    };
  } finally {
    client.release();
  }
}

/**
 * Списание партий методом FIFO при продажах / общих списаниях / корректировках
 */
export async function deductProductBatches(
  client: any,
  clubId: string | number | null,
  productId: number,
  warehouseId: number | null,
  quantityToDeduct: number
) {
  if (quantityToDeduct <= 0) return;

  const conditions = [`product_id = $1`, `quantity > 0`];
  const params: any[] = [productId];
  if (clubId !== null && clubId !== undefined) {
    params.push(clubId);
    conditions.push(`club_id = $${params.length}`);
  }
  if (warehouseId) {
    params.push(warehouseId);
    conditions.push(`warehouse_id = $${params.length}`);
  }

  const batchesRes = await client.query(
    `SELECT id, quantity FROM warehouse_product_batches
     WHERE ${conditions.join(" AND ")}
     ORDER BY expiration_date ASC, id ASC`,
    params
  );

  const rows = batchesRes?.rows ?? [];
  let remaining = quantityToDeduct;
  for (const batch of rows) {
    if (remaining <= 0) break;
    const batchQty = Number(batch.quantity);
    const take = Math.min(batchQty, remaining);

    await client.query(
      `UPDATE warehouse_product_batches SET quantity = quantity - $1 WHERE id = $2`,
      [take, batch.id]
    );
    remaining -= take;
  }
}

/**
 * Перенос партий методом FIFO при перемещении товара между складами
 */
export async function transferProductBatches(
  client: any,
  clubId: string | number,
  productId: number,
  sourceWarehouseId: number,
  targetWarehouseId: number,
  quantityToTransfer: number
) {
  if (quantityToTransfer <= 0 || sourceWarehouseId === targetWarehouseId) return;

  const batchesRes = await client.query(
    `SELECT id, quantity, supply_id, expiration_date::text as expiration_date
     FROM warehouse_product_batches
     WHERE club_id = $1 AND product_id = $2 AND warehouse_id = $3 AND quantity > 0
     ORDER BY expiration_date ASC, id ASC`,
    [clubId, productId, sourceWarehouseId]
  );

  const rows = batchesRes?.rows ?? [];
  let remaining = quantityToTransfer;
  for (const batch of rows) {
    if (remaining <= 0) break;
    const batchQty = Number(batch.quantity);
    const take = Math.min(batchQty, remaining);

    await client.query(
      `UPDATE warehouse_product_batches SET quantity = quantity - $1 WHERE id = $2`,
      [take, batch.id]
    );

    const existingTargetRes = await client.query(
      `SELECT id FROM warehouse_product_batches
       WHERE club_id = $1 AND product_id = $2 AND warehouse_id = $3 AND expiration_date = $4::date AND quantity > 0
       ORDER BY id ASC LIMIT 1`,
      [clubId, productId, targetWarehouseId, batch.expiration_date]
    );

    if (existingTargetRes?.rows?.length > 0) {
      await client.query(
        `UPDATE warehouse_product_batches SET quantity = quantity + $1 WHERE id = $2`,
        [take, existingTargetRes.rows[0].id]
      );
    } else {
      await client.query(
        `INSERT INTO warehouse_product_batches (club_id, product_id, warehouse_id, supply_id, quantity, expiration_date)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [clubId, productId, targetWarehouseId, batch.supply_id || null, take, batch.expiration_date]
      );
    }

    remaining -= take;
  }
}

/**
 * Списание просроченных товаров в 1 клик
 */
export async function writeOffExpiredBatches(
  clubId: string,
  userId: string,
  batchIds: number[],
  notes?: string,
  shiftId?: string
) {
  await assertUserCanAccessClub(clubId, userId);
  if (!batchIds || batchIds.length === 0) {
    throw new Error("Не выбрано ни одной позиции для списания");
  }

  const client = await getClient();
  try {
    await client.query("BEGIN");

    const batchesRes = await client.query(
      `SELECT b.id, b.product_id, b.warehouse_id, b.quantity, p.name, p.barcode, COALESCE(p.cost_price, 0) as cost_price
       FROM warehouse_product_batches b
       JOIN warehouse_products p ON b.product_id = p.id
       WHERE b.id = ANY($1) AND b.club_id = $2 AND b.quantity > 0`,
      [batchIds, clubId]
    );

    if (batchesRes.rows.length === 0) {
      throw new Error("Указанные партии не найдены или уже списаны");
    }

    const clubSettingsRes = await client.query(
      `SELECT inventory_settings FROM clubs WHERE id = $1`,
      [clubId]
    );
    const invSettings = normalizeInventorySettings(clubSettingsRes.rows[0]?.inventory_settings);
    const cashboxWarehouseIds: number[] = Array.isArray(invSettings.cashbox_warehouse_ids)
      ? invSettings.cashbox_warehouse_ids
      : [];

    const ssDisposalItems: { id: number; quantity: number }[] = [];

    for (const item of batchesRes.rows) {
      const whId = Number(item.warehouse_id);
      const batchQty = Number(item.quantity);

      // Обнуляем партию
      await client.query(
        `UPDATE warehouse_product_batches SET quantity = 0 WHERE id = $1`,
        [item.id]
      );

      // Не списываем больше фактического остатка на складе
      const currentWhStock = await getLockedWarehouseStock(client, whId, item.product_id);
      const qty = Math.min(batchQty, Math.max(0, currentWhStock));
      if (qty <= 0) continue;

      // Уменьшаем остаток на складе (партия уже обнулена выше)
      const { previousStock, newStock } = await applyWarehouseStockDelta(
        client,
        whId,
        item.product_id,
        -qty,
        { skipBatchDeduction: true }
      );

      // Обновляем текущий остаток товара
      await client.query(
        `UPDATE warehouse_products
         SET current_stock = (SELECT COALESCE(SUM(quantity), 0) FROM warehouse_stock WHERE product_id = $1)
         WHERE id = $1`,
        [item.product_id]
      );

      await logStockMovement(
        client,
        clubId,
        userId,
        item.product_id,
        -qty,
        previousStock,
        newStock,
        "WRITE_OFF",
        notes || "Списание по истечению срока годности",
        "WRITE_OFF",
        null,
        shiftId || null,
        whId,
        item.cost_price
      );

      // Проверяем SmartShell
      const isCashbox = cashboxWarehouseIds.length === 0 || cashboxWarehouseIds.includes(whId);
      if (isCashbox && invSettings.smartshell_integration_enabled) {
        try {
          const { getSmartShellClientForClub } = await import("@/lib/smartshell/shift-sync");
          const ssClient = await getSmartShellClientForClub(clubId);
          if (ssClient) {
            const goodId = await ssClient.resolveGoodId({ name: item.name, barcode: item.barcode });
            if (goodId) {
              ssDisposalItems.push({ id: goodId, quantity: qty });
            }
          }
        } catch (ssErr) {
          console.warn("SmartShell resolveGoodId error in writeOffExpiredBatches:", ssErr);
        }
      }
    }

    // Синхронизация списания со SmartShell
    if (ssDisposalItems.length > 0 && invSettings.smartshell_integration_enabled) {
      try {
        const { getSmartShellClientForClub } = await import("@/lib/smartshell/shift-sync");
        const ssClient = await getSmartShellClientForClub(clubId);
        if (ssClient) {
          await ssClient.changeGoodsQuantity({
            items: ssDisposalItems,
            operation: "DISPOSAL",
            comment: `Списание просрочки в DashAdmin: -${ssDisposalItems.reduce((s, i) => s + i.quantity, 0)} шт`,
          });
        }
      } catch (ssErr) {
        console.error("SmartShell writeOffExpiredBatches DISPOSAL error:", ssErr);
      }
    }

    await client.query("COMMIT");

    await checkReplenishmentNeeds(clubId);

    revalidatePath(`/clubs/${clubId}/inventory`);
    revalidatePath(`/employee/clubs/${clubId}`);

    return { success: true, count: batchesRes.rows.length };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
