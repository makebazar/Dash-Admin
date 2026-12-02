import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function inspectDuplicates() {
  try {
    const res = await pool.query(
      `SELECT 
        fc.id,
        fc.club_id,
        fc.name,
        fc.type,
        COUNT(ft.id) as tx_count
       FROM finance_categories fc
       LEFT JOIN finance_transactions ft ON ft.category_id = fc.id
       WHERE fc.is_active = true
       GROUP BY fc.id, fc.club_id, fc.name, fc.type
       ORDER BY fc.name, fc.id`
    );

    console.log("=== ALL ACTIVE CATEGORIES AND THEIR TRANSACTION COUNTS ===");
    res.rows.forEach(r => {
      console.log(`ID: ${r.id} | club_id: ${r.club_id} | Name: "${r.name}" (${r.type}) | Transactions: ${r.tx_count}`);
    });

  } catch (err) {
    console.error("Inspect duplicates error:", err);
  } finally {
    await pool.end();
  }
}

inspectDuplicates();
