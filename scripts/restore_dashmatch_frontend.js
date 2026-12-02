import fs from 'fs';
import path from 'path';

const userProfile = process.env.USERPROFILE || 'C:\\Users\\Николай';
const frontendSrc = path.join(userProfile, 'Desktop', 'DashMatch', 'frontend', 'src');

const appTsx = `import { useState, useEffect, useRef } from 'react';
import './App.css';
import {
    GetAppInfo,
    GetSystemStats,
    GetInstances,
    GetLogs,
    ClearLogs,
    StartService,
    StopService,
    StartTestInstance,
    StartCustomTestMatch,
    StopInstance,
    PairWithCode,
    SaveSettings,
    AutoFindCS2,
    InstallPlugins,
    ExitApp,
    GetWorkshopMaps,
    DownloadWorkshopMap,
    DeleteWorkshopMap,
    OpenMapsFolder
} from "../wailsjs/go/main/App";
import { main } from "../wailsjs/go/models";

interface WorkshopMap {
    id: string;
    title?: string;
    file_name: string;
    file_path: string;
    preview_url?: string;
    size_bytes: number;
    size_mb: string;
    updated_at: string;
}

function App() {
    const [tab, setTab] = useState<'dashboard' | 'pairing' | 'maps' | 'settings' | 'logs'>('dashboard');

    const [appInfo, setAppInfo] = useState<main.AppInfo>({
        club_configured: false,
        club_id: 0,
        club_name: '',
        club_token: '',
        lan_ip: '127.0.0.1',
        cs2_found: false,
        cs2_path: '',
        csgo_dir: '',
        metamod_installed: false,
        css_installed: false,
        matchzy_installed: false,
        gameinfo_configured: false,
        base_port: 27015,
        max_instances: 4,
        steam_web_api_key: '',
        service_running: false
    });

    const [systemStats, setSystemStats] = useState<main.SystemStats>({
        cpu_usage: '0%',
        ram_free: '0 GB',
        ram_total: '0 GB',
        active_inst: 0
    });

    const [instances, setInstances] = useState<main.InstanceData[]>([]);
    const [logs, setLogs] = useState<string[]>([]);
    const [workshopMaps, setWorkshopMaps] = useState<WorkshopMap[]>([]);
    const [mapInput, setMapInput] = useState<string>('');
    const [isDownloadingMap, setIsDownloadingMap] = useState<boolean>(false);

    // Form states
    const [pairCode, setPairCode] = useState<string>('');
    const [cs2Path, setCs2Path] = useState<string>('');
    const [basePort, setBasePort] = useState<number>(27015);
    const [maxInstances, setMaxInstances] = useState<number>(4);
    const [steamApiKey, setSteamApiKey] = useState<string>('');

    const [statusMessage, setStatusMessage] = useState<string>('');
    const logEndRef = useRef<HTMLDivElement>(null);

    const refresh = async () => {
        try {
            const info = await GetAppInfo();
            setAppInfo(info);
            const stats = await GetSystemStats();
            setSystemStats(stats);
            const insts = await GetInstances();
            setInstances(insts || []);
            const lg = await GetLogs();
            setLogs(lg || []);
        } catch (e) {
            console.error("refresh error:", e);
        }
    };

    const refreshMaps = async () => {
        try {
            const maps = await GetWorkshopMaps();
            setWorkshopMaps(maps || []);
        } catch (e) {
            console.error("refreshMaps error:", e);
        }
    };

    useEffect(() => {
        refresh();
        const interval = setInterval(refresh, 2000);
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        if (tab === 'maps') {
            refreshMaps();
        }
    }, [tab]);

    useEffect(() => {
        if (appInfo.cs2_path && !cs2Path) setCs2Path(appInfo.cs2_path);
        if (appInfo.base_port && basePort === 27015) setBasePort(appInfo.base_port);
        if (appInfo.max_instances && maxInstances === 4) setMaxInstances(appInfo.max_instances);
        if (appInfo.steam_web_api_key && !steamApiKey) setSteamApiKey(appInfo.steam_web_api_key);
    }, [appInfo]);

    useEffect(() => {
        if (tab === 'logs' && logEndRef.current) {
            logEndRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, [logs, tab]);

    const handleStartService = async () => {
        setStatusMessage("Запуск службы...");
        const res = await StartService();
        setStatusMessage(res);
        await refresh();
    };

    const handleStopService = async () => {
        setStatusMessage("Остановка службы...");
        const res = await StopService();
        setStatusMessage(res);
        await refresh();
    };

    const handleStartTest = async (mapName?: string, format?: string) => {
        const targetMap = mapName || "de_dust2";
        const targetFormat = format || "5v5";
        setStatusMessage(`Запуск тестового сервера (Карта: ${targetMap})...`);
        try {
            const res = await (StartCustomTestMatch ? StartCustomTestMatch(targetMap, targetFormat) : StartTestInstance());
            setStatusMessage(res);
            await refresh();
        } catch (err: any) {
            setStatusMessage("Ошибка запуска: " + String(err));
        }
    };

    const handleStopInstance = async (id: string) => {
        setStatusMessage("Остановка сервера " + id + "...");
        const res = await StopInstance(id);
        setStatusMessage(res);
        await refresh();
    };

    const handlePairWithCode = async () => {
        if (!pairCode.trim()) return;
        setStatusMessage("Связь с сервером...");
        const res = await PairWithCode(pairCode);
        setStatusMessage(res);
        setPairCode('');
        await refresh();
    };

    const handleDownloadMap = async () => {
        if (!mapInput.trim() || isDownloadingMap) return;
        setIsDownloadingMap(true);
        setStatusMessage("Загрузка карты " + mapInput.trim() + " через SteamCMD...");
        try {
            const res = await DownloadWorkshopMap(mapInput.trim());
            setStatusMessage(res);
            setMapInput('');
            await refreshMaps();
        } catch (err: any) {
            setStatusMessage("Ошибка загрузки: " + String(err));
        } finally {
            setIsDownloadingMap(false);
        }
    };

    const handleDeleteMap = async (id: string, name: string) => {
        if (window.confirm("Удалить карту " + name + " (ID: " + id + ") с диска сервера?")) {
            setStatusMessage("Удаление карты " + id + "...");
            const res = await DeleteWorkshopMap(id);
            setStatusMessage(res);
            await refreshMaps();
        }
    };

    const handleOpenFolder = async () => {
        const res = await OpenMapsFolder();
        setStatusMessage(res);
    };

    const handleSaveSettings = async () => {
        setStatusMessage("Сохранение настроек...");
        const res = await SaveSettings(cs2Path, basePort, maxInstances, steamApiKey);
        setStatusMessage(res);
        await refresh();
    };

    const handleAutoFindCS2 = async () => {
        setStatusMessage("Поиск CS2 на всех дисках...");
        const res = await AutoFindCS2();
        if (res) {
            setCs2Path(res);
            setStatusMessage("CS2 найден: " + res);
        } else {
            setStatusMessage("CS2 не найден автоматически. Укажите путь вручную.");
        }
        await refresh();
    };

    const handleInstallPlugins = async () => {
        setStatusMessage("Установка компонентов Metamod, CSS и MatchZy...");
        const res = await InstallPlugins();
        setStatusMessage(res);
        await refresh();
    };

    const handleClearLogs = async () => {
        if (ClearLogs) await ClearLogs();
        setLogs([]);
    };

    const getLogClass = (line: string) => {
        const lower = line.toLowerCase();
        if (lower.includes('ошибк') || lower.includes('error') || lower.includes('failed')) return 'log-entry log-error';
        if (lower.includes('внимани') || lower.includes('warning') || lower.includes('таймаут')) return 'log-entry log-warning';
        if (lower.includes('[ok]') || lower.includes('успешно')) return 'log-entry log-success';
        if (lower.includes('[cs2')) return 'log-entry log-cs2';
        if (lower.includes('[matchzy')) return 'log-entry log-matchzy';
        if (lower.includes('[workshop') || lower.includes('[steamcmd')) return 'log-entry log-workshop';
        return 'log-entry';
    };

    return (
        <div className="layout">
            <header className="header">
                <div className="header-left">
                    <div className="logo-text">DASHMATCH CS2 SERVER AGENT</div>
                    <div className={\`club-badge \${appInfo.club_configured ? 'paired' : ''}\`}>
                        {appInfo.club_configured ? \`КЛУБ: \${appInfo.club_name.toUpperCase()} (#\${appInfo.club_id})\` : 'КЛУБ НЕ ПРИВЯЗАН'}
                    </div>
                </div>
                <div className="header-right">
                    <div className={\`status-indicator \${appInfo.service_running ? 'online' : 'offline'}\`}>
                        {appInfo.service_running ? 'СЛУЖБА: АКТИВНА' : 'СЛУЖБА: ВЫКЛ'}
                    </div>
                    <button className="exit-btn" title="Закрыть DashMatch" onClick={() => ExitApp()}>✕</button>
                </div>
            </header>

            <nav className="nav-tabs">
                <button className={\`nav-tab \${tab === 'dashboard' ? 'active' : ''}\`} onClick={() => setTab('dashboard')}>
                    ПАНЕЛЬ УПРАВЛЕНИЯ
                </button>
                <button className={\`nav-tab \${tab === 'maps' ? 'active' : ''}\`} onClick={() => setTab('maps')}>
                    КАРТЫ WORKSHOP ({workshopMaps.length})
                </button>
                <button className={\`nav-tab \${tab === 'pairing' ? 'active' : ''}\`} onClick={() => setTab('pairing')}>
                    ПРИВЯЗКА К ОБЛАКУ
                </button>
                <button className={\`nav-tab \${tab === 'settings' ? 'active' : ''}\`} onClick={() => setTab('settings')}>
                    НАСТРОЙКИ CS2
                </button>
                <button className={\`nav-tab \${tab === 'logs' ? 'active' : ''}\`} onClick={() => setTab('logs')}>
                    ЖИВАЯ КОНСОЛЬ ({logs.length})
                </button>
            </nav>

            {statusMessage && (
                <div className="status-banner">
                    <span>{statusMessage}</span>
                    <button className="banner-close" onClick={() => setStatusMessage('')}>✕</button>
                </div>
            )}

            <main className="content">
                {tab === 'dashboard' && (
                    <section>
                        <div className="stats-row">
                            <div className="stat-card">
                                <div className="stat-label">НАГРУЗКА CPU</div>
                                <div className="stat-value">{systemStats.cpu_usage}</div>
                            </div>
                            <div className="stat-card">
                                <div className="stat-label">ОЗУ (СВОБОДНО / ВСЕГО)</div>
                                <div className="stat-value">{systemStats.ram_free} / {systemStats.ram_total}</div>
                            </div>
                            <div className="stat-card">
                                <div className="stat-label">АКТИВНЫХ СЕРВЕРОВ</div>
                                <div className="stat-value">{systemStats.active_inst} / {appInfo.max_instances}</div>
                            </div>
                            <div className="stat-card">
                                <div className="stat-label">IP АДРЕС СЕРВЕРА</div>
                                <div className="stat-value" style={{fontSize: '14px', color: '#10b981'}}>{appInfo.lan_ip}</div>
                            </div>
                        </div>

                        <div className="control-bar" style={{marginTop: '16px', display: 'flex', gap: '10px'}}>
                            <button className="action-btn action-btn-primary" onClick={() => handleStartTest("de_dust2", "5v5")} disabled={!appInfo.cs2_found}>
                                ▶ ЗАПУСТИТЬ ТЕСТОВЫЙ СЕРВЕР CS2
                            </button>
                            {appInfo.service_running ? (
                                <button className="action-btn action-btn-danger" onClick={handleStopService}>
                                    ОСТАНОВИТЬ СЛУЖБУ СИНХРОНИЗАЦИИ
                                </button>
                            ) : (
                                <button className="action-btn action-btn-success" onClick={handleStartService} disabled={!appInfo.club_configured || !appInfo.cs2_found}>
                                    ЗАПУСТИТЬ СЛУЖБУ СИНХРОНИЗАЦИИ С ОБЛАКОМ
                                </button>
                            )}
                        </div>

                        <h2 className="section-title" style={{marginTop: '20px'}}>АКТИВНЫЕ СЕРВЕРЫ CS2 ({instances.length})</h2>
                        {instances.length === 0 ? (
                            <div className="empty-state">
                                Нет активных запущенных матчей. Запустите тестовый сервер или ожидайте матчи из турнирной сетки.
                            </div>
                        ) : (
                            <div className="table-responsive">
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th>ПОРТ</th>
                                            <th>МАТЧ ID</th>
                                            <th>КАРТА</th>
                                            <th>ФОРМАТ</th>
                                            <th>СТАТУС</th>
                                            <th>PID</th>
                                            <th>CPU / RAM</th>
                                            <th>ВРЕМЯ</th>
                                            <th>ДЕЙСТВИЯ</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {instances.map(inst => (
                                            <tr key={inst.id}>
                                                <td style={{fontFamily: 'JetBrains Mono', fontWeight: 'bold'}}>{inst.port}</td>
                                                <td>{inst.match_id}</td>
                                                <td style={{color: '#38bdf8', fontWeight: 600}}>{inst.map_name}</td>
                                                <td>{inst.match_format}</td>
                                                <td>
                                                    <span className={\`status-badge status-\${inst.state}\`}>
                                                        {inst.state.toUpperCase()}
                                                    </span>
                                                </td>
                                                <td>{inst.pid}</td>
                                                <td>{inst.cpu_usage} / {inst.ram_usage}</td>
                                                <td>{inst.uptime}</td>
                                                <td>
                                                    <button className="action-btn-sm action-btn-danger" onClick={() => handleStopInstance(inst.match_id)}>
                                                        ОСТАНОВИТЬ
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                )}

                {tab === 'maps' && (
                    <section>
                        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px'}}>
                            <h2 className="section-title" style={{margin: 0}}>УСТАНОВЛЕННЫЕ КАРТЫ WORKSHOP ({workshopMaps.length})</h2>
                            <button className="action-btn" onClick={handleOpenFolder}>
                                📁 ОТКРЫТЬ ПАПКУ КАРТ
                            </button>
                        </div>

                        {/* Download map form */}
                        <div className="settings-card" style={{marginBottom: '20px'}}>
                            <h3 className="section-title" style={{fontSize: '13px', marginBottom: '12px'}}>
                                📥 СКАЧАТЬ КАРТУ ИЗ STEAM WORKSHOP
                            </h3>
                            <div style={{display: 'flex', gap: '8px'}}>
                                <input 
                                    type="text" 
                                    className="input-field" 
                                    placeholder="Вставьте ссылку на карту из Steam Workshop или ID (например: 3070656861)"
                                    value={mapInput}
                                    onChange={(e) => setMapInput(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && handleDownloadMap()}
                                    disabled={isDownloadingMap}
                                />
                                <button 
                                    className="action-btn action-btn-primary" 
                                    onClick={handleDownloadMap}
                                    disabled={isDownloadingMap || !mapInput.trim()}
                                    style={{minWidth: '160px'}}
                                >
                                    {isDownloadingMap ? '⏳ ЗАГРУЗКА...' : 'СКАЧАТЬ КАРТУ'}
                                </button>
                            </div>
                        </div>

                        {workshopMaps.length === 0 ? (
                            <div className="empty-state">
                                Нет скачанных Workshop карт в CS2. Вставьте ссылку или ID выше для скачивания (например 3070549948 для aim_map).
                            </div>
                        ) : (
                            <div className="maps-grid">
                                {workshopMaps.map(m => (
                                    <div key={m.id} className="map-card">
                                        {m.preview_url ? (
                                            <img src={m.preview_url} alt={m.title || m.id} className="map-preview-img" />
                                        ) : (
                                            <div className="map-preview-placeholder">CS2 MAP</div>
                                        )}
                                        <div className="map-card-body">
                                            <div className="map-card-title">{m.title || m.file_name}</div>
                                            <div className="map-card-id">ID: {m.id}</div>
                                            <div className="map-card-meta">
                                                <span>{m.size_mb}</span>
                                                <span>{m.updated_at}</span>
                                            </div>
                                            <div className="map-card-actions">
                                                <button 
                                                    className="action-btn-sm action-btn-success" 
                                                    style={{flex: 1}}
                                                    onClick={() => handleStartTest(m.id, '1v1')}
                                                >
                                                    ▶ ЗАПУСТИТЬ ТЕСТ
                                                </button>
                                                <button 
                                                    className="action-btn-sm action-btn-danger" 
                                                    onClick={() => handleDeleteMap(m.id, m.title || m.file_name)}
                                                    title="Удалить карту с диска"
                                                >
                                                    🗑
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>
                )}

                {tab === 'pairing' && (
                    <section>
                        <div className="settings-card">
                            <h2 className="section-title">ПРИВЯЗКА К СИСТЕМЕ DASHADMIN</h2>
                            <p className="card-desc">
                                Введите 6-значный одноразовый код со страницы настроек клуба в DashAdmin для привязки агента.
                            </p>

                            <div className="form-group">
                                <label className="form-label">ОДНОРАЗОВЫЙ КОД ПРИВЯЗКИ:</label>
                                <div style={{display: 'flex', gap: '8px'}}>
                                    <input 
                                        type="text" 
                                        className="input-field" 
                                        placeholder="Например: 482910"
                                        value={pairCode}
                                        onChange={(e) => setPairCode(e.target.value)}
                                        style={{letterSpacing: '4px', fontSize: '18px', fontWeight: 'bold'}}
                                    />
                                    <button className="action-btn action-btn-primary" onClick={handlePairWithCode}>
                                        ПРИВЯЗАТЬ КЛУБ
                                    </button>
                                </div>
                            </div>

                            {appInfo.club_configured && (
                                <div className="paired-info-box">
                                    <div className="paired-row">
                                        <span>КЛУБ:</span>
                                        <strong>{appInfo.club_name} (ID: #{appInfo.club_id})</strong>
                                    </div>
                                    <div className="paired-row">
                                        <span>ТОКЕН:</span>
                                        <code style={{fontSize: '11px'}}>{appInfo.club_token.slice(0, 16)}...</code>
                                    </div>
                                    <div className="paired-row">
                                        <span>СТАТУС СВЯЗИ:</span>
                                        <span style={{color: '#10b981', fontWeight: 'bold'}}>ПОДКЛЮЧЕНО К ОБЛАКУ</span>
                                    </div>
                                </div>
                            )}
                        </div>
                    </section>
                )}

                {tab === 'settings' && (
                    <section>
                        <div className="settings-card">
                            <h2 className="section-title">ДИАГНОСТИКА СЕРВЕРНОГО ОКРУЖЕНИЯ CS2</h2>
                            
                            <table className="check-table">
                                <tbody>
                                    <tr>
                                        <td>Исполняемый файл CS2 (cs2.exe)</td>
                                        <td className={appInfo.cs2_found ? 'check-status-ok' : 'check-status-bad'}>
                                            {appInfo.cs2_found ? '✓ НАЙДЕН' : '✗ НЕ НАЙДЕН'}
                                        </td>
                                    </tr>
                                    <tr>
                                        <td>Metamod:Source v1.12+</td>
                                        <td className={appInfo.metamod_installed ? 'check-status-ok' : 'check-status-bad'}>
                                            {appInfo.metamod_installed ? '✓ УСТАНОВЛЕН' : '✗ ОТСУТСТВУЕТ'}
                                        </td>
                                    </tr>
                                    <tr>
                                        <td>CounterStrikeSharp v250+</td>
                                        <td className={appInfo.css_installed ? 'check-status-ok' : 'check-status-bad'}>
                                            {appInfo.css_installed ? '✓ УСТАНОВЛЕН' : '✗ ОТСУТСТВУЕТ'}
                                        </td>
                                    </tr>
                                    <tr>
                                        <td>Турнирный плагин MatchZy</td>
                                        <td className={appInfo.matchzy_installed ? 'check-status-ok' : 'check-status-bad'}>
                                            {appInfo.matchzy_installed ? '✓ УСТАНОВЛЕН' : '✗ ОТСУТСТВУЕТ'}
                                        </td>
                                    </tr>
                                    <tr>
                                        <td>Подключение в gameinfo.gi</td>
                                        <td className={appInfo.gameinfo_configured ? 'check-status-ok' : 'check-status-bad'}>
                                            {appInfo.gameinfo_configured ? '✓ НАСТРОЕНО' : '✗ ТРЕБУЕТСЯ НАСТРОЙКА'}
                                        </td>
                                    </tr>
                                </tbody>
                            </table>

                            <div style={{display: 'flex', gap: '8px', marginBottom: '20px'}}>
                                <button className="action-btn" onClick={handleAutoFindCS2}>
                                    АВТОПОИСК CS2 НА ДИСКАХ
                                </button>
                                <button className="action-btn action-btn-primary" onClick={handleInstallPlugins} disabled={!appInfo.cs2_found}>
                                    УСТАНОВИТЬ / ПЕРЕУСТАНОВИТЬ ПЛАГИНЫ
                                </button>
                            </div>

                            <h2 className="section-title">КОНФИГУРАЦИЯ СЕРВЕРОВ И СЕТИ</h2>
                            
                            <div className="form-group">
                                <label className="form-label">ПУТЬ К CS2.EXE:</label>
                                <input 
                                    type="text" 
                                    className="input-field" 
                                    placeholder="C:\\SteamLibrary\\steamapps\\common\\Counter-Strike Global Offensive\\game\\bin\\win64\\cs2.exe"
                                    value={cs2Path}
                                    onChange={(e) => setCs2Path(e.target.value)}
                                />
                            </div>

                            <div className="form-group">
                                <label className="form-label">STEAM WEB API KEY (ДЛЯ WORKSHOP):</label>
                                <input 
                                    type="text" 
                                    className="input-field" 
                                    placeholder="Ключ Steam Web API (необязательно, если карты загружаются через менеджер)"
                                    value={steamApiKey}
                                    onChange={(e) => setSteamApiKey(e.target.value)}
                                />
                            </div>

                            <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px'}}>
                                <div className="form-group">
                                    <label className="form-label">БАЗОВЫЙ ПОРТ (BASE PORT):</label>
                                    <input 
                                        type="number" 
                                        className="input-field" 
                                        value={basePort}
                                        onChange={(e) => setBasePort(parseInt(e.target.value) || 27015)}
                                    />
                                </div>
                                <div className="form-group">
                                    <label className="form-label">МАКСИМУМ МАТЧЕЙ ОДНОВРЕМЕННО:</label>
                                    <input 
                                        type="number" 
                                        className="input-field" 
                                        value={maxInstances}
                                        onChange={(e) => setMaxInstances(parseInt(e.target.value) || 4)}
                                    />
                                </div>
                            </div>

                            <button className="action-btn action-btn-primary" style={{marginTop: '12px'}} onClick={handleSaveSettings}>
                                СОХРАНИТЬ ПАРАМЕТРЫ
                            </button>
                        </div>
                    </section>
                )}

                {tab === 'logs' && (
                    <section style={{display: 'flex', flexDirection: 'column', height: '100%'}}>
                        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px'}}>
                            <h2 className="section-title" style={{margin: 0}}>ЖИВАЯ КОНСОЛЬ АГЕНТА DASHMATCH</h2>
                            <button className="action-btn" onClick={handleClearLogs}>ОЧИСТИТЬ ЭКРАН</button>
                        </div>
                        <div className="console-view" style={{flex: 1, height: '480px'}}>
                            {logs.map((line, i) => (
                                <div key={i} className={getLogClass(line)}>{line}</div>
                            ))}
                            <div ref={logEndRef} />
                        </div>
                    </section>
                )}
            </main>
        </div>
    );
}

export default App;
`;

