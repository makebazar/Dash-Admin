import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function deepInspectBar() {
  try {
    console.log("=== LIST OF ALL TABLES IN DB ===");
    const tables = await pool.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`
    );
    console.log(tables.rows.map(r => r.table_name));

    console.log("\n=== TRANSACTIONS FOR JULY 2026 FOR CLUB 1 ===");
    const julyTx = await pool.query(
      `SELECT ft.id, ft.amount, ft.type, ft.description, ft.notes, fc.name as category_name, ft.transaction_date 
       FROM finance_transactions ft
       JOIN finance_categories fc ON ft.category_id = fc.id
       WHERE ft.club_id = 1 AND ft.transaction_date >= '2026-07-01' AND ft.transaction_date <= '2026-07-31'
       ORDER BY ft.transaction_date DESC`
    );
    console.log("July transactions count:", julyTx.rows.length);
    console.log(julyTx.rows);

    console.log("\n=== SHIFTS FOR JULY 2026 FOR CLUB 1 ===");
    const julyShifts = await pool.query(
      `SELECT id, check_in, check_out, cash_income, card_income, report_data->>'Bar' as bar_sales
       FROM shifts
       WHERE club_id = 1 AND check_out >= '2026-07-01' AND check_out <= '2026-07-31'
       ORDER BY check_out DESC`
    );
    console.log("July shifts count:", julyShifts.rows.length);
    console.log("July shift bar sales sum:", julyShifts.rows.reduce((sum, r) => sum + parseFloat(r.bar_sales || 0), 0));

  } catch (err) {
    console.error("Deep inspect error:", err);
  } finally {
    await pool.end();
  }
}

deepInspectBar();
