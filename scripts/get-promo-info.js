const { Pool } = require('pg');
const path = require('path');
const dotenv = require('dotenv');

const envPath = path.join(__dirname, '..', '.env');
dotenv.config({ path: envPath });

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function run() {
  try {
    // 1. Club 1 is the main active club - get its full promo settings
    const clubRes = await pool.query(`SELECT id, name, promo_settings FROM clubs WHERE id = 1`);
    const club = clubRes.rows[0];
    const settings = club.promo_settings || {};
    const serviceRules = settings.service_rules || [];
    const withdrawSteps = settings.withdraw_limit_steps || [];
    
    console.log('=== CLUB 1 SERVICE RULES ===');
    serviceRules.forEach(s => console.log(`  ID: ${s.id}, Name: ${s.name}`));

    console.log('\n=== WITHDRAW LIMIT STEPS ===');
    withdrawSteps.forEach(s => console.log(`  Amount: ${s.amount} -> ${s.percent}% limit`));

    // 2. Get player balances to understand the economy
    const balancesRes = await pool.query(`
      SELECT ppb.player_id, pp.full_name, ppb.bonus_balance, ppb.extra_withdraw_limit, ppb.total_xp
      FROM promo_player_balances ppb
      JOIN promo_players pp ON pp.id = ppb.player_id
      WHERE ppb.club_id = 1
      ORDER BY ppb.bonus_balance DESC
      LIMIT 20
    `);
    console.log('\n=== PLAYER BALANCES (Club 1) ===');
    console.table(balancesRes.rows);

    // 3. Check warehouse inventories for stock
    const colsRes = await pool.query(`
      SELECT table_name FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_name LIKE '%inventory%' OR table_name LIKE '%warehouse%'
    `);
    console.log('\n=== WAREHOUSE / INVENTORY TABLES ===');
    console.table(colsRes.rows);

    // 4. Get bar items from promo settings
    console.log('\n=== BAR ITEMS IN PROMO SETTINGS ===');
    const barItems = settings.bar_items || [];
    console.log('Bar items IDs configured:', barItems.map(b => b.id));
    
    if (barItems.length > 0) {
      const ids = barItems.map(b => b.id);
      const barProductsRes = await pool.query(`
        SELECT id, name, price FROM products WHERE id = ANY($1)
      `, [ids]);
      console.table(barProductsRes.rows);
    }

    // 5. Check promo_players levels
    const levelsRes = await pool.query(`
      SELECT pp.full_name, ppb.total_xp, ppb.bonus_balance
      FROM promo_players pp
      JOIN promo_player_balances ppb ON ppb.player_id = pp.id AND ppb.club_id = 1
      ORDER BY ppb.total_xp DESC
      LIMIT 15
    `);
    console.log('\n=== TOP PLAYERS BY XP ===');
    console.table(levelsRes.rows);
    
    // 6. Check existing cases
    const casesRes = await pool.query(`SELECT * FROM promo_cases WHERE club_id = 1`);
    console.log('\n=== EXISTING CASES (Club 1) ===');
    console.table(casesRes.rows);

    // 7. Promo history to understand avg spend
    const histRes = await pool.query(`
      SELECT game_type, COUNT(*) as count, AVG((result_data->>'cost')::numeric) as avg_cost
      FROM promo_history WHERE club_id = 1
      GROUP BY game_type ORDER BY count DESC LIMIT 10
    `);
    console.log('\n=== PROMO HISTORY STATS (Club 1) ===');
    console.table(histRes.rows);

  } catch (error) {
    console.error('Error:', error.message);
  } finally {
    await pool.end();
  }
}

run();
