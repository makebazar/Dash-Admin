const { Pool } = require('pg');
const path = require('path');
const dotenv = require('dotenv');

// Load .env from root
const envPath = path.join(__dirname, '..', '.env');
dotenv.config({ path: envPath });

if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set in .env');
    process.exit(1);
}

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
});

async function run() {
  try {
    console.log('Adding club_service_id column to promo_case_items...');
    await pool.query(`
      ALTER TABLE promo_case_items 
      ADD COLUMN IF NOT EXISTS club_service_id INTEGER;
    `);
    console.log('Column added successfully.');
  } catch (error) {
    console.error('Failed to add column:', error);
  } finally {
    await pool.end();
  }
}

run();
