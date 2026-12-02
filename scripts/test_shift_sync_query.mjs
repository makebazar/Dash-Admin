import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function testShiftSyncQuery() {
  try {
    const clubId = 1;
    const pendingShiftsRes = await pool.query(
      `SELECT 
        s.id,
        s.club_id,
        s.check_in as opened_at,
        s.check_out as closed_at,
        COALESCE(s.cash_income, 0) as revenue_cash,
        COALESCE(s.card_income, 0) as revenue_card,
        (COALESCE(s.cash_income, 0) + COALESCE(s.card_income, 0)) as total_revenue,
        COALESCE(s.expenses, 0) as total_expenses,
        s.report_comment as admin_comment,
        s.status,
        u.full_name as closed_by_name
       FROM shifts s
       LEFT JOIN users u ON s.user_id = u.id
       WHERE s.club_id = $1 
         AND s.status IN ('CLOSED', 'VERIFIED')
         AND s.id::text NOT IN (
           SELECT DISTINCT related_shift_report_id::text 
           FROM finance_transactions 
           WHERE club_id = $1 AND related_shift_report_id IS NOT NULL
         )
       ORDER BY s.check_out DESC
       LIMIT 50`,
      [clubId]
    );

    console.log("Pending shifts count for club 1:", pendingShiftsRes.rows.length);
    console.log("Top 3 pending shifts:", pendingShiftsRes.rows.slice(0, 3));

  } catch (err) {
    console.error("Test shift sync query error:", err);
  } finally {
    await pool.end();
  }
}

testShiftSyncQuery();
