const { Pool } = require('pg');
require('dotenv').config({ path: '.env.local' });
require('dotenv').config({ path: '.env' });

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
async function test() {
  try {
    const q1 = await pool.query(
      `SELECT club_id, lan_ip, base_port, max_instances, instances_data, last_heartbeat,
              (last_heartbeat > NOW() - INTERVAL '15 seconds') as is_online
       FROM club_cs2_agents
       WHERE club_id = $1`,
      [1]
    );
    console.log('Agent query success:', q1.rows);

    const q2 = await pool.query(
      `SELECT id, map_name, match_format, team1_name, team2_name, status, port, server_ip,
              score1, score2, created_at,
              COALESCE(rcon_last_command, '') as rcon_last_command,
              COALESCE(rcon_last_response, '') as rcon_last_response,
              COALESCE(game_state, '') as game_state,
              COALESCE(config_data, '{}'::jsonb) as config_data
       FROM club_cs2_matches
       WHERE club_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [1]
    );
    console.log('Matches query success. Count:', q2.rows.length);
  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    pool.end();
  }
}
test();
