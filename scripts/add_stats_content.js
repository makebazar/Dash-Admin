const fs = require('fs');
const file = 'c:/Users/Николай/Desktop/DashAdmin/src/app/clubs/[clubId]/dashmatch/page.tsx';
let content = fs.readFileSync(file, 'utf8');

const regex = /\{\/\*\s*Live RCON Output Area/g;

const replacement = `{/* TAB 6: STATS */}
                              {activeControlTab === "stats" && (
                                <div className="space-y-3">
                                  {!m.match_stats ? (
                                    <div className="text-center text-slate-500 dark:text-zinc-400 text-xs py-4">
                                      Статистика появится после завершения первого раунда.
                                    </div>
                                  ) : (
                                    <div className="space-y-4">
                                      {/* Team 1 */}
                                      {m.match_stats.team1 && (
                                        <div>
                                          <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-2">
                                            {m.match_stats.team1.name || m.team1_name || "Команда 1"} ({m.match_stats.team1.score || m.score1 || 0})
                                          </div>
                                          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
                                            <table className="w-full text-left text-[11px]">
                                              <thead className="bg-slate-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 text-slate-500 dark:text-zinc-400">
                                                <tr>
                                                  <th className="px-2 py-1.5 font-medium w-full">Игрок</th>
                                                  <th className="px-2 py-1.5 font-medium text-center">K</th>
                                                  <th className="px-2 py-1.5 font-medium text-center">D</th>
                                                  <th className="px-2 py-1.5 font-medium text-center">A</th>
                                                  <th className="px-2 py-1.5 font-medium text-center">DMG</th>
                                                  <th className="px-2 py-1.5 font-medium text-center" title="Headshots">HS</th>
                                                </tr>
                                              </thead>
                                              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/50">
                                                {Object.values(m.match_stats.team1.players || {}).map((p: any, idx: number) => (
                                                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-zinc-900/50">
                                                    <td className="px-2 py-1.5 text-slate-700 dark:text-zinc-300 truncate max-w-[120px]">{p.name || "Игрок"}</td>
                                                    <td className="px-2 py-1.5 text-center font-medium text-emerald-600 dark:text-emerald-400">{p.stats?.kills || 0}</td>
                                                    <td className="px-2 py-1.5 text-center text-red-500 dark:text-red-400">{p.stats?.deaths || 0}</td>
                                                    <td className="px-2 py-1.5 text-center text-slate-600 dark:text-zinc-400">{p.stats?.assists || 0}</td>
                                                    <td className="px-2 py-1.5 text-center text-slate-600 dark:text-zinc-400">{p.stats?.damage || 0}</td>
                                                    <td className="px-2 py-1.5 text-center text-slate-500 dark:text-zinc-500">{p.stats?.headshot_kills || 0}</td>
                                                  </tr>
                                                ))}
                                              </tbody>
                                            </table>
                                          </div>
                                        </div>
                                      )}

                                      {/* Team 2 */}
                                      {m.match_stats.team2 && (
                                        <div>
                                          <div className="text-xs font-semibold text-slate-700 dark:text-zinc-300 mb-2">
                                            {m.match_stats.team2.name || m.team2_name || "Команда 2"} ({m.match_stats.team2.score || m.score2 || 0})
                                          </div>
                                          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
                                            <table className="w-full text-left text-[11px]">
                                              <thead className="bg-slate-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 text-slate-500 dark:text-zinc-400">
                                                <tr>
                                                  <th className="px-2 py-1.5 font-medium w-full">Игрок</th>
                                                  <th className="px-2 py-1.5 font-medium text-center">K</th>
                                                  <th className="px-2 py-1.5 font-medium text-center">D</th>
                                                  <th className="px-2 py-1.5 font-medium text-center">A</th>
                                                  <th className="px-2 py-1.5 font-medium text-center">DMG</th>
                                                  <th className="px-2 py-1.5 font-medium text-center" title="Headshots">HS</th>
                                                </tr>
                                              </thead>
                                              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/50">
                                                {Object.values(m.match_stats.team2.players || {}).map((p: any, idx: number) => (
                                                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-zinc-900/50">
                                                    <td className="px-2 py-1.5 text-slate-700 dark:text-zinc-300 truncate max-w-[120px]">{p.name || "Игрок"}</td>
                                                    <td className="px-2 py-1.5 text-center font-medium text-emerald-600 dark:text-emerald-400">{p.stats?.kills || 0}</td>
                                                    <td className="px-2 py-1.5 text-center text-red-500 dark:text-red-400">{p.stats?.deaths || 0}</td>
                                                    <td className="px-2 py-1.5 text-center text-slate-600 dark:text-zinc-400">{p.stats?.assists || 0}</td>
                                                    <td className="px-2 py-1.5 text-center text-slate-600 dark:text-zinc-400">{p.stats?.damage || 0}</td>
                                                    <td className="px-2 py-1.5 text-center text-slate-500 dark:text-zinc-500">{p.stats?.headshot_kills || 0}</td>
                                                  </tr>
                                                ))}
                                              </tbody>
                                            </table>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Live RCON Output Area`;

if (regex.test(content)) {
  fs.writeFileSync(file, content.replace(regex, replacement));
  console.log("Replaced tab content!");
} else {
  console.log("Failed to find tab content target");
}
