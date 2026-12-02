const { Pool } = require("pg");
require("dotenv").config({ path: ".env.local" });
require("dotenv").config({ path: ".env" });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function run() {
  const matchId = "dm-muy3ljvq-2c3770";
  const res = await pool.query(
    `SELECT * FROM club_cs2_matches WHERE id = $1`,
    [matchId]
  );
  console.log("MATCH:", JSON.stringify(res.rows[0], null, 2));

  const cmds = await pool.query(
    `SELECT * FROM club_cs2_commands WHERE match_id = $1 ORDER BY created_at ASC`,
    [matchId]
  );
  console.log("COMMANDS:", JSON.stringify(cmds.rows, null, 2));

  await pool.end();
}

run().catch(console.error);
