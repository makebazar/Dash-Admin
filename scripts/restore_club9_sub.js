const { Client } = require('pg');

const client = new Client({
    connectionString: 'postgres://postgres_dashadmin:3owtCcRjbTka89Ortjxn0gIzohfPDKGGSiBOcphxu8DwvhFKrtj2cxgwO0JxyNgo@194.87.161.199:5432/postgres'
});

async function main() {
    await client.connect();

    // Check what plan codes exist
    const plans = await client.query(`SELECT code, name FROM subscription_plans`);
    console.log('Available plans:', plans.rows);

    // Заур's user id: 958cce66-65f0-45c8-96fd-bfde0749c074
    // Club ID 9 (Save Game), paid 11.06.2026 for 1 month → ends 11.07.2026
    const endsAt = '2026-07-11T09:12:00.000Z';
    const startedAt = '2026-06-11T09:12:00.000Z';

    // Pick the best matching plan code
    const planCode = plans.rows.find(p => p.code === 'safe_game' || p.code === 'basic' || p.code === 'starter') 
        ? (plans.rows.find(p => p.code === 'safe_game') ? 'safe_game' : plans.rows.find(p => p.code === 'basic') ? 'basic' : 'starter')
        : plans.rows[0]?.code || 'trial';
    
    console.log('Using plan code:', planCode);

    // Restore Zaur's user subscription
    await client.query(`
        UPDATE users 
        SET subscription_plan = $1,
            subscription_status = 'active',
            subscription_started_at = $2,
            subscription_ends_at = $3
        WHERE id = '958cce66-65f0-45c8-96fd-bfde0749c074'
    `, [planCode, startedAt, endsAt]);

    // Restore club 9 subscription
    await client.query(`
        UPDATE clubs 
        SET subscription_plan = $1,
            subscription_status = 'active',
            subscription_started_at = $2,
            subscription_ends_at = $3
        WHERE id = 9
    `, [planCode, startedAt, endsAt]);

    // Verify
    const res = await client.query(`
        SELECT c.id, c.name, c.subscription_plan, c.subscription_status, c.subscription_ends_at,
               u.full_name, u.subscription_plan as u_plan, u.subscription_status as u_status, u.subscription_ends_at as u_ends
        FROM clubs c
        JOIN users u ON c.owner_id = u.id
        WHERE c.id = 9
    `);
    console.log('Result:', JSON.stringify(res.rows, null, 2));

    await client.end();
}
main().catch(e => { console.error(e.message); process.exit(1); });
