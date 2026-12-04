import type { InventorySettings as NormalizedInventorySettings } from "@/lib/inventory-settings";
import { normalizeInventorySettings, getShiftZoneLabel } from "@/lib/inventory-settings";
import { query, getClient } from "@/db";
import type { PriceTagSettings, PriceTagTemplate } from "./types";
import { requireClubAccess, requireSessionUserId } from "./auth";

export async function calculateAnalytics(clubId: string) {
  await requireClubAccess(clubId);
  const client = await import("@/db").then((m) => m.getClient());
  try {
    await client.query("BEGIN");

    await client.query(
      `
            UPDATE warehouse_products p
            SET sales_velocity = COALESCE((
                WITH FirstSale AS (
                    SELECT product_id, MIN(created_at) as first_sale_date
                    FROM warehouse_stock_movements
                    WHERE type = 'SALE'
                      AND COALESCE(related_entity_type, '') != 'SHIFT_RECEIPT_VOID'
                    GROUP BY product_id
                ),
                NetSales AS (
                    SELECT
                        m.product_id,
                        SUM(
                            CASE
                                WHEN m.type = 'SALE' AND COALESCE(m.related_entity_type, '') = 'SHIFT_RECEIPT_VOID' THEN -ABS(m.change_amount)
                                WHEN m.type = 'RETURN' THEN -ABS(m.change_amount)
                                WHEN m.type = 'SALE' THEN ABS(m.change_amount)
                                ELSE 0
                            END
                        )::numeric as net_units
                    FROM warehouse_stock_movements m
                    LEFT JOIN shift_receipts sr ON m.related_entity_type = 'SHIFT_RECEIPT' AND m.related_entity_id = sr.id
                    WHERE m.created_at > NOW() - INTERVAL '30 days'
                      AND m.type IN ('SALE', 'RETURN')
                      AND COALESCE(sr.counts_in_revenue, true) = true
                    GROUP BY m.product_id
                )
                SELECT
                    GREATEST(0, ns.net_units) /
                    GREATEST(1, LEAST(30, CEIL(EXTRACT(EPOCH FROM (NOW() - fs.first_sale_date)) / 86400.0)))
                FROM FirstSale fs
                JOIN NetSales ns ON ns.product_id = fs.product_id
                WHERE fs.product_id = p.id
                GROUP BY fs.first_sale_date, ns.net_units
            ), 0)
            WHERE club_id = $1
        `,
      [clubId],
    );

    await client.query(
      `
            WITH ProductRevenue AS (
                SELECT
                    p.id as product_id,
                    COALESCE(SUM(
                        CASE
                            WHEN m.type = 'SALE' AND COALESCE(m.related_entity_type, '') = 'SHIFT_RECEIPT_VOID'
                                THEN -ABS(m.change_amount) * COALESCE(m.price_at_time, p.selling_price)
                            WHEN m.type = 'RETURN'
                                THEN -ABS(m.change_amount) * COALESCE(m.price_at_time, p.selling_price)
                            WHEN m.type = 'SALE'
                                THEN ABS(m.change_amount) * COALESCE(m.price_at_time, p.selling_price)
                            ELSE 0
                        END
                    ), 0) as total_revenue
                FROM warehouse_products p
                LEFT JOIN warehouse_stock_movements m ON p.id = m.product_id
                    AND m.type IN ('SALE', 'RETURN')
                    AND m.created_at > NOW() - INTERVAL '30 days'
                LEFT JOIN shift_receipts sr ON m.related_entity_type = 'SHIFT_RECEIPT' AND m.related_entity_id = sr.id
                WHERE p.club_id = $1 AND p.is_active = true
                  AND COALESCE(sr.counts_in_revenue, true) = true
                GROUP BY p.id
            ),
            TotalStats AS (
                SELECT SUM(total_revenue) as grand_total FROM ProductRevenue
            ),
            RankedProducts AS (
                SELECT
                    product_id,
                    total_revenue,
                    CASE
                        WHEN grand_total = 0 THEN 'C'
                        WHEN (SUM(total_revenue) OVER (ORDER BY total_revenue DESC) - total_revenue) < grand_total * 0.8 THEN 'A'
                        WHEN (SUM(total_revenue) OVER (ORDER BY total_revenue DESC) - total_revenue) < grand_total * 0.95 THEN 'B'
                        ELSE 'C'
                    END as new_abc_category
                FROM ProductRevenue, TotalStats
            )
            UPDATE warehouse_products wp
            SET abc_category = rp.new_abc_category
            FROM RankedProducts rp
            WHERE wp.id = rp.product_id
        `,
      [clubId],
    );

    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    console.error(e);
  } finally {
    client.release();
  }
}

