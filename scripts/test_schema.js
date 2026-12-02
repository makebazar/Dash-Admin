const { Pool } = require('pg');
require('dotenv').config({ path: '.env.local' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'tournament_matches'").then(res => {
  console.log(res.rows.map(r => r.column_name));
  pool.end();
});
