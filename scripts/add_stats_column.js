const { Pool } = require('pg');
require('dotenv').config({ path: '.env.local' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.query("ALTER TABLE club_cs2_matches ADD COLUMN IF NOT EXISTS match_stats JSONB DEFAULT '{}'::jsonb").then(() => {
  console.log('Column added');
  pool.end();
});
