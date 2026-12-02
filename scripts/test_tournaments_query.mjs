import { Pool } from 'pg';
import dotenv from 'dotenv';
dotenv.config();

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function run() {
  try {
    const pRes = await pool.query('SELECT id FROM promo_players LIMIT 1');
    const pId = pRes.rows[0]?.id || 'afde94f1-ac43-424f-bebf-d1dff367c4c0';
    console.log('Testing with playerId:', pId);

    const parsedClubId = 1;
    const tournamentsRes = await pool.query(
      `SELECT t.id, t.name, t.discipline, t.status, t.type, t.entry_fee, t.prize_type, t.fixed_prize_amount, t.prize_pool_mode, t.prize_distribution, t.club_share_pct, t.created_at, t.starts_at, t.config,
              (SELECT COUNT(*)::int FROM tournament_competitors c JOIN tournament_entries e ON c.id = e.competitor_id WHERE c.tournament_id = t.id AND e.status != 'RESERVE') as competitors_count,
              EXISTS (
                SELECT 1 
                FROM tournament_competitors c 
                LEFT JOIN team_members tm ON c.team_id::text = tm.team_id::text 
                LEFT JOIN promo_team_members ptm ON c.promo_team_id = ptm.team_id
                LEFT JOIN promo_players pp ON ptm.phone = pp.phone_number
                WHERE c.tournament_id = t.id AND (c.player_id::text = $2::text OR tm.player_id::text = $2::text OR pp.id::text = $2::text)
              ) as is_joined
       FROM club_tournaments t
       WHERE t.club_id = $1
       ORDER BY t.created_at DESC`,
      [parsedClubId, pId]
    );
    console.log("Success! Tournaments count:", tournamentsRes.rows.length);

    console.log("\nTesting single tournament query (id = 8)...");
    const tId = 8;
    const singleTRes = await pool.query(
      `SELECT * FROM club_tournaments WHERE id = $1 AND club_id = $2`,
      [tId, parsedClubId]
    );
    console.log("Single tournament found:", singleTRes.rowCount);

    const competitorsRes = await pool.query(
      `SELECT c.id, c.type, c.display_name, c.team_id, c.promo_team_id, c.player_id, c.meta, e.status as payment_status,
              COALESCE(solo_elo.elo, 1000) as player_elo,
              COALESCE(pt.logo_url, t_teams.logo_url) as team_logo,
              COALESCE(
                (
                  SELECT json_agg(json_build_object(
                    'id', p.id,
                    'fullName', COALESCE(p.nickname, p.full_name, ptm.phone),
                    'phoneNumber', ptm.phone,
                    'role', ptm.role,
                    'elo', COALESCE(elo.elo, 1000)
                  ))
                  FROM promo_team_members ptm
                  LEFT JOIN promo_players p ON ptm.phone = p.phone_number
                  LEFT JOIN discipline_elo elo ON p.id = elo.player_id AND elo.discipline = t.discipline
                  WHERE ptm.team_id = c.promo_team_id
                ),
                (
                  SELECT json_agg(json_build_object(
                    'id', p.id,
                    'fullName', p.full_name,
                    'phoneNumber', p.phone_number,
                    'role', 'player',
                    'elo', COALESCE(elo.elo, 1000)
                  ))
                  FROM team_members tm
                  JOIN promo_players p ON tm.player_id::text = p.id::text
                  LEFT JOIN discipline_elo elo ON p.id = elo.player_id AND elo.discipline = t.discipline
                  WHERE tm.team_id::text = c.team_id::text
                )
              ) as team_members
       FROM tournament_competitors c
       JOIN tournament_entries e ON c.id = e.competitor_id
       JOIN club_tournaments t ON c.tournament_id = t.id
       LEFT JOIN teams t_teams ON c.team_id::text = t_teams.id::text
       LEFT JOIN promo_teams pt ON c.promo_team_id = pt.id
       LEFT JOIN discipline_elo solo_elo ON c.player_id::text = solo_elo.player_id::text AND solo_elo.discipline = t.discipline
       WHERE c.tournament_id = $1
       ORDER BY e.created_at ASC`,
      [tId]
    );
    console.log("Competitors found:", competitorsRes.rowCount);

  } catch (err) {
    console.error("TEST FAILED:", err);
  } finally {
    await pool.end();
  }
}

run();
