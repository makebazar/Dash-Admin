import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function checkPendingShifts() {
  try {
    const res = await pool.query(
      `SELECT 
        s.id,
        s.club_id,
        s.check_in,
        s.check_out,
        s.status,
        s.cash_income,
        s.card_income,
        s.expenses,
        s.report_comment,
        u.full_name as admin_name
       FROM shifts s
       LEFT JOIN users u ON s.user_id = u.id
       WHERE s.club_id = 1 
         AND s.status IN ('CLOSED', 'VERIFIED')
         AND s.id::text NOT IN (
           SELECT DISTINCT related_shift_report_id::text 
           FROM finance_transactions 
           WHERE club_id = 1 AND related_shift_report_id IS NOT NULL
         )
       ORDER BY s.check_out DESC
       LIMIT 20`
    );
    console.log("Unsynced shifts count for club 1:", res.rows.length);
    console.log("Sample unsynced shifts:", res.rows.slice(0, 5));

  } catch (err) {
    console.error("Check error:", err);
  } finally {
    await pool.end();
  }
}

checkPendingShifts();
