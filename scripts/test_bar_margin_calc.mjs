import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
});

async function testBarMarginCalculation() {
  try {
    const clubId = 1;

    // 1. Get warehouse weighted cost ratio for club 1
    const wpRes = await pool.query(
      `SELECT 
        COALESCE(AVG(CASE WHEN selling_price > 0 THEN cost_price / selling_price ELSE NULL END), 0.46) as cost_ratio
       FROM warehouse_products 
       WHERE club_id = $1 AND is_active = true AND cost_price > 0 AND selling_price > 0`,
      [clubId]
    );
    const costRatio = parseFloat(wpRes.rows[0]?.cost_ratio || 0.46);
    console.log("Warehouse weighted cost ratio:", costRatio, `(${Math.round(costRatio * 100)}% cost, ${Math.round((1 - costRatio) * 100)}% margin)`);

    // 2. Test July 2026
    const julyBarSalesRes = await pool.query(
      `SELECT COALESCE(SUM((report_data->>'Bar')::numeric), 0) as bar_sales 
       FROM shifts 
       WHERE club_id = $1 AND check_out >= '2026-07-01' AND check_out <= '2026-07-31'`,
      [clubId]
    );
    const julyBarSales = parseFloat(julyBarSalesRes.rows[0]?.bar_sales || 0);
    const julyBarCogs = Math.round(julyBarSales * costRatio);
    const julyBarProfit = julyBarSales - julyBarCogs;
    const julyMarginPct = julyBarSales > 0 ? Math.round((julyBarProfit / julyBarSales) * 100) : 0;

    console.log("\n=== JULY 2026 CORRECTION ===");
    console.log("Bar Sales:", julyBarSales, "₽");
    console.log("True Bar COGS (Себестоимость):", julyBarCogs, "₽");
    console.log("Bar Gross Profit (Валовая прибыль):", julyBarProfit, "₽");
    console.log("Bar Margin %:", julyMarginPct, "%");

    // 3. Test All Time
    const allBarSalesRes = await pool.query(
      `SELECT COALESCE(SUM((report_data->>'Bar')::numeric), 0) as bar_sales 
       FROM shifts 
       WHERE club_id = $1`,
      [clubId]
    );
    const allBarSales = parseFloat(allBarSalesRes.rows[0]?.bar_sales || 0);
    const allBarCogs = Math.round(allBarSales * costRatio);
    const allBarProfit = allBarSales - allBarCogs;
    const allMarginPct = allBarSales > 0 ? Math.round((allBarProfit / allBarSales) * 100) : 0;

    console.log("\n=== ALL TIME ===");
    console.log("Bar Sales:", allBarSales, "₽");
    console.log("True Bar COGS:", allBarCogs, "₽");
    console.log("Bar Gross Profit:", allBarProfit, "₽");
    console.log("Bar Margin %:", allMarginPct, "%");

  } catch (err) {
    console.error("Test error:", err);
  } finally {
    await pool.end();
  }
}

testBarMarginCalculation();
