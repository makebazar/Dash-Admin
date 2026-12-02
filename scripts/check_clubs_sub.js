const { Client } = require('pg');

const client = new Client({
    connectionString: 'postgres://postgres_dashadmin:3owtCcRjbTka89Ortjxn0gIzohfPDKGGSiBOcphxu8DwvhFKrtj2cxgwO0JxyNgo@194.87.161.199:5432/postgres'
});

async function main() {
    await client.connect();

    const clubsRes = await client.query(`
        SELECT id, name, subscription_plan, subscription_status, subscription_ends_at
        FROM clubs WHERE id IN (1, 9)
    `);
    console.log('=== CLUBS ===');
    console.log(JSON.stringify(clubsRes.rows, null, 2));

    // Also check users for these clubs' owners
    const ownersRes = await client.query(`
        SELECT u.id, u.full_name, u.phone_number, u.subscription_plan, u.subscription_status, u.subscription_ends_at
        FROM clubs c
        JOIN users u ON c.owner_id = u.id
        WHERE c.id IN (1, 9)
    `);
    console.log('\n=== OWNERS ===');
    console.log(JSON.stringify(ownersRes.rows, null, 2));

    await client.end();
}
main().catch(e => { console.error(e.message); process.exit(1); });
