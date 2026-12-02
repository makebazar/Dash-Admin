$content = @'
import { useState, useEffect, useRef, useMemo } from 'react';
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

const STANDARD_MAPS = [
    { id: "de_dust2", name: "Dust II (de_dust2)" },
    { id: "de_mirage", name: "Mirage (de_mirage)" },
    { id: "de_inferno", name: "Inferno (de_inferno)" },
    { id: "de_nuke", name: "Nuke (de_nuke)" },
    { id: "de_anubis", name: "Anubis (de_anubis)" },
    { id: "de_ancient", name: "Ancient (de_ancient)" },
    { id: "de_vertigo", name: "Vertigo (de_vertigo)" },
    { id: "aim_map", name: "Aim Map (3070549948)" },
    { id: "awp_lego_2", name: "AWP Lego 2 (3810240726)" },
];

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

    // Custom test match launcher state
    const [selectedMapChoice, setSelectedMapChoice] = useState<string>('de_dust2');
    const [customMapInput, setCustomMapInput] = useState<string>('');
    const [testFormat, setTestFormat] = useState<string>('5v5');
    const [isLaunchingTest, setIsLaunchingTest] = useState<boolean>(false);

    // Logs view state
    const [logFilter, setLogFilter] = useState<'all' | 'cs2' | 'matchzy' | 'workshop' | 'cloud' | 'errors'>('all');
    const [logSearch, setLogSearch] = useState<string>('');
    const [autoScroll, setAutoScroll] = useState<boolean>(true);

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
        if (tab === 'maps' || tab === 'dashboard') {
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
        if (tab === 'logs' && autoScroll && logEndRef.current) {
            logEndRef.current.scrollIntoView({ behavior: 'smooth' });
        }
    }, [logs, tab, autoScroll]);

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

    const handleStartCustomTest = async (overrideMap?: string, overrideFormat?: string) => {
        const targetMap = overrideMap || (selectedMapChoice === 'custom' ? customMapInput.trim() : selectedMapChoice);
        const targetFormat = overrideFormat || testFormat;

        if (!targetMap) {
            setStatusMessage("Ошибка: выберите или введите название/ID карты");
            return;
        }

        setIsLaunchingTest(true);
        setStatusMessage(`Запуск тестового сервера CS2 (Карта: ${targetMap}, Формат: ${targetFormat})...`);
        try {
            const res = await StartCustomTestMatch(targetMap, targetFormat);
            setStatusMessage(res);
            await refresh();
        } catch (err: any) {
            setStatusMessage("Ошибка запуска: " + String(err));
        } finally {
            setIsLaunchingTest(false);
        }
    };

    const handleStopInstance = async (id: string) => {
        setStatusMessage("Остановка сервера " + id + "...");
        const res = await StopInstance(id);
        setStatusMessage(res);
        await refresh();
    };

    const handleCopyConnect = (port: number) => {
        const ip = appInfo.lan_ip || '127.0.0.1';
        const cmd = `connect ${ip}:${port}`;
        navigator.clipboard.writeText(cmd);
        setStatusMessage(`Команда скопирована: ${cmd}`);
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
        await ClearLogs();
        setLogs([]);
        setStatusMessage("Логи очищены");
    };

    const handleCopyAllLogs = () => {
        navigator.clipboard.writeText(logs.join('\n'));
        setStatusMessage(`Скопировано ${logs.length} строк логов`);
    };

    const filteredLogs = useMemo(() => {
        return logs.filter(line => {
            const lower = line.toLowerCase();
            if (logSearch.trim() && !lower.includes(logSearch.toLowerCase().trim())) {
                return false;
            }
            if (logFilter === 'cs2') return lower.includes('[cs2') || lower.includes('server_');
            if (logFilter === 'matchzy') return lower.includes('[matchzy') || lower.includes('css_') || lower.includes('metamod');
            if (logFilter === 'workshop') return lower.includes('[workshop') || lower.includes('[steamcmd') || lower.includes('workshop/');
            if (logFilter === 'cloud') return lower.includes('[cloud') || lower.includes('[sse') || lower.includes('[service');
            if (logFilter === 'errors') return lower.includes('ошибк') || lower.includes('внимани') || lower.includes('fail') || lower.includes('error');
            return true;
        });
    }, [logs, logFilter, logSearch]);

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
                    <div className={`club-badge ${appInfo.club_configured ? 'paired' : ''}`}>
                        {appInfo.club_configured ? `КЛУБ: ${appInfo.club_name.toUpperCase()} (#${appInfo.club_id})` : 'КЛУБ НЕ ПРИВЯЗАН'}
                    </div>
                </div>
                <div className="header-right">
                    <div className={`status-indicator ${appInfo.service_running ? 'online' : 'offline'}`}>
                        {appInfo.service_running ? 'СЛУЖБА: АКТИВНА' : 'СЛУЖБА: ВЫКЛ'}
                    </div>
                    <button className="exit-btn" title="Закрыть DashMatch" onClick={() => ExitApp()}>✕</button>
                </div>
            </header>

            <nav className="nav-tabs">
                <button className={`nav-tab ${tab === 'dashboard' ? 'active' : ''}`} onClick={() => setTab('dashboard')}>
                    ПАНЕЛЬ УПРАВЛЕНИЯ
                </button>
                <button className={`nav-tab ${tab === 'maps' ? 'active' : ''}`} onClick={() => setTab('maps')}>
                    КАРТЫ WORKSHOP ({workshopMaps.length})
                </button>
                <button className={`nav-tab ${tab === 'pairing' ? 'active' : ''}`} onClick={() => setTab('pairing')}>
                    ПРИВЯЗКА К ОБЛАКУ
                </button>
                <button className={`nav-tab ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
                    НАСТРОЙКИ CS2
                </button>
                <button className={`nav-tab ${tab === 'logs' ? 'active' : ''}`} onClick={() => setTab('logs')}>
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

                        {/* Test Match Launcher */}
                        <div className="test-launcher-box">
                            <div className="test-launcher-header">
                                <h3 className="section-title" style={{margin: 0, color: '#38bdf8'}}>
                                    🎮 ТЕСТОВЫЙ ЗАПУСК СЕРВЕРА CS2 (ПРОВЕРКА КАРТ И МАТЧЕЙ)
                                </h3>
                            </div>
                            <div className="test-launcher-controls">
                                <div className="test-control-group">
                                    <label className="form-label">ВЫБЕРИТЕ КАРТУ:</label>
                                    <select 
                                        className="select-field"
                                        value={selectedMapChoice}
                                        onChange={(e) => setSelectedMapChoice(e.target.value)}
                                    >
                                        <optgroup label="Стандартные карты CS2">
                                            {STANDARD_MAPS.map(m => (
                                                <option key={m.id} value={m.id}>{m.name}</option>
                                            ))}
                                        </optgroup>
                                        {workshopMaps.length > 0 && (
                                            <optgroup label="Установленные карты Workshop">
                                                {workshopMaps.map(m => (
                                                    <option key={m.id} value={m.id}>
                                                        {m.title ? `${m.title} (#${m.id})` : `Workshop #${m.id} (${m.file_name})`}
                                                    </option>
                                                ))}
                                            </optgroup>
                                        )}
                                        <option value="custom">✏ Ввести другой Workshop ID вручную...</option>
                                    </select>
                                </div>

                                {selectedMapChoice === 'custom' && (
                                    <div className="test-control-group">
                                        <label className="form-label">WORKSHOP ID ИЛИ ИМЯ КАРТЫ:</label>
                                        <input 
                                            type="text" 
                                            className="input-field" 
                                            placeholder="Например: 3070656861 или de_dust2"
                                            value={customMapInput}
                                            onChange={(e) => setCustomMapInput(e.target.value)}
                                        />
                                    </div>
                                )}

                                <div className="test-control-group" style={{maxWidth: '180px'}}>
                                    <label className="form-label">ФОРМАТ МАТЧА:</label>
                                    <select 
                                        className="select-field"
                                        value={testFormat}
                                        onChange={(e) => setTestFormat(e.target.value)}
                                    >
                                        <option value="5v5">5v5 Соревновательный</option>
                                        <option value="2v2">2v2 Напарники</option>
                                        <option value="1v1">1v1 Дуэль / Aim</option>
                                    </select>
                                </div>

                                <div className="test-control-group" style={{alignSelf: 'flex-end'}}>
                                    <button 
                                        className="action-btn action-btn-primary" 
                                        style={{height: '38px', minWidth: '220px', fontWeight: 'bold'}}
                                        onClick={() => handleStartCustomTest()}
                                        disabled={isLaunchingTest || !appInfo.cs2_found}
                                    >
                                        {isLaunchingTest ? '⏳ ЗАПУСК...' : '▶ ЗАПУСТИТЬ ТЕСТОВЫЙ МАТЧ'}
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="control-bar" style={{marginTop: '16px'}}>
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

                        <h2 className="section-title">АКТИВНЫЕ СЕРВЕРЫ CS2 ({instances.length})</h2>
                        {instances.length === 0 ? (
                            <div className="empty-state">
                                Нет активных запущенных матчей. Запустите тестовый матч выше или ожидайте запуск из сетки турнира.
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
                                            <th>ПОДКЛЮЧЕНИЕ</th>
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
                                                    <span className={`status-badge status-${inst.state}`}>
                                                        {inst.state.toUpperCase()}
                                                    </span>
                                                </td>
                                                <td>{inst.pid}</td>
                                                <td>{inst.cpu_usage} / {inst.ram_usage}</td>
                                                <td>{inst.uptime}</td>
                                                <td>
                                                    <button 
                                                        className="action-btn-sm action-btn-secondary" 
                                                        title="Скопировать connect строку"
                                                        onClick={() => handleCopyConnect(inst.port)}
                                                    >
                                                        📋 connect {appInfo.lan_ip}:{inst.port}
                                                    </button>
                                                </td>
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
                            <h3 className="section-title" style={{fontSize: '14px', marginBottom: '12px'}}>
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
                                    style={{minWidth: '180px'}}
                                >
                                    {isDownloadingMap ? '⏳ ЗАГРУЗКА...' : 'СКАЧАТЬ КАРТУ'}
                                </button>
                            </div>
                            <div style={{fontSize: '11px', color: '#71717a', marginTop: '6px'}}>
                                Загрузка выполняется напрямую в фоновом режиме через SteamCMD без открытия сторонних окон.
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
                                            <div className="map-card-id">ID: {m.id} • Файл: {m.file_name}</div>
                                            <div className="map-card-meta">
                                                <span>Размер: {m.size_mb}</span>
                                                <span>{m.updated_at}</span>
                                            </div>
                                            <div className="map-card-actions">
                                                <button 
                                                    className="action-btn-sm action-btn-success" 
                                                    style={{flex: 1}}
                                                    onClick={() => handleStartCustomTest(m.id, '1v1')}
                                                    disabled={isLaunchingTest}
                                                >
                                                    ▶ ТЕСТ (1v1)
                                                </button>
                                                <button 
                                                    className="action-btn-sm action-btn-primary" 
                                                    style={{flex: 1}}
                                                    onClick={() => handleStartCustomTest(m.id, '5v5')}
                                                    disabled={isLaunchingTest}
                                                >
                                                    ▶ ТЕСТ (5v5)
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
                                Введите 6-значный одноразовый код со страницы настроек клуба в DashAdmin для безопасной привязки данного хост-агента.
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
                                    placeholder="C:\SteamLibrary\steamapps\common\Counter-Strike Global Offensive\game\bin\win64\cs2.exe"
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
                    <section style={{display: 'flex', flexDirection: 'column', height: 'calc(100vh - 140px)'}}>
                        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px'}}>
                            <div style={{display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap'}}>
                                <span style={{fontSize: '11px', color: '#71717a', fontWeight: 'bold', marginRight: '4px'}}>ФИЛЬТР:</span>
                                <button className={`filter-pill ${logFilter === 'all' ? 'active' : ''}`} onClick={() => setLogFilter('all')}>
                                    ВСЕ ({logs.length})
                                </button>
                                <button className={`filter-pill ${logFilter === 'cs2' ? 'active' : ''}`} onClick={() => setLogFilter('cs2')}>
                                    CS2 СЕРВЕР
                                </button>
                                <button className={`filter-pill ${logFilter === 'matchzy' ? 'active' : ''}`} onClick={() => setLogFilter('matchzy')}>
                                    MATCHZY / ПЛАГИНЫ
                                </button>
                                <button className={`filter-pill ${logFilter === 'workshop' ? 'active' : ''}`} onClick={() => setLogFilter('workshop')}>
                                    WORKSHOP / STEAMCMD
                                </button>
                                <button className={`filter-pill ${logFilter === 'cloud' ? 'active' : ''}`} onClick={() => setLogFilter('cloud')}>
                                    СЕТЬ / ОБЛАКО
                                </button>
                                <button className={`filter-pill pill-error ${logFilter === 'errors' ? 'active' : ''}`} onClick={() => setLogFilter('errors')}>
                                    ОШИБКИ
                                </button>
                            </div>

                            <div style={{display: 'flex', gap: '8px', alignItems: 'center'}}>
                                <input 
                                    type="text" 
                                    className="input-field-sm" 
                                    placeholder="Поиск по тексту лога..."
                                    value={logSearch}
                                    onChange={(e) => setLogSearch(e.target.value)}
                                    style={{width: '200px'}}
                                />
                                <label style={{display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#a1a1aa', cursor: 'pointer'}}>
                                    <input 
                                        type="checkbox" 
                                        checked={autoScroll} 
                                        onChange={(e) => setAutoScroll(e.target.checked)} 
                                    />
                                    Автоскролл
                                </label>
                                <button className="action-btn-sm" onClick={handleCopyAllLogs} title="Скопировать все логи в буфер">
                                    📋 СКОПИРОВАТЬ
                                </button>
                                <button className="action-btn-sm" onClick={handleClearLogs} title="Очистить лог">
                                    🗑 ОЧИСТИТЬ
                                </button>
                            </div>
                        </div>

                        <div className="console-view" style={{flex: 1, minHeight: 0}}>
                            {filteredLogs.length === 0 ? (
                                <div style={{color: '#52525b', padding: '16px', textAlign: 'center'}}>
                                    Нет записей, соответствующих выбранному фильтру.
                                </div>
                            ) : (
                                filteredLogs.map((line, i) => (
                                    <div key={i} className={getLogClass(line)}>{line}</div>
                                ))
                            )}
                            <div ref={logEndRef} />
                        </div>
                    </section>
                )}
            </main>
        </div>
    );
}

export default App;
'@

$dest = Join-Path $env:USERPROFILE "Desktop\DashMatch\frontend\src\App.tsx"
[System.IO.File]::WriteAllText($dest, $content, [System.Text.Encoding]::UTF8)
Write-Host "App.tsx updated successfully at $dest!"