export async function getSalesAnalytics(clubId: string, limit: number = 500, monthStr?: string) {
  await requireClubAccess(clubId);
  let preferredMetricKey: string | null = null;
  try {
    const s = await query(
      `SELECT inventory_settings FROM clubs WHERE id = $1`,
      [clubId],
    );
    preferredMetricKey =
      s.rows[0]?.inventory_settings?.employee_default_metric_key || null;
  } catch {
    // Best effort: fall back to legacy keys.
  }
  // Get both sales and returns
  const res = await query(
    `
        SELECT
            sm.*,
            p.name as product_name,
            p.selling_price as current_price,
            p.cost_price as cost_price_snapshot,
            COALESCE(sm.price_at_time, p.selling_price) as price_at_time,
            u.full_name as user_name,
            su.full_name as shift_employee_name,
            s.check_in as shift_start,
            s.check_out as shift_end,
            s.id as shift_id_raw,
            COALESCE(
                CASE
                    WHEN (s.report_data ->> $3::text) ~ '^[0-9]+(\\.[0-9]+)?$' THEN (s.report_data ->> $3::text)::numeric
                    ELSE NULL
                END,
                CASE
                    WHEN (s.report_data ->> 'bar_revenue') ~ '^[0-9]+(\\.[0-9]+)?$' THEN (s.report_data ->> 'bar_revenue')::numeric
                    ELSE NULL
                END,
                CASE
                    WHEN (s.report_data ->> 'total_revenue') ~ '^[0-9]+(\\.[0-9]+)?$' THEN (s.report_data ->> 'total_revenue')::numeric
                    ELSE NULL
                END,
                inv.reported_revenue,
                0
            ) as shift_reported_revenue,
            inv.calculated_revenue as shift_calculated_revenue,
            inv.revenue_difference as shift_revenue_difference,
            -- Mark returns
            CASE WHEN sm.type = 'RETURN' THEN true ELSE false END as is_return,
            sm.reason as return_reason,
            sr.payment_type as receipt_payment_type,
            (SELECT full_name FROM users WHERE id = sr.salary_target_user_id) as salary_target_user_name
        FROM warehouse_stock_movements sm
        JOIN warehouse_products p ON sm.product_id = p.id
        LEFT JOIN users u ON sm.user_id = u.id
        LEFT JOIN shifts s ON sm.shift_id = s.id
        LEFT JOIN users su ON s.user_id = su.id
        LEFT JOIN LATERAL (
            SELECT
                wi.reported_revenue,
                wi.calculated_revenue,
                wi.revenue_difference
            FROM warehouse_inventories wi
            WHERE wi.shift_id = s.id
              AND wi.club_id = $1
            ORDER BY
                CASE WHEN wi.status = 'CLOSED' THEN 0 ELSE 1 END,
                wi.closed_at DESC NULLS LAST,
                wi.started_at DESC,
                wi.id DESC
            LIMIT 1
        ) inv ON TRUE
        -- Join for voided and non-revenue receipts
        LEFT JOIN shift_receipts sr ON sm.related_entity_type = 'SHIFT_RECEIPT' AND sm.related_entity_id = sr.id
        WHERE sm.club_id = $1
          AND sm.type IN ('SALE', 'RETURN')  -- Include both sales and returns
          AND COALESCE(sm.related_entity_type, '') != 'SHIFT_RECEIPT_VOID'
          AND (sr.id IS NULL OR sr.voided_at IS NULL)
          AND ($4::text IS NULL OR TO_CHAR(sm.created_at, 'YYYY-MM') = $4::text)
        ORDER BY sm.created_at DESC
        LIMIT $2
    `,
    [clubId, limit, preferredMetricKey, monthStr || null],
  );
  return res.rows;
}

