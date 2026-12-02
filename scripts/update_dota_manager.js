const fs = require('fs');
const path = require('path');

const filePath = 'C:/Users/Николай/Desktop/DashMatch/internal/dota/manager.go';
let content = fs.readFileSync(filePath, 'utf8');

// 1. Add strconv to imports if not present
if (!content.includes('"strconv"')) {
  content = content.replace('"strings"', '"strconv"\n\t"strings"');
}

// 2. Add normalizeSteamIDs helper if not present
if (!content.includes('func normalizeSteamIDs(')) {
  const helper = `
func normalizeSteamIDs(id string) (string, string) {
	clean := strings.TrimSpace(id)
	if clean == "" {
		return "", ""
	}
	num, err := strconv.ParseUint(clean, 10, 64)
	if err != nil {
		return clean, ""
	}
	if num > 76561197960265728 {
		accID := strconv.FormatUint(num-76561197960265728, 10)
		return clean, accID
	}
	sID64 := strconv.FormatUint(num+76561197960265728, 10)
	return clean, sID64
}
`;
  content = content.replace('// Manager coordinates the Dota 2 bot', helper + '\n// Manager coordinates the Dota 2 bot');
}

// 3. Update CreateLobby to set RadiantTarget and DireTarget
content = content.replace(
  'm.currentMatch = &ActiveMatch{\n\t\tMatchID:       matchID,\n\t\tGameName:      gameName,\n\t\tPassword:      password,\n\t\tGameMode:      mode,\n\t\tServerRegion:  region,\n\t\tState:         "creating",\n\t\tStartedAt:     time.Now(),\n\t\tPlayersJoined: make(map[string]string),\n\t}\n\tm.mu.Unlock()',
  'm.currentMatch = &ActiveMatch{\n\t\tMatchID:       matchID,\n\t\tGameName:      gameName,\n\t\tPassword:      password,\n\t\tGameMode:      mode,\n\t\tServerRegion:  region,\n\t\tState:         "creating",\n\t\tStartedAt:     time.Now(),\n\t\tPlayersJoined: make(map[string]string),\n\t}\n\tif teams != nil {\n\t\tm.autoLaunch.RadiantTarget = teams.Radiant\n\t\tm.autoLaunch.DireTarget = teams.Dire\n\t} else {\n\t\tm.autoLaunch.RadiantTarget = nil\n\t\tm.autoLaunch.DireTarget = nil\n\t}\n\tm.mu.Unlock()'
);

// 4. Update checkAutoLaunch normalization and matching
const oldLoop = 'for _, member := range m.status.Members {\n\t\tif member.IsBot {\n\t\t\tcontinue\n\t\t}\n\t\tid := strings.TrimSpace(member.ID)\n\t\tif id == "" {\n\t\t\tcontinue\n\t\t}\n\t\tif member.Team == 0 {\n\t\t\tcurrentRadiant = append(currentRadiant, id)\n\t\t\tradiantSet[id] = true\n\t\t} else if member.Team == 1 {\n\t\t\tcurrentDire = append(currentDire, id)\n\t\t\tdireSet[id] = true\n\t\t}\n\t}';

const newLoop = 'for _, member := range m.status.Members {\n\t\tif member.IsBot {\n\t\t\tcontinue\n\t\t}\n\t\tid := strings.TrimSpace(member.ID)\n\t\tif id == "" {\n\t\t\tcontinue\n\t\t}\n\t\tp1, p2 := normalizeSteamIDs(id)\n\t\tif member.Team == 0 {\n\t\t\tcurrentRadiant = append(currentRadiant, id)\n\t\t\tradiantSet[p1] = true\n\t\t\tif p2 != "" {\n\t\t\t\tradiantSet[p2] = true\n\t\t\t}\n\t\t} else if member.Team == 1 {\n\t\t\tcurrentDire = append(currentDire, id)\n\t\t\tdireSet[p1] = true\n\t\t\tif p2 != "" {\n\t\t\t\tdireSet[p2] = true\n\t\t\t}\n\t\t}\n\t}';

content = content.replace(oldLoop, newLoop);

