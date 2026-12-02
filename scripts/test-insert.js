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
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // Fetch a player ID to test with
    const playerRes = await client.query('SELECT id FROM promo_players LIMIT 1');
    if (playerRes.rows.length === 0) {
      console.log('No player found, cannot test insert.');
      return;
    }
    const playerId = playerRes.rows[0].id;
    console.log('Testing ticket insert for player:', playerId);
    
    const res = await client.query(
      `INSERT INTO promo_tickets (player_id, club_id, status, source, expires_at)
       SELECT $1::uuid, $2::int, 'available', 'case_reward', NULL
       FROM generate_series(1, $3)`,
      [playerId, 1, 3]
    );
    console.log('Inserted successfully. Rows affected:', res.rowCount);
    
    await client.query('ROLLBACK'); // Roll back so we don't pollute database
    console.log('Transaction rolled back.');
  } catch (error) {
    console.error('Insert test failed:', error);
  } finally {
    client.release();
    await pool.end();
  }
}

run();
