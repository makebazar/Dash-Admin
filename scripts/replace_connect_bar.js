const fs = require('fs');
const file = 'c:/Users/Николай/Desktop/DashAdmin/src/app/clubs/[clubId]/dashmatch/page.tsx';
let content = fs.readFileSync(file, 'utf8');

const target = `                        {/* Connect Bar for Players */}
                        <div className="flex items-center justify-between bg-slate-900 text-slate-200 rounded-lg p-2.5 text-xs font-mono gap-2 flex-wrap">
                          <div className="flex items-center gap-2 truncate">
                            <span className="text-slate-400 select-none text-[11px]">Вход:</span>
                            <span className="text-emerald-400 font-semibold truncate">{connectCmd}</span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <a
                              href={steamConnectUrl}
                              className="inline-flex items-center gap-1 h-6 px-2 text-[10px] rounded bg-emerald-600 hover:bg-emerald-500 text-white font-sans font-bold cursor-pointer transition-all"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Зайти в игру
                            </a>

                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                copyToClipboard(connectCmd, () => {
                                  setCopiedConnectId(m.id);
                                  setTimeout(() => setCopiedConnectId(null), 2000);
                                })
                              }
                              className="h-6 px-2 text-[10px] gap-1 shrink-0 bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
                            >
                              {copiedConnectId === m.id ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  Скопировано
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Копировать
                                </>
                              )}
                            </Button>
                          </div>
                        </div>`;

const replacement = `                        {/* Connect Bar for Players */}
                        {m.status === "starting" && (!m.rcon_last_response || m.rcon_last_response.includes("[Ошибка]")) ? (
                          <div className="flex items-center justify-center bg-amber-900/10 text-amber-600 dark:text-amber-500 rounded-lg p-2.5 text-xs font-mono gap-2 border border-amber-500/20 animate-pulse">
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Запуск сервера... (около 40-50 сек)</span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between bg-slate-900 text-slate-200 rounded-lg p-2.5 text-xs font-mono gap-2 flex-wrap">
                            <div className="flex items-center gap-2 truncate">
                              <span className="text-slate-400 select-none text-[11px]">Вход:</span>
                              <span className="text-emerald-400 font-semibold truncate">{connectCmd}</span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <a
                                href={steamConnectUrl}
                                className="inline-flex items-center gap-1 h-6 px-2 text-[10px] rounded bg-emerald-600 hover:bg-emerald-500 text-white font-sans font-bold cursor-pointer transition-all"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Зайти в игру
                              </a>

                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  copyToClipboard(connectCmd, () => {
                                    setCopiedConnectId(m.id);
                                    setTimeout(() => setCopiedConnectId(null), 2000);
                                  })
                                }
                                className="h-6 px-2 text-[10px] gap-1 shrink-0 bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
                              >
                                {copiedConnectId === m.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-400" />
                                    Скопировано
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    Копировать
                                  </>
                                )}
                              </Button>
                            </div>
                          </div>
                        )}`;

if (content.includes(target)) {
  fs.writeFileSync(file, content.replace(target, replacement));
  console.log("Success with standard cyrillic text");
} else {
  // If the file uses some weird encoding, let's use a regex
  const regex = /\{\/\*\s*Connect Bar for Players\s*\*\/\}[\s\S]*?<\/div>\s*<\/div>/;
  if (regex.test(content)) {
    fs.writeFileSync(file, content.replace(regex, replacement));
    console.log("Success with regex");
  } else {
    console.log("Failed to find target");
  }
}