const oldMatching = `\t\tallRadiantInDire := true
\t\tfor _, id := range radiantTargets {
\t\t\tif !direSet[id] {
\t\t\t\tallRadiantInDire = false
\t\t\t\tbreak
\t\t\t}
\t\t}

\t\tallDireInRadiant := true
\t\tfor _, id := range direTargets {
\t\t\tif !radiantSet[id] {
\t\t\t\tallDireInRadiant = false
\t\t\t\tbreak
\t\t\t}
\t\t}

\t\tisInverted := allRadiantInDire && allDireInRadiant

\t\t// AUTO-FLIP: if inverted and auto_flip enabled, automatically trigger FlipTeams
\t\tif isInverted && m.autoLaunch.AutoFlip {
\t\t\tif time.Since(m.lastAutoFlip) > 3*time.Second {
\t\t\t\tm.lastAutoFlip = time.Now()
\t\t\t\tlog.Printf("[DotaManager] 🔄 Обнаружена инверсия сторон в лобби! Авто-флип команд...")
\t\t\t\tm.mu.Unlock()
\t\t\t\t_ = m.FlipTeams()
\t\t\t\treturn
\t\t\t}
\t\t}

\t\t// Check if all players are in their designated teams
\t\tallRadiantCorrect := true
\t\tfor _, id := range radiantTargets {
\t\t\tif !radiantSet[id] {
\t\t\t\tallRadiantCorrect = false
\t\t\t\tbreak
\t\t\t}
\t\t}

\t\tallDireCorrect := true
\t\tfor _, id := range direTargets {
\t\t\tif !direSet[id] {
\t\t\t\tallDireCorrect = false
\t\t\t\tbreak
\t\t\t}
\t\t}

\t\tif allRadiantCorrect && allDireCorrect {
\t\t\tready = true
\t\t\ttargetDesc = fmt.Sprintf("Назначенные составы (%d Radiant / %d Dire)", len(radiantTargets), len(direTargets))
\t\t}`;

const newMatching = `\t\tallRadiantInDire := true
\t\tfor _, rawTarget := range radiantTargets {
\t\t\tt1, t2 := normalizeSteamIDs(rawTarget)
\t\t\tif !direSet[t1] && (t2 == "" || !direSet[t2]) {
\t\t\t\tallRadiantInDire = false
\t\t\t\tbreak
\t\t\t}
\t\t}

\t\tallDireInRadiant := true
\t\tfor _, rawTarget := range direTargets {
\t\t\tt1, t2 := normalizeSteamIDs(rawTarget)
\t\t\tif !radiantSet[t1] && (t2 == "" || !radiantSet[t2]) {
\t\t\t\tallDireInRadiant = false
\t\t\t\tbreak
\t\t\t}
\t\t}

\t\tisInverted := allRadiantInDire && allDireInRadiant

\t\t// AUTO-FLIP: if inverted and auto_flip enabled, automatically trigger FlipTeams
\t\tif isInverted && m.autoLaunch.AutoFlip {
\t\t\tif time.Since(m.lastAutoFlip) > 3*time.Second {
\t\t\t\tm.lastAutoFlip = time.Now()
\t\t\t\tlog.Printf("[DotaManager] 🔄 Обнаружена инверсия сторон в лобби! Авто-флип команд...")
\t\t\t\tm.mu.Unlock()
\t\t\t\t_ = m.FlipTeams()
\t\t\t\treturn
\t\t\t}
\t\t}

\t\t// Check if all players are in their designated teams
\t\tallRadiantCorrect := true
\t\tfor _, rawTarget := range radiantTargets {
\t\t\tt1, t2 := normalizeSteamIDs(rawTarget)
\t\t\tif !radiantSet[t1] && (t2 == "" || !radiantSet[t2]) {
\t\t\t\tallRadiantCorrect = false
\t\t\t\tbreak
\t\t\t}
\t\t}

\t\tallDireCorrect := true
\t\tfor _, rawTarget := range direTargets {
\t\t\tt1, t2 := normalizeSteamIDs(rawTarget)
\t\t\tif !direSet[t1] && (t2 == "" || !direSet[t2]) {
\t\t\t\tallDireCorrect = false
\t\t\t\tbreak
\t\t\t}
\t\t}

\t\tif allRadiantCorrect && allDireCorrect {
\t\t\tready = true
\t\t\ttargetDesc = fmt.Sprintf("Назначенные составы (%d Radiant / %d Dire)", len(radiantTargets), len(direTargets))
\t\t} else if mode == "1v1" && len(currentRadiant) >= 1 && len(currentDire) >= 1 {
\t\t\tready = true
\t\t\ttargetDesc = "1 на 1 (1 Radiant / 1 Dire)"
\t\t}`;

