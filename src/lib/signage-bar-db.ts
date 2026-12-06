import { query } from "@/db";
import type { SignageBarCatalog } from "@/lib/signage-bar";

let barTableInitialized = false;

export async function ensureSignageBarTable() {
  if (barTableInitialized) return;
  await query(`
    CREATE TABLE IF NOT EXISTS club_signage_bar_slides (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      name VARCHAR(120) NOT NULL DEFAULT 'Барное меню',
      template_type VARCHAR(40) NOT NULL DEFAULT 'bar',
      config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_club_signage_bar_slides_club
      ON club_signage_bar_slides(club_id);
  `);
  barTableInitialized = true;
}

export async function loadClubBarCatalog(clubId: number | string): Promise<SignageBarCatalog> {
  const [warehousesRes, categoriesRes, productsRes] = await Promise.all([
    query(
      `
      SELECT id, name, COALESCE(is_default, false) AS is_default
      FROM warehouses
      WHERE club_id = $1
      ORDER BY is_default DESC, name ASC
      `,
      [clubId],
    ),
    query(
      `
      SELECT id, name
      FROM warehouse_categories
      WHERE club_id = $1
      ORDER BY name ASC
      `,
      [clubId],
    ),
    query(
      `
      WITH ProductStocks AS (
        SELECT
          ws.product_id,
          SUM(ws.quantity) AS total_stock,
          jsonb_object_agg(ws.warehouse_id::text, ws.quantity) AS stocks_by_warehouse
        FROM warehouse_stock ws
        JOIN warehouses w ON ws.warehouse_id = w.id
        WHERE w.club_id = $1
        GROUP BY ws.product_id
      )
      SELECT
        p.id,
        p.name,
        p.category_id,
        c.name AS category_name,
        COALESCE(p.selling_price, 0) AS selling_price,
        COALESCE(ps.total_stock, 0) AS total_stock,
        COALESCE(ps.stocks_by_warehouse, '{}'::jsonb) AS stocks_by_warehouse
      FROM warehouse_products p
      LEFT JOIN warehouse_categories c ON p.category_id = c.id
      LEFT JOIN ProductStocks ps ON ps.product_id = p.id
      WHERE p.club_id = $1
        AND p.deleted_at IS NULL
        AND COALESCE(p.is_active, true) = true
      ORDER BY p.name ASC
      `,
      [clubId],
    ),
  ]);

  return {
    warehouses: warehousesRes.rows.map((w: any) => ({
      id: Number(w.id),
      name: String(w.name || ""),
      isDefault: Boolean(w.is_default),
    })),
    categories: categoriesRes.rows.map((c: any) => ({
      id: Number(c.id),
      name: String(c.name || ""),
    })),
    products: productsRes.rows.map((p: any) => {
      const rawStocks =
        p.stocks_by_warehouse && typeof p.stocks_by_warehouse === "object"
          ? p.stocks_by_warehouse
          : {};
      const stocksByWarehouse: Record<string, number> = {};
      for (const [k, v] of Object.entries(rawStocks)) {
        stocksByWarehouse[k] = Number(v) || 0;
      }
      return {
        id: Number(p.id),
        name: String(p.name || ""),
        categoryId: p.category_id != null ? Number(p.category_id) : null,
        categoryName: p.category_name ? String(p.category_name) : null,
        sellingPrice: Number(p.selling_price) || 0,
        totalStock: Number(p.total_stock) || 0,
        stocksByWarehouse,
      };
    }),
  };
}
