import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function checkCategoryNullable() {
  try {
    const res = await pool.query(
      `SELECT column_name, is_nullable, data_type 
       FROM information_schema.columns 
       WHERE table_name = 'finance_transactions' AND column_name = 'category_id'`
    );
    console.log(res.rows);
  } catch (err) {
    console.error(err);
  } finally {
    await pool.end();
  }
}

checkCategoryNullable();
