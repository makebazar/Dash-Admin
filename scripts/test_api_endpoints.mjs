async function testEndpoints() {
  const endpoints = [
    'http://localhost:3000/api/promo/public/board-data?discipline=cs2&clubId=1',
    'http://localhost:3000/api/clubs/1/tournaments',
    'http://localhost:3000/api/clubs/1/tournaments?id=8',
    'http://localhost:3000/api/promo/player',
    'http://localhost:3000/api/promo/teams',
    'http://localhost:3000/api/promo/tournaments',
  ];

  for (const ep of endpoints) {
    try {
      const res = await fetch(ep);
      const text = await res.text();
      console.log(`[${res.status}] ${ep}:`, text.slice(0, 150));
      try {
        JSON.parse(text);
        console.log(`  -> Valid JSON`);
      } catch (e) {
        console.error(`  -> INVALID JSON:`, e.message);
      }
    } catch (err) {
      console.error(`Fetch error for ${ep}:`, err.message);
    }
  }
}

testEndpoints();
