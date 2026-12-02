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
  const tables = ['promo_cases', 'promo_case_items', 'promo_player_inventory', 'promo_prize_queue', 'promo_tickets'];
  
  for (const table of tables) {
    try {
      const res = await pool.query(`
        SELECT column_name, data_type 
        FROM information_schema.columns 
        WHERE table_name = $1;
      `, [table]);
      console.log(`\nColumns in ${table}:`);
      console.table(res.rows);
    } catch (error) {
      console.error(`Error fetching columns for ${table}:`, error);
    }
  }
  await pool.end();
}

run();