export async function getMetrics() {
  await requireSessionUserId();
  const res = await query(
    `SELECT key, label FROM system_metrics WHERE type = 'MONEY' ORDER BY label`,
  );
  return res.rows as { key: string; label: string }[];
}

export async function getClubSettings(clubId: string) {
  await requireClubAccess(clubId);
  const res = await query(
    `
        SELECT id, owner_id, inventory_settings
        FROM clubs
        WHERE id = $1
    `,
    [clubId],
  );
  return {
    ...res.rows[0],
    inventory_settings: normalizeInventorySettings(
      res.rows[0]?.inventory_settings,
    ),
  } as {
    id: number;
    owner_id: string;
    inventory_settings: NormalizedInventorySettings & {
      price_tag_template?: PriceTagTemplate;
      price_tag_settings?: PriceTagSettings;
    };
  };
}

export interface AbcAnalysisPeriod {
  month?: string;
  dateFrom?: string;
  dateTo?: string;
  days?: number;
}

export interface InventoryPeriodSummary {
  start_stock_units: number;
  end_stock_units: number;
  end_stock_cost: number;
  end_stock_value: number;
  supplied_units: number;
  supplied_cost: number;
  loss_units: number;
}

function buildPeriodBoundsSql(
  period: AbcAnalysisPeriod | undefined,
  params: Array<string | number>,
): { startExpr: string; endExpr: string; movementFilterSql: string } {
  if (period?.month && /^\d{4}-\d{2}$/.test(period.month)) {
    params.push(`${period.month}-01`);
    const idx = params.length;
    const startExpr = `$${idx}::date`;
    const endExpr = `($${idx}::date + INTERVAL '1 month')`;
    return {
      startExpr,
      endExpr,
      movementFilterSql: `m.created_at >= ${startExpr} AND m.created_at < ${endExpr}`,
    };
  }

  if (period?.dateFrom && period?.dateTo) {
    params.push(period.dateFrom);
    const fromIdx = params.length;
    params.push(period.dateTo);
    const toIdx = params.length;
    const startExpr = `$${fromIdx}::date`;
    const endExpr = `($${toIdx}::date + INTERVAL '1 day')`;
    return {
      startExpr,
      endExpr,
      movementFilterSql: `m.created_at >= ${startExpr} AND m.created_at < ${endExpr}`,
    };
  }

  const days =
    period?.days && Number.isFinite(period.days) && period.days > 0
      ? Math.floor(period.days)
      : 30;
  params.push(days);
  const idx = params.length;
  const startExpr = `(NOW() - ($${idx}::text || ' days')::interval)`;
  const endExpr = `NOW()`;
  return {
    startExpr,
    endExpr,
    movementFilterSql: `m.created_at >= ${startExpr} AND m.created_at <= ${endExpr}`,
  };
}

