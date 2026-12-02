import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function checkClub1Accounts() {
  try {
    const accounts = await pool.query(`SELECT * FROM finance_accounts WHERE club_id = 1`);
    console.log("Accounts for club 1:", accounts.rows);

    const categories = await pool.query(`SELECT * FROM finance_categories WHERE club_id = 1 OR club_id IS NULL`);
    console.log("Categories count:", categories.rows.length);

    const txWithoutAccount = await pool.query(`SELECT COUNT(*) FROM finance_transactions WHERE club_id = 1 AND account_id IS NULL`);
    console.log("Transactions without account_id:", txWithoutAccount.rows[0]);

  } catch (err) {
    console.error("Check error:", err);
  } finally {
    await pool.end();
  }
}

checkClub1Accounts();
