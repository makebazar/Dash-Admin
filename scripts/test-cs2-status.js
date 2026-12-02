const { Pool } = require('pg');
require('dotenv').config({ path: '.env.local' });
require('dotenv').config({ path: '.env' });

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
async function test() {
  try {
    const res = await pool.query(`
      SELECT id, map_name, match_format, team1_name, team2_name, status, port, server_ip,
             score1, score2, created_at,
             COALESCE(rcon_last_command, '') as rcon_last_command,
             COALESCE(rcon_last_response, '') as rcon_last_response,
             COALESCE(game_state, '') as game_state,
             COALESCE(config_data, '{}'::jsonb) as config_data
      FROM club_cs2_matches
      LIMIT 1;
    `);
    console.log('Success:', res.rows);
  } catch (err) {
    console.error('Error in query:', err.message);
  } finally {
    pool.end();
  }
}
test();
