import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function inspectProductCosts() {
  try {
    console.log("=== ALL COLUMNS OF PRODUCTS TABLE ===");
    const cols = await pool.query(
      `SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'products'`
    );
    console.log(cols.rows.map(c => c.column_name));

    console.log("\n=== SAMPLE PRODUCTS ===");
    const sample = await pool.query(
      `SELECT * FROM products LIMIT 5`
    );
    console.log(sample.rows);

    console.log("\n=== ALL WAREHOUSE / INVENTORY TABLES ===");
    const tables = await pool.query(
      `SELECT table_name FROM information_schema.tables 
       WHERE table_name LIKE '%inventory%' 
          OR table_name LIKE '%supply%' 
          OR table_name LIKE '%stock%' 
          OR table_name LIKE '%product%'`
    );
    console.log(tables.rows.map(r => r.table_name));

  } catch (err) {
    console.error("Inspect error:", err);
  } finally {
    await pool.end();
  }
}

inspectProductCosts();
