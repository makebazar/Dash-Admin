import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function inspectShiftReportData() {
  try {
    const res = await pool.query(
      `SELECT id, report_data, cash_income, card_income, expenses, report_comment FROM shifts WHERE club_id = 1 AND report_data IS NOT NULL ORDER BY check_out DESC LIMIT 10`
    );
    console.log("Sample report_data JSONs:");
    res.rows.forEach((r, idx) => {
      console.log(`--- Shift #${idx + 1} (${r.id}) ---`);
      console.log("cash_income:", r.cash_income, "card_income:", r.card_income, "expenses:", r.expenses);
      console.log("report_data:", JSON.stringify(r.report_data, null, 2));
    });

  } catch (err) {
    console.error("Inspect error:", err);
  } finally {
    await pool.end();
  }
}

inspectShiftReportData();