export async function getInventoryPeriodSummary(
  clubId: string,
  period?: AbcAnalysisPeriod,
): Promise<InventoryPeriodSummary> {
  await requireClubAccess(clubId);
  const client = await getClient();
  try {
    const queryParams: Array<string | number> = [clubId];
    const { startExpr, endExpr, movementFilterSql } = buildPeriodBoundsSql(
      period,
      queryParams,
    );

    const res = await client.query(
      `
      WITH ProductDeltaSinceStart AS (
        SELECT
          m.product_id,
          COALESCE(SUM(CASE WHEN m.created_at >= ${startExpr} THEN m.change_amount ELSE 0 END), 0) as delta_since_start,
          COALESCE(SUM(CASE WHEN m.created_at >= ${endExpr} THEN m.change_amount ELSE 0 END), 0) as delta_since_end
        FROM warehouse_stock_movements m
        JOIN warehouse_products p ON p.id = m.product_id
        WHERE p.club_id = $1 AND p.is_active = true
        GROUP BY m.product_id
      ),
      StockAtBoundaries AS (
        SELECT
          COALESCE(SUM(GREATEST(0, COALESCE(p.current_stock, 0) - COALESCE(d.delta_since_start, 0))), 0) as start_stock_units,
          COALESCE(SUM(GREATEST(0, COALESCE(p.current_stock, 0) - COALESCE(d.delta_since_end, 0))), 0) as end_stock_units,
          COALESCE(SUM(GREATEST(0, COALESCE(p.current_stock, 0) - COALESCE(d.delta_since_end, 0)) * COALESCE(p.cost_price, 0)), 0) as end_stock_cost,
          COALESCE(SUM(GREATEST(0, COALESCE(p.current_stock, 0) - COALESCE(d.delta_since_end, 0)) * COALESCE(p.selling_price, 0)), 0) as end_stock_value
        FROM warehouse_products p
        LEFT JOIN ProductDeltaSinceStart d ON d.product_id = p.id
        WHERE p.club_id = $1 AND p.is_active = true
      ),
      PeriodMovements AS (
        SELECT
          COALESCE(SUM(CASE WHEN m.type = 'SUPPLY' OR m.related_entity_type = 'SUPPLY' THEN ABS(m.change_amount) ELSE 0 END), 0) as supplied_units,
          COALESCE(SUM(CASE WHEN m.type = 'SUPPLY' OR m.related_entity_type = 'SUPPLY' THEN ABS(m.change_amount) * COALESCE(sw.unit_cost, p.cost_price, 0) ELSE 0 END), 0) as supplied_cost,
          COALESCE(SUM(CASE WHEN m.type = 'INVENTORY_LOSS' THEN ABS(m.change_amount) ELSE 0 END), 0) as loss_units
        FROM warehouse_stock_movements m
        JOIN warehouse_products p ON p.id = m.product_id
        LEFT JOIN LATERAL (
          SELECT SUM(wsi.total_cost) / NULLIF(SUM(wsi.quantity), 0) as unit_cost
          FROM warehouse_supply_items wsi
          WHERE m.related_entity_type = 'SUPPLY'
            AND wsi.supply_id = m.related_entity_id
            AND wsi.product_id = m.product_id
        ) sw ON true
        WHERE p.club_id = $1 AND p.is_active = true
          AND ${movementFilterSql}
      )
      SELECT
        s.start_stock_units,
        s.end_stock_units,
        s.end_stock_cost,
        s.end_stock_value,
        pm.supplied_units,
        pm.supplied_cost,
        pm.loss_units
      FROM StockAtBoundaries s
      CROSS JOIN PeriodMovements pm
      `,
      queryParams,
    );

    const row = res.rows[0] || {};
    return {
      start_stock_units: Number(row.start_stock_units || 0),
      end_stock_units: Number(row.end_stock_units || 0),
      end_stock_cost: Number(row.end_stock_cost || 0),
      end_stock_value: Number(row.end_stock_value || 0),
      supplied_units: Number(row.supplied_units || 0),
      supplied_cost: Number(row.supplied_cost || 0),
      loss_units: Number(row.loss_units || 0),
    };
  } catch (err) {
    console.error("getInventoryPeriodSummary error:", err);
    return {
      start_stock_units: 0,
      end_stock_units: 0,
      end_stock_cost: 0,
      end_stock_value: 0,
      supplied_units: 0,
      supplied_cost: 0,
      loss_units: 0,
    };
  } finally {
    client.release();
  }
}

