const { Client } = require('pg');

async function main() {
    const client = new Client({
        connectionString: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/dashadmin'
    });
    try {
        await client.connect();
        const res = await client.query('SELECT * FROM system_metrics');
        console.log('SYSTEM METRICS:', res.rows);
        
        const res2 = await client.query('SELECT * FROM club_custom_metrics');
        console.log('CLUB CUSTOM METRICS:', res2.rows);
    } catch (e) {
        console.error(e);
    } finally {
        await client.end();
    }
}

main();
