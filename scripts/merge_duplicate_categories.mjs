import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function mergeDuplicateCategories() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Mapping duplicate IDs to canonical IDs
    const duplicatePairs = [
      { dupId: 4889, canonicalId: 1, name: 'Выручка клуба' },
      { dupId: 4890, canonicalId: 2, name: 'Прочие доходы' },
      { dupId: 4891, canonicalId: 3, name: 'Аренда помещения' },
      { dupId: 4892, canonicalId: 4, name: 'Коммунальные услуги' },
      { dupId: 4893, canonicalId: 5, name: 'Зарплата сотрудников' },
      { dupId: 4894, canonicalId: 6, name: 'Обслуживание оборудования' },
      { dupId: 4895, canonicalId: 7, name: 'Закупка товаров' },
      { dupId: 4896, canonicalId: 8, name: 'Маркетинг и реклама' },
      { dupId: 4897, canonicalId: 9, name: 'Налоги и сборы' },
      { dupId: 4898, canonicalId: 10, name: 'Прочие расходы' },
    ];

    console.log("=== MERGING TRANSACTIONS FROM DUPLICATE CATEGORIES TO CANONICAL CATEGORIES ===");

    for (const pair of duplicatePairs) {
      // 1. Move transactions
      const updateRes = await client.query(
        `UPDATE finance_transactions SET category_id = $1 WHERE category_id = $2 RETURNING id`,
        [pair.canonicalId, pair.dupId]
      );
      console.log(`Reassigned ${updateRes.rows.length} transactions from category ${pair.dupId} ("${pair.name}") to canonical ID ${pair.canonicalId}`);

      // 2. Mark duplicate category as inactive/deleted
      await client.query(
        `UPDATE finance_categories SET is_active = false WHERE id = $1`,
        [pair.dupId]
      );
      console.log(`Deactivated duplicate category ID ${pair.dupId}`);
    }

    await client.query('COMMIT');
    console.log("\n✅ ALL DUPLICATE CATEGORIES MERGED AND CLEANED UP SUCCESSFULLY!");

  } catch (err) {
    await client.query('ROLLBACK');
    console.error("Merge error:", err);
  } finally {
    client.release();
    await pool.end();
  }
}

mergeDuplicateCategories();