export async function getAbcAnalysisData(
  clubId: string,
  period?: AbcAnalysisPeriod,
) {
  await requireClubAccess(clubId);
  const client = await getClient();
  try {
    const queryParams: Array<string | number> = [clubId];
    const { movementFilterSql: dateFilterSql } = buildPeriodBoundsSql(
      period,
      queryParams,
    );

    const res = await client.query(
      `
            WITH ReceiptCosts AS (
                SELECT receipt_id, product_id, MAX(cost_price_snapshot) as cost_price_snapshot
                FROM shift_receipt_items
                GROUP BY receipt_id, product_id
            ),
            ProductRevenue AS (
                SELECT
                    p.id as product_id,
                    p.name,
                    p.abc_category,
                    p.current_stock,
                    p.sales_velocity,
                    COALESCE(SUM(
                        CASE
                            WHEN m.type = 'SALE' AND COALESCE(m.related_entity_type, '') = 'SHIFT_RECEIPT_VOID'
                                THEN -ABS(m.change_amount) * COALESCE(m.price_at_time, p.selling_price)
                            WHEN m.type = 'RETURN'
                                THEN -ABS(m.change_amount) * COALESCE(m.price_at_time, p.selling_price)
                            WHEN m.type = 'SALE'
                                THEN ABS(m.change_amount) * COALESCE(m.price_at_time, p.selling_price)
                            ELSE 0
                        END
                    ), 0) as total_revenue,
                    COALESCE(SUM(
                        CASE
                            WHEN m.type = 'SALE' AND COALESCE(m.related_entity_type, '') = 'SHIFT_RECEIPT_VOID' THEN -ABS(m.change_amount)
                            WHEN m.type = 'RETURN' THEN -ABS(m.change_amount)
                            WHEN m.type = 'SALE' THEN ABS(m.change_amount)
                            ELSE 0
                        END
                    ), 0) as total_sold,
                    COALESCE(SUM(
                        CASE
                            WHEN m.type = 'SALE' AND COALESCE(m.related_entity_type, '') = 'SHIFT_RECEIPT_VOID'
                                THEN -ABS(m.change_amount) * (COALESCE(m.price_at_time, p.selling_price) - COALESCE(rc.cost_price_snapshot, p.cost_price))
                            WHEN m.type = 'RETURN'
                                THEN -ABS(m.change_amount) * (COALESCE(m.price_at_time, p.selling_price) - COALESCE(rc.cost_price_snapshot, p.cost_price))
                            WHEN m.type = 'SALE'
                                THEN ABS(m.change_amount) * (COALESCE(m.price_at_time, p.selling_price) - COALESCE(rc.cost_price_snapshot, p.cost_price))
                            ELSE 0
                        END
                    ), 0) as total_profit
                FROM warehouse_products p
                LEFT JOIN warehouse_stock_movements m ON p.id = m.product_id
                    AND m.type IN ('SALE', 'RETURN')
                    AND ${dateFilterSql}
                LEFT JOIN shift_receipts sr ON m.related_entity_type = 'SHIFT_RECEIPT' AND m.related_entity_id = sr.id
                LEFT JOIN ReceiptCosts rc ON rc.receipt_id = m.related_entity_id AND rc.product_id = p.id
                WHERE p.club_id = $1 AND p.is_active = true
                  AND COALESCE(sr.counts_in_revenue, true) = true
                GROUP BY p.id, p.name, p.abc_category, p.current_stock, p.sales_velocity
            ),
            TotalStats AS (
                SELECT SUM(total_revenue) as grand_total FROM ProductRevenue
            ),
            RankedProducts AS (
                SELECT
                    product_id,
                    name,
                    abc_category,
                    current_stock,
                    sales_velocity,
                    total_revenue,
                    total_sold,
                    total_profit,
                    (SELECT grand_total FROM TotalStats) as grand_total,
                    SUM(total_revenue) OVER (ORDER BY total_revenue DESC) as running_total
                FROM ProductRevenue
            )
            SELECT
                product_id,
                name,
                CASE
                    WHEN grand_total = 0 THEN 'C'
                    WHEN (running_total - total_revenue) < grand_total * 0.8 THEN 'A'
                    WHEN (running_total - total_revenue) < grand_total * 0.95 THEN 'B'
                    ELSE 'C'
                END as abc_category,
                total_revenue,
                total_sold,
                total_profit,
                CASE
                    WHEN total_revenue = 0 THEN 0
                    ELSE ROUND((total_profit / total_revenue * 100)::numeric, 1)
                END as margin_percent,
                CASE
                    WHEN sales_velocity = 0 THEN NULL
                    ELSE CEIL(current_stock / sales_velocity)
                END as days_left,
                grand_total,
                CASE
                    WHEN grand_total = 0 THEN 0
                    ELSE ROUND((total_revenue / NULLIF(grand_total, 0) * 100)::numeric, 2)
                END as revenue_share
            FROM RankedProducts
            WHERE total_revenue > 0
            ORDER BY total_revenue DESC
        `,
      queryParams,
    );

    return res.rows as {
      product_id: number;
      name: string;
      abc_category: string;
      total_revenue: number;
      total_sold: number;
      total_profit: number;
      margin_percent: number;
      days_left: number | null;
      grand_total: number;
      revenue_share: number;
    }[];
  } catch (err) {
    console.error(err);
    return [];
  } finally {
    client.release();
  }
}

