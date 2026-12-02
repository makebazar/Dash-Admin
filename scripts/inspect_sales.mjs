import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function inspectSales() {
  try {
    console.log("=== PRODUCT SALES JOINED WITH WAREHOUSE_PRODUCTS FOR CLUB 1 ===");
    const sales = await pool.query(
      `SELECT 
        COUNT(ps.id) as sales_count,
        SUM(ps.quantity) as total_qty,
        SUM(ps.quantity * ps.sold_at_price) as total_revenue,
        SUM(ps.quantity * wp.cost_price) as total_cogs
       FROM product_sales ps
       JOIN warehouse_products wp ON ps.product_id = wp.id
       WHERE wp.club_id = 1`
    );
    console.log(sales.rows);

  } catch (err) {
    console.error("Inspect sales error:", err);
  } finally {
    await pool.end();
  }
}

inspectSales();
