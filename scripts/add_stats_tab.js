const fs = require('fs');
const file = 'c:/Users/Николай/Desktop/DashAdmin/src/app/clubs/[clubId]/dashmatch/page.tsx';
let content = fs.readFileSync(file, 'utf8');

const regex = /onClick=\{\(\) => setMatchControlTab\(\(prev\) => \(\{ \.\.\.prev, \[m\.id\]: "console" \}\)\)\}[\s\S]*?<\/button>\s*<\/div>\s*<\/div>/;

const replacement = `onClick={() => setMatchControlTab((prev) => ({ ...prev, [m.id]: "console" }))}
                                    className={\`px-2 py-0.5 rounded-md font-medium transition-all cursor-pointer \${
                                      activeControlTab === "console"
                                        ? "bg-orange-500 text-white shadow-xs"
                                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-900"
                                    }\`}
                                  >
                                    💻 RCON
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setMatchControlTab((prev) => ({ ...prev, [m.id]: "stats" }))}
                                    className={\`px-2 py-0.5 rounded-md font-medium transition-all cursor-pointer \${
                                      activeControlTab === "stats"
                                        ? "bg-orange-500 text-white shadow-xs"
                                        : "text-slate-600 dark:text-zinc-400 hover:text-slate-900"
                                    }\`}
                                  >
                                    📊 Статистика
                                  </button>
                                </div>
                              </div>`;

if (regex.test(content)) {
  fs.writeFileSync(file, content.replace(regex, replacement));
  console.log("Replaced tab button!");
} else {
  console.log("Failed to find tab button regex");
}
