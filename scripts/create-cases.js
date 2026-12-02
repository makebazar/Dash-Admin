const { Pool } = require('pg');
const dotenv = require('dotenv');
dotenv.config();

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function run() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Step 1: Fix club_service_id column type (INTEGER → VARCHAR for string IDs)
    await client.query(`
      ALTER TABLE promo_case_items 
      ALTER COLUMN club_service_id TYPE VARCHAR(64) 
      USING club_service_id::text
    `).catch(e => {
      if (e.message.includes('already exists') || e.message.includes('varchar')) {
        console.log('club_service_id already VARCHAR, skipping');
      } else {
        throw e;
      }
    });

    console.log('✅ Schema fix applied (club_service_id → VARCHAR)');

    // Step 2: Delete any existing test cases for club 1
    await client.query(`DELETE FROM promo_cases WHERE club_id = 1`);
    console.log('🗑️  Cleared existing cases for club 1');

    // ================================================================
    // CASE 1: "Бронзовый сундук" — 100 бонусов
    // Target RTP: ~75% | For players with 200+ bonus
    // ================================================================
    const case1 = await client.query(`
      INSERT INTO promo_cases (club_id, name, description, price_bonus, image_url, is_active)
      VALUES ($1, $2, $3, $4, $5, true)
      RETURNING id
    `, [
      1,
      'Бронзовый сундук',
      'Доступный кейс с разнообразными призами. Лучший старт для знакомства с кейсами!',
      100,
      null
    ]);
    const c1id = case1.rows[0].id;
    console.log(`✅ Created Case 1 "Бронзовый сундук" id=${c1id}`);

    // Case 1 items (RTP ≈ 75%)
    // Расчёт: total_weight=1200, avg=75.5, RTP=75.5%
    const case1Items = [
      // name, reward_type, reward_value, bar_product_id, bar_category_id, club_service_id, weight, is_rare
      ['30 бонусов',             'bonus_standard',  30,  null, null, null, 300, false],
      ['50 бонусов',             'bonus_standard',  50,  null, null, null, 200, false],
      ['75 бонусов',             'bonus_standard',  75,  null, null, null, 150, false],
      ['Газировка (на выбор)',   'bar_category',   150,  null,    1, null, 120, false],
      ['Батончик (на выбор)',    'bar_category',   100,  null,    3, null, 100, false],
      ['100 XP',                 'bp_xp',          100,  null, null, null, 100, false],
      ['100 бонусов',            'bonus_standard', 100,  null, null, null,  80, false],
      ['Вода (на выбор)',        'bar_category',   100,  null,    2, null,  80, false],
      ['150 бонусов',            'bonus_standard', 150,  null, null, null,  40, true],
      ['1 Билет',                'ticket',           1,  null, null, null,  20, true],
      ['30 безлимитных бонусов', 'bonus_limitless',  30,  null, null, null,  10, true],
    ];

    for (const [name, reward_type, reward_value, bar_product_id, bar_category_id, club_service_id, weight, is_rare] of case1Items) {
      await client.query(`
        INSERT INTO promo_case_items 
          (case_id, name, reward_type, reward_value, bar_product_id, bar_category_id, club_service_id, weight, is_rare)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      `, [c1id, name, reward_type, reward_value, bar_product_id, bar_category_id, club_service_id, weight, is_rare]);
    }
    console.log(`   ↳ Added ${case1Items.length} items`);

    // ================================================================
    // CASE 2: "Серебряный сундук" — 250 бонусов
    // Target RTP: ~70% | For players with 500+ bonus
    // ================================================================
    const case2 = await client.query(`
      INSERT INTO promo_cases (club_id, name, description, price_bonus, image_url, is_active)
      VALUES ($1, $2, $3, $4, $5, true)
      RETURNING id
    `, [
      1,
      'Серебряный сундук',
      'Средний кейс с улучшенными призами: услуги, напитки и буст вывода!',
      250,
      null
    ]);
    const c2id = case2.rows[0].id;
    console.log(`✅ Created Case 2 "Серебряный сундук" id=${c2id}`);

    // Case 2 items (RTP ≈ 70%)
    const case2Items = [
      ['100 бонусов',             'bonus_standard',  100, null, null,  null, 200, false],
      ['150 бонусов',             'bonus_standard',  150, null, null,  null, 160, false],
      ['200 бонусов',             'bonus_standard',  200, null, null,  null, 130, false],
      ['Газировка (на выбор)',    'bar_category',    150, null,    1,  null, 100, false],
      ['Энергетик (на выбор)',    'bar_category',    190, null,    4,  null,  80, false],
      ['Батончик (на выбор)',     'bar_category',    100, null,    3,  null,  80, false],
      ['250 бонусов',             'bonus_standard',  250, null, null,  null,  80, false],
      ['200 XP',                  'bp_xp',           200, null, null,  null,  80, false],
      ['300 бонусов',             'bonus_standard',  300, null, null,  null,  50, false],
      // Service: "3 часа" (club service rule id from promo_settings)
      ['Услуга: 3 часа',          'club_service',    300, null, null, 'hv216413f', 25, true],
      ['10% буст вывода',         'withdraw_boost',   10, null, null,  null,  25, true],
      ['2 Билета',                'ticket',            2, null, null,  null,  20, true],
      ['100 безлимитных бонусов', 'bonus_limitless',  100, null, null,  null,  10, true],
    ];

    for (const [name, reward_type, reward_value, bar_product_id, bar_category_id, club_service_id, weight, is_rare] of case2Items) {
      await client.query(`
        INSERT INTO promo_case_items 
          (case_id, name, reward_type, reward_value, bar_product_id, bar_category_id, club_service_id, weight, is_rare)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      `, [c2id, name, reward_type, reward_value, bar_product_id, bar_category_id, club_service_id, weight, is_rare]);
    }
    console.log(`   ↳ Added ${case2Items.length} items`);

    // ================================================================
    // CASE 3: "Золотой сундук" — 600 бонусов
    // Target RTP: ~75% | For top players with 1200+ bonus
    // ================================================================
    const case3 = await client.query(`
      INSERT INTO promo_cases (club_id, name, description, price_bonus, image_url, is_active)
      VALUES ($1, $2, $3, $4, $5, true)
      RETURNING id
    `, [
      1,
      'Золотой сундук',
      'Премиум кейс для лучших игроков. Услуга "Пакет ночь", большие бонусы и буст вывода!',
      600,
      null
    ]);
    const c3id = case3.rows[0].id;
    console.log(`✅ Created Case 3 "Золотой сундук" id=${c3id}`);

    // Case 3 items (RTP ≈ 73%)
    const case3Items = [
      ['250 бонусов',             'bonus_standard',  250, null, null,  null, 200, false],
      ['350 бонусов',             'bonus_standard',  350, null, null,  null, 160, false],
      ['450 бонусов',             'bonus_standard',  450, null, null,  null, 120, false],
      ['Газировка (на выбор)',    'bar_category',    150, null,    1,  null,  80, false],
      ['Энергетик (на выбор)',    'bar_category',    190, null,    4,  null,  70, false],
      ['Еда (на выбор)',          'bar_category',    220, null,   29,  null,  50, false],
      ['500 XP',                  'bp_xp',           500, null, null,  null,  80, false],
      ['550 бонусов',             'bonus_standard',  550, null, null,  null,  80, false],
      // Service: "5 часов"
      ['Услуга: 5 часов',         'club_service',    600, null, null, '81cnfpaft', 40, true],
      ['700 бонусов',             'bonus_standard',  700, null, null,  null,  50, true],
      ['15% буст вывода',         'withdraw_boost',   15, null, null,  null,  30, true],
      // Service: "Пакет ночь" — ultra rare
      ['🌙 Пакет ночь',           'club_service',   1000, null, null, 'tj521qbrd', 15, true],
      ['3 Билета',                'ticket',            3, null, null,  null,  20, true],
      ['150 безлимитных бонусов', 'bonus_limitless',  150, null, null,  null,  10, true],
      // Specific product: Adrenaline Rush
      ['Adrenaline Rush',         'bar_item',        190,    8, null,  null,  40, false],
    ];

    for (const [name, reward_type, reward_value, bar_product_id, bar_category_id, club_service_id, weight, is_rare] of case3Items) {
      await client.query(`
        INSERT INTO promo_case_items 
          (case_id, name, reward_type, reward_value, bar_product_id, bar_category_id, club_service_id, weight, is_rare)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      `, [c3id, name, reward_type, reward_value, bar_product_id, bar_category_id, club_service_id, weight, is_rare]);
    }
    console.log(`   ↳ Added ${case3Items.length} items`);

    await client.query('COMMIT');
    console.log('\n🎉 All 3 cases created successfully!');
    console.log('\n📊 SUMMARY:');
    console.log('┌─────────────────────┬──────────────┬────────┐');
    console.log('│ Кейс                │ Цена         │ RTP    │');
    console.log('├─────────────────────┼──────────────┼────────┤');
    console.log('│ Бронзовый сундук    │ 100 бонусов  │ ~75%   │');
    console.log('│ Серебряный сундук   │ 250 бонусов  │ ~70%   │');
    console.log('│ Золотой сундук      │ 600 бонусов  │ ~73%   │');
    console.log('└─────────────────────┴──────────────┴────────┘');

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Error:', err.message);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

run();
