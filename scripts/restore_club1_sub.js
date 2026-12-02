const { Client } = require('pg');

const client = new Client({
    connectionString: 'postgres://postgres_dashadmin:3owtCcRjbTka89Ortjxn0gIzohfPDKGGSiBOcphxu8DwvhFKrtj2cxgwO0JxyNgo@194.87.161.199:5432/postgres'
});

async function main() {
    await client.connect();

    const planCode = 'new_plan_1783253206779';
    const startedAt = '2026-07-05T15:15:00.000Z';
    const endsAt = '2027-07-05T15:15:00.000Z';
    const nikolayId = 'a62610e1-e961-448e-af23-283719a2035b';

    // Restore Николай's user subscription
    await client.query(`
        UPDATE users 
        SET subscription_plan = $1,
            subscription_status = 'active',
            subscription_started_at = $2,
            subscription_ends_at = $3
        WHERE id = $4
    `, [planCode, startedAt, endsAt, nikolayId]);

    // Restore club 1 subscription
    await client.query(`
        UPDATE clubs 
        SET subscription_plan = $1,
            subscription_status = 'active',
            subscription_started_at = $2,
            subscription_ends_at = $3
        WHERE id = 1
    `, [planCode, startedAt, endsAt]);

    // Verify both clubs now
    const res = await client.query(`
        SELECT c.id, c.name, c.subscription_plan, c.subscription_status, c.subscription_ends_at,
               u.full_name, u.subscription_status as u_status, u.subscription_ends_at as u_ends
        FROM clubs c
        JOIN users u ON c.owner_id = u.id
        WHERE c.id IN (1, 9)
        ORDER BY c.id
    `);
    console.log('Both clubs restored:');
    res.rows.forEach(r => {
        console.log(`Club ${r.id} (${r.name}): plan=${r.subscription_plan}, status=${r.subscription_status}, ends=${r.subscription_ends_at}`);
        console.log(`  Owner ${r.full_name}: status=${r.u_status}, ends=${r.u_ends}`);
    });

    await client.end();
}
main().catch(e => { console.error(e.message); process.exit(1); });
