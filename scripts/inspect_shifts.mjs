import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function inspectShifts() {
  try {
    const shiftReports = await pool.query(
      `SELECT * FROM shift_reports WHERE club_id = 1 ORDER BY id DESC LIMIT 20`
    );
    console.log("shift_reports for club 1:", shiftReports.rows);

    const shiftsTable = await pool.query(
      `SELECT * FROM shifts WHERE club_id = 1 ORDER BY id DESC LIMIT 20`
    );
    console.log("shifts table for club 1:", shiftsTable.rows);

    const allShiftReports = await pool.query(
      `SELECT id, club_id, status, opened_at, closed_at, total_revenue FROM shift_reports ORDER BY id DESC LIMIT 20`
    );
    console.log("All recent shift_reports across all clubs:", allShiftReports.rows);

    const allShifts = await pool.query(
      `SELECT id, club_id, shift_report_id, status FROM shifts ORDER BY id DESC LIMIT 20`
    );
    console.log("All recent shifts across all clubs:", allShifts.rows);

  } catch (err) {
    console.error("Inspect shifts error:", err);
  } finally {
    await pool.end();
  }
}

inspectShifts();
