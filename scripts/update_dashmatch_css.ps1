$css = @'
@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700&family=Inter:wght@400;500;600;700&display=swap');

:root {
  --bg-color: #09090b;
  --text-main: #f4f4f5;
  --text-muted: #71717a;
  --border-color: #27272a;
  --border-focus: #52525b;
  --active-color: #10b981;
  --warning-color: #f59e0b;
  --danger-color: #ef4444;
  --info-color: #38bdf8;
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
  padding: 16px 20px;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-color);
  margin-bottom: 12px;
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
  font-size: 15px;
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
  font-size: 10px;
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
  gap: 6px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--border-color);
  padding-bottom: 8px;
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
  gap: 16px;
  flex: 1;
  overflow-y: auto;
  padding-right: 4px;
}

.status-banner {
  background: #1e1e24;
  border: 1px solid var(--info-color);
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
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
  letter-spacing: 2px;
  text-transform: uppercase;
  margin: 0 0 10px 0;
}

.stats-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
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
  margin-bottom: 4px;
}

.stat-value {
  font-family: 'JetBrains Mono', monospace;
  font-size: 16px;
  font-weight: 500;
}

/* Test Match Launcher Box */
.test-launcher-box {
  background: linear-gradient(180deg, #161b26 0%, #121215 100%);
  border: 1px solid #2563eb;
  border-radius: 6px;
  padding: 14px 16px;
  margin-top: 4px;
}

.test-launcher-header {
  margin-bottom: 12px;
}

.test-launcher-controls {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  flex-wrap: wrap;
}

.test-control-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 160px;
}

.select-field {
  background: #000;
  border: 1px solid var(--border-color);
  color: var(--text-main);
  padding: 8px 10px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 12px;
  border-radius: 3px;
  outline: none;
  cursor: pointer;
}

.select-field:focus {
  border-color: var(--info-color);
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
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

.input-field-sm {
  background: #000;
  border: 1px solid var(--border-color);
  color: var(--text-main);
  padding: 5px 8px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 11px;
  border-radius: 3px;
  outline: none;
}

.input-field-sm:focus {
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
  background: #2563eb;
  color: #fff;
  border-color: #3b82f6;
}

.action-btn-primary:hover {
  background: #1d4ed8;
  border-color: #2563eb;
  color: #fff;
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

.action-btn-secondary {
  background: #1e1e24;
  color: #38bdf8;
  border-color: #38bdf8;
}

.action-btn-secondary:hover {
  background: #38bdf8;
  color: #000;
}

/* Data Table */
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
  background: var(--card-bg);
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

/* Workshop Maps Grid */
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

/* Settings card */
.settings-card {
  background: var(--card-bg);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  padding: 16px;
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

/* Logs console */
.filter-pill {
  background: transparent;
  border: 1px solid var(--border-color);
  color: var(--text-muted);
  font-family: 'JetBrains Mono', monospace;
  font-size: 9px;
  font-weight: 700;
  padding: 4px 8px;
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.filter-pill:hover {
  color: var(--text-main);
  border-color: var(--border-focus);
}

.filter-pill.active {
  background: #27272a;
  color: #fff;
  border-color: #52525b;
}

.pill-error.active {
  background: #7f1d1d;
  color: #fca5a5;
  border-color: #ef4444;
}

.console-view {
  background: var(--code-bg);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  padding: 12px 14px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 11px;
  color: #a1a1aa;
  line-height: 1.6;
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
'@

$dest = Join-Path $env:USERPROFILE "Desktop\DashMatch\frontend\src\App.css"
[System.IO.File]::WriteAllText($dest, $css, [System.Text.Encoding]::UTF8)
Write-Host "App.css updated successfully at $dest!"
