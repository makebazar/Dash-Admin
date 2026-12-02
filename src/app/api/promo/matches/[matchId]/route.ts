import { NextResponse } from "next/server";
import { getClient, query } from "@/db";
import { cookies } from "next/headers";
import { broadcastSseCommand } from "@/lib/cs2/sse";
import { resolveMatchFormat } from "@/lib/brackets";
import { normalizeCS2Map } from "@/lib/cs2/utils";
import { verifySessionValue } from "@/lib/session";
import { resolveSteamId64, validateSteamInput } from "@/lib/steam-resolver";
import { launchOrQueueMatchServer, processServerQueue } from "@/lib/cs2/server-manager";
import { launchDotaMatch, stopDotaMatch, resendDotaInvites, flipDotaTeams } from "@/lib/dota/server-manager";

async function ensureMatchLobbyTables(client: any) {
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS lobby_checkin (
        match_id BIGINT NOT NULL,
        player_id TEXT NOT NULL,
        pc_number VARCHAR(50),
        is_ready BOOLEAN DEFAULT FALSE,
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (match_id, player_id)
      );
      CREATE TABLE IF NOT EXISTS match_veto (
        match_id BIGINT PRIMARY KEY,
        current_turn_competitor_id BIGINT,
        banned_maps TEXT[] DEFAULT '{}',
        selected_map VARCHAR(100),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS tournament_match_messages (
        id BIGSERIAL PRIMARY KEY,
        match_id BIGINT NOT NULL,
        sender_kind VARCHAR(30) DEFAULT 'player',
        sender_competitor_id BIGINT,
        body TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      ALTER TABLE tournament_match_messages ADD COLUMN IF NOT EXISTS sender_player_id TEXT;
      ALTER TABLE tournament_match_messages ADD COLUMN IF NOT EXISTS sender_name TEXT;
      ALTER TABLE tournament_match_messages ADD COLUMN IF NOT EXISTS sender_side VARCHAR(20);
    `);
  } catch (e) {
    console.warn("ensureMatchLobbyTables note:", e);
  }
}

async function getExpectedPlayers(client: any, matchId: number, competitorAId: string | null, competitorBId: string | null): Promise<string[]> {
  const playerIds: string[] = [];

  const addCompetitorPlayers = async (compId: string | null) => {
    if (!compId) return;
    const compRes = await client.query(
      `SELECT id, type, team_id, promo_team_id, player_id, display_name FROM tournament_competitors WHERE id = $1`,
      [compId]
    );
    if (compRes.rowCount === 0) return;

    const comp = compRes.rows[0];
    if (comp.type === "TEAM") {
      if (comp.promo_team_id) {
        const membersRes = await client.query(
          `SELECT COALESCE(p.id::text, tm.phone) as player_id 
           FROM promo_team_members tm
           LEFT JOIN promo_players p ON tm.phone = p.phone_number
           WHERE tm.team_id = $1`,
          [comp.promo_team_id]
        );
        membersRes.rows.forEach((r: any) => {
          if (r.player_id) playerIds.push(String(r.player_id));
        });
      } else if (comp.team_id) {
        const membersRes = await client.query(
          `SELECT player_id::text FROM team_members WHERE team_id = $1`,
          [comp.team_id]
        );
        membersRes.rows.forEach((r: any) => {
          if (r.player_id) playerIds.push(String(r.player_id));
        });
      }
    } else {
      const pid = comp.player_id ? String(comp.player_id) : String(comp.id);
      const isBot = Boolean(comp.display_name?.startsWith("[BOT]"));
      if (isBot) {
        await client.query(
          `INSERT INTO lobby_checkin (match_id, player_id, pc_number, is_ready, updated_at)
           VALUES ($1, $2, 'BOT', true, NOW())
           ON CONFLICT (match_id, player_id) DO UPDATE SET is_ready = true, updated_at = NOW()`,
          [matchId, pid]
        ).catch(() => {});
      } else {
        playerIds.push(pid);
      }
    }
  };

  await addCompetitorPlayers(competitorAId);
  await addCompetitorPlayers(competitorBId);

  return playerIds;
}

// Background launcher for CS2 server via DashMatch agent / Server Manager
async function triggerServerLaunch(matchId: string, selectedMap: string, clubId: number) {
  const client = await getClient();
  try {
    console.log(`[Lobby API] Launching or queuing DashMatch server for match ${matchId} on map ${selectedMap} in club ${clubId}...`);

    // Fetch match details to get format & discipline
    const matchRes = await client.query(
      `SELECT m.round, m.result, t.type as tournament_type, t.config as tournament_config, t.discipline FROM tournament_matches m JOIN club_tournaments t ON m.tournament_id = t.id WHERE m.id = $1`,
      [matchId]
    ).catch(() => ({ rows: [] }));
    const match = matchRes.rows[0];

    if (match?.discipline === "dota2") {
      await launchDotaMatch(client, clubId, matchId);
      return;
    }

    const tType = String(match?.tournament_type || "").toLowerCase();
    const gameFormat = (tType === "2vs2" || tType === "mix_2vs2")
      ? "2v2"
      : (tType === "1vs1" || tType === "aim_1v1")
      ? "1v1"
      : "5v5";

    await launchOrQueueMatchServer(
      client,
      clubId,
      matchId,
      selectedMap,
      gameFormat,
      {
        knifeRound: true,
        warmupTime: 60,
      }
    );
  } catch (err) {
    console.error(`[Lobby API] Match Server Launch failed for match ${matchId}:`, err);
  } finally {
    client.release();
  }
}

// Background stopper for CS2/Dota server
async function triggerServerStop(matchId: string, clubId: number) {
  const client = await getClient();
  try {
    const cleanId = parseInt(String(matchId).replace(/\D/g, ""), 10) || 0;
    const matchRes = await client.query(
      `SELECT t.discipline FROM tournament_matches m JOIN club_tournaments t ON m.tournament_id = t.id WHERE m.id = $1`,
      [cleanId]
    ).catch(() => ({ rows: [] }));

    if (matchRes.rows[0]?.discipline === "dota2") {
      await stopDotaMatch(client, clubId, matchId);
      return;
    }

    const dmMatchId = `dm-tourney-${matchId}`;
    await client.query(
      `UPDATE club_cs2_matches SET status = 'stopped', updated_at = NOW() WHERE (id = $1 OR id = $2) AND club_id = $3`,
      [dmMatchId, matchId, clubId]
    ).catch(() => {});

    await client.query(
      `INSERT INTO club_cs2_commands (club_id, command_type, match_id, payload, status)
       VALUES ($1, 'STOP_MATCH', $2, '{}'::jsonb, 'pending')`,
      [clubId, dmMatchId]
    ).catch(() => {});

    broadcastSseCommand(clubId, {
      type: "STOP_MATCH",
      match_id: dmMatchId,
    });

    // Check if any queued matches are waiting for a freed slot
    await processServerQueue(client, clubId);
  } catch (err) {
    console.warn("[Lobby API] triggerServerStop error:", err);
  } finally {
    client.release();
  }
}

function getTournamentDefaultMapPool(type?: string): string[] {
  if (type === "1vs1") {
    return ["aim_redline", "aim_map", "awp_lego_2", "aim_ak47", "aim_headshot", "aim_dust2", "aim_pistol_cs2"];
  }
  if (type === "2vs2" || type === "mix_2vs2") {
    return ["de_inferno", "de_vertigo", "de_nuke", "de_overpass", "de_anubis", "de_mirage", "de_dust2"];
  }
  return ["de_mirage", "de_dust2", "de_inferno", "de_nuke", "de_anubis", "de_ancient", "de_vertigo"];
}

async function checkAndProcessAutoVeto(client: any, matchId: number, match: any, veto: any, matchClubId: number) {
  if (match.discipline && match.discipline !== "cs2") return veto;
  if (!veto || !veto.current_turn_competitor_id || match.status?.toLowerCase() !== "veto") return veto;

  const compRes = await client.query(
    `SELECT type, player_id, display_name FROM tournament_competitors WHERE id = $1`,
    [veto.current_turn_competitor_id]
  );
  const comp = compRes.rows[0];
  if (!comp) return veto;

  let isBot = false;
  if (comp.player_id) {
    const botRes = await client.query(`SELECT is_bot FROM promo_players WHERE id = $1`, [comp.player_id]).catch(() => ({ rows: [] }));
    isBot = Boolean(botRes.rows[0]?.is_bot || comp.display_name?.startsWith("[BOT]"));
  } else if (comp.display_name?.startsWith("[BOT]")) {
    isBot = true;
  }

  const turnTime = veto.updated_at ? new Date(veto.updated_at).getTime() : Date.now();
  const isExpired = Date.now() - turnTime >= 45000;

  if (!isBot && !isExpired) {
    return veto;
  }

  const defaultPool = getTournamentDefaultMapPool(match.tournament_type || match.type || match.tournament_config?.type);
  const mapPool = (match.tournament_config?.mapPool && match.tournament_config.mapPool.length > 0)
    ? match.tournament_config.mapPool
    : defaultPool;
  const bannedMaps = veto.banned_maps || [];
  const remainingMaps = mapPool.filter((m: string) => !bannedMaps.includes(m));

  if (remainingMaps.length === 0) return veto;

  const mapToBan = remainingMaps[0];
  const newBannedMaps = [...bannedMaps, mapToBan];
  const matchFormat = resolveMatchFormat(match.tournament_config, match.round, undefined, match.result);
  const targetMapsCount = matchFormat === "bo5" ? 5 : matchFormat === "bo3" ? 3 : 1;
  const totalRequiredBans = Math.max(1, mapPool.length - targetMapsCount);
  const remainingAfterBan = mapPool.filter((m: string) => !newBannedMaps.includes(m));
  const isVetoFinished = remainingAfterBan.length <= targetMapsCount || newBannedMaps.length >= totalRequiredBans;

  if (isVetoFinished) {
    const finalRemaining = mapPool.filter((m: string) => !newBannedMaps.includes(m));
    const selectedMaps = finalRemaining.length >= targetMapsCount ? finalRemaining.slice(0, targetMapsCount) : finalRemaining;
    const selectedMap = selectedMaps.join(",");

    await client.query(
      `UPDATE match_veto 
       SET banned_maps = $1, selected_map = $2, current_turn_competitor_id = NULL, updated_at = NOW()
       WHERE match_id = $3`,
      [newBannedMaps, selectedMap, matchId]
    );

    await client.query(
      `UPDATE tournament_matches SET status = 'starting' WHERE id = $1`,
      [matchId]
    );

    await client.query(`SELECT pg_notify('match_lobby_updates', $1)`, [String(matchId)]);
    if (match.tournament_id) {
      await client.query(`SELECT pg_notify('tournament_updates', $1)`, [String(match.tournament_id)]).catch(() => {});
    }

    triggerServerLaunch(String(matchId), selectedMaps[0] || mapPool[0], matchClubId);

    return {
      ...veto,
      banned_maps: newBannedMaps,
      selected_map: selectedMap,
      current_turn_competitor_id: null,
      updated_at: new Date().toISOString(),
    };
  } else {
    const nextTurnId = veto.current_turn_competitor_id === match.competitor_a_id ? match.competitor_b_id : match.competitor_a_id;
    await client.query(
      `UPDATE match_veto 
       SET banned_maps = $1, current_turn_competitor_id = $2, updated_at = NOW()
       WHERE match_id = $3`,
      [newBannedMaps, nextTurnId, matchId]
    );

    await client.query(`SELECT pg_notify('match_lobby_updates', $1)`, [String(matchId)]);
    if (match.tournament_id) {
      await client.query(`SELECT pg_notify('tournament_updates', $1)`, [String(match.tournament_id)]).catch(() => {});
    }

    return {
      ...veto,
      banned_maps: newBannedMaps,
      current_turn_competitor_id: nextTurnId,
      updated_at: new Date().toISOString(),
    };
  }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> }
) {
  const client = await getClient();
  try {
    const { matchId } = await params;
    const parsedMatchId = parseInt(matchId);

    await ensureMatchLobbyTables(client);

    // 1. Fetch match and tournament config
    const matchRes = await client.query(
      `SELECT m.id, m.tournament_id, m.round, m.order_in_round, m.competitor_a_id, m.competitor_b_id,
              m.score1, m.score2, m.status, m.cs2_server_id, m.winner_competitor_id, m.scheduled_at, m.result,
              t.id as club_tournament_id, t.club_id, t.name as tournament_name, t.discipline, t.type as tournament_type, t.config as tournament_config
       FROM tournament_matches m
       JOIN club_tournaments t ON m.tournament_id = t.id
       WHERE m.id = $1`,
      [parsedMatchId]
    );

    if (matchRes.rowCount === 0) {
      return NextResponse.json({ error: "Матч не найден" }, { status: 404 });
    }

    const match = matchRes.rows[0];
    const matchClubId = match.club_id || 1;

    // 2. Fetch competitor details with captain info
    const compARes = await client.query(
      `SELECT c.id, c.display_name, c.team_id, c.promo_team_id, c.player_id, 
              COALESCE(cap.id::text, t.captain_id::text) as captain_id,
              t.logo_url as team_logo
       FROM tournament_competitors c
       LEFT JOIN teams t ON c.team_id = t.id
       LEFT JOIN promo_teams pt ON c.promo_team_id = pt.id
       LEFT JOIN promo_players cap ON pt.captain_phone = cap.phone_number
       WHERE c.id = $1`,
      [match.competitor_a_id]
    );
    const compBRes = await client.query(
      `SELECT c.id, c.display_name, c.team_id, c.promo_team_id, c.player_id, 
              COALESCE(cap.id::text, t.captain_id::text) as captain_id,
              t.logo_url as team_logo
       FROM tournament_competitors c
       LEFT JOIN teams t ON c.team_id = t.id
       LEFT JOIN promo_teams pt ON c.promo_team_id = pt.id
       LEFT JOIN promo_players cap ON pt.captain_phone = cap.phone_number
       WHERE c.id = $1`,
      [match.competitor_b_id]
    );

    const compA = compARes.rows[0];
    const compB = compBRes.rows[0];

    const getRoster = async (comp: any) => {
      if (!comp) return [];
      if (comp.promo_team_id) {
        const res = await client.query(
          `SELECT p.id::text, COALESCE(p.nickname, p.full_name, tm.phone) as name, p.avatar_url, p.steam_id, COALESCE(p.faceit_elo, 1000) as player_elo
           FROM promo_team_members tm
           LEFT JOIN promo_players p ON tm.phone = p.phone_number
           WHERE tm.team_id = $1`,
          [comp.promo_team_id]
        );
        return res.rows;
      }
      if (comp.team_id) {
        const res = await client.query(
          `SELECT tm.player_id::text as id, p.full_name as name, p.avatar_url, p.steam_id, COALESCE(p.faceit_elo, 1000) as player_elo
           FROM team_members tm
           JOIN promo_players p ON tm.player_id = p.id
           WHERE tm.team_id = $1`,
          [comp.team_id]
        );
        return res.rows;
      }
      if (comp.player_id) {
        const res = await client.query(
          `SELECT p.id::text, COALESCE(p.nickname, p.full_name) as name, p.avatar_url, p.steam_id, COALESCE(p.faceit_elo, 1000) as player_elo
           FROM promo_players p
           WHERE p.id::text = $1 OR p.phone_number = $1`,
          [String(comp.player_id)]
        );
        return res.rows;
      }
      return [];
    };

    // 3. Fetch check-in statuses with steam_id
    const checkinsRes = await client.query(
      `SELECT c.player_id, c.pc_number, c.is_ready, p.full_name, p.nickname, p.avatar_url, p.steam_id
       FROM lobby_checkin c
       LEFT JOIN promo_players p ON (c.player_id = p.id OR c.player_id::text = p.phone_number)
       WHERE c.match_id = $1`,
      [parsedMatchId]
    );

    // 4. Fetch veto state
    const vetoRes = await client.query(
      `SELECT current_turn_competitor_id, banned_maps, selected_map, updated_at 
       FROM match_veto 
       WHERE match_id = $1`,
      [parsedMatchId]
    );

    let veto = vetoRes.rows[0] || null;
    if (veto && match.status?.toLowerCase() === "veto") {
      veto = await checkAndProcessAutoVeto(client, parsedMatchId, match, veto, matchClubId);
    }

    // 5. Fetch chat messages with CT/T side attribution
    const messagesRes = await client.query(
      `SELECT m.id, m.sender_kind, m.sender_competitor_id, m.sender_player_id, m.body, m.created_at, 
              COALESCE(m.sender_name, p.nickname, p.full_name, tc.display_name, 'Участник') as sender_name,
              COALESCE(
                m.sender_side,
                CASE 
                  WHEN m.sender_competitor_id::text = $2::text THEN 'CT'
                  WHEN m.sender_competitor_id::text = $3::text THEN 'T'
                  ELSE 'SPECTATOR'
                END
              ) as sender_side
       FROM tournament_match_messages m
       LEFT JOIN tournament_competitors tc ON m.sender_competitor_id = tc.id
       LEFT JOIN promo_players p ON (m.sender_player_id = p.id::text OR tc.player_id = p.id OR tc.player_id::text = p.phone_number)
       WHERE m.match_id = $1
       ORDER BY m.created_at ASC`,
      [parsedMatchId, String(match.competitor_a_id || ""), String(match.competitor_b_id || "")]
    );

    // 6. Fetch club CS2 agent status
    const agentRes = await client.query(
      `SELECT lan_ip, base_port, max_instances, last_heartbeat,
              (last_heartbeat > NOW() - INTERVAL '60 seconds') as is_online
       FROM club_cs2_agents
       WHERE club_id = $1
       ORDER BY last_heartbeat DESC
       LIMIT 1`,
      [matchClubId]
    ).catch(() => ({ rows: [] }));

    const agent = agentRes.rows[0];
    const isAgentOnline = Boolean(agent?.is_online);

    // 6.5 Fetch custom workshop maps configured for this club
    const customMapsRes = await client.query(
      `SELECT map_id, name, description, match_format, image_url 
       FROM club_cs2_custom_maps 
       WHERE club_id = $1 AND is_active = true`,
      [matchClubId]
    ).catch(() => ({ rows: [] }));

    // 7. Fetch live CS2 instance if exists
    const cs2Res = await client.query(
      `SELECT id, status, game_state, port, server_ip, score1, score2, match_stats, created_at, updated_at
       FROM club_cs2_matches
       WHERE id = $1 OR (config_data->>'tournament_match_id') = $2 OR matchzy_id = $3
       ORDER BY created_at DESC LIMIT 1`,
      [match.cs2_server_id || `dm-tourney-${parsedMatchId}`, String(parsedMatchId), parsedMatchId]
    ).catch(() => ({ rows: [] }));

    const cs2Match = cs2Res.rows[0];

    // 7.5 Fetch live Dota match if exists
    const dotaRes = await client.query(
      `SELECT id, status, lobby_id, game_name, password, game_mode, server_region, score1, score2, winner, duration, created_at, updated_at
       FROM club_dota_matches
       WHERE id = $1 OR tournament_match_id = $2
       ORDER BY created_at DESC LIMIT 1`,
      [`dm-dota-${parsedMatchId}`, parsedMatchId]
    ).catch(() => ({ rows: [] }));
    const dotaMatch = dotaRes.rows[0];

    const serverIp = (cs2Match?.server_ip && cs2Match.server_ip !== "127.0.0.1")
      ? cs2Match.server_ip
      : (agent?.lan_ip || cs2Match?.server_ip || process.env.GAME_SERVER_IP || "127.0.0.1");
    const serverPort = cs2Match?.port || agent?.base_port || 27015;

    // Determine selected map
    const tConfig = match.tournament_config || {};
    const tSettings = tConfig.settings || tConfig;
    const pool = (tSettings.mapPool && tSettings.mapPool.length > 0)
      ? tSettings.mapPool
      : (tConfig.mapPool && tConfig.mapPool.length > 0)
      ? tConfig.mapPool
      : (match.tournament_type === "1vs1" ? ["3070549948"] : ["de_dust2", "de_mirage"]);
    const defaultMapFromPool = pool[0] || "de_dust2";
    const selectedMap = cs2Match?.map_name || veto?.selected_map || tSettings.defaultMap || defaultMapFromPool;

    // Accurate server state determination
    let serverStatus: "idle" | "agent_offline" | "waiting_server" | "starting" | "start_failed" | "ready" | "warmup" | "knife" | "live" | "paused" | "finished" = "idle";
    const statusLower = (match.status || "").toLowerCase();
    const isVetoPhase = statusLower === "veto";
    const isScheduledPhase = statusLower === "scheduled" || statusLower === "pending";
    const isMatchStartingOrLive = ["starting", "waiting_server", "in_progress", "live", "playing", "finished"].includes(statusLower);

    let queuePosition = 1;

    if (match.discipline === "dota2") {
      if (statusLower === "finished" || dotaMatch?.status === "finished") {
        serverStatus = "finished";
      } else if (statusLower === "live" || dotaMatch?.status === "live") {
        serverStatus = "live";
      } else if (dotaMatch?.status === "lobby_ready" || statusLower === "ready" || match.result?.dota_lobby?.state === "lobby_ready") {
        serverStatus = "ready";
      } else if (statusLower === "waiting_server" || dotaMatch?.status === "waiting_server" || dotaMatch?.status === "waiting_bot" || match.result?.dota_lobby?.status === "waiting_server") {
        serverStatus = "waiting_server";
        const qRes = await client.query(
          `SELECT count(*)::int as pos FROM club_dota_matches 
           WHERE club_id = $1 AND (status = 'waiting_server' OR status = 'waiting_bot') AND updated_at <= $2`,
          [matchClubId, dotaMatch?.updated_at || new Date()]
        ).catch(() => ({ rows: [{ pos: 1 }] }));
        queuePosition = dotaMatch?.extra?.queue_position || qRes.rows[0]?.pos || 1;
      } else if (statusLower === "starting" || dotaMatch?.status === "starting") {
        const timestamp = dotaMatch?.updated_at ? new Date(dotaMatch.updated_at).getTime() : (dotaMatch?.created_at ? new Date(dotaMatch.created_at).getTime() : Date.now());
        const elapsedSec = (Date.now() - timestamp) / 1000;
        if (elapsedSec > 180 && dotaMatch?.status !== "starting") {
          serverStatus = "start_failed";
        } else {
          serverStatus = "starting";
        }
      } else if (dotaMatch?.status === "stopped" || dotaMatch?.status === "failed") {
        serverStatus = "start_failed";
      } else {
        serverStatus = "idle";
      }
    } else if (statusLower === "finished" || cs2Match?.status === "finished") {
      serverStatus = "finished";
    } else if (isScheduledPhase || isVetoPhase) {
      serverStatus = "idle";
    } else if (statusLower === "waiting_server" || cs2Match?.status === "waiting_server") {
      serverStatus = "waiting_server";
      const qRes = await client.query(
        `SELECT count(*)::int as pos FROM club_cs2_matches 
         WHERE club_id = $1 AND status = 'waiting_server' AND updated_at <= $2`,
        [matchClubId, cs2Match?.updated_at || new Date()]
      ).catch(() => ({ rows: [{ pos: 1 }] }));
      queuePosition = qRes.rows[0]?.pos || 1;
    } else if (isMatchStartingOrLive) {
      if (!isAgentOnline && !cs2Match) {
        serverStatus = "agent_offline";
      } else if (statusLower === "starting" || !cs2Match || cs2Match.status === "starting" || cs2Match.status === "pending") {
        if (!isAgentOnline) {
          serverStatus = "agent_offline";
        } else {
          const timestamp = cs2Match?.updated_at ? new Date(cs2Match.updated_at).getTime() : (cs2Match?.created_at ? new Date(cs2Match.created_at).getTime() : Date.now());
          const elapsedSec = (Date.now() - timestamp) / 1000;
          if (elapsedSec > 180 && cs2Match?.status !== "starting") {
            serverStatus = "start_failed";
          } else {
            serverStatus = "starting";
          }
        }
      } else if (cs2Match.status === "running" || cs2Match.status === "ready") {
        serverStatus = "ready";
      } else if (cs2Match.status === "warmup" || cs2Match.game_state === "warmup") {
        serverStatus = "warmup";
      } else if (cs2Match.status === "knife" || cs2Match.game_state === "knife" || cs2Match.game_state === "knife_won") {
        serverStatus = "knife";
      } else if (cs2Match.status === "live" || cs2Match.game_state === "live") {
        serverStatus = cs2Match.game_state === "paused" ? "paused" : "live";
      } else if (cs2Match.status === "stopped" || cs2Match.status === "failed") {
        serverStatus = "start_failed";
      } else {
        serverStatus = "starting";
      }
    }

    // Combined live score and multi-map metadata
    const resolvedFormat = resolveMatchFormat(match.tournament_config, match.round, undefined, match.result);
    const numMaps = resolvedFormat === "bo5" ? 5 : (resolvedFormat === "bo3" ? 3 : 1);
    const mapsHistory = match.result?.maps || {};
    const currentMapNumber = cs2Match?.match_stats?.map_number ?? match.result?.current_map_number ?? 0;

    // Live rounds for the current active map
    const currentMapScore1 = cs2Match ? cs2Match.score1 : (match.result?.current_map_score1 ?? 0);
    const currentMapScore2 = cs2Match ? cs2Match.score2 : (match.result?.current_map_score2 ?? 0);
    const currentRoundNumber = (currentMapScore1 + currentMapScore2) + 1;

    // Series score (number of maps won in BO3/BO5)
    let seriesScore1 = match.result?.series_score1 ?? match.score1 ?? 0;
    let seriesScore2 = match.result?.series_score2 ?? match.score2 ?? 0;
    if (numMaps > 1) {
      let w1 = 0;
      let w2 = 0;
      for (const m of Object.values(mapsHistory) as any[]) {
        if (m.finished) {
          if (m.winner === "team1" || m.score1 > m.score2) w1++;
          else if (m.winner === "team2" || m.score2 > m.score1) w2++;
        }
      }
      seriesScore1 = Math.max(w1, seriesScore1);
      seriesScore2 = Math.max(w2, seriesScore2);
    }

    // In BO3/BO5, score1/score2 is the series score (maps won). In BO1, it is map rounds!
    const effectiveScore1 = match.discipline === "dota2"
      ? (match.score1 ?? (dotaMatch ? dotaMatch.score1 : 0))
      : (numMaps > 1 ? seriesScore1 : (cs2Match ? cs2Match.score1 : (match.score1 ?? 0)));
    const effectiveScore2 = match.discipline === "dota2"
      ? (match.score2 ?? (dotaMatch ? dotaMatch.score2 : 0))
      : (numMaps > 1 ? seriesScore2 : (cs2Match ? cs2Match.score2 : (match.score2 ?? 0)));

    const team1Side = match.discipline === "dota2" ? "Radiant" : (cs2Match?.match_stats?.team1_side ?? match.result?.team1_side ?? "CT");
    const team2Side = match.discipline === "dota2" ? "Dire" : (cs2Match?.match_stats?.team2_side ?? match.result?.team2_side ?? (team1Side === "CT" ? "T" : "CT"));
    const matchStats = cs2Match?.match_stats || match.result?.stats || match.result?.dota_stats || null;

    const tourneyType = String(match.tournament_type || match.type || match.tournament_config?.type || "").toLowerCase();
    const defaultDotaMode = (tourneyType === "1vs1" || tourneyType === "solo") ? "1V1MID" : (match.tournament_config?.gameMode || "CM");
    const resolvedDotaGameMode = dotaMatch?.game_mode || defaultDotaMode;

    const dotaLobbyData = dotaMatch ? {
      lobbyId: dotaMatch.lobby_id || match.result?.dota_lobby?.lobby_id || "",
      gameName: dotaMatch.game_name || match.result?.dota_lobby?.game_name || `DashMatch #${parsedMatchId}`,
      password: dotaMatch.password || match.result?.dota_lobby?.password || "",
      gameMode: resolvedDotaGameMode,
      serverRegion: dotaMatch.server_region || "STOCKHOLM",
      status: dotaMatch.status,
      score1: dotaMatch.score1,
      score2: dotaMatch.score2,
      winner: dotaMatch.winner,
      duration: dotaMatch.duration,
      botId: dotaMatch.bot_id || match.result?.dota_lobby?.bot_id || null,
      queuePosition: dotaMatch.extra?.queue_position || queuePosition,
      flipped: dotaMatch.extra?.flipped ?? match.result?.dota_lobby?.flipped ?? false,
      gameNumber: dotaMatch.extra?.game_number ?? match.result?.dota_lobby?.game_number ?? ((match.result?.dota_games?.length || 0) + 1),
    } : (match.result?.dota_lobby ? {
      ...match.result.dota_lobby,
      botId: match.result.dota_lobby.bot_id || null,
      queuePosition: match.result.dota_lobby.queue_position || queuePosition,
      gameMode: match.result.dota_lobby.gameMode || resolvedDotaGameMode,
    } : null);

    return NextResponse.json({
      match: {
        id: match.id,
        tournamentId: match.tournament_id,
        tournamentName: match.tournament_name,
        tournamentType: match.tournament_type || match.type || match.tournament_config?.type || "5vs5",
        tournamentConfig: match.tournament_config || {},
        defaultDotaGameMode: defaultDotaMode,
        round: match.round,
        orderInRound: match.order_in_round,
        status: match.status,
        discipline: match.discipline || "cs2",
        score1: effectiveScore1,
        score2: effectiveScore2,
        seriesScore1,
        seriesScore2,
        currentMapIndex: currentMapNumber,
        currentMapScore1,
        currentMapScore2,
        currentRoundNumber,
        numMaps,
        team1Side,
        team2Side,
        mapsHistory,
        dotaGames: match.result?.dota_games || [],
        cs2ServerId: match.cs2_server_id || cs2Match?.id,
        cs2ServerPort: serverPort,
        cs2ServerIp: serverIp,
        connectCommand: match.discipline === "dota2"
          ? (dotaLobbyData?.password ? `Пароль: ${dotaLobbyData.password}` : "")
          : `connect ${serverIp}:${serverPort}`,
        gameState: cs2Match?.game_state || (match.status === "FINISHED" ? "finished" : (dotaMatch?.status || "live")),
        serverStatus,
        queuePosition,
        isAgentOnline,
        selectedMap,
        serverStartedAt: cs2Match?.created_at || dotaMatch?.created_at || null,
        matchStats,
        dotaLobby: dotaLobbyData,
        scheduledAt: match.scheduled_at,
        winnerId: match.winner_competitor_id,
        mapPool: (match.discipline === "cs2" || !match.discipline)
          ? ((match.tournament_config?.mapPool && match.tournament_config.mapPool.length > 0)
              ? match.tournament_config.mapPool
              : getTournamentDefaultMapPool(match.tournament_type || match.type || match.tournament_config?.type))
          : [],
        customMaps: customMapsRes.rows.length > 0 ? customMapsRes.rows : (match.tournament_config?.customMaps || []),
        matchFormat: resolvedFormat,
        competitorA: compA ? { 
          id: match.competitor_a_id, 
          name: compA.display_name, 
          teamId: compA.promo_team_id || compA.team_id, 
          playerId: compA.player_id,
          captainId: compA.captain_id,
          logoUrl: compA.team_logo,
          roster: await getRoster(compA)
        } : null,
        competitorB: compB ? { 
          id: match.competitor_b_id, 
          name: compB.display_name, 
          teamId: compB.promo_team_id || compB.team_id, 
          playerId: compB.player_id,
          captainId: compB.captain_id,
          logoUrl: compB.team_logo,
          roster: await getRoster(compB)
        } : null,
      },
      checkins: checkinsRes.rows,
      veto: vetoRes.rows[0] || null,
      messages: messagesRes.rows,
      viewer: await (async () => {
        try {
          const cookieStore = await cookies();
          const promoPlayerId = cookieStore.get("promo_player_id")?.value;
          const rawSessionUser = cookieStore.get("session_user_id")?.value;
          const adminUserId = rawSessionUser ? await verifySessionValue(rawSessionUser) : null;

          let v: any = null;
          if (adminUserId) {
            const adminRes = await client.query(
              `SELECT id, name, role FROM users WHERE id::text = $1`,
              [adminUserId]
            ).catch(() => ({ rows: [] }));
            const adminUser = adminRes.rows[0];
            v = {
              id: adminUserId,
              name: adminUser?.name || "Администратор",
              role: adminUser?.role || "admin",
              isAdmin: true,
              isSpectator: true,
              steamId: null,
            };
          }

          if (promoPlayerId) {
            const pRes = await client.query(
              `SELECT id, full_name, nickname, steam_id FROM promo_players WHERE id::text = $1 OR phone_number = $1`,
              [promoPlayerId]
            ).catch(() => ({ rows: [] }));
            if (pRes.rows.length > 0) {
              const p = pRes.rows[0];
              if (!v) {
                v = {
                  id: p.id,
                  name: p.nickname || p.full_name || "Игрок",
                  role: "player",
                  isAdmin: false,
                  isSpectator: false,
                  steamId: p.steam_id,
                };
              } else {
                v.steamId = p.steam_id || v.steamId;
              }
            }
          }
          return v;
        } catch {
          return null;
        }
      })(),
    });
  } catch (error) {
    console.error("Match GET Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> }
) {
  const client = await getClient();
  try {
    const { matchId } = await params;
    const parsedMatchId = parseInt(matchId);

    await ensureMatchLobbyTables(client);

    const cookieStore = await cookies();
    let playerId = cookieStore.get("promo_player_id")?.value;
    const activeClubId = cookieStore.get("promo_active_club_id")?.value;

    const rawSessionUser = cookieStore.get("session_user_id")?.value;
    const adminUserId = rawSessionUser ? await verifySessionValue(rawSessionUser) : null;
    const isAdmin = Boolean(adminUserId);

    if (!playerId && adminUserId) {
      playerId = adminUserId;
    }

    if (!playerId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let isPromoPlayer = false;
    // Resolve playerId to promo_players UUID if needed (e.g. if stored as phone or custom id)
    const resolvedPlayerRes = await client.query(
      `SELECT id FROM promo_players WHERE id::text = $1 OR phone_number = $1`,
      [String(playerId)]
    );
    if (resolvedPlayerRes.rowCount && resolvedPlayerRes.rowCount > 0) {
      playerId = resolvedPlayerRes.rows[0].id;
      isPromoPlayer = true;
    }

    const body = await request.json().catch(() => ({}));
    const { action } = body;

    // Fetch match with tournament configuration
    const matchRes = await client.query(
      `SELECT m.id, m.competitor_a_id, m.competitor_b_id, m.status, m.tournament_id, m.round, m.result, m.cs2_server_id,
              t.club_id, t.type as tournament_type, t.config as tournament_config
       FROM tournament_matches m
       JOIN club_tournaments t ON m.tournament_id = t.id
       WHERE m.id = $1`,
      [parsedMatchId]
    );
    if (matchRes.rowCount === 0) {
      return NextResponse.json({ error: "Матч не найден" }, { status: 404 });
    }
    const match = matchRes.rows[0];
    const matchClubId = match.club_id || (activeClubId ? parseInt(activeClubId, 10) : 1);

    // ACTION: CHECKIN
    if (action === "checkin") {
      const { pcNumber, steamId } = body;
      if (!pcNumber) {
        return NextResponse.json({ error: "Укажите номер ПК" }, { status: 400 });
      }

      // Update and validate Steam ID if provided
      if (steamId && typeof steamId === "string" && steamId.trim().length > 0) {
        const cleanSteam = steamId.trim();
        const steamVal = await validateSteamInput(cleanSteam);
        if (!steamVal.valid || !steamVal.steamId64) {
          return NextResponse.json({
            error: steamVal.error || "Не удалось определить SteamID. Укажите прямую ссылку на профиль или 17-значный SteamID64."
          }, { status: 400 });
        }
        const finalSteamId = steamVal.steamId64;
        await client.query(
          `UPDATE promo_players 
           SET steam_id = $1,
               steam_link = CASE WHEN $2 LIKE 'http%' THEN $2 ELSE 'https://steamcommunity.com/profiles/' || $1 END
           WHERE id::text = $3 OR phone_number = $3`,
          [finalSteamId, cleanSteam, String(playerId)]
        ).catch((err: any) => console.warn("[Checkin steam update note]:", err.message));
      } else {
        // If steamId was not sent with checkin, verify that player already has a valid 17-digit steam_id in DB!
        const checkExisting = await client.query(
          `SELECT steam_id, steam_link FROM promo_players WHERE id::text = $1 OR phone_number = $1`,
          [String(playerId)]
        );
        const existingSteam = checkExisting.rows[0]?.steam_id;
        if (!existingSteam || !/^\d{17}$/.test(existingSteam)) {
          return NextResponse.json({
            error: "Для участия в матче необходимо привязать корректный Steam профиль (17-значный SteamID64 или ссылку на профиль)."
          }, { status: 400 });
        }
      }

      await client.query("BEGIN");

      // Save check-in
      await client.query(
        `INSERT INTO lobby_checkin (match_id, player_id, pc_number, is_ready, updated_at)
         VALUES ($1, $2, $3, true, NOW())
         ON CONFLICT (match_id, player_id)
         DO UPDATE SET pc_number = $3, is_ready = true, updated_at = NOW()`,
        [parsedMatchId, playerId, pcNumber]
      );

      // Verify if all players are ready to start veto or auto-launch lobby
      const hasBothCompetitors = Boolean(match.competitor_a_id && match.competitor_b_id);
      const expectedPlayers = await getExpectedPlayers(client, parsedMatchId, match.competitor_a_id, match.competitor_b_id);
      const readyPlayersRes = await client.query(
        `SELECT player_id FROM lobby_checkin WHERE match_id = $1 AND is_ready = true`,
        [parsedMatchId]
      );
      const readyPlayerIds = new Set(readyPlayersRes.rows.map((r: any) => String(r.player_id)));

      const allExpectedReady = hasBothCompetitors && expectedPlayers.length >= 2 && expectedPlayers.every(id => readyPlayerIds.has(String(id)));
      const twoPlayersCheckedIn = hasBothCompetitors && readyPlayerIds.size >= 2;
      const allReady = allExpectedReady || twoPlayersCheckedIn;

      if (allReady && (match.status?.toLowerCase() === "scheduled" || match.status?.toLowerCase() === "pending")) {
        if (match.discipline === "dota2") {
          // For Dota 2: No map veto! Directly launch Dota 2 Practice Lobby via DashMatch bot
          await client.query(
            `UPDATE tournament_matches SET status = 'starting' WHERE id = $1`,
            [parsedMatchId]
          );
          triggerServerLaunch(matchId, "dota", matchClubId);
        } else if (match.discipline === "cs2" || !match.discipline) {
          // Start VETO phase for CS2
          await client.query(
            `UPDATE tournament_matches SET status = 'veto' WHERE id = $1`,
            [parsedMatchId]
          );

          await client.query(
            `INSERT INTO match_veto (match_id, current_turn_competitor_id, updated_at)
             VALUES ($1, $2, NOW())
             ON CONFLICT (match_id) DO UPDATE SET current_turn_competitor_id = $2, updated_at = NOW()`,
            [parsedMatchId, match.competitor_a_id]
          );
        } else {
          // Manual / Console disciplines (FIFA, UFC, etc.): No server, no map veto!
          await client.query(
            `UPDATE tournament_matches SET status = 'live' WHERE id = $1`,
            [parsedMatchId]
          );
        }
      }

      await client.query("COMMIT");

      // Notify clients
      await client.query(`SELECT pg_notify('match_lobby_updates', $1)`, [matchId]);
      if (match.tournament_id) {
        await client.query(`SELECT pg_notify('tournament_updates', $1)`, [String(match.tournament_id)]).catch(() => {});
      }

      return NextResponse.json({ success: true });
    }

    // ACTION: VETO_BAN / VETO_PICK
    if (action === "veto_ban" || action === "veto_pick") {
      const { mapName } = body;
      if (!mapName) {
        return NextResponse.json({ error: "Карта не выбрана" }, { status: 400 });
      }

      await client.query("BEGIN");

      // Fetch Veto state
      const vetoRes = await client.query(
        `SELECT current_turn_competitor_id, banned_maps, selected_map 
         FROM match_veto 
         WHERE match_id = $1 FOR UPDATE`,
        [parsedMatchId]
      );

      if (vetoRes.rowCount === 0) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "Вето еще не началось" }, { status: 400 });
      }

      const veto = vetoRes.rows[0];

      // Verify captain's turn
      const currentCompRes = await client.query(
        `SELECT type, team_id, promo_team_id, player_id FROM tournament_competitors WHERE id = $1`,
        [veto.current_turn_competitor_id]
      );
      const currentComp = currentCompRes.rows[0];

      if (!currentComp) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "Капитан не найден" }, { status: 404 });
      }

      let isCaptain = false;
      if (currentComp.type === "TEAM") {
        if (currentComp.promo_team_id) {
          const checkCap = await client.query(
            `SELECT pt.id 
             FROM promo_teams pt
             JOIN promo_players p ON pt.captain_phone = p.phone_number
             WHERE pt.id = $1 AND (p.id::text = $2 OR p.phone_number = $2)`,
            [currentComp.promo_team_id, playerId]
          );
          isCaptain = checkCap.rows.length > 0;
        } else if (currentComp.team_id) {
          const checkCap = await client.query(
            `SELECT id FROM teams WHERE id = $1 AND captain_id::text = $2`,
            [currentComp.team_id, playerId]
          );
          isCaptain = checkCap.rows.length > 0;
        }
      } else {
        isCaptain = String(currentComp.player_id) === String(playerId) || String(currentComp.id) === String(playerId);
      }

      if (!isCaptain) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "Сейчас не ваш ход для выбора карты" }, { status: 403 });
      }

      const bannedMaps = veto.banned_maps || [];
      if (bannedMaps.includes(mapName)) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "Эта карта уже забанена" }, { status: 400 });
      }

      const newBannedMaps = [...bannedMaps, mapName];

      // Fetch tournament settings for map pool
      const tourneyConfigRes = await client.query(
        `SELECT t.config, t.type FROM club_tournaments t 
         JOIN tournament_matches m ON t.id = m.tournament_id
         WHERE m.id = $1`,
        [parsedMatchId]
      );
      const tRow = tourneyConfigRes.rows[0];
      const defaultPool = getTournamentDefaultMapPool(tRow?.type || match.tournament_type || match.type || match.tournament_config?.type);
      const mapPool = (tRow?.config?.mapPool && tRow.config.mapPool.length > 0)
        ? tRow.config.mapPool
        : defaultPool;
      const matchFormat = resolveMatchFormat(match.tournament_config, match.round, undefined, match.result);
      const targetMapsCount = matchFormat === "bo5" ? 5 : matchFormat === "bo3" ? 3 : 1;
      const totalRequiredBans = Math.max(1, mapPool.length - targetMapsCount);
      const remainingMaps = mapPool.filter((m: string) => !newBannedMaps.includes(m));
      const nextTurnCompetitorId = veto.current_turn_competitor_id === match.competitor_a_id 
        ? match.competitor_b_id 
        : match.competitor_a_id;

      const isVetoFinished = remainingMaps.length <= targetMapsCount || newBannedMaps.length >= totalRequiredBans;

      if (isVetoFinished) {
        const finalRemaining = mapPool.filter((m: string) => !newBannedMaps.includes(m));
        const selectedMaps = finalRemaining.length >= targetMapsCount ? finalRemaining.slice(0, targetMapsCount) : finalRemaining;
        const selectedMap = selectedMaps.join(",");

        await client.query(
          `UPDATE match_veto 
           SET banned_maps = $1, selected_map = $2, current_turn_competitor_id = NULL, updated_at = NOW()
           WHERE match_id = $3`,
          [newBannedMaps, selectedMap, parsedMatchId]
        );

        await client.query(
          `UPDATE tournament_matches SET status = 'starting' WHERE id = $1`,
          [parsedMatchId]
        );

        await client.query("COMMIT");

        // Notify clients
        await client.query(`SELECT pg_notify('match_lobby_updates', $1)`, [matchId]);
        if (match.tournament_id) {
          await client.query(`SELECT pg_notify('tournament_updates', $1)`, [String(match.tournament_id)]).catch(() => {});
        }

        // Trigger DashMatch server launch
        const firstMap = selectedMaps[0] || mapPool[0];
        triggerServerLaunch(matchId, firstMap, matchClubId);
      } else {
        // Veto continues
        await client.query(
          `UPDATE match_veto 
           SET banned_maps = $1, current_turn_competitor_id = $2, updated_at = NOW()
           WHERE match_id = $3`,
          [newBannedMaps, nextTurnCompetitorId, parsedMatchId]
        );

        await client.query("COMMIT");

        // Notify clients
        await client.query(`SELECT pg_notify('match_lobby_updates', $1)`, [matchId]);
        if (match.tournament_id) {
          await client.query(`SELECT pg_notify('tournament_updates', $1)`, [String(match.tournament_id)]).catch(() => {});
        }
      }

      return NextResponse.json({ success: true });
    }

    // ACTION: TACTICAL_PAUSE
    if (action === "tactical_pause") {
      // Find server instance
      const cs2Res = await client.query(
        `SELECT id, club_id, port, status, game_state FROM club_cs2_matches 
         WHERE (id = $1 OR (config_data->>'tournament_match_id') = $2 OR matchzy_id = $3) AND status NOT IN ('stopped', 'finished')`,
        [match.cs2_server_id || `dm-tourney-${parsedMatchId}`, String(parsedMatchId), parsedMatchId]
      );

      if (cs2Res.rowCount === 0) {
        return NextResponse.json({ error: "Сервер матча не активен" }, { status: 400 });
      }

      const cs2 = cs2Res.rows[0];
      const isCurrentlyPaused = cs2.game_state === "paused";
      const rconCmd = isCurrentlyPaused ? "css_forceunpause" : "css_forcepause";

      // Enqueue pause RCON command
      await client.query(
        `INSERT INTO club_cs2_commands (club_id, command_type, match_id, payload, status)
         VALUES ($1, 'RCON_COMMAND', $2, $3, 'pending')`,
        [
          cs2.club_id,
          cs2.id,
          JSON.stringify({ command: rconCmd }),
        ]
      );

      broadcastSseCommand(cs2.club_id, {
        type: "RCON_COMMAND",
        match_id: cs2.id,
        command: rconCmd,
      });

      // Update game_state in DB
      await client.query(
        `UPDATE club_cs2_matches SET game_state = $1, updated_at = NOW() WHERE id = $2`,
        [isCurrentlyPaused ? "live" : "paused", cs2.id]
      );

      // Notify match lobby immediately via SSE
      await client.query(`SELECT pg_notify('match_lobby_updates', $1)`, [String(parsedMatchId)]);

      return NextResponse.json({
        success: true,
        isPaused: !isCurrentlyPaused,
        message: isCurrentlyPaused ? "Матч возобновлен" : "Тактическая пауза включена",
      });
    }

    // ACTION: JOIN_SPECTATOR
    if (action === "join_spectator") {
      const { steamId } = body;
      
      let spectatorSteam = (steamId || "").trim();
      let spectatorName = "Spectator";

      if (isAdmin) {
        const adminRes = await client.query(
          `SELECT name FROM users WHERE id::text = $1`,
          [String(adminUserId)]
        ).catch(() => ({ rows: [] }));
        spectatorName = adminRes.rows[0]?.name ? `Admin_${adminRes.rows[0].name.replace(/\s+/g, "_")}` : "Admin";
      }

      if (!spectatorSteam && isPromoPlayer) {
        const pRes = await client.query(
          `SELECT full_name, nickname, steam_id FROM promo_players WHERE id::text = $1`,
          [String(playerId)]
        ).catch(() => ({ rows: [] }));
        if (pRes.rows[0]?.steam_id) {
          spectatorSteam = pRes.rows[0].steam_id;
          if (!isAdmin) {
            spectatorName = pRes.rows[0].nickname || pRes.rows[0].full_name || "Spectator";
          }
        }
      }

      if (!spectatorSteam) {
        return NextResponse.json({
          error: "Пожалуйста, укажите ваш Steam ID или ссылку на профиль для входа в качестве наблюдателя."
        }, { status: 400 });
      }

      const steamVal = await validateSteamInput(spectatorSteam);
      if (!steamVal.valid || !steamVal.steamId64) {
        return NextResponse.json({
          error: steamVal.error || "Некорректный Steam ID. Укажите прямую ссылку на профиль или 17-значный SteamID64."
        }, { status: 400 });
      }

      const finalSteam64 = steamVal.steamId64;

      if (isPromoPlayer) {
        await client.query(
          `UPDATE promo_players 
           SET steam_id = $1, steam_link = CASE WHEN $2 LIKE 'http%' THEN $2 ELSE 'https://steamcommunity.com/profiles/' || $1 END
           WHERE id::text = $3`,
          [finalSteam64, spectatorSteam, String(playerId)]
        ).catch(() => {});
      }

      // Find active CS2 match
      const cs2Res = await client.query(
        `SELECT id, club_id, port, server_ip, status, game_state, config_data 
         FROM club_cs2_matches 
         WHERE (id = $1 OR (config_data->>'tournament_match_id') = $2 OR matchzy_id = $3) 
           AND status NOT IN ('stopped', 'failed')
         ORDER BY created_at DESC LIMIT 1`,
        [match.cs2_server_id || `dm-tourney-${parsedMatchId}`, String(parsedMatchId), parsedMatchId]
      );

      const agentRes = await client.query(
        `SELECT lan_ip, base_port FROM club_cs2_agents WHERE club_id = $1 ORDER BY last_heartbeat DESC LIMIT 1`,
        [matchClubId]
      ).catch(() => ({ rows: [] }));
      const agent = agentRes.rows[0];

      const cs2 = cs2Res.rows[0];
      const serverIp = (cs2?.server_ip && cs2.server_ip !== "127.0.0.1")
        ? cs2.server_ip
        : (agent?.lan_ip || process.env.GAME_SERVER_IP || "127.0.0.1");
      const serverPort = cs2?.port || agent?.base_port || 27015;

      if (cs2) {
        // Server exists - add player to spectators live via MatchZy RCON!
        const rconCmd = `matchzy_addplayer ${finalSteam64} spec "${spectatorName}"`;
        
        await client.query(
          `INSERT INTO club_cs2_commands (club_id, command_type, match_id, payload, status)
           VALUES ($1, 'RCON_COMMAND', $2, $3, 'pending')`,
          [cs2.club_id, cs2.id, JSON.stringify({ command: rconCmd })]
        ).catch(() => {});

        broadcastSseCommand(cs2.club_id, {
          type: "RCON_COMMAND",
          match_id: cs2.id,
          command: rconCmd,
        });

        // Also update config_data.spectators in the match record
        const cfgData = cs2.config_data || {};
        const currentSpecs = cfgData.spectators || {};
        currentSpecs[finalSteam64] = spectatorName;
        cfgData.spectators = currentSpecs;

        await client.query(
          `UPDATE club_cs2_matches SET config_data = $1 WHERE id = $2`,
          [JSON.stringify(cfgData), cs2.id]
        ).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        steamId64: finalSteam64,
        connectCommand: `connect ${serverIp}:${serverPort}`,
        steamConnectUrl: `steam://connect/${serverIp}:${serverPort}`,
        message: "Вы добавлены в список наблюдателей сервера!",
      });
    }

    // ACTION: SEND_MESSAGE (chat)
    if (action === "send_message") {
      const { message } = body;
      if (!message || message.trim().length === 0) {
        return NextResponse.json({ error: "Пустое сообщение" }, { status: 400 });
      }

      // Check player's competitor
      const compARes = await client.query(
        `SELECT c.id, c.type, c.team_id, c.promo_team_id, c.player_id, c.display_name FROM tournament_competitors c WHERE c.id = $1`,
        [match.competitor_a_id]
      );
      const compBRes = await client.query(
        `SELECT c.id, c.type, c.team_id, c.promo_team_id, c.player_id, c.display_name FROM tournament_competitors c WHERE c.id = $1`,
        [match.competitor_b_id]
      );

      const compA = compARes.rows[0];
      const compB = compBRes.rows[0];

      const checkInCompetitor = async (comp: any) => {
        if (!comp) return false;
        if (String(comp.player_id) === String(playerId) || String(comp.id) === String(playerId)) return true;
        if (comp.promo_team_id) {
          const r = await client.query(
            `SELECT 1 FROM promo_team_members tm JOIN promo_players p ON tm.phone = p.phone_number WHERE tm.team_id = $1 AND (p.id::text = $2 OR p.phone_number = $2)`,
            [comp.promo_team_id, playerId]
          );
          return r.rows.length > 0;
        }
        if (comp.team_id) {
          const r = await client.query(
            `SELECT 1 FROM team_members WHERE team_id = $1 AND player_id::text = $2`,
            [comp.team_id, playerId]
          );
          return r.rows.length > 0;
        }
        return false;
      };

      const isMemberA = await checkInCompetitor(compA);
      const isMemberB = await checkInCompetitor(compB);

      let authorName = "Участник";
      let senderSide: "CT" | "T" | "ADMIN" | "SPECTATOR" = "SPECTATOR";
      let senderKind = "player";
      let senderCompetitorId: any = null;

      if (isMemberA) {
        senderSide = "CT";
        senderCompetitorId = match.competitor_a_id;
        const playerProfileRes = await client.query(
          `SELECT COALESCE(nickname, full_name) as name FROM promo_players WHERE id::text = $1 OR phone_number = $1`,
          [String(playerId)]
        );
        authorName = playerProfileRes.rows[0]?.name || compA?.display_name || "Команда 1";
      } else if (isMemberB) {
        senderSide = "T";
        senderCompetitorId = match.competitor_b_id;
        const playerProfileRes = await client.query(
          `SELECT COALESCE(nickname, full_name) as name FROM promo_players WHERE id::text = $1 OR phone_number = $1`,
          [String(playerId)]
        );
        authorName = playerProfileRes.rows[0]?.name || compB?.display_name || "Команда 2";
      } else if (isAdmin) {
        senderSide = "ADMIN";
        senderKind = "admin";
        const adminRes = await client.query(
          `SELECT name FROM users WHERE id::text = $1`,
          [String(adminUserId)]
        ).catch(() => ({ rows: [] }));
        authorName = adminRes.rows[0]?.name || "Администратор";
      } else {
        senderSide = "SPECTATOR";
        senderKind = "spectator";
        const playerProfileRes = await client.query(
          `SELECT COALESCE(nickname, full_name) as name FROM promo_players WHERE id::text = $1 OR phone_number = $1`,
          [String(playerId)]
        );
        authorName = playerProfileRes.rows[0]?.name || "Наблюдатель";
      }

      await client.query(
        `INSERT INTO tournament_match_messages (match_id, sender_kind, sender_competitor_id, sender_player_id, sender_name, sender_side, body)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [parsedMatchId, senderKind, senderCompetitorId, String(playerId), authorName, senderSide, message.trim()]
      );

      // Notify clients
      await client.query(`SELECT pg_notify('match_lobby_updates', $1)`, [matchId]);

      return NextResponse.json({ success: true });
    }

    // ACTION: RESTART_SERVER
    if (action === "restart_server") {
      const cs2Res = await client.query(
        `SELECT map_name, match_format FROM club_cs2_matches WHERE id = $1 OR (config_data->>'tournament_match_id') = $2 ORDER BY created_at DESC LIMIT 1`,
        [match.cs2_server_id || `dm-tourney-${parsedMatchId}`, String(parsedMatchId)]
      ).catch(() => ({ rows: [] }));
      const activeCs2Map = cs2Res.rows[0]?.map_name;

      const vetoRes = await client.query(`SELECT selected_map FROM match_veto WHERE match_id = $1`, [parsedMatchId]).catch(() => ({ rows: [] }));
      const vetoMap = vetoRes.rows[0]?.selected_map;

      const tConfig = match.tournament_config || {};
      const tSettings = tConfig.settings || tConfig;
      const pool = (tSettings.mapPool && tSettings.mapPool.length > 0)
        ? tSettings.mapPool
        : (tConfig.mapPool && tConfig.mapPool.length > 0)
        ? tConfig.mapPool
        : (match.tournament_type === "1vs1" ? ["3070549948"] : ["de_dust2", "de_mirage"]);
      const defaultMap = pool[0] || "de_dust2";

      const selectedMap = (body.selectedMap || activeCs2Map || vetoMap || defaultMap).trim();
      await triggerServerLaunch(String(parsedMatchId), selectedMap, matchClubId);
      await client.query(`SELECT pg_notify('match_lobby_updates', $1)`, [matchId]);
      return NextResponse.json({ success: true, message: "Сервер перезапущен" });
    }

    // ACTION: RESET_LOBBY
    if (action === "reset_lobby") {
      const { resetCheckin } = body;
      await triggerServerStop(String(parsedMatchId), matchClubId);
      await client.query(`DELETE FROM match_veto WHERE match_id = $1`, [parsedMatchId]).catch(() => {});
      if (resetCheckin) {
        await client.query(`DELETE FROM lobby_checkin WHERE match_id = $1`, [parsedMatchId]).catch(() => {});
      }
      await client.query(
        `UPDATE tournament_matches 
         SET cs2_server_id = NULL, status = 'PENDING', score1 = 0, score2 = 0, winner_competitor_id = NULL 
         WHERE id = $1`,
        [parsedMatchId]
      );
      await client.query(`SELECT pg_notify('match_lobby_updates', $1)`, [matchId]);
      if (match.tournament_id) {
        await client.query(`SELECT pg_notify('tournament_updates', $1)`, [String(match.tournament_id)]).catch(() => {});
      }
      return NextResponse.json({ success: true, message: "Лобби сброшено" });
    }

    // ACTION: RESEND_DOTA_INVITE (Player or Admin requesting Dota 2 lobby invite)
    if (action === "resend_dota_invite") {
      let targetSteam = body.steamId;
      if (!targetSteam) {
        const pRes = await client.query(
          `SELECT steam_id FROM promo_players WHERE id::text = $1 OR phone_number = $1`,
          [String(playerId)]
        ).catch(() => ({ rows: [] }));
        targetSteam = pRes.rows[0]?.steam_id;
      }

      if (!targetSteam && isAdmin && body.accountId) {
        targetSteam = body.accountId;
      }

      if (!targetSteam) {
        return NextResponse.json({
          error: "Steam ID не найден. Пожалуйста, привяжите Steam ID в турнирном профиле."
        }, { status: 400 });
      }

      const inviteRes = await resendDotaInvites(client, matchClubId, parsedMatchId, targetSteam);
      return NextResponse.json({
        ...inviteRes,
        message: "Приглашение в лобби Dota 2 отправлено! Проверьте приглашение в игре.",
      });
    }

    return NextResponse.json({ error: "Неверное действие" }, { status: 400 });
  } catch (error: any) {
    console.error("Match POST Error:", error);
    return NextResponse.json(
      { error: error?.message || "Internal Server Error", detail: String(error) },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
