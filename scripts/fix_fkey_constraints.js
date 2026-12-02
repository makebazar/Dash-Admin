const pg = require("pg");
const dotenv = require("dotenv");
const path = require("path");
const fs = require("fs");

// Load .env.local first, then .env
const envLocalPath = path.resolve(process.cwd(), ".env.local");
const envPath = path.resolve(process.cwd(), ".env");

if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath, override: true });
  console.log("Loaded .env.local");
} else if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
  console.log("Loaded .env");
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function fixForeignKeys() {
  const client = await pool.connect();
  try {
    console.log("Starting database constraint migration...");

    await client.query("BEGIN");

    // 1. Clean up promo_case_items referencing non-existent warehouse_products
    console.log("Cleaning up invalid bar_product_id references in promo_case_items...");
    await client.query(`
      UPDATE promo_case_items 
      SET bar_product_id = NULL 
      WHERE bar_product_id IS NOT NULL 
        AND bar_product_id NOT IN (SELECT id FROM warehouse_products)
    `);

    // 2. Clean up promo_player_inventory referencing non-existent warehouse_products
    console.log("Cleaning up invalid bar_product_id references in promo_player_inventory...");
    await client.query(`
      UPDATE promo_player_inventory 
      SET bar_product_id = NULL 
      WHERE bar_product_id IS NOT NULL 
        AND bar_product_id NOT IN (SELECT id FROM warehouse_products)
    `);

    // 3. Drop legacy constraint on promo_case_items
    console.log("Dropping old constraint on promo_case_items...");
    await client.query(`
      ALTER TABLE promo_case_items 
      DROP CONSTRAINT IF EXISTS promo_case_items_bar_product_id_fkey
    `);

    // 4. Add correct constraint on promo_case_items
    console.log("Adding correct constraint on promo_case_items pointing to warehouse_products...");
    await client.query(`
      ALTER TABLE promo_case_items 
      ADD CONSTRAINT promo_case_items_bar_product_id_fkey 
      FOREIGN KEY (bar_product_id) 
      REFERENCES warehouse_products(id) 
      ON DELETE SET NULL
    `);

    // 5. Drop legacy constraint on promo_player_inventory
    console.log("Dropping old constraint on promo_player_inventory...");
    await client.query(`
      ALTER TABLE promo_player_inventory 
      DROP CONSTRAINT IF EXISTS promo_player_inventory_bar_product_id_fkey
    `);

    // 6. Add correct constraint on promo_player_inventory
    console.log("Adding correct constraint on promo_player_inventory pointing to warehouse_products...");
    await client.query(`
      ALTER TABLE promo_player_inventory 
      ADD CONSTRAINT promo_player_inventory_bar_product_id_fkey 
      FOREIGN KEY (bar_product_id) 
      REFERENCES warehouse_products(id) 
      ON DELETE SET NULL
    `);

    await client.query("COMMIT");
    console.log("✅ Database constraints corrected successfully!");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("❌ Migration failed:", err);
  } finally {
    client.release();
    await pool.end();
  }
}

fixForeignKeys();