const appCss = `@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700&family=Inter:wght@400;500;600;700&display=swap');

:root {
  --bg-color: #09090b;
  --text-main: #f4f4f5;
  --text-muted: #71717a;
  --border-color: #27272a;
  --border-focus: #52525b;
  --active-color: #10b981;
  --warning-color: #f59e0b;
  --danger-color: #ef4444;
  --card-bg: #121215;
  --code-bg: #000000;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  padding: 0;
  font-family: 'Inter', -apple-system, sans-serif;
  background-color: var(--bg-color);
  color: var(--text-main);
  user-select: none;
  overflow: hidden;
}

.layout {
  display: flex;
  flex-direction: column;
  height: 100vh;
  padding: 20px 24px;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--border-color);
  margin-bottom: 16px;
}

.header-left {
  display: flex;
  align-items: baseline;
  gap: 12px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.logo-text {
  font-family: 'JetBrains Mono', monospace;
  font-weight: 700;
  font-size: 16px;
  letter-spacing: -0.5px;
}

.club-badge {
  font-family: 'JetBrains Mono', monospace;
  font-size: 11px;
  color: var(--text-muted);
}

.club-badge.paired {
  color: var(--active-color);
}

.status-indicator {
  font-family: 'JetBrains Mono', monospace;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1px;
  padding: 4px 8px;
  border-radius: 3px;
  border: 1px solid;
}

.status-indicator.online {
  color: var(--active-color);
  border-color: var(--active-color);
}

.status-indicator.offline {
  color: var(--warning-color);
  border-color: var(--warning-color);
}

.exit-btn {
  background: transparent;
  border: 1px solid var(--border-color);
  color: var(--text-muted);
  width: 26px;
  height: 26px;
  border-radius: 3px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: 12px;
  transition: all 0.15s ease;
}

.exit-btn:hover {
  background: var(--danger-color);
  color: #fff;
  border-color: var(--danger-color);
}

.nav-tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--border-color);
  padding-bottom: 10px;
}

.nav-tab {
  background: transparent;
  border: none;
  color: var(--text-muted);
  font-family: 'JetBrains Mono', monospace;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1px;
  padding: 6px 12px;
  cursor: pointer;
  border-radius: 3px;
  transition: all 0.15s ease;
}

.nav-tab:hover {
  color: var(--text-main);
}

.nav-tab.active {
  background: var(--card-bg);
  color: var(--text-main);
  border: 1px solid var(--border-color);
}

.content {
  display: flex;
  flex-direction: column;
  gap: 20px;
  flex: 1;
  overflow-y: auto;
  padding-right: 4px;
}

.status-banner {
  background: #1e1e24;
  border: 1px solid #38bdf8;
  color: var(--text-main);
  padding: 8px 12px;
  border-radius: 4px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  font-family: 'JetBrains Mono', monospace;
  margin-bottom: 8px;
}

.banner-close {
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  font-size: 12px;
}

.section-title {
  font-family: 'JetBrains Mono', monospace;
  font-size: 10px;
  font-weight: 700;
  color: var(--text-muted);
  letter-spacing: 2px;
  text-transform: uppercase;
  margin: 0 0 12px 0;
}

.stats-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 12px;
}

.stat-card {
  background: var(--card-bg);
  padding: 12px 14px;
  border: 1px solid var(--border-color);
  border-radius: 4px;
}

.stat-label {
  font-family: 'JetBrains Mono', monospace;
  font-size: 9px;
  font-weight: 700;
  color: var(--text-muted);
  letter-spacing: 1px;
  margin-bottom: 6px;
}

.stat-value {
  font-family: 'JetBrains Mono', monospace;
  font-size: 17px;
  font-weight: 500;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 14px;
}

.form-label {
  font-family: 'JetBrains Mono', monospace;
  font-size: 10px;
  font-weight: 700;
  color: var(--text-muted);
  letter-spacing: 1px;
}

.input-field {
  background: #000;
  border: 1px solid var(--border-color);
  color: var(--text-main);
  padding: 8px 12px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 12px;
  border-radius: 3px;
  outline: none;
}

.input-field:focus {
  border-color: var(--border-focus);
}

.action-btn {
  background: transparent;
  border: 1px solid var(--border-color);
  color: var(--text-main);
  padding: 7px 14px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1px;
  border-radius: 3px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.action-btn:hover {
  background: var(--text-main);
  color: var(--bg-color);
  border-color: var(--text-main);
}

.action-btn-primary {
  background: var(--text-main);
  color: var(--bg-color);
  border-color: var(--text-main);
}

.action-btn-primary:hover {
  background: #ffffff;
}

.action-btn-success {
  background: #059669;
  color: #fff;
  border-color: #10b981;
}

.action-btn-success:hover {
  background: #047857;
  color: #fff;
}

.action-btn-danger {
  border-color: var(--danger-color);
  color: var(--danger-color);
}

.action-btn-danger:hover {
  background: var(--danger-color);
  color: #fff;
}

.action-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.action-btn-sm {
  background: transparent;
  border: 1px solid var(--border-color);
  color: var(--text-main);
  padding: 4px 8px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 10px;
  font-weight: 600;
  border-radius: 3px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.action-btn-sm:hover {
  background: var(--text-main);
  color: var(--bg-color);
}

.table-responsive {
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.data-table th {
  text-align: left;
  font-family: 'JetBrains Mono', monospace;
  font-size: 10px;
  color: var(--text-muted);
  padding: 8px 10px;
  border-bottom: 1px solid var(--border-color);
}

.data-table td {
  padding: 10px;
  border-bottom: 1px solid #1c1c22;
}

.status-badge {
  font-family: 'JetBrains Mono', monospace;
  font-size: 9px;
  font-weight: 700;
  padding: 3px 6px;
  border-radius: 2px;
  border: 1px solid;
}

.status-starting {
  color: var(--warning-color);
  border-color: var(--warning-color);
}

.status-ready, .status-in_match {
  color: var(--active-color);
  border-color: var(--active-color);
}

.status-stopped, .status-error {
  color: var(--danger-color);
  border-color: var(--danger-color);
}

.maps-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
}

.map-card {
  background: var(--card-bg);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.map-preview-img {
  width: 100%;
  height: 140px;
  object-fit: cover;
  border-bottom: 1px solid var(--border-color);
}

.map-preview-placeholder {
  width: 100%;
  height: 140px;
  background: #18181b;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: 'JetBrains Mono', monospace;
  font-size: 12px;
  color: var(--text-muted);
  border-bottom: 1px solid var(--border-color);
}

.map-card-body {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
}

.map-card-title {
  font-weight: 600;
  font-size: 13px;
  color: var(--text-main);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.map-card-id {
  font-family: 'JetBrains Mono', monospace;
  font-size: 10px;
  color: #38bdf8;
}

.map-card-meta {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  color: var(--text-muted);
  margin-top: 4px;
  padding-bottom: 8px;
  border-bottom: 1px dashed var(--border-color);
}

.map-card-actions {
  display: flex;
  gap: 6px;
  margin-top: 6px;
}

.settings-card {
  background: var(--card-bg);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  padding: 18px;
}

.card-desc {
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 0;
  margin-bottom: 14px;
}

.paired-info-box {
  background: #000;
  border: 1px solid var(--border-color);
  padding: 12px;
  border-radius: 4px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.paired-row {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
}

.paired-row span {
  color: var(--text-muted);
}

.check-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  margin-bottom: 16px;
}

.check-table td {
  padding: 8px 0;
  border-bottom: 1px solid #1a1a1f;
}

.check-status-ok {
  font-family: 'JetBrains Mono', monospace;
  font-size: 10px;
  color: var(--active-color);
  font-weight: 700;
}

.check-status-bad {
  font-family: 'JetBrains Mono', monospace;
  font-size: 10px;
  color: var(--warning-color);
  font-weight: 700;
}

.console-view {
  background: var(--code-bg);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  padding: 12px 14px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.5;
  height: 480px;
  overflow-y: auto;
}

.log-entry {
  white-space: pre-wrap;
  word-break: break-all;
}

.log-cs2 {
  color: #38bdf8;
}

.log-matchzy {
  color: #c084fc;
}

.log-workshop {
  color: #facc15;
}

.log-success {
  color: #34d399;
}

.log-warning {
  color: #fb923c;
}

.log-error {
  color: #f87171;
  font-weight: 600;
}

.empty-state {
  background: var(--card-bg);
  border: 1px dashed var(--border-color);
  padding: 24px;
  text-align: center;
  color: var(--text-muted);
  font-size: 12px;
  border-radius: 4px;
}
`;

fs.writeFileSync(path.join(frontendSrc, 'App.tsx'), appTsx, 'utf8');
fs.writeFileSync(path.join(frontendSrc, 'App.css'), appCss, 'utf8');
console.log('Original frontend layout and styles restored in clean UTF-8!');
