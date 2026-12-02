import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function inspectWarehouseProducts() {
  try {
    console.log("=== SAMPLE WAREHOUSE_PRODUCTS FOR CLUB 1 ===");
    const sample = await pool.query(
      `SELECT id, club_id, name, selling_price, cost_price, min_stock_level FROM warehouse_products WHERE club_id = 1 AND cost_price IS NOT NULL LIMIT 15`
    );
    console.log(sample.rows);

    console.log("\n=== WEIGHTED AVERAGE MARGIN IN WAREHOUSE_PRODUCTS FOR CLUB 1 ===");
    const avgMargin = await pool.query(
      `SELECT 
        COUNT(*) as total_items,
        AVG(selling_price) as avg_selling_price,
        AVG(cost_price) as avg_cost_price,
        AVG(CASE WHEN selling_price > 0 THEN (selling_price - cost_price) / selling_price * 100 ELSE NULL END) as avg_margin_percent
       FROM warehouse_products
       WHERE club_id = 1 AND is_active = true AND cost_price > 0`
    );
    console.log(avgMargin.rows);

    console.log("\n=== ALL MOVEMENT TYPES IN WAREHOUSE_STOCK_MOVEMENTS ===");
    const movements = await pool.query(
      `SELECT movement_type, COUNT(*) as cnt, SUM(quantity) as qty
       FROM warehouse_stock_movements 
       WHERE club_id = 1 
       GROUP BY movement_type`
    );
    console.log(movements.rows);

  } catch (err) {
    console.error("Inspect warehouse error:", err);
  } finally {
    await pool.end();
  }
}

inspectWarehouseProducts();