content = content.replace(oldMatching, newMatching);

// 5. Update match_details notifyStatus in onEvent
const oldDetailsNotify = `\t\tmMatchID := ev.MatchID
\t\tif mMatchID == "" && m.currentMatch != nil {
\t\t\tmMatchID = m.currentMatch.MatchID
\t\t}
\t\tif mMatchID != "" {
\t\t\twinner := "radiant"
\t\t\tif !ms.RadiantWin {
\t\t\t\twinner = "dire"
\t\t\t}
\t\t\tgo m.notifyStatus(mMatchID, "finished", map[string]interface{}{
\t\t\t\t"winner":        winner,
\t\t\t\t"radiant_win":   ms.RadiantWin,
\t\t\t\t"radiant_score": ms.RadiantScore,
\t\t\t\t"dire_score":    ms.DireScore,
\t\t\t\t"duration":      ms.Duration,
\t\t\t})
\t\t}`;

const newDetailsNotify = `\t\tmMatchID := ""
\t\tif m.currentMatch != nil && m.currentMatch.MatchID != "" {
\t\t\tmMatchID = m.currentMatch.MatchID
\t\t} else {
\t\t\tmMatchID = ev.MatchID
\t\t}
\t\tif mMatchID != "" {
\t\t\twinner := "radiant"
\t\t\tif !ms.RadiantWin {
\t\t\t\twinner = "dire"
\t\t\t}
\t\t\tgo m.notifyStatus(mMatchID, "finished", map[string]interface{}{
\t\t\t\t"winner":         winner,
\t\t\t\t"radiant_win":    ms.RadiantWin,
\t\t\t\t"radiant_score":  ms.RadiantScore,
\t\t\t\t"dire_score":     ms.DireScore,
\t\t\t\t"duration":       ms.Duration,
\t\t\t\t"steam_match_id": ev.MatchID,
\t\t\t\t"dota_match_id":  ev.MatchID,
\t\t\t\t"players":        ms.Players,
\t\t\t})
\t\t}`;

content = content.replace(oldDetailsNotify, newDetailsNotify);

// 6. Update lobby_created and match_launched notify
content = content.replace(
  'm.notifyStatus(ev.MatchID, "lobby_ready"',
  'matchIDToNotify := ev.MatchID\n\t\tif m.currentMatch != nil && m.currentMatch.MatchID != "" {\n\t\t\tmatchIDToNotify = m.currentMatch.MatchID\n\t\t}\n\t\tm.notifyStatus(matchIDToNotify, "lobby_ready"'
);

content = content.replace(
  'm.notifyStatus(ev.MatchID, "live", nil)',
  'matchIDToNotify := ev.MatchID\n\t\tif m.currentMatch != nil && m.currentMatch.MatchID != "" {\n\t\t\tmatchIDToNotify = m.currentMatch.MatchID\n\t\t}\n\t\tm.notifyStatus(matchIDToNotify, "live", nil)'
);

// 7. Update handleGSIUpdate to also notify match finished
const oldGsiLog = `log.Printf("[DotaManager] 🏆 Матч #%s завершен по GSI (победитель: %s, счёт Radiant %d : %d Dire)", mID, state.WinTeam, state.RadiantScore, state.DireScore)`;
const newGsiNotify = `log.Printf("[DotaManager] 🏆 Матч #%s завершен по GSI (победитель: %s, счёт Radiant %d : %d Dire)", mID, state.WinTeam, state.RadiantScore, state.DireScore)
		if m.currentMatch != nil && m.currentMatch.MatchID != "" {
			winner := "radiant"
			if !rw {
				winner = "dire"
			}
			go m.notifyStatus(m.currentMatch.MatchID, "finished", map[string]interface{}{
				"winner":         winner,
				"radiant_win":    rw,
				"radiant_score":  state.RadiantScore,
				"dire_score":     state.DireScore,
				"duration":       state.ClockTime,
				"steam_match_id": state.MatchID,
				"dota_match_id":  state.MatchID,
				"players":        ms.Players,
			})
		}`;

content = content.replace(oldGsiLog, newGsiNotify);

fs.writeFileSync(filePath, content, 'utf8');
console.log('Successfully updated manager.go in DashMatch!');