export interface ProductProcurementForecast {
  product_id: number;
  sold_units: number;
  in_stock_days: number;
  daily_rate: number;
  last_supply_qty: number | null;
  last_supply_at: string | null;
  sellout_days: number | null;
}

export async function getProcurementForecast(
  clubId: string,
  periodDays: number = 14,
): Promise<Record<number, ProductProcurementForecast>> {
  await requireClubAccess(clubId);
  const safeDays = [7, 14, 30].includes(Number(periodDays)) ? Number(periodDays) : 14;
  const client = await getClient();
  try {
    const res = await client.query(
      `
      WITH Bounds AS (
        SELECT NOW() - ($2::int * INTERVAL '1 day') AS start_ts, NOW() AS end_ts
      ),
      ActiveProducts AS (
        SELECT id, COALESCE(current_stock, 0)::numeric AS current_stock
        FROM warehouse_products
        WHERE club_id = $1 AND deleted_at IS NULL
      ),
      PeriodSales AS (
        SELECT
          m.product_id,
          GREATEST(0, COALESCE(SUM(
            CASE
              WHEN m.type = 'SALE' AND COALESCE(m.related_entity_type, '') = 'SHIFT_RECEIPT_VOID' THEN -ABS(m.change_amount)
              WHEN m.type = 'RETURN' THEN -ABS(m.change_amount)
              WHEN m.type = 'SALE' THEN ABS(m.change_amount)
              ELSE 0
            END
          ), 0))::numeric AS sold_units
        FROM warehouse_stock_movements m
        JOIN ActiveProducts ap ON ap.id = m.product_id
        CROSS JOIN Bounds b
        LEFT JOIN shift_receipts sr ON m.related_entity_type = 'SHIFT_RECEIPT' AND m.related_entity_id = sr.id
        WHERE m.created_at >= b.start_ts
          AND m.type IN ('SALE', 'RETURN')
          AND COALESCE(sr.counts_in_revenue, true) = true
        GROUP BY m.product_id
      ),
      PeriodDelta AS (
        SELECT
          m.product_id,
          COALESCE(SUM(m.change_amount), 0)::numeric AS delta_units
        FROM warehouse_stock_movements m
        JOIN ActiveProducts ap ON ap.id = m.product_id
        CROSS JOIN Bounds b
        WHERE m.created_at >= b.start_ts
        GROUP BY m.product_id
      ),
      TimelinePoints AS (
        SELECT
          ap.id AS product_id,
          b.start_ts AS ts,
          0::bigint AS seq_id,
          GREATEST(0, ap.current_stock - COALESCE(pd.delta_units, 0)) AS stock_after
        FROM ActiveProducts ap
        CROSS JOIN Bounds b
        LEFT JOIN PeriodDelta pd ON pd.product_id = ap.id

        UNION ALL

        SELECT
          m.product_id,
          m.created_at AS ts,
          m.id::bigint AS seq_id,
          GREATEST(0, COALESCE(m.new_stock, 0))::numeric AS stock_after
        FROM warehouse_stock_movements m
        JOIN ActiveProducts ap ON ap.id = m.product_id
        CROSS JOIN Bounds b
        WHERE m.created_at >= b.start_ts
      ),
      TimelineSegments AS (
        SELECT
          product_id,
          ts,
          stock_after,
          COALESCE(
            LEAD(ts) OVER (PARTITION BY product_id ORDER BY ts ASC, seq_id ASC),
            (SELECT end_ts FROM Bounds)
          ) AS next_ts
        FROM TimelinePoints
      ),
      InStockCalc AS (
        SELECT
          product_id,
          LEAST(
            $2::numeric,
            GREATEST(
              0,
              COALESCE(SUM(
                CASE
                  WHEN stock_after > 0 THEN GREATEST(0, EXTRACT(EPOCH FROM (next_ts - ts)) / 86400.0)
                  ELSE 0
                END
              ), 0)
            )
          ) AS in_stock_days
        FROM TimelineSegments
        GROUP BY product_id
      ),
      LastSupply AS (
        SELECT DISTINCT ON (wsi.product_id)
          wsi.product_id,
          ws.id AS supply_id,
          ws.created_at AS last_supply_at,
          (
            SELECT COALESCE(SUM(wsi2.quantity), 0)
            FROM warehouse_supply_items wsi2
            WHERE wsi2.supply_id = ws.id AND wsi2.product_id = wsi.product_id
          )::numeric AS last_supply_qty
        FROM warehouse_supply_items wsi
        JOIN warehouse_supplies ws ON ws.id = wsi.supply_id
        JOIN ActiveProducts ap ON ap.id = wsi.product_id
        WHERE ws.club_id = $1
          AND COALESCE(ws.status, 'COMPLETED') != 'CANCELLED'
          AND ws.created_at >= NOW() - INTERVAL '90 days'
        ORDER BY wsi.product_id, ws.created_at DESC, ws.id DESC
      ),
      SelloutCalc AS (
        SELECT
          ls.product_id,
          MIN(m.created_at) AS sold_out_at
        FROM LastSupply ls
        JOIN warehouse_stock_movements m ON m.product_id = ls.product_id
        WHERE m.created_at > ls.last_supply_at
          AND m.new_stock <= 0
          AND m.previous_stock > 0
        GROUP BY ls.product_id
      )
      SELECT
        ap.id AS product_id,
        COALESCE(ps.sold_units, 0)::numeric AS sold_units,
        ROUND(COALESCE(isc.in_stock_days, 0)::numeric, 2) AS in_stock_days,
        CASE
          WHEN COALESCE(ps.sold_units, 0) <= 0 THEN 0
          ELSE ROUND((ps.sold_units / GREATEST(1.0, COALESCE(isc.in_stock_days, 1.0)))::numeric, 3)
        END AS daily_rate,
        ls.last_supply_qty,
        ls.last_supply_at,
        CASE
          WHEN ls.last_supply_at IS NOT NULL AND sc.sold_out_at IS NOT NULL AND sc.sold_out_at > ls.last_supply_at
            THEN ROUND((EXTRACT(EPOCH FROM (sc.sold_out_at - ls.last_supply_at)) / 86400.0)::numeric, 1)
          ELSE NULL
        END AS sellout_days
      FROM ActiveProducts ap
      LEFT JOIN PeriodSales ps ON ps.product_id = ap.id
      LEFT JOIN InStockCalc isc ON isc.product_id = ap.id
      LEFT JOIN LastSupply ls ON ls.product_id = ap.id
      LEFT JOIN SelloutCalc sc ON sc.product_id = ap.id
      `,
      [clubId, safeDays],
    );

    const map: Record<number, ProductProcurementForecast> = {};
    for (const row of res.rows) {
      const pid = Number(row.product_id);
      map[pid] = {
        product_id: pid,
        sold_units: Number(row.sold_units || 0),
        in_stock_days: Number(row.in_stock_days || 0),
        daily_rate: Number(row.daily_rate || 0),
        last_supply_qty: row.last_supply_qty !== null && row.last_supply_qty !== undefined ? Number(row.last_supply_qty) : null,
        last_supply_at: row.last_supply_at ? new Date(row.last_supply_at).toISOString() : null,
        sellout_days: row.sellout_days !== null && row.sellout_days !== undefined ? Number(row.sellout_days) : null,
      };
    }
    return map;
  } catch (err) {
    console.error("getProcurementForecast error:", err);
    return {};
  } finally {
    client.release();
  }
}