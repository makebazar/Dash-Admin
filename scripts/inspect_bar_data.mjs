import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function inspectBarData() {
  try {
    console.log("=== FINANCE CATEGORIES FOR CLUB 1 ===");
    const categories = await pool.query(
      `SELECT id, name, type FROM finance_categories WHERE club_id = 1 OR club_id IS NULL ORDER BY type, name`
    );
    console.log(categories.rows);

    console.log("\n=== TRANSACTIONS BY CATEGORY FOR CLUB 1 ===");
    const catSums = await pool.query(
      `SELECT 
        fc.id,
        fc.name as category_name,
        fc.type,
        COUNT(ft.id) as tx_count,
        COALESCE(SUM(ft.amount), 0) as total_amount
       FROM finance_categories fc
       LEFT JOIN finance_transactions ft ON ft.category_id = fc.id AND ft.club_id = 1
       WHERE (fc.club_id = 1 OR fc.club_id IS NULL)
       GROUP BY fc.id, fc.name, fc.type
       ORDER BY total_amount DESC`
    );
    console.log(catSums.rows);

    console.log("\n=== BAR SALES SUMMED FROM SHIFTS REPORT_DATA ===");
    const shiftBar = await pool.query(
      `SELECT 
        COUNT(*) as shifts_count,
        COALESCE(SUM((report_data->>'Bar')::numeric), 0) as total_bar_sales
       FROM shifts 
       WHERE club_id = 1 AND report_data->>'Bar' IS NOT NULL`
    );
    console.log(shiftBar.rows);

  } catch (err) {
    console.error("Inspect Bar data error:", err);
  } finally {
    await pool.end();
  }
}

inspectBarData();
