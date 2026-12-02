import { query } from '../src/db/index';

async function checkPromoColumns() {
  const tables = ['promo_cases', 'promo_case_items', 'promo_player_inventory', 'promo_prize_queue'];
  
  for (const table of tables) {
    try {
      const res = await query(`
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
}

checkPromoColumns();
