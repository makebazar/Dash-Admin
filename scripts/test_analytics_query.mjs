import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function testAnalytics() {
  try {
    const clubId = 1;
    const startDate = '2026-07-01';
    const endDate = '2026-07-31';

    const res1 = await pool.query(
      `SELECT
          SUM(CASE WHEN type = 'income' AND status = 'completed' THEN amount ELSE 0 END) as total_income,
          SUM(CASE WHEN type = 'expense' AND status = 'completed' THEN amount ELSE 0 END) as total_expense
       FROM finance_transactions
       WHERE club_id = $1 AND transaction_date BETWEEN $2 AND $3`,
      [clubId, startDate, endDate]
    );
    console.log("BETWEEN result for club 1 July:", res1.rows[0]);

    const res2 = await pool.query(
      `SELECT
          SUM(CASE WHEN type = 'income' AND status = 'completed' THEN amount ELSE 0 END) as total_income,
          SUM(CASE WHEN type = 'expense' AND status = 'completed' THEN amount ELSE 0 END) as total_expense
       FROM finance_transactions
       WHERE club_id = $1 AND transaction_date::date >= $2::date AND transaction_date::date <= $3::date`,
      [clubId, startDate, endDate]
    );
    console.log("DATE::date result for club 1 July:", res2.rows[0]);

    const res3 = await pool.query(
      `SELECT
          SUM(CASE WHEN type = 'income' AND status = 'completed' THEN amount ELSE 0 END) as total_income,
          SUM(CASE WHEN type = 'expense' AND status = 'completed' THEN amount ELSE 0 END) as total_expense
       FROM finance_transactions
       WHERE club_id = $1`,
      [clubId]
    );
    console.log("All-time result for club 1:", res3.rows[0]);

  } catch (err) {
    console.error("Test error:", err);
  } finally {
    await pool.end();
  }
}

testAnalytics();
