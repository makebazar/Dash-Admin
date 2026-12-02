import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function inspectData() {
  try {
    const clubs = await pool.query(`SELECT id, name FROM clubs LIMIT 10`);
    console.log("Clubs:", clubs.rows);

    const accounts = await pool.query(`SELECT id, club_id, name, current_balance FROM finance_accounts LIMIT 10`);
    console.log("Accounts:", accounts.rows);

    const categories = await pool.query(`SELECT id, club_id, name, type FROM finance_categories LIMIT 10`);
    console.log("Categories count:", categories.rows.length);

    const txsCount = await pool.query(`SELECT COUNT(*), MIN(transaction_date), MAX(transaction_date) FROM finance_transactions`);
    console.log("Transactions Summary:", txsCount.rows);

    const sampleTxs = await pool.query(`SELECT id, club_id, amount, type, status, transaction_date, is_transfer, notes FROM finance_transactions ORDER BY transaction_date DESC LIMIT 10`);
    console.log("Sample Txs:", sampleTxs.rows);

    const shiftReports = await pool.query(`SELECT COUNT(*), status FROM shift_reports GROUP BY status`);
    console.log("Shift Reports:", shiftReports.rows);

    const recurring = await pool.query(`SELECT id, club_id, name, amount FROM recurring_payments`);
    console.log("Recurring Payments:", recurring.rows);

  } catch (err) {
    console.error("Inspection error:", err);
  } finally {
    await pool.end();
  }
}

inspectData();
