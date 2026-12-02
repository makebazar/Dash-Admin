const { Pool } = require('pg');
require('dotenv').config({ path: '.env.local' });
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.query("SELECT id, command_type, match_id FROM club_cs2_commands WHERE command_type = 'STOP_MATCH' ORDER BY id DESC LIMIT 5").then(res => {
  console.log(res.rows);
  pool.end();
});
