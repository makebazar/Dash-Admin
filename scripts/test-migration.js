const { Pool } = require('pg');
require('dotenv').config({ path: '.env.local' });
require('dotenv').config({ path: '.env' });

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
async function test() {
  try {
    const res = await pool.query(`
      CREATE TABLE IF NOT EXISTS club_cs2_agents (
        club_id INT PRIMARY KEY REFERENCES clubs(id) ON DELETE CASCADE,
        status VARCHAR(32) DEFAULT 'online',
        lan_ip VARCHAR(64),
        base_port INT DEFAULT 27015,
        max_instances INT DEFAULT 4,
        instances_data JSONB DEFAULT '[]'::jsonb,
        last_heartbeat TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS club_cs2_matches (
        id VARCHAR(64) PRIMARY KEY,
        club_id INT NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
        map_name VARCHAR(64) NOT NULL,
        match_format VARCHAR(16) DEFAULT '5v5',
        team1_name VARCHAR(64) DEFAULT 'Команда 1',
        team2_name VARCHAR(64) DEFAULT 'Команда 2',
        status VARCHAR(32) DEFAULT 'starting',
        port INT DEFAULT 27015,
        server_ip VARCHAR(64),
        score1 INT DEFAULT 0,
        score2 INT DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );

      ALTER TABLE club_cs2_matches ADD COLUMN IF NOT EXISTS game_state VARCHAR(32) DEFAULT 'none';
      ALTER TABLE club_cs2_matches ADD COLUMN IF NOT EXISTS rcon_last_command VARCHAR(255);
      ALTER TABLE club_cs2_matches ADD COLUMN IF NOT EXISTS rcon_last_response TEXT;
      ALTER TABLE club_cs2_matches ADD COLUMN IF NOT EXISTS config_data JSONB DEFAULT '{}'::jsonb;
    `);
    console.log('Result:', res);
  } catch (err) {
    console.error('Error:', err);
  } finally {
    pool.end();
  }
}
test();
