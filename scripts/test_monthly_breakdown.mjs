import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function testMonths() {
  try {
    const res = await pool.query(
      `SELECT
          DATE_TRUNC('month', transaction_date) as month,
          COUNT(*) as tx_count,
          SUM(CASE WHEN type = 'income' AND status = 'completed' THEN amount ELSE 0 END) as income,
          SUM(CASE WHEN type = 'expense' AND status = 'completed' THEN amount ELSE 0 END) as expense
       FROM finance_transactions
       WHERE club_id = 1
       GROUP BY DATE_TRUNC('month', transaction_date)
       ORDER BY month DESC`
    );
    console.log("Monthly breakdown for club 1:", res.rows);

  } catch (err) {
    console.error("Test error:", err);
  } finally {
    await pool.end();
  }
}

testMonths();
